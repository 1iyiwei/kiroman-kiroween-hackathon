/**
 * FrightenedSystem — manages Frightened Mode for all enemies.
 *
 * Responsibilities:
 *  - Activate frightened on power pellet collection (skips eaten enemies).
 *  - Reset frightened timer if a second pellet is collected while active.
 *  - Tick timers each frame; restore `priorMode` and speed when timer expires.
 *
 * Zero platform imports.
 *
 * Requirements: 4.2, 4.4, 4.6, 4.7
 */

import {
  BASE_FRIGHTENED_DURATION,
  FRIGHTENED_STEP,
  MIN_FRIGHTENED_DURATION,
} from '../config.js';
import type { EnemyState } from '../entities/PacManEnemy.js';

// ---------------------------------------------------------------------------
// Speed multipliers
// ---------------------------------------------------------------------------

const FRIGHTENED_SPEED_MULTIPLIER = 0.5;
const NORMAL_SPEED_MULTIPLIER = 1.0;

// ---------------------------------------------------------------------------
// Pure formula
// ---------------------------------------------------------------------------

/**
 * Returns the power duration (frightened mode and ghost mode) in seconds for the given level.
 *
 * Formula: max(MIN_FRIGHTENED_DURATION, BASE_FRIGHTENED_DURATION - FRIGHTENED_STEP × (level - 1))
 *
 * Level 1 → 7.0 s, Level 2 → 6.5 s, …, Level 11+ → 2.0 s (minimum).
 *
 * Requirements: 4.6
 */
export function getPowerDuration(level: number): number {
  return Math.max(
    MIN_FRIGHTENED_DURATION,
    BASE_FRIGHTENED_DURATION - FRIGHTENED_STEP * (level - 1),
  );
}

/** Alias of {@link getPowerDuration}, kept for existing callers. */
export function getFrightenedDuration(level: number): number {
  return getPowerDuration(level);
}

// ---------------------------------------------------------------------------
// Activation
// ---------------------------------------------------------------------------

/**
 * Called when Kiro collects a power pellet.
 *
 * - Enemies in `eaten` mode are unaffected.
 * - All other enemies enter `frightened` mode; their `priorMode` is preserved
 *   so it can be restored when the timer expires.
 * - If an enemy is already `frightened`, the timer is simply reset to the full
 *   level-appropriate duration (double-pellet reset, Requirement 4.7).
 * - Speed multiplier is set to 0.5 on frightened entry.
 *
 * Requirements: 4.2, 4.4, 4.7
 */
export function activateFrightened(enemies: EnemyState[], level: number): void {
  const duration = getPowerDuration(level);

  for (const enemy of enemies) {
    if (enemy.mode === 'eaten') {
      continue;
    }

    if (enemy.mode !== 'frightened') {
      // Preserve the current mode so it can be restored on expiry.
      enemy.priorMode = enemy.mode as 'chase' | 'scatter';
      enemy.mode = 'frightened';
      enemy.speedMultiplier = FRIGHTENED_SPEED_MULTIPLIER;
    }

    // Always reset the timer — handles both initial activation and
    // subsequent pellet collections while already frightened.
    enemy.frightenedTimer = duration;
  }
}

// ---------------------------------------------------------------------------
// Per-frame update
// ---------------------------------------------------------------------------

/**
 * Called once per game tick with the elapsed time `dt` (in seconds).
 *
 * Decrements each frightened enemy's timer. When the timer reaches 0 the
 * enemy reverts to `priorMode` and its speed multiplier returns to 1.0.
 *
 * Non-frightened enemies are ignored.
 *
 * Requirements: 4.4, 4.6
 */
export function updateFrightened(enemies: EnemyState[], dt: number): void {
  for (const enemy of enemies) {
    if (enemy.mode !== 'frightened') {
      continue;
    }

    enemy.frightenedTimer -= dt;

    if (enemy.frightenedTimer <= 0) {
      enemy.frightenedTimer = 0;
      enemy.mode = enemy.priorMode;
      enemy.speedMultiplier = NORMAL_SPEED_MULTIPLIER;
    }
  }
}
