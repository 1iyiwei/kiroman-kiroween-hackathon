/**
 * GameCore.ts — Main entry point and public platform-agnostic API for Kiroman.
 *
 * Wires together all systems:
 *   - MovementSystem  (Kiro + enemy movement)
 *   - CollisionSystem (tile-overlap detection)
 *   - ScoringSystem   (score, lives, combo tracking)
 *   - FrightenedSystem (power pellet timers, speed modifiers)
 *   - GameState       (state machine)
 *   - MazeGenerator   (procedural maze)
 *   - Kiro + enemies  (entities)
 *   - ThemeRegistry   (holiday theming)
 *
 * Also exports `computeLevelConfig` and `advanceLevel` utility functions that
 * are used by the class and exposed for callers that need them directly.
 *
 * Zero platform imports — no browser, DOM, or Android APIs.
 *
 * Requirements: 9.1, 9.2, 9.3, 9.5
 */

import {
  BASE_KIRO_SPEED,
  BASE_ENEMY_SPEED,
  MAZE_COLS,
  MAZE_SIZE_PRESETS,
  DEFAULT_MAZE_SIZE,
  kiroSpeedMultiplier,
  enemySpeedMultiplier,
  mazeComplexity,
  modeWarningStep,
  modeWarningShowsNormal,
} from './config.js';
import type { MazeSize } from './config.js';
import { resolveMazeSize } from './config.js';
import { deriveGeometry, setActiveGeometry, getActiveGeometry } from './geometry.js';
import { generateMaze } from './MazeGenerator.js';
import type { MazeLayout } from './MazeGenerator.js';
import type {
  Direction,
  GameSnapshot,
  GameEvent,
  HUDSnapshot,
  IGameCore,
  InputEvent,
  MazeSnapshot,
  TileState,
} from './types.js';
import { createKiro, activateGhostMode, tickGhostMode } from './entities/Kiro.js';
import type { Kiro } from './entities/Kiro.js';
import { createAllEnemies } from './entities/PacManEnemy.js';
import type { PacManEnemy } from './entities/PacManEnemy.js';
import { createPersonalityMap } from './entities/EnemyPersonalities.js';
import {
  enqueueDirection,
  updateKiroMovement,
  updateEnemyMovement,
  updateGhostRelease,
  updateChaseScatterPhase,
  createChaseScatterClock,
  pushOutOfWall,
} from './systems/MovementSystem.js';
import type { ChaseScatterClock } from './systems/MovementSystem.js';
import { checkCollisions } from './systems/CollisionSystem.js';
import { ScoringSystem } from './systems/ScoringSystem.js';
import { activateFrightened, updateFrightened } from './systems/FrightenedSystem.js';
import {
  createInitialGameState,
  updateGameState,
  getOverlayMessage,
  transitionToPaused,
  transitionFromPaused,
} from './GameState.js';
import type { GameStateData, GameInputEvent } from './GameState.js';
import { ThemeRegistry } from './themes/ThemeRegistry.js';
import { registerHalloweenTheme } from './themes/halloween.js';
import { registerThanksgivingTheme } from './themes/thanksgiving.js';
import { registerChristmasTheme } from './themes/christmas.js';

// ---------------------------------------------------------------------------
// LevelConfig — computed difficulty values for a given level
// ---------------------------------------------------------------------------

/**
 * All difficulty values computed for a specific level number.
 *
 * These are pure outputs of `computeLevelConfig`; nothing is mutated.
 */
export interface LevelConfig {
  /** The level number this config applies to (≥ 1). */
  level: number;

  /**
   * Kiro's speed multiplier for this level.
   * Formula: min(1.2, 1.0 + 0.02 × (level − 1))
   * Requirements: 7.2, Property 18
   */
  kiroSpeedMult: number;

  /**
   * Kiro's absolute speed in tiles per second.
   * Derived from BASE_KIRO_SPEED × kiroSpeedMult.
   */
  kiroSpeedTilesPerSecond: number;

  /**
   * Enemy base speed multiplier for this level.
   * Formula: min(1.5, 1.0 + 0.05 × (level − 1))
   * Requirements: 7.1, Property 17
   */
  enemySpeedMult: number;

  /**
   * Enemy absolute base speed in tiles per second.
   * Derived from BASE_ENEMY_SPEED × enemySpeedMult.
   * Individual enemies may further modify this via their own speedMultiplier.
   */
  enemySpeedTilesPerSecond: number;

  /**
   * Maze wall-density complexity for this level.
   * Formula: min(1.0, (level − 1) / 9)
   * Requirements: 11.2
   */
  mazeComplexityValue: number;

  /**
   * Number of power pellets to generate for this level.
   * Formula: N + L where N = 3, L = level.
   * Requirements: 3.4
   */
  pelletCount: number;

  /**
   * Whether ghost release timers should be shortened relative to level 1.
   * Always true for level > 1 (shortening is applied by releaseTimerForLevel in
   * MovementSystem). Included here as a documentation signal for GameCore.
   * Requirements: 7.1
   */
  shortenReleaseTimers: boolean;
}

// ---------------------------------------------------------------------------
// computeLevelConfig — pure function
// ---------------------------------------------------------------------------

/**
 * Returns the full set of difficulty values for the given level number.
 *
 * This is a pure function: same input → same output, no side effects.
 *
 * @param level  Level number, must be ≥ 1. Values < 1 are clamped to 1.
 */
export function computeLevelConfig(level: number): LevelConfig {
  const safeLevel = Math.max(1, Math.floor(level));

  const kiroSpeedMult = kiroSpeedMultiplier(safeLevel);
  const enemySpeedMult = enemySpeedMultiplier(safeLevel);
  const mazeComplexityValue = mazeComplexity(safeLevel);

  // Pellet count formula: N + L where N = 3, L = level (from design requirements 3.4).
  const pelletCount = 3 + safeLevel;

  return {
    level: safeLevel,
    kiroSpeedMult,
    kiroSpeedTilesPerSecond: BASE_KIRO_SPEED * kiroSpeedMult,
    enemySpeedMult,
    enemySpeedTilesPerSecond: BASE_ENEMY_SPEED * enemySpeedMult,
    mazeComplexityValue,
    pelletCount,
    shortenReleaseTimers: safeLevel > 1,
  };
}

// ---------------------------------------------------------------------------
// advanceLevel — produces the next level's state
// ---------------------------------------------------------------------------

/**
 * Result returned by `advanceLevel`.
 *
 * Contains everything GameCore needs to transition from one level to the next.
 * Score and lives are intentionally NOT included here — they are owned by
 * GameCore and must be preserved unchanged across the transition.
 *
 * Requirements: 7.4 (preserve score and lives)
 */
export interface AdvanceLevelResult {
  /** The incremented level number. */
  newLevel: number;
  /** Fresh procedurally-generated maze for the new level. */
  maze: MazeLayout;
  /**
   * Kiro's new absolute speed in tiles per second.
   * GameCore should write this to Kiro's state.speedTilesPerSecond.
   */
  kiroSpeed: number;
  /**
   * Enemy base speed multiplier for the new level.
   * GameCore should apply this to each enemy via
   * `effectiveSpeed = BASE_ENEMY_SPEED × enemySpeedMult × enemy.speedMultiplier`.
   */
  enemySpeedMult: number;
  /** Full level config for callers that need the other fields too. */
  config: LevelConfig;
}

/**
 * Advances from `currentLevel` to `currentLevel + 1`.
 *
 * Generates a fresh maze using `Date.now() & 0xFFFFFFFF` as the seed so each
 * play-through produces a unique layout. The complexity scales with the new
 * level using `min(1.0, (level − 1) / 9)`.
 *
 * **Score and lives are NOT touched here.** GameCore is responsible for
 * preserving them across the transition (Requirements 7.4).
 *
 * @param currentLevel  The level number that just completed (≥ 1).
 * @param mazeSize      Maze size (preset or dimensions) for the new maze (default: large).
 */
export function advanceLevel(
  currentLevel: number,
  mazeSize: MazeSize = DEFAULT_MAZE_SIZE,
): AdvanceLevelResult {
  const newLevel = Math.max(1, Math.floor(currentLevel)) + 1;
  const config = computeLevelConfig(newLevel);

  const seed = (Date.now() & 0xffffffff) >>> 0;

  const { cols, rows } = resolveMazeSize(mazeSize);
  const maze = generateMaze({
    seed,
    cols,
    rows,
    complexity: config.mazeComplexityValue,
    pelletCount: config.pelletCount,
  });

  return {
    newLevel,
    maze,
    kiroSpeed: config.kiroSpeedTilesPerSecond,
    enemySpeedMult: config.enemySpeedMult,
    config,
  };
}

// ---------------------------------------------------------------------------
// Valid directions for input validation
// ---------------------------------------------------------------------------

const VALID_DIRECTIONS = new Set<string>(['up', 'down', 'left', 'right']);

// ---------------------------------------------------------------------------
// GameCore class — the full public API
// ---------------------------------------------------------------------------

/**
 * GameCore is the single platform-agnostic entry point for Kiroman.
 *
 * Platform layers (Web, Android) instantiate one `GameCore`, call:
 *   - `sendInput(event)` for player directional input
 *   - `tick(dt)`         each frame to advance game state (dt in milliseconds)
 *   - `reset()`          to start a new game session
 *   - `setTheme(id)`     to change the holiday theme
 *
 * Requirements: 9.1, 9.2, 9.3, 9.5
 */
export class GameCore implements IGameCore {
  // -------------------------------------------------------------------------
  // Subsystems
  // -------------------------------------------------------------------------

  private readonly themeRegistry: ThemeRegistry;
  private readonly scoring: ScoringSystem;

  // -------------------------------------------------------------------------
  // Mutable per-session state
  // -------------------------------------------------------------------------

  private gameState: GameStateData;
  private level: number;

  /** The live tile grid — dots and pellets are removed as Kiro collects them. */
  private tiles: TileState[][];

  /** The current maze layout (immutable geometry — only `tiles` changes). */
  private mazeLayout: MazeLayout;

  private kiro: Kiro;
  private enemies: PacManEnemy[];

  private chaseScatterClock: ChaseScatterClock;

  /**
   * Pending `start-game` or `restart` input from `sendInput()`.
   * Consumed on the next `tick()`.
   */
  private pendingGameInput: GameInputEvent | null = null;

  /** One-shot events since the last snapshot; drained by `_buildSnapshot`. */
  private gameEvents: GameEvent[] = [];

  // -------------------------------------------------------------------------
  // Constructor
  // -------------------------------------------------------------------------

  /** Active maze size (preset or custom dimensions); changed via `setMazeSize`. */
  private mazeSize: MazeSize;

  constructor(options: { mazeSize?: MazeSize } = {}) {
    this.mazeSize = normalizeMazeSize(options.mazeSize);
    // Set up theme registry and register all three themes (halloween as default).
    this.themeRegistry = new ThemeRegistry();
    registerHalloweenTheme(this.themeRegistry);
    registerThanksgivingTheme(this.themeRegistry);
    registerChristmasTheme(this.themeRegistry);

    this.scoring = new ScoringSystem();
    this.level = 1;

    // Generate initial maze for level 1.
    const initialConfig = computeLevelConfig(1);
    const seed = (Date.now() & 0xffffffff) >>> 0;
    this.mazeLayout = this._generateMaze(seed, initialConfig);

    // Deep-copy the initial tile state so mutations don't affect `mazeLayout`.
    this.tiles = this.mazeLayout.tiles.map((row) => [...row]);

    // Create entities.
    this.kiro = createKiro(this.mazeLayout.kiroStart);
    this.enemies = createAllEnemies();
    this._applyPersonalities();

    // Apply level 1 speed.
    this.kiro.state.speedTilesPerSecond = initialConfig.kiroSpeedTilesPerSecond;

    this.chaseScatterClock = createChaseScatterClock();
    this.gameState = createInitialGameState();
  }

  // -------------------------------------------------------------------------
  // IGameCore — sendInput
  // -------------------------------------------------------------------------

  /**
   * Injects a player input event.
   *
   * - If `event.direction` is a valid Direction, it is enqueued in Kiro's
   *   direction queue (bounded to 2; newest overwrites oldest via `enqueueDirection`).
   * - `start-game` inputs (space bar) set `pendingGameInput` consumed on next tick.
   * - Invalid direction strings are silently ignored.
   *
   * Requirements: 9.1
   */
  sendInput(event: InputEvent): void {
    if (event.type === 'direction') {
      // Direction input is ignored while paused; only resume() continues.
      if (this.gameState.status === 'paused') return;
      if (!VALID_DIRECTIONS.has(event.direction)) {
        // Silently ignore invalid direction strings (design Error Handling section).
        return;
      }
      const dir = event.direction as Direction;

      // If the game is in `start` state, treat the first direction input as
      // also starting the game, matching classic Pac-Man conventions.
      if (this.gameState.status === 'start') {
        this.pendingGameInput = { type: 'start-game' };
      } else if (this.gameState.status === 'game-over') {
        // Any input on game-over screen restarts.
        this.pendingGameInput = { type: 'restart' };
      }

      enqueueDirection(this.kiro.state, dir);
    }
  }

  // -------------------------------------------------------------------------
  // IGameCore — tick
  // -------------------------------------------------------------------------

  /**
   * Advances game state by `dt` milliseconds.
   *
   * Guards:
   *   - Negative dt → throws Error (design Error Handling section)
   *   - Zero dt     → no-op, returns current snapshot unchanged
   *
   * Full tick flow (when status = 'playing'):
   *   1. Convert dt ms → dt s.
   *   2. Update ghost release timers.
   *   3. Update chase/scatter phase clock.
   *   4. Update Kiro movement.
   *   5. Update each enemy movement.
   *   6. Check collisions.
   *   7. Apply collision results (tile mutations, scoring, frightened activation).
   *   8. Update frightened timers.
   *   9. Update game state machine.
   *  10. If newLevel: advance level, reset entities, apply speeds.
   *  11. If resetEntities: reset entity positions.
   *  12. Clamp entity positions; log OOB to debugLog.
   *  13. Build and return GameSnapshot.
   *
   * Requirements: 9.1
   */
  tick(dt: number): GameSnapshot {
    // Guard: throw on negative dt.
    if (dt < 0) {
      throw new Error(`GameCore.tick: dt must be non-negative, got ${dt}`);
    }

    // Guard: no-op on zero dt.
    if (dt === 0) {
      return this._buildSnapshot([]);
    }

    // Convert milliseconds → seconds.
    const dtSec = dt / 1000;

    const debugLog: string[] = [];

    // Dispatch by state.
    const status = this.gameState.status;

    if (status === 'playing') {
      this._tickPlaying(dtSec, debugLog);
    } else if (status === 'dying') {
      this._tickDying(dtSec);
    } else if (status === 'level-transition') {
      this._tickLevelTransition(dtSec, debugLog);
    } else if (status === 'start') {
      this._tickStart();
    } else if (status === 'game-over') {
      this._tickGameOver();
    }
    // 'paused' — no state changes on tick

    return this._buildSnapshot(debugLog);
  }

  // -------------------------------------------------------------------------
  // IGameCore — reset
  // -------------------------------------------------------------------------

  /**
   * Resets all state to a fresh game session.
   *
   * - Generates a new maze with a fresh seed.
   * - Resets all entities to their starting positions.
   * - Resets score, lives, combo counters.
   * - Returns the state machine to `start`.
   *
   * Requirements: 9.1
   */
  reset(): void {
    this.level = 1;

    const config = computeLevelConfig(1);
    const seed = (Date.now() & 0xffffffff) >>> 0;

    this.mazeLayout = this._generateMaze(seed, config);

    this.tiles = this.mazeLayout.tiles.map((row) => [...row]);

    // Reset Kiro and enemies.
    this.kiro = createKiro(this.mazeLayout.kiroStart);
    this.kiro.state.speedTilesPerSecond = config.kiroSpeedTilesPerSecond;

    this.enemies = createAllEnemies();
    this._applyPersonalities();

    this.chaseScatterClock = createChaseScatterClock();
    this.gameState = createInitialGameState();
    this.scoring.reset();
    this.pendingGameInput = null;
  }

  // -------------------------------------------------------------------------
  // Pause
  // -------------------------------------------------------------------------

  /**
   * Pauses a game that is playing, dying, or in a level transition. While
   * paused, `tick()` changes nothing (timers, positions, and score are frozen)
   * and direction input is ignored. Theme changes via `setTheme` are allowed
   * and do not affect game state. No-op in other states.
   */
  pause(): void {
    const before = this.gameState.status;
    this.gameState = transitionToPaused(this.gameState);
    if (before !== 'paused' && this.gameState.status === 'paused') {
      this.gameEvents.push({ type: 'pause' });
    }
  }

  /** Resumes a paused game exactly where it stopped. No-op when not paused. */
  resume(): void {
    const before = this.gameState.status;
    this.gameState = transitionFromPaused(this.gameState);
    if (before === 'paused' && this.gameState.status !== 'paused') {
      this.gameEvents.push({ type: 'resume' });
    }
  }

  /** Pauses or resumes. Returns true when the game is paused afterwards. */
  togglePause(): boolean {
    if (this.gameState.status === 'paused') this.resume();
    else this.pause();
    return this.gameState.status === 'paused';
  }

  // -------------------------------------------------------------------------
  // Maze size
  // -------------------------------------------------------------------------

  /** Returns the active maze size (preset name or resolved custom dimensions). */
  getMazeSize(): MazeSize {
    return this.mazeSize;
  }

  /** Returns the active maze dimensions in tiles. */
  getMazeDimensions(): { cols: number; rows: number } {
    return resolveMazeSize(this.mazeSize);
  }

  /**
   * Changes the maze size preset and starts a fresh game session at the
   * `start` screen with a newly generated maze (score and lives reset).
   * Unknown presets are ignored; custom dimensions are clamped and evened
   * (see `resolveMazeSize`). Setting the same size again is a no-op.
   */
  setMazeSize(size: MazeSize): void {
    if (typeof size === 'string' && !MAZE_SIZE_PRESETS[size]) return;
    const next = normalizeMazeSize(size);
    const a = resolveMazeSize(next);
    const b = resolveMazeSize(this.mazeSize);
    if (a.cols === b.cols && a.rows === b.rows) return;
    this.mazeSize = next;
    this.reset();
  }

  /** Generates a maze for the active preset and publishes its geometry. */
  private _generateMaze(seed: number, config: LevelConfig): MazeLayout {
    const { cols, rows } = resolveMazeSize(this.mazeSize);
    const layout = generateMaze({
      seed,
      cols,
      rows,
      complexity: config.mazeComplexityValue,
      pelletCount: config.pelletCount,
    });
    this._applyGeometry(layout);
    return layout;
  }

  /** Publishes the maze's anchors (Ghost House, exit, size) to the systems. */
  private _applyGeometry(layout: MazeLayout): void {
    setActiveGeometry(
      deriveGeometry(
        layout.tiles[0]?.length ?? 0,
        layout.tiles.length,
        layout.ghostHouseBounds,
      ),
    );
  }

  // -------------------------------------------------------------------------
  // IGameCore — setTheme
  // -------------------------------------------------------------------------

  /**
   * Activates the named theme in the ThemeRegistry.
   * Logs a warning and falls back to the current theme if the ID is unknown.
   *
   * Requirements: 9.1
   */
  setTheme(themeId: string): void {
    this.themeRegistry.setActive(themeId);
  }

  // -------------------------------------------------------------------------
  // Private — state-specific tick dispatchers
  // -------------------------------------------------------------------------

  /**
   * Full playing-state tick — all systems run.
   */
  private _tickPlaying(dtSec: number, debugLog: string[]): void {
    const enemyStates = this.enemies.map((e) => e.state);

    // 2. Update ghost release timers.
    updateGhostRelease(enemyStates, dtSec, this.level);

    // 3. Update chase/scatter phase clock.
    updateChaseScatterPhase(this.chaseScatterClock, enemyStates, dtSec, this.level, this.mazeLayout, this.kiro.state);

    // 3b. Tick Ghost Mode. On expiry, relocate Kiro if resting on a wall tile.
    const ghostStepBefore = modeWarningStep(this.kiro.state.ghostModeTimer, this.level);
    const ghostExpired = tickGhostMode(this.kiro, dtSec);
    const ghostStepAfter = modeWarningStep(this.kiro.state.ghostModeTimer, this.level);
    if (ghostStepAfter !== null && ghostStepAfter !== ghostStepBefore) {
      this.gameEvents.push({ type: 'ghost-warning', normal: modeWarningShowsNormal(ghostStepAfter) });
    }
    if (ghostExpired) {
      this.gameEvents.push({ type: 'ghost-mode-end' });
      const ks = this.kiro.state;
      const dest = pushOutOfWall(this.mazeLayout, ks.tileX, ks.tileY);
      ks.tileX = dest.x;
      ks.tileY = dest.y;
      ks.pixelOffsetX = 0;
      ks.pixelOffsetY = 0;
    }

    // 4. Update Kiro movement.
    updateKiroMovement(this.kiro.state, this.mazeLayout, dtSec);
    this.kiro.advanceAnimTimer(dtSec);

    // 5. Update each enemy movement.
    for (const enemy of this.enemies) {
      updateEnemyMovement(
        enemy.state,
        this.mazeLayout,
        this.kiro.state,
        enemyStates,
        dtSec,
        this.level,
      );
      enemy.advanceAnimTimer(dtSec);
    }

    // 6. Check collisions.
    const collision = checkCollisions({
      kiro: this.kiro.state,
      enemies: enemyStates,
      tiles: this.tiles,
      currentComboIndex: this.scoring.comboIndex,
      ghostModeActive: this.kiro.state.ghostModeTimer > 0,
    });

    // 7. Apply collision results.

    // Remove collected tiles from the live grid.
    if (collision.dotCollected || collision.pelletCollected || collision.ghostPelletCollected) {
      this.tiles[this.kiro.state.tileY][this.kiro.state.tileX] = 'empty';
    }

    // Apply score events.
    const hadBonus = this.scoring.pendingEvents.some((e) => e.type === 'bonus-life');
    this.scoring.applyScoreEvents(collision.scoreEvents);
    if (!hadBonus && this.scoring.pendingEvents.some((e) => e.type === 'bonus-life')) {
      this.gameEvents.push({ type: 'bonus-life' });
    }
    if (collision.dotCollected) this.gameEvents.push({ type: 'dot' });
    if (collision.pelletCollected) this.gameEvents.push({ type: 'power-pellet' });
    if (collision.ghostPelletCollected) this.gameEvents.push({ type: 'ghost-pellet' });
    for (const e of collision.scoreEvents) {
      if (e.type === 'eat-enemy') this.gameEvents.push({ type: 'eat-enemy', comboIndex: e.comboIndex });
    }

    // If a power pellet was collected: activate frightened mode and reset combo.
    if (collision.pelletCollected) {
      activateFrightened(enemyStates, this.level);
      this.scoring.resetCombo();
    }

    // If a ghost pellet was collected: (re)start Ghost Mode. Frightened timers
    // and combo state are intentionally left untouched.
    if (collision.ghostPelletCollected) {
      activateGhostMode(this.kiro, this.level);
    }

    // If an enemy was eaten: set it to `eaten` mode.
    if (collision.enemyEaten !== null) {
      const eaten = this.enemies.find((e) => e.state.id === collision.enemyEaten);
      if (eaten) {
        eaten.state.mode = 'eaten';
        eaten.state.speedMultiplier = 1.0; // eaten enemies return at normal speed
      }
    }

    // If Kiro was hit:
    if (collision.kiroHit) {
      if (this.scoring.lives > 1) {
        this.scoring.decrementLives();
      } else {
        // Last life — decrement to 0 so the state machine can transition to game-over.
        this.scoring.decrementLives();
      }
    }

    // 8. Update frightened timers. Report when the last frightened enemy recovers.
    const wasFrightened = enemyStates.some((e) => e.mode === 'frightened');
    const frightStepBefore = modeWarningStep(this._frightenedSecondsLeft(enemyStates), this.level);
    updateFrightened(enemyStates, dtSec);
    const frightStepAfter = modeWarningStep(this._frightenedSecondsLeft(enemyStates), this.level);
    if (frightStepAfter !== null && frightStepAfter !== frightStepBefore) {
      this.gameEvents.push({ type: 'frightened-warning', normal: modeWarningShowsNormal(frightStepAfter) });
    }
    if (wasFrightened && !enemyStates.some((e) => e.mode === 'frightened')) {
      this.gameEvents.push({ type: 'frightened-end' });
    }

    // 9. Update game state machine.
    const stateResult = updateGameState(
      this.gameState,
      dtSec,
      { kiroHit: collision.kiroHit, allDotsCleared: collision.allDotsCleared },
      this.scoring.lives,
      this.pendingGameInput,
    );
    this.gameState = stateResult.state;
    this.pendingGameInput = null;

    if (collision.kiroHit) {
      this.gameEvents.push({ type: 'death', livesLeft: this.scoring.lives });
      if (this.gameState.status === 'game-over') this.gameEvents.push({ type: 'game-over' });
    } else if (this.gameState.status === 'level-transition') {
      this.gameEvents.push({ type: 'level-clear', level: this.level });
    }

    // 10. If newLevel: advance level, reload maze, reset entities, apply speeds.
    if (stateResult.newLevel) {
      this._applyNewLevel();
      return; // Skip clamping — positions just reset.
    }

    // 11. If resetEntities: reset positions (dying timer expired).
    if (stateResult.resetEntities) {
      this._resetEntityPositions();
      return; // Skip clamping — positions just reset.
    }

    // 12. Clamp entity positions and log OOB.
    this._clampEntities(debugLog);
  }

  /**
   * Dying-state tick — only count down the dying timer.
   */
  private _tickDying(dtSec: number): void {
    const stateResult = updateGameState(
      this.gameState,
      dtSec,
      { kiroHit: false, allDotsCleared: false },
      this.scoring.lives,
      null,
    );
    this.gameState = stateResult.state;

    if (stateResult.resetEntities) {
      this._resetEntityPositions();
    }
  }

  /**
   * Level-transition-state tick — only count down the transition timer.
   */
  private _tickLevelTransition(dtSec: number, debugLog: string[]): void {
    const stateResult = updateGameState(
      this.gameState,
      dtSec,
      { kiroHit: false, allDotsCleared: false },
      this.scoring.lives,
      null,
    );
    this.gameState = stateResult.state;

    if (stateResult.newLevel) {
      this._applyNewLevel();
      this.gameEvents.push({ type: 'level-start', level: this.level });
      return;
    }

    this._clampEntities(debugLog);
  }

  /**
   * Start-state tick — only process start-game input.
   */
  private _tickStart(): void {
    if (this.pendingGameInput !== null) {
      const stateResult = updateGameState(
        this.gameState,
        0,
        { kiroHit: false, allDotsCleared: false },
        this.scoring.lives,
        this.pendingGameInput,
      );
      this.gameState = stateResult.state;
      this.pendingGameInput = null;
      if (this.gameState.status === 'playing') this.gameEvents.push({ type: 'game-start' });
    }
  }

  /**
   * Game-over-state tick — only process restart input.
   */
  private _tickGameOver(): void {
    if (this.pendingGameInput !== null) {
      const stateResult = updateGameState(
        this.gameState,
        0,
        { kiroHit: false, allDotsCleared: false },
        this.scoring.lives,
        this.pendingGameInput,
      );
      this.gameState = stateResult.state;
      this.pendingGameInput = null;

      // If the state transitioned back to `start`, fully reset the session.
      if (this.gameState.status === 'start') {
        this.reset();
      }
    }
  }

  // -------------------------------------------------------------------------
  // Private — level / entity helpers
  // -------------------------------------------------------------------------

  /**
   * Applies personalities from `createPersonalityMap()` to all enemies.
   */
  private _applyPersonalities(): void {
    const personalities = createPersonalityMap();
    for (const enemy of this.enemies) {
      const p = personalities[enemy.state.id];
      if (p) {
        enemy.state.personality = p;
      }
    }
  }

  /**
   * Advances to the next level: increments level counter, generates new maze,
   * resets entities, applies new speeds. Preserves score and lives.
   *
   * Requirements: 7.4
   */
  private _applyNewLevel(): void {
    const result = advanceLevel(this.level, this.mazeSize);
    this.level = result.newLevel;
    this.mazeLayout = result.maze;
    this._applyGeometry(this.mazeLayout);
    this.tiles = this.mazeLayout.tiles.map((row) => [...row]);

    // Reset Kiro to new maze start with updated speed.
    this.kiro.reset(this.mazeLayout.kiroStart);
    this.kiro.state.speedTilesPerSecond = result.kiroSpeed;

    // Reset all enemies.
    this.enemies = createAllEnemies();
    this._applyPersonalities();

    // Reset chase/scatter clock for the new level.
    this.chaseScatterClock = createChaseScatterClock();
  }

  /**
   * Resets all entity positions to their starting tiles (after a death).
   * Maze tiles are NOT modified — dots/pellets already collected stay collected.
   */
  private _resetEntityPositions(): void {
    this.kiro.reset(this.mazeLayout.kiroStart);
    for (const enemy of this.enemies) {
      enemy.reset();
    }
    this.chaseScatterClock = createChaseScatterClock();
  }

  // -------------------------------------------------------------------------
  // Private — out-of-bounds clamping
  // -------------------------------------------------------------------------

  /**
   * Checks every entity's tile coordinates against maze bounds.
   * Any coordinate outside [0, MAZE_COLS) × [0, MAZE_ROWS) is clamped to the
   * nearest valid tile and the anomaly is recorded in `debugLog`.
   *
   * Design Error Handling section: "If movement logic ever produces a tile
   * coordinate outside [0, MAZE_COLS) × [0, MAZE_ROWS), the entity is clamped
   * to the nearest valid tile and the anomaly is recorded in a debug log array
   * on the snapshot."
   */
  private _clampEntities(debugLog: string[]): void {
    // Clamp Kiro.
    const ks = this.kiro.state;
    const { clamped: kClamped, clampedX: kX, clampedY: kY } = clampTile(
      ks.tileX,
      ks.tileY,
    );
    if (kClamped) {
      debugLog.push(
        `Kiro OOB: (${ks.tileX}, ${ks.tileY}) → (${kX}, ${kY})`,
      );
      ks.tileX = kX;
      ks.tileY = kY;
      ks.pixelOffsetX = 0;
      ks.pixelOffsetY = 0;
    }

    // Clamp each enemy.
    for (const enemy of this.enemies) {
      const es = enemy.state;
      const { clamped, clampedX, clampedY } = clampTile(es.tileX, es.tileY);
      if (clamped) {
        debugLog.push(
          `Enemy[${es.id}] OOB: (${es.tileX}, ${es.tileY}) → (${clampedX}, ${clampedY})`,
        );
        es.tileX = clampedX;
        es.tileY = clampedY;
        es.pixelOffsetX = 0;
        es.pixelOffsetY = 0;
      }
    }
  }

  // -------------------------------------------------------------------------
  // Private — snapshot builder
  // -------------------------------------------------------------------------

  /** Longest frightened time left among the enemies (0 when none is frightened). */
  private _frightenedSecondsLeft(enemyStates: { mode: string; frightenedTimer: number }[]): number {
    let left = 0;
    for (const e of enemyStates) {
      if (e.mode === 'frightened' && e.frightenedTimer > left) left = e.frightenedTimer;
    }
    return left;
  }

  /** Positions of ghost pellets still present on the live tile grid. */
  private _collectGhostPelletPositions(): { x: number; y: number }[] {
    const positions: { x: number; y: number }[] = [];
    for (let y = 0; y < this.tiles.length; y++) {
      for (let x = 0; x < this.tiles[y].length; x++) {
        if (this.tiles[y][x] === 'ghost-pellet') positions.push({ x, y });
      }
    }
    return positions;
  }

  /**
   * Assembles the full `GameSnapshot` from current state.
   * Also clears `pendingEvents` on `ScoringSystem` after copying them into the
   * snapshot so they don't appear on the next tick.
   *
   * Requirements: 9.1 (serializable snapshot of all entity positions, states, scores)
   */
  private _buildSnapshot(debugLog: string[]): GameSnapshot {
    const theme = this.themeRegistry.getActive();
    const overlayMessage = getOverlayMessage(this.gameState, this.level, this.scoring.score);

    // Build MazeSnapshot.
    const mazeSnapshot: MazeSnapshot = {
      width: this.mazeLayout.tiles[0]?.length ?? MAZE_COLS,
      height: this.mazeLayout.tiles.length,
      // The live tile state (dots removed as collected) is the source of truth.
      tiles: this.tiles,
      seed: this.mazeLayout.seed,
      kiroStart: this.mazeLayout.kiroStart,
      ghostHouseBounds: this.mazeLayout.ghostHouseBounds,
      powerPelletPositions: this.mazeLayout.powerPelletPositions,
      ghostPelletPositions: this._collectGhostPelletPositions(),
      tunnelPairs: this.mazeLayout.tunnelPairs,
    };

    // Build HUD.
    const hud: HUDSnapshot = {
      score: this.scoring.score,
      lives: this.scoring.lives,
      level: this.level,
      theme: theme.id,
      ghostModeSecondsLeft: Math.max(0, this.kiro.state.ghostModeTimer),
      overlayMessage,
    };

    // Collect pending score events (copy before clearing).
    const pendingEvents = [...this.scoring.pendingEvents];
    this.scoring.clearPendingEvents();
    const events = this.gameEvents;
    this.gameEvents = [];

    const snapshot: GameSnapshot = {
      status: this.gameState.status,
      level: this.level,
      score: this.scoring.score,
      lives: this.scoring.lives,
      theme: theme.id,
      kiro: this.kiro.getEntitySnapshot(),
      enemies: this.enemies.map((e) => e.getEnemySnapshot()),
      maze: mazeSnapshot,
      hud,
      pendingEvents,
      events,
      debugLog,
    };

    return snapshot;
  }
}

// ---------------------------------------------------------------------------
// Module-level helper: tile clamping
// ---------------------------------------------------------------------------

/**
 * Clamps a tile coordinate to the valid maze bounds.
 * Returns the (possibly unchanged) coordinates and a flag indicating whether
 * clamping occurred.
 */
/** Valid presets pass through; custom sizes are resolved; anything else → default. */
function normalizeMazeSize(size: MazeSize | undefined): MazeSize {
  if (size === undefined) return DEFAULT_MAZE_SIZE;
  if (typeof size === 'string') return MAZE_SIZE_PRESETS[size] ? size : DEFAULT_MAZE_SIZE;
  return resolveMazeSize(size);
}

function clampTile(
  tileX: number,
  tileY: number,
): { clamped: boolean; clampedX: number; clampedY: number } {
  const { cols, rows } = getActiveGeometry();
  const clampedX = Math.max(0, Math.min(cols - 1, tileX));
  const clampedY = Math.max(0, Math.min(rows - 1, tileY));
  const clamped = clampedX !== tileX || clampedY !== tileY;
  return { clamped, clampedX, clampedY };
}
