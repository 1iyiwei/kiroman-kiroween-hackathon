/**
 * Enemy AI: path-distance steering, reversal rule, personalities, phase flips.
 * Uses small hand-built mazes (all rows < 13, so no tile is inside the Ghost House).
 */
import { describe, it, expect } from 'vitest';
import { BASE_ENEMY_SPEED } from '../config.js';
import type { MazeLayout } from '../MazeGenerator.js';
import { createKiro } from '../entities/Kiro.js';
import type { EnemyId, EnemyState } from '../entities/PacManEnemy.js';
import {
  blinkyPersonality,
  clydePersonality,
  inkyPersonality,
  pinkyPersonality,
  createPersonalityMap,
} from '../entities/EnemyPersonalities.js';
import {
  createChaseScatterClock,
  updateChaseScatterPhase,
  updateEnemyMovement,
} from './MovementSystem.js';

/** `#` wall, `.` empty, `o` ghost-pellet. */
function maze(rows: string[], tunnelPairs: MazeLayout['tunnelPairs'] = []): MazeLayout {
  return {
    tiles: rows.map((r) =>
      [...r].map((c) => (c === '#' ? 'wall' : c === 'o' ? 'ghost-pellet' : 'empty')),
    ) as MazeLayout['tiles'],
    tunnelPairs,
    kiroStart: { x: 0, y: 0 },
    ghostHouseBounds: { x: 0, y: 0, width: 0, height: 0 },
    powerPelletPositions: [],
    ghostPelletPositions: [],
    seed: 0,
  };
}

function enemy(id: EnemyId, x: number, y: number, dir: EnemyState['currentDirection']): EnemyState {
  return {
    id,
    tileX: x,
    tileY: y,
    pixelOffsetX: 0,
    pixelOffsetY: 0,
    currentDirection: dir,
    mode: 'chase',
    priorMode: 'chase',
    frightenedTimer: 0,
    speedMultiplier: 1,
    releaseTimer: 0,
    personality: createPersonalityMap()[id],
    animFrame: 0,
  };
}

function kiroAt(x: number, y: number, dir: EnemyState['currentDirection'] = 'left') {
  const k = createKiro({ x, y }).state;
  k.currentDirection = dir;
  return k;
}

/** Seconds for an enemy (level 1, speed x1) to walk `tiles` tiles. */
const secondsFor = (tiles: number) => tiles / BASE_ENEMY_SPEED;

describe('enemy path-distance steering', () => {
  it('reverses when the no-reverse forward path is >= 4 steps longer than the way back (dead-end corridor)', () => {
    const m = maze(['.......']);
    const e = enemy('blinky', 1, 0, 'right');
    updateEnemyMovement(e, m, kiroAt(0, 0), [e], secondsFor(1.2), 1);
    expect(e.currentDirection).toBe('left');
  });

  it('keeps going when Kiro is ahead', () => {
    const m = maze(['.......']);
    const e = enemy('blinky', 1, 0, 'right');
    updateEnemyMovement(e, m, kiroAt(6, 0), [e], secondsFor(1.2), 1);
    expect(e.currentDirection).toBe('right');
  });

  it('treats the tunnel pair as a shortcut', () => {
    // Tunnel endpoints (0,1) <-> (8,1). From (1,1), left reaches Kiro at (6,1) in 3 steps; right takes 5.
    const m = maze(['.........', '.........', '.........'], [[{ x: 0, y: 1 }, { x: 8, y: 1 }]]);
    const e = enemy('blinky', 1, 0, 'down');
    updateEnemyMovement(e, m, kiroAt(6, 1), [e], secondsFor(1.2), 1);
    expect(e.currentDirection).toBe('left');
  });

  it('walks over ghost-pellet tiles', () => {
    const m = maze(['..o..']);
    const e = enemy('blinky', 0, 0, 'right');
    updateEnemyMovement(e, m, kiroAt(4, 0), [e], secondsFor(3.5), 1);
    expect(e.tileX).toBeGreaterThanOrEqual(3);
  });

  it('targets the nearest open tile when Kiro is inside a wall (Ghost Mode)', () => {
    const m = maze(['.....', '.....', '.#...', '.....', '.....']);
    const e = enemy('blinky', 4, 4, 'left');
    const kiro = kiroAt(1, 2);
    kiro.ghostModeTimer = 5;
    for (let i = 0; i < 400; i++) updateEnemyMovement(e, m, kiro, [e], 0.05, 1);
    expect(Math.abs(e.tileX - 1) + Math.abs(e.tileY - 2)).toBeLessThanOrEqual(2);
  });
});

describe('personalities', () => {
  const kiro = kiroAt(10, 10, 'right');
  const e = enemy('pinky', 0, 0, 'left');

  it('Pinky and Inky chase Kiro directly within 10 path steps, else keep their offset target', () => {
    expect(pinkyPersonality.getTargetTile(e, kiro, [e], 10)).toEqual({ x: 10, y: 10 });
    expect(pinkyPersonality.getTargetTile(e, kiro, [e], 11)).toEqual({ x: 14, y: 10 });
    expect(inkyPersonality.getTargetTile(e, kiro, [e], 3)).toEqual({ x: 10, y: 10 });
    expect(inkyPersonality.getTargetTile(e, kiro, [e], 20)).not.toEqual({ x: 10, y: 10 });
    expect(blinkyPersonality.getTargetTile(e, kiro, [e], 1)).toEqual({ x: 10, y: 10 });
  });

  it('Clyde keeps chasing when close', () => {
    const c = enemy('clyde', 9, 10, 'left');
    expect(clydePersonality.getTargetTile(c, kiro, [c], 1)).toEqual({ x: 10, y: 10 });
  });
});

describe('chase/scatter phase flip', () => {
  it('keeps heading when the enemy is near Kiro and reverses when far', () => {
    const m = maze(['.'.repeat(30)]);
    const near = enemy('blinky', 5, 0, 'right');
    const far = enemy('pinky', 28, 0, 'right');
    const clock = createChaseScatterClock();
    clock.phaseIndex = 0; // scatter phase; enemies start in chase, so they flip to scatter
    updateChaseScatterPhase(clock, [near, far], 0.1, 1, m, kiroAt(0, 0));
    expect(near.mode).toBe('scatter');
    expect(far.mode).toBe('scatter');
    expect(near.currentDirection).toBe('right');
    expect(far.currentDirection).toBe('left');
  });

  it('still reverses when maze and Kiro are not given', () => {
    const e = enemy('blinky', 5, 0, 'right');
    updateChaseScatterPhase(createChaseScatterClock(), [e], 0.1, 1);
    expect(e.currentDirection).toBe('left');
  });
});
