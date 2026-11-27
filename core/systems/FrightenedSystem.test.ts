/**
 * Tests for FrightenedSystem.ts
 *
 * Requirements: 4.2, 4.4, 4.6, 4.7
 */

import { describe, it, expect, beforeEach } from 'vitest';
import {
  activateFrightened,
  updateFrightened,
  getFrightenedDuration,
} from './FrightenedSystem.js';
import type { EnemyState } from '../entities/PacManEnemy.js';
import { NULL_PERSONALITY } from '../entities/PacManEnemy.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function makeEnemy(
  mode: EnemyState['mode'] = 'scatter',
  priorMode: EnemyState['priorMode'] = 'scatter',
): EnemyState {
  return {
    id: 'blinky',
    tileX: 0,
    tileY: 0,
    pixelOffsetX: 0,
    pixelOffsetY: 0,
    currentDirection: 'left',
    mode,
    priorMode,
    frightenedTimer: 0,
    speedMultiplier: 1.0,
    releaseTimer: 0,
    personality: NULL_PERSONALITY,
    animFrame: 0,
  };
}

// ---------------------------------------------------------------------------
// getFrightenedDuration
// ---------------------------------------------------------------------------

describe('getFrightenedDuration', () => {
  it('returns 7.0 at level 1', () => {
    expect(getFrightenedDuration(1)).toBe(7.0);
  });

  it('returns 6.5 at level 2', () => {
    expect(getFrightenedDuration(2)).toBe(6.5);
  });

  it('returns 2.0 at level 11 (minimum kicks in)', () => {
    expect(getFrightenedDuration(11)).toBe(2.0);
  });

  it('never goes below 2.0 for high levels', () => {
    expect(getFrightenedDuration(20)).toBe(2.0);
    expect(getFrightenedDuration(100)).toBe(2.0);
  });

  it('decreases by 0.5 per level from 1 to 11', () => {
    for (let level = 1; level <= 11; level++) {
      const expected = Math.max(2.0, 7.0 - 0.5 * (level - 1));
      expect(getFrightenedDuration(level)).toBeCloseTo(expected);
    }
  });
});

// ---------------------------------------------------------------------------
// activateFrightened
// ---------------------------------------------------------------------------

describe('activateFrightened', () => {
  it('sets non-eaten enemies to frightened mode', () => {
    const chase = makeEnemy('chase', 'chase');
    const scatter = makeEnemy('scatter', 'scatter');
    activateFrightened([chase, scatter], 1);

    expect(chase.mode).toBe('frightened');
    expect(scatter.mode).toBe('frightened');
  });

  it('sets frightenedTimer to level-appropriate duration', () => {
    const enemy = makeEnemy('chase', 'chase');
    activateFrightened([enemy], 1);
    expect(enemy.frightenedTimer).toBe(7.0);

    const enemy2 = makeEnemy('chase', 'chase');
    activateFrightened([enemy2], 2);
    expect(enemy2.frightenedTimer).toBe(6.5);
  });

  it('preserves priorMode before entering frightened', () => {
    const chase = makeEnemy('chase', 'scatter');
    activateFrightened([chase], 1);
    expect(chase.priorMode).toBe('chase');

    const scatter = makeEnemy('scatter', 'chase');
    activateFrightened([scatter], 1);
    expect(scatter.priorMode).toBe('scatter');
  });

  it('sets speed multiplier to 0.5 on entry', () => {
    const enemy = makeEnemy('scatter', 'scatter');
    activateFrightened([enemy], 1);
    expect(enemy.speedMultiplier).toBe(0.5);
  });

  it('does NOT affect eaten enemies', () => {
    const eaten = makeEnemy('eaten', 'chase');
    eaten.speedMultiplier = 1.0;
    activateFrightened([eaten], 1);

    expect(eaten.mode).toBe('eaten');
    expect(eaten.frightenedTimer).toBe(0);
    expect(eaten.speedMultiplier).toBe(1.0);
  });

  it('resets timer to full duration when already frightened (double-pellet)', () => {
    const enemy = makeEnemy('frightened', 'chase');
    enemy.frightenedTimer = 2.0; // partially elapsed
    activateFrightened([enemy], 1);

    expect(enemy.mode).toBe('frightened');
    expect(enemy.frightenedTimer).toBe(7.0);
  });

  it('does not change priorMode when already frightened', () => {
    const enemy = makeEnemy('frightened', 'chase');
    enemy.frightenedTimer = 2.0;
    activateFrightened([enemy], 1);

    // priorMode must remain 'chase', not get overwritten
    expect(enemy.priorMode).toBe('chase');
  });
});

// ---------------------------------------------------------------------------
// updateFrightened
// ---------------------------------------------------------------------------

describe('updateFrightened', () => {
  it('decrements frightenedTimer by dt', () => {
    const enemy = makeEnemy('frightened', 'chase');
    enemy.frightenedTimer = 5.0;
    updateFrightened([enemy], 0.1);
    expect(enemy.frightenedTimer).toBeCloseTo(4.9);
  });

  it('restores priorMode when timer reaches 0', () => {
    const enemy = makeEnemy('frightened', 'chase');
    enemy.frightenedTimer = 0.05;
    updateFrightened([enemy], 0.1);

    expect(enemy.mode).toBe('chase');
    expect(enemy.frightenedTimer).toBe(0);
  });

  it('restores speed multiplier to 1.0 on expiry', () => {
    const enemy = makeEnemy('frightened', 'scatter');
    enemy.frightenedTimer = 0.05;
    enemy.speedMultiplier = 0.5;
    updateFrightened([enemy], 0.1);

    expect(enemy.speedMultiplier).toBe(1.0);
  });

  it('restores scatter priorMode correctly', () => {
    const enemy = makeEnemy('frightened', 'scatter');
    enemy.frightenedTimer = 0.05;
    updateFrightened([enemy], 0.1);

    expect(enemy.mode).toBe('scatter');
  });

  it('ignores non-frightened enemies', () => {
    const chase = makeEnemy('chase', 'chase');
    chase.frightenedTimer = 0;
    updateFrightened([chase], 0.1);

    expect(chase.mode).toBe('chase');
    expect(chase.frightenedTimer).toBe(0);
  });

  it('ignores eaten enemies', () => {
    const eaten = makeEnemy('eaten', 'chase');
    eaten.frightenedTimer = 0;
    updateFrightened([eaten], 0.1);

    expect(eaten.mode).toBe('eaten');
  });

  it('handles full timer tick-down to exactly 0', () => {
    const enemy = makeEnemy('frightened', 'chase');
    enemy.frightenedTimer = 7.0;
    // Tick once with the full duration to guarantee exact expiry
    updateFrightened([enemy], 7.0);

    expect(enemy.mode).toBe('chase');
    expect(enemy.frightenedTimer).toBe(0);
    expect(enemy.speedMultiplier).toBe(1.0);
  });
});
