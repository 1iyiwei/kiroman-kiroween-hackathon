/**
 * CollisionSystem — pure tile-overlap detection run after every tick().
 *
 * Returns a `CollisionResult` describing everything that happened this tick:
 * score events, tile collections, enemy contacts, and win/lose conditions.
 * The caller (GameCore) is responsible for mutating state based on the result.
 *
 * Zero platform imports. Zero side effects on input state.
 *
 * Requirements: 2.5, 3.2, 3.3, 4.5
 */

import { COMBO_POINTS, DOT_POINTS, GHOST_PELLET_POINTS, PELLET_POINTS } from '../config.js';
import type { ScoreEvent, TileState } from '../types.js';
import type { KiroState } from '../entities/Kiro.js';
import type { EnemyId, EnemyState } from '../entities/PacManEnemy.js';

// ---------------------------------------------------------------------------
// Result type
// ---------------------------------------------------------------------------

/**
 * Everything the collision pass detected in a single tick.
 * GameCore reads these fields and applies the corresponding state mutations.
 */
export interface CollisionResult {
  /** All score events generated this tick (dots, pellets, enemy eats). */
  scoreEvents: ScoreEvent[];

  /** True if Kiro collected a Dot this tick. */
  dotCollected: boolean;

  /** True if Kiro collected a Power Pellet this tick. */
  pelletCollected: boolean;

  /** True if Kiro collected a Ghost Pellet this tick. */
  ghostPelletCollected: boolean;

  /**
   * The ID of the enemy Kiro ate this tick (frightened overlap).
   * Null when no enemy was eaten.
   */
  enemyEaten: EnemyId | null;

  /**
   * True when Kiro's tile overlapped a non-frightened (chase/scatter) enemy.
   * GameCore should decrement lives and enter `dying` state.
   */
  kiroHit: boolean;

  /**
   * True when no Dot, Power Pellet, or Ghost Pellet tiles remain in the maze.
   * GameCore should trigger a level transition.
   */
  allDotsCleared: boolean;
}

// ---------------------------------------------------------------------------
// Collision inputs
// ---------------------------------------------------------------------------

/**
 * Everything CollisionSystem needs; passed in as a plain value object so
 * the system stays dependency-free from class hierarchies.
 */
export interface CollisionInputs {
  /** Current state of Kiro. */
  kiro: KiroState;

  /** Current states of all active enemies. */
  enemies: EnemyState[];

  /**
   * The live maze tile grid (mutable from the caller's perspective).
   * CollisionSystem reads tiles to decide what happened but does NOT
   * write back — the caller mutates the grid based on `dotCollected` /
   * `pelletCollected`.
   */
  tiles: TileState[][];

  /**
   * Tracks how many enemies have been eaten during the current Power Pellet
   * activation. Used to pick the right combo-points tier.
   * 0 = first eat of this activation would award 200 pts.
   */
  currentComboIndex: number;

  /**
   * True while Kiro is in Ghost Mode. Kiro interacts with nothing: enemy
   * overlap is ignored (no death, no eat) and no dot, power pellet or ghost
   * pellet is collected. Defaults to false. Requirements: 12.10, 12.11
   */
  ghostModeActive?: boolean;
}

// ---------------------------------------------------------------------------
// Pure collision function
// ---------------------------------------------------------------------------

/**
 * Runs the full collision pass for one tick and returns a `CollisionResult`.
 *
 * Order of checks (matches design spec §6 CollisionSystem):
 * 1. Enemy–Kiro tile overlap (frightened → eat; chase/scatter → death).
 * 2. Tile under Kiro (dot → +10; power-pellet → +50 + frighten).
 * 3. Remaining dot/pellet count (all-cleared detection).
 *
 * Notes:
 * - Only the *first* enemy overlap per tick is processed.
 *   (Classic Pac-Man processes one eat / one death per tick.)
 * - `kiroHit` takes precedence: if Kiro touches both a frightened and a
 *   non-frightened enemy in the same tick, `kiroHit` is set and no eat is
 *   recorded (the death trumps the eat, consistent with classic rules).
 */
export function checkCollisions(inputs: CollisionInputs): CollisionResult {
  const { kiro, enemies, tiles, currentComboIndex, ghostModeActive = false } = inputs;

  const scoreEvents: ScoreEvent[] = [];
  let dotCollected = false;
  let pelletCollected = false;
  let ghostPelletCollected = false;
  let enemyEaten: EnemyId | null = null;
  let kiroHit = false;

  // -------------------------------------------------------------------------
  // 1. Enemy–Kiro tile overlap
  // -------------------------------------------------------------------------

  for (const enemy of enemies) {
    if (ghostModeActive) break;
    if (enemy.tileX !== kiro.tileX || enemy.tileY !== kiro.tileY) {
      continue;
    }

    if (enemy.mode === 'chase' || enemy.mode === 'scatter') {
      // Non-frightened contact — Kiro dies.
      kiroHit = true;
      // A death event supersedes any eat; stop checking enemies.
      break;
    }

    if (enemy.mode === 'frightened' && enemyEaten === null) {
      // Frightened contact — eat the enemy (first one only).
      enemyEaten = enemy.id;

      const comboIndex = currentComboIndex;
      // Clamp to the last tier if more enemies are eaten than COMBO_POINTS has entries.
      const clampedIndex = Math.min(comboIndex, COMBO_POINTS.length - 1);
      const points = COMBO_POINTS[clampedIndex] as 200 | 400 | 800 | 1600;

      scoreEvents.push({ type: 'eat-enemy', points, comboIndex });
    }

    // 'eaten' mode enemies are ignored — they're already heading back to the ghost house.
  }

  // -------------------------------------------------------------------------
  // 2. Tile under Kiro
  // -------------------------------------------------------------------------

  // In Ghost Mode Kiro is intangible: dots and pellets pass through it like
  // walls and enemies do, so nothing is collected.
  const tileRow = tiles[kiro.tileY];
  const tile: TileState | undefined = ghostModeActive ? undefined : tileRow?.[kiro.tileX];

  if (tile === 'dot') {
    dotCollected = true;
    scoreEvents.push({ type: 'dot', points: DOT_POINTS });
  } else if (tile === 'power-pellet') {
    pelletCollected = true;
    scoreEvents.push({ type: 'pellet', points: PELLET_POINTS });
  } else if (tile === 'ghost-pellet') {
    ghostPelletCollected = true;
    scoreEvents.push({ type: 'ghost-pellet', points: GHOST_PELLET_POINTS });
  }

  // -------------------------------------------------------------------------
  // 3. All-dots-cleared detection
  //
  // We scan the tile grid *as if* the dot/pellet just collected were already
  // removed (the caller will remove it after this call), so we subtract 1
  // from the count for each collected item.
  // -------------------------------------------------------------------------

  let remainingCollectibles = 0;
  for (let y = 0; y < tiles.length; y++) {
    for (let x = 0; x < tiles[y].length; x++) {
      const t = tiles[y][x];
      if (t === 'dot' || t === 'power-pellet' || t === 'ghost-pellet') {
        remainingCollectibles++;
      }
    }
  }

  // Account for the tile Kiro just collected (not yet removed from the grid).
  if (dotCollected || pelletCollected || ghostPelletCollected) {
    remainingCollectibles--;
  }

  const allDotsCleared = remainingCollectibles <= 0;

  return {
    scoreEvents,
    dotCollected,
    pelletCollected,
    ghostPelletCollected,
    enemyEaten,
    kiroHit,
    allDotsCleared,
  };
}
