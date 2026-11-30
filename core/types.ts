/**
 * Core shared TypeScript types and interfaces.
 * Zero platform imports — no browser, DOM, or Android APIs.
 */

// ---------------------------------------------------------------------------
// Direction & Input
// ---------------------------------------------------------------------------

export type Direction = 'up' | 'down' | 'left' | 'right';

export interface InputEvent {
  type: 'direction';
  direction: Direction;
}

// ---------------------------------------------------------------------------
// Snapshot types — serializable, read-only view of all game state
// ---------------------------------------------------------------------------

export interface EntitySnapshot {
  tileX: number;
  tileY: number;
  /** Sub-tile interpolated pixel X for smooth rendering. */
  pixelX: number;
  /** Sub-tile interpolated pixel Y for smooth rendering. */
  pixelY: number;
  direction: Direction;
  animFrame: number;
}

export interface EnemySnapshot extends EntitySnapshot {
  id: 'blinky' | 'pinky' | 'inky' | 'clyde';
  mode: 'chase' | 'scatter' | 'frightened' | 'eaten';
  frightenedSecondsLeft: number;
}

export type TileState = 'wall' | 'dot' | 'power-pellet' | 'ghost-pellet' | 'empty' | 'ghost-house';

export interface KiroSnapshot extends EntitySnapshot {
  ghostMode: boolean;
  ghostModeSecondsLeft: number;
}

export interface MazeSnapshot {
  /** Grid width in tiles (always 28). */
  width: number;
  /** Grid height in tiles (always 31). */
  height: number;
  tiles: TileState[][];
  /** Seed used to generate this layout — enables full reproducibility. */
  seed: number;
  kiroStart: { x: number; y: number };
  ghostHouseBounds: { x: number; y: number; width: number; height: number };
  powerPelletPositions: { x: number; y: number }[];
  ghostPelletPositions: { x: number; y: number }[];
  tunnelPairs: [{ x: number; y: number }, { x: number; y: number }][];
}

export interface HUDSnapshot {
  score: number;
  lives: number;
  level: number;
  theme: string;
  ghostModeSecondsLeft: number;
  /** Overlay message, e.g. "LEVEL 2", "GAME OVER", "PRESS SPACE". Null when none. */
  overlayMessage: string | null;
}

export interface GameSnapshot {
  status: 'start' | 'playing' | 'paused' | 'dying' | 'level-transition' | 'game-over';
  level: number;
  score: number;
  lives: number;
  theme: string;
  kiro: KiroSnapshot;
  enemies: EnemySnapshot[];
  maze: MazeSnapshot;
  hud: HUDSnapshot;
  /** Score events emitted this tick — consumed by the renderer for SFX / floating numbers. */
  pendingEvents: ScoreEvent[];
  /**
   * One-shot game events since the previous snapshot (for sound effects and
   * music changes). Each event appears in exactly one snapshot.
   */
  events: GameEvent[];
  /** Debug anomaly log; populated only when entity clamping occurs. */
  debugLog?: string[];
}

// ---------------------------------------------------------------------------
// Score events
// ---------------------------------------------------------------------------

export type ScoreEvent =
  | { type: 'dot'; points: 10 }
  | { type: 'pellet'; points: 50 }
  | { type: 'ghost-pellet'; points: 50 }
  | { type: 'eat-enemy'; points: 200 | 400 | 800 | 1600; comboIndex: number }
  | { type: 'bonus-life' };

// ---------------------------------------------------------------------------
// Game events (Requirement 18.1)
// ---------------------------------------------------------------------------

export type GameEvent =
  | { type: 'game-start' }
  | { type: 'dot' }
  | { type: 'power-pellet' }
  | { type: 'ghost-pellet' }
  | { type: 'eat-enemy'; comboIndex: number }
  | { type: 'bonus-life' }
  | { type: 'death'; livesLeft: number }
  | { type: 'game-over' }
  | { type: 'level-clear'; level: number }
  | { type: 'level-start'; level: number }
  | { type: 'frightened-end' }
  | { type: 'ghost-mode-end' }
  /**
   * Tick of the end-of-Frightened-Mode warning, emitted each time the flash
   * toggles. `normal` is true when the enemies are shown in their normal form.
   */
  | { type: 'frightened-warning'; normal: boolean }
  /** Same for Ghost Mode; `normal` is true when Kiro is shown solid. */
  | { type: 'ghost-warning'; normal: boolean }
  | { type: 'pause' }
  | { type: 'resume' };

// ---------------------------------------------------------------------------
// Public platform-agnostic API
// ---------------------------------------------------------------------------

export interface IGameCore {
  /** Inject a player input event. Queued internally (bounded to 2 entries). */
  sendInput(event: InputEvent): void;

  /** Advance game state by dt milliseconds. Returns the new snapshot. */
  tick(dt: number): GameSnapshot;

  /** Reset to a fresh game session. */
  reset(): void;

  /** Pause a playing/dying/level-transition game; tick() then changes nothing. */
  pause(): void;

  /** Resume a paused game where it stopped. */
  resume(): void;

  /** Activate a named theme. */
  setTheme(themeId: string): void;
}
