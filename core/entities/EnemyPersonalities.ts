/**
 * EnemyPersonalities.ts — AI strategies for the four PacMan Enemy archetypes.
 *
 * Each class implements the EnemyPersonality interface (strategy pattern).
 * Target-tile logic follows classic Pac-Man behaviour as specified in design §5.
 *
 * Requirements: 2.2
 * Zero platform imports.
 */

import { getActiveGeometry } from '../geometry.js';
import type { KiroState } from './Kiro.js';
import type { EnemyPersonality, EnemyState } from './PacManEnemy.js';

// ---------------------------------------------------------------------------
// Scatter corners (classic Pac-Man, design §5)
// ---------------------------------------------------------------------------

/**
 * Scatter corner for each enemy (used when not in Chase mode).
 * Derived from the active maze size; for the large preset these are
 * blinky (27, 0), pinky (0, 0), inky (27, 30), clyde (0, 30).
 */
export const SCATTER_CORNERS = {
  get blinky() { const g = getActiveGeometry(); return { x: g.cols - 1, y: 0 }; },            // top-right
  get pinky()  { return { x: 0, y: 0 }; },                                                     // top-left
  get inky()   { const g = getActiveGeometry(); return { x: g.cols - 1, y: g.rows - 1 }; },  // bottom-right
  get clyde()  { const g = getActiveGeometry(); return { x: 0, y: g.rows - 1 }; },           // bottom-left
};

// ---------------------------------------------------------------------------
// Direction offset helper
// ---------------------------------------------------------------------------

/**
 * Returns the (dx, dy) tile delta for a given direction.
 */
function directionDelta(direction: KiroState['currentDirection']): { dx: number; dy: number } {
  switch (direction) {
    case 'up':    return { dx: 0,  dy: -1 };
    case 'down':  return { dx: 0,  dy:  1 };
    case 'left':  return { dx: -1, dy:  0 };
    case 'right': return { dx: 1,  dy:  0 };
  }
}

/** Pinky and Inky drop their offset target and chase Kiro directly within this many path steps. */
export const NEAR_CHASE_STEPS = 10;

// ---------------------------------------------------------------------------
// Blinky — Direct chase
// ---------------------------------------------------------------------------

/**
 * Blinky always targets Kiro's current tile.
 * Archetype: direct pursuer (the "shadow" ghost).
 *
 * Requirements: 2.2
 */
export class BlinkyPersonality implements EnemyPersonality {
  getTargetTile(
    _enemy: EnemyState,
    kiro: KiroState,
    _allEnemies: EnemyState[],
  ): { x: number; y: number } {
    return { x: kiro.tileX, y: kiro.tileY };
  }
}

// ---------------------------------------------------------------------------
// Pinky — Ambush
// ---------------------------------------------------------------------------

/**
 * Pinky targets the tile 4 steps ahead of Kiro's current direction.
 * Archetype: ambusher (the "speedy" ghost).
 *
 * Requirements: 2.2
 */
export class PinkyPersonality implements EnemyPersonality {
  getTargetTile(
    _enemy: EnemyState,
    kiro: KiroState,
    _allEnemies: EnemyState[],
    pathDistToKiro?: number,
  ): { x: number; y: number } {
    if (pathDistToKiro !== undefined && pathDistToKiro <= NEAR_CHASE_STEPS) {
      return { x: kiro.tileX, y: kiro.tileY };
    }
    const { dx, dy } = directionDelta(kiro.currentDirection);
    return {
      x: kiro.tileX + dx * 4,
      y: kiro.tileY + dy * 4,
    };
  }
}

// ---------------------------------------------------------------------------
// Inky — Flanking
// ---------------------------------------------------------------------------

/**
 * Inky uses a two-step reflection to produce a flanking target:
 *   1. Compute the pivot = 2 tiles ahead of Kiro.
 *   2. Find Blinky's current tile.
 *   3. Target = 2 × pivot − blinky_tile  (reflect Blinky through the pivot).
 *
 * If Blinky is not present in `allEnemies`, falls back to the pivot itself.
 *
 * Archetype: flanker (the "bashful" ghost).
 *
 * Requirements: 2.2
 */
export class InkyPersonality implements EnemyPersonality {
  getTargetTile(
    _enemy: EnemyState,
    kiro: KiroState,
    allEnemies: EnemyState[],
    pathDistToKiro?: number,
  ): { x: number; y: number } {
    if (pathDistToKiro !== undefined && pathDistToKiro <= NEAR_CHASE_STEPS) {
      return { x: kiro.tileX, y: kiro.tileY };
    }
    const { dx, dy } = directionDelta(kiro.currentDirection);
    const pivotX = kiro.tileX + dx * 2;
    const pivotY = kiro.tileY + dy * 2;

    const blinky = allEnemies.find((e) => e.id === 'blinky');
    if (!blinky) {
      // Fallback: Blinky not present — target is just the pivot.
      return { x: pivotX, y: pivotY };
    }

    // Reflect Blinky's position through the pivot:
    //   target = pivot + (pivot - blinky) = 2*pivot - blinky
    return {
      x: 2 * pivotX - blinky.tileX,
      y: 2 * pivotY - blinky.tileY,
    };
  }
}

// ---------------------------------------------------------------------------
// Clyde — Chaser (scatter corner only in Scatter mode)
// ---------------------------------------------------------------------------

/**
 * Clyde chases Kiro's tile whenever he is in Chase mode. His old behaviour
 * (retreat to the bottom-left corner within 8 tiles) made him run away exactly
 * when he was close; the corner is now used only in Scatter mode, which the
 * movement system selects by enemy mode.
 *
 * Archetype: whimsical (the "pokey" ghost).
 *
 * Requirements: 2.2
 */
export class ClydePersonality implements EnemyPersonality {
  getTargetTile(
    _enemy: EnemyState,
    kiro: KiroState,
    _allEnemies: EnemyState[],
  ): { x: number; y: number } {
    return { x: kiro.tileX, y: kiro.tileY };
  }
}

// ---------------------------------------------------------------------------
// Factory functions / singleton instances
// ---------------------------------------------------------------------------

/** Singleton Blinky personality instance. Stateless; safe to share. */
export const blinkyPersonality: EnemyPersonality = new BlinkyPersonality();

/** Singleton Pinky personality instance. Stateless; safe to share. */
export const pinkyPersonality: EnemyPersonality = new PinkyPersonality();

/** Singleton Inky personality instance. Stateless; safe to share. */
export const inkyPersonality: EnemyPersonality = new InkyPersonality();

/** Singleton Clyde personality instance. Stateless; safe to share. */
export const clydePersonality: EnemyPersonality = new ClydePersonality();

/**
 * Returns a map from enemy ID to its personality instance.
 * Convenience for callers that construct all four enemies at once.
 */
export function createPersonalityMap(): Record<string, EnemyPersonality> {
  return {
    blinky: blinkyPersonality,
    pinky:  pinkyPersonality,
    inky:   inkyPersonality,
    clyde:  clydePersonality,
  };
}
