/**
 * Kiro entity — the player-controlled protagonist.
 *
 * Tracks position, movement state, animation, and lives.
 * Zero platform imports.
 */

import {
  BASE_KIRO_SPEED,
  INITIAL_LIVES,
  TILE_SIZE,
} from '../config.js';
import type { Direction, KiroSnapshot } from '../types.js';
import { getPowerDuration } from '../systems/FrightenedSystem.js';

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface KiroState {
  tileX: number;
  tileY: number;
  /** Sub-tile offset in pixels along X, range [0, TILE_SIZE). */
  pixelOffsetX: number;
  /** Sub-tile offset in pixels along Y, range [0, TILE_SIZE). */
  pixelOffsetY: number;
  currentDirection: Direction;
  queuedDirection: Direction | null;
  /** Current movement speed in tiles per second. */
  speedTilesPerSecond: number;
  /** Accumulator for animation frame timing, in seconds. */
  animTimer: number;
  /** Current animation frame index. */
  animFrame: number;
  /** Remaining Ghost Mode time in seconds. 0 means inactive. */
  ghostModeTimer: number;
}

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

/** Number of distinct animation frames in Kiro's movement cycle. */
const KIRO_ANIM_FRAMES = 4;

/** Minimum animation rate: 12 FPS → each frame lasts ≤ 1/12 s ≈ 83 ms. */
const ANIM_FRAME_DURATION = 1 / 12; // seconds

// ---------------------------------------------------------------------------
// Kiro class
// ---------------------------------------------------------------------------

export class Kiro {
  state: KiroState;
  lives: number;

  private readonly defaultStart: { x: number; y: number };

  constructor(startTile: { x: number; y: number }) {
    this.defaultStart = startTile;
    this.lives = INITIAL_LIVES;
    this.state = Kiro.initialState(startTile);
  }

  // -------------------------------------------------------------------------
  // Snapshot
  // -------------------------------------------------------------------------

  /**
   * Returns a serializable snapshot of Kiro's current position and animation.
   * pixelX / pixelY are the top-left corner of the sprite in maze-pixel space.
   */
  getEntitySnapshot(): KiroSnapshot {
    return {
      tileX: this.state.tileX,
      tileY: this.state.tileY,
      pixelX: this.state.tileX * TILE_SIZE + this.state.pixelOffsetX,
      pixelY: this.state.tileY * TILE_SIZE + this.state.pixelOffsetY,
      direction: this.state.currentDirection,
      animFrame: this.state.animFrame,
      ghostMode: this.state.ghostModeTimer > 0,
      ghostModeSecondsLeft: Math.max(0, this.state.ghostModeTimer),
    };
  }

  // -------------------------------------------------------------------------
  // Animation
  // -------------------------------------------------------------------------

  /**
   * Advances the animation timer by `dt` seconds and cycles the frame index
   * at a minimum of 12 FPS (one frame per ANIM_FRAME_DURATION seconds).
   */
  advanceAnimTimer(dt: number): void {
    this.state.animTimer += dt;
    while (this.state.animTimer >= ANIM_FRAME_DURATION) {
      this.state.animTimer -= ANIM_FRAME_DURATION;
      this.state.animFrame = (this.state.animFrame + 1) % KIRO_ANIM_FRAMES;
    }
  }

  // -------------------------------------------------------------------------
  // Reset
  // -------------------------------------------------------------------------

  /**
   * Resets Kiro's position and animation to the initial state for the given
   * start tile. Lives are NOT reset here — call site manages life transitions.
   */
  reset(startTile: { x: number; y: number } = this.defaultStart): void {
    this.state = Kiro.initialState(startTile);
  }

  // -------------------------------------------------------------------------
  // Static helpers
  // -------------------------------------------------------------------------

  private static initialState(startTile: { x: number; y: number }): KiroState {
    return {
      tileX: startTile.x,
      tileY: startTile.y,
      pixelOffsetX: 0,
      pixelOffsetY: 0,
      currentDirection: 'left',
      queuedDirection: null,
      speedTilesPerSecond: BASE_KIRO_SPEED,
      animTimer: 0,
      animFrame: 0,
      ghostModeTimer: 0,
    };
  }
}

// ---------------------------------------------------------------------------
// Ghost Mode helpers
// ---------------------------------------------------------------------------

/**
 * Activates Ghost Mode, or resets it to the full duration if already active.
 * Duration equals the Frightened Mode duration for `level`.
 *
 * Requirements: 12.5, 12.6, 12.7
 */
export function activateGhostMode(kiro: Kiro, level: number): void {
  kiro.state.ghostModeTimer = getPowerDuration(level);
}

/**
 * Advances the Ghost Mode timer by `dt` seconds, clamping at 0.
 * Returns true if Ghost Mode expired during this call.
 */
export function tickGhostMode(kiro: Kiro, dt: number): boolean {
  if (kiro.state.ghostModeTimer <= 0) return false;
  kiro.state.ghostModeTimer = Math.max(0, kiro.state.ghostModeTimer - dt);
  return kiro.state.ghostModeTimer === 0;
}

// ---------------------------------------------------------------------------
// Factory function (functional alternative to `new Kiro(...)`)
// ---------------------------------------------------------------------------

/**
 * Creates and returns a new `Kiro` instance positioned at `startTile`.
 * Convenience wrapper for callers that prefer a factory style.
 */
export function createKiro(startTile: { x: number; y: number }): Kiro {
  return new Kiro(startTile);
}
