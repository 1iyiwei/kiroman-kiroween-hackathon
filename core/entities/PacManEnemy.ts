/**
 * PacManEnemy entity — the antagonist characters.
 *
 * Tracks position, movement state, AI mode, and frightened timer.
 * Zero platform imports.
 */

import { BASE_ENEMY_SPEED, TILE_SIZE } from '../config.js';
import type { Direction, EnemySnapshot } from '../types.js';
import type { KiroState } from './Kiro.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type EnemyId = 'blinky' | 'pinky' | 'inky' | 'clyde';

export type EnemyMode = 'chase' | 'scatter' | 'frightened' | 'eaten';

// ---------------------------------------------------------------------------
// EnemyPersonality — strategy pattern
// ---------------------------------------------------------------------------

/**
 * Each enemy's AI is encapsulated in a `EnemyPersonality` object.
 * `getTargetTile` returns the tile this enemy is currently chasing.
 * During Scatter mode the caller overrides the target with the enemy's
 * scatter corner — this method is only invoked in Chase mode.
 *
 * Requirements: 2.2
 */
export interface EnemyPersonality {
  getTargetTile(
    enemy: EnemyState,
    kiro: KiroState,
    allEnemies: EnemyState[],
  ): { x: number; y: number };
}

// ---------------------------------------------------------------------------
// EnemyState
// ---------------------------------------------------------------------------

export interface EnemyState {
  id: EnemyId;
  tileX: number;
  tileY: number;
  /** Sub-tile offset in pixels along X, range [0, TILE_SIZE). */
  pixelOffsetX: number;
  /** Sub-tile offset in pixels along Y, range [0, TILE_SIZE). */
  pixelOffsetY: number;
  currentDirection: Direction;
  mode: EnemyMode;
  /** Mode restored when frightened expires — always 'chase' or 'scatter'. */
  priorMode: 'chase' | 'scatter';
  /** Seconds remaining in Frightened Mode (0 when not frightened). */
  frightenedTimer: number;
  /** Current speed modifier (1.0 = normal, 0.5 = frightened). */
  speedMultiplier: number;
  /** Countdown in seconds before this enemy exits the Ghost House. */
  releaseTimer: number;
  /** AI strategy — may be a no-op placeholder until EnemyPersonalities.ts is wired. */
  personality: EnemyPersonality;
  /** Current animation frame index. */
  animFrame: number;
}

// ---------------------------------------------------------------------------
// Ghost House layout
// Ghost House enclosure: columns 12–15, rows 13–14 (design §3c)
// Enemies are placed inside the enclosure before release.
// ---------------------------------------------------------------------------

/** Column index of the left wall of the Ghost House interior. */
const GHOST_HOUSE_LEFT = 12;
/** Row index of the top wall of the Ghost House interior. */
const GHOST_HOUSE_TOP = 13;

/**
 * Starting tile positions for each enemy inside the Ghost House.
 * Blinky starts at the exit threshold; the others are staggered inside.
 */
const GHOST_HOUSE_STARTS: Record<EnemyId, { x: number; y: number }> = {
  blinky: { x: GHOST_HOUSE_LEFT + 1, y: GHOST_HOUSE_TOP },     // col 13, row 13 — exit threshold
  pinky:  { x: GHOST_HOUSE_LEFT + 1, y: GHOST_HOUSE_TOP + 1 }, // col 13, row 14 — center
  inky:   { x: GHOST_HOUSE_LEFT,     y: GHOST_HOUSE_TOP + 1 }, // col 12, row 14 — left slot
  clyde:  { x: GHOST_HOUSE_LEFT + 2, y: GHOST_HOUSE_TOP + 1 }, // col 14, row 14 — right slot
};

// ---------------------------------------------------------------------------
// Release timers — Level 1 defaults (seconds)
// Higher levels shorten these; the caller scales them before constructing.
// ---------------------------------------------------------------------------

const RELEASE_TIMERS_LEVEL1: Record<EnemyId, number> = {
  blinky: 0,   // releases immediately
  pinky:  3,   // short delay
  inky:   8,   // medium delay
  clyde:  15,  // longest delay
};

// ---------------------------------------------------------------------------
// Null personality — placeholder until EnemyPersonalities.ts is wired
// ---------------------------------------------------------------------------

/**
 * A no-op personality used for initialization.
 * Returns the enemy's own tile so it stays put until a real personality
 * is injected by the caller (task 4.2).
 */
export const NULL_PERSONALITY: EnemyPersonality = {
  getTargetTile(enemy: EnemyState): { x: number; y: number } {
    return { x: enemy.tileX, y: enemy.tileY };
  },
};

// ---------------------------------------------------------------------------
// PacManEnemy class
// ---------------------------------------------------------------------------

export class PacManEnemy {
  state: EnemyState;

  private readonly defaultReleaseTimer: number;

  constructor(
    id: EnemyId,
    releaseTimer: number = RELEASE_TIMERS_LEVEL1[id],
    personality: EnemyPersonality = NULL_PERSONALITY,
  ) {
    this.defaultReleaseTimer = releaseTimer;
    this.state = PacManEnemy.initialState(id, releaseTimer, personality);
  }

  // -------------------------------------------------------------------------
  // Snapshot
  // -------------------------------------------------------------------------

  /**
   * Returns a serializable snapshot of this enemy's current position,
   * animation, mode, and frightened timer for the renderer.
   *
   * Requirements: 2.1, 2.2
   */
  getEnemySnapshot(): EnemySnapshot {
    const { state } = this;
    return {
      id: state.id,
      tileX: state.tileX,
      tileY: state.tileY,
      pixelX: state.tileX * TILE_SIZE + state.pixelOffsetX,
      pixelY: state.tileY * TILE_SIZE + state.pixelOffsetY,
      direction: state.currentDirection,
      animFrame: state.animFrame,
      mode: state.mode,
      frightenedSecondsLeft: state.frightenedTimer,
    };
  }

  // -------------------------------------------------------------------------
  // Reset
  // -------------------------------------------------------------------------

  /**
   * Resets the enemy to its initial Ghost House position and default timers.
   * Preserves the personality reference.
   */
  reset(): void {
    const personality = this.state.personality;
    this.state = PacManEnemy.initialState(
      this.state.id,
      this.defaultReleaseTimer,
      personality,
    );
  }

  // -------------------------------------------------------------------------
  // Static helpers
  // -------------------------------------------------------------------------

  private static initialState(
    id: EnemyId,
    releaseTimer: number,
    personality: EnemyPersonality,
  ): EnemyState {
    const start = GHOST_HOUSE_STARTS[id];
    return {
      id,
      tileX: start.x,
      tileY: start.y,
      pixelOffsetX: 0,
      pixelOffsetY: 0,
      currentDirection: 'left',
      mode: 'scatter',
      priorMode: 'scatter',
      frightenedTimer: 0,
      speedMultiplier: 1.0,
      releaseTimer,
      personality,
      animFrame: 0,
    };
  }
}

// ---------------------------------------------------------------------------
// Factory helpers
// ---------------------------------------------------------------------------

/**
 * Creates all four enemies at Level 1 defaults, placed inside the Ghost House.
 * Each enemy uses the null personality placeholder; inject real personalities
 * after `EnemyPersonalities.ts` is implemented (task 4.2).
 *
 * Requirements: 2.1
 */
export function createAllEnemies(): PacManEnemy[] {
  const ids: EnemyId[] = ['blinky', 'pinky', 'inky', 'clyde'];
  return ids.map((id) => new PacManEnemy(id));
}

/**
 * Returns the Level 1 release timer for a given enemy ID.
 * Useful for callers that need to compute scaled timers before construction.
 */
export function defaultReleaseTimer(id: EnemyId): number {
  return RELEASE_TIMERS_LEVEL1[id];
}

/**
 * Returns the initial Ghost House tile for a given enemy ID.
 */
export function ghostHouseStart(id: EnemyId): { x: number; y: number } {
  return { ...GHOST_HOUSE_STARTS[id] };
}

/**
 * Returns the base enemy speed in tiles per second.
 * Convenience re-export so callers don't need to import config directly.
 */
export const BASE_SPEED = BASE_ENEMY_SPEED;
