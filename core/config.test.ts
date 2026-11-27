/**
 * Unit tests for GameConfig constants and derived helpers.
 * Requirements: 9.1, 9.2, 9.5
 */
import { describe, it, expect } from 'vitest';
import {
  TILE_SIZE,
  MAZE_COLS,
  MAZE_ROWS,
  BASE_KIRO_SPEED,
  BASE_ENEMY_SPEED,
  BASE_FRIGHTENED_DURATION,
  FRIGHTENED_STEP,
  MIN_FRIGHTENED_DURATION,
  DOT_POINTS,
  PELLET_POINTS,
  BONUS_LIFE_THRESHOLD,
  INITIAL_LIVES,
  KIRO_SPEED_INCREMENT,
  KIRO_MAX_SPEED_MULT,
  ENEMY_SPEED_INCREMENT,
  ENEMY_MAX_SPEED_MULT,
  COMBO_POINTS,
  frightenedDuration,
  kiroSpeedMultiplier,
  enemySpeedMultiplier,
  mazeComplexity,
} from './config.js';

describe('GameConfig constants', () => {
  it('has the correct tile size', () => expect(TILE_SIZE).toBe(16));
  it('has the correct maze dimensions', () => {
    expect(MAZE_COLS).toBe(28);
    expect(MAZE_ROWS).toBe(31);
  });
  it('has the correct base speeds', () => {
    expect(BASE_KIRO_SPEED).toBe(7.5);
    expect(BASE_ENEMY_SPEED).toBe(7.5);
  });
  it('has the correct frightened duration config', () => {
    expect(BASE_FRIGHTENED_DURATION).toBe(7.0);
    expect(FRIGHTENED_STEP).toBe(0.5);
    expect(MIN_FRIGHTENED_DURATION).toBe(2.0);
  });
  it('has the correct point values', () => {
    expect(DOT_POINTS).toBe(10);
    expect(PELLET_POINTS).toBe(50);
  });
  it('has the correct bonus life threshold', () => {
    expect(BONUS_LIFE_THRESHOLD).toBe(10_000);
  });
  it('has the correct initial lives', () => {
    expect(INITIAL_LIVES).toBe(3);
  });
  it('has the correct speed scaling constants', () => {
    expect(KIRO_SPEED_INCREMENT).toBe(0.02);
    expect(KIRO_MAX_SPEED_MULT).toBe(1.20);
    expect(ENEMY_SPEED_INCREMENT).toBe(0.05);
    expect(ENEMY_MAX_SPEED_MULT).toBe(1.50);
  });
  it('has the correct combo point sequence', () => {
    expect(COMBO_POINTS).toEqual([200, 400, 800, 1600]);
  });
});

describe('frightenedDuration()', () => {
  it('returns 7.0 at level 1', () => expect(frightenedDuration(1)).toBe(7.0));
  it('returns 6.5 at level 2', () => expect(frightenedDuration(2)).toBe(6.5));
  it('returns 2.0 at level 11 (minimum)', () => expect(frightenedDuration(11)).toBe(2.0));
  it('never drops below 2.0 for high levels', () => {
    expect(frightenedDuration(100)).toBe(2.0);
  });
});

describe('kiroSpeedMultiplier()', () => {
  it('returns 1.0 at level 1', () => expect(kiroSpeedMultiplier(1)).toBe(1.0));
  it('returns 1.02 at level 2', () => expect(kiroSpeedMultiplier(2)).toBeCloseTo(1.02));
  it('caps at 1.20', () => expect(kiroSpeedMultiplier(100)).toBe(1.20));
});

describe('enemySpeedMultiplier()', () => {
  it('returns 1.0 at level 1', () => expect(enemySpeedMultiplier(1)).toBe(1.0));
  it('returns 1.05 at level 2', () => expect(enemySpeedMultiplier(2)).toBeCloseTo(1.05));
  it('caps at 1.50', () => expect(enemySpeedMultiplier(100)).toBe(1.50));
});

describe('mazeComplexity()', () => {
  it('returns 0.0 at level 1', () => expect(mazeComplexity(1)).toBe(0.0));
  it('returns ~0.11 at level 2', () => expect(mazeComplexity(2)).toBeCloseTo(1 / 9));
  it('returns 1.0 at level 10', () => expect(mazeComplexity(10)).toBe(1.0));
  it('caps at 1.0 for levels beyond 10', () => expect(mazeComplexity(50)).toBe(1.0));
});
