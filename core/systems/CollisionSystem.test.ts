/**
 * Ghost mode collision rules: while Ghost Mode is active Kiro is intangible.
 * Nothing is collected and enemies neither kill nor get eaten.
 */
import { describe, it, expect } from 'vitest';
import { checkCollisions } from './CollisionSystem.js';
import { createKiro } from '../entities/Kiro.js';
import { NULL_PERSONALITY } from '../entities/PacManEnemy.js';
import type { EnemyState } from '../entities/PacManEnemy.js';
import type { TileState } from '../types.js';

function grid(center: TileState): TileState[][] {
  // 3x3 grid with one extra dot so the level is never "cleared" by the test.
  return [
    ['wall', 'wall', 'wall'],
    ['dot', center, 'empty'],
    ['wall', 'wall', 'wall'],
  ];
}

function enemyAt(x: number, y: number, mode: EnemyState['mode']): EnemyState {
  return {
    id: 'blinky',
    tileX: x,
    tileY: y,
    pixelOffsetX: 0,
    pixelOffsetY: 0,
    currentDirection: 'left',
    mode,
    priorMode: 'scatter',
    frightenedTimer: mode === 'frightened' ? 5 : 0,
    speedMultiplier: 1,
    releaseTimer: 0,
    personality: NULL_PERSONALITY,
    animFrame: 0,
  };
}

describe('CollisionSystem in ghost mode', () => {
  const kiro = createKiro({ x: 1, y: 1 }).state;

  it.each<TileState>(['dot', 'power-pellet', 'ghost-pellet'])(
    'collects a %s normally but not in ghost mode',
    (tile) => {
      const normal = checkCollisions({ kiro, enemies: [], tiles: grid(tile), currentComboIndex: 0 });
      expect(normal.scoreEvents.length).toBe(1);

      const ghost = checkCollisions({
        kiro,
        enemies: [],
        tiles: grid(tile),
        currentComboIndex: 0,
        ghostModeActive: true,
      });
      expect(ghost.dotCollected).toBe(false);
      expect(ghost.pelletCollected).toBe(false);
      expect(ghost.ghostPelletCollected).toBe(false);
      expect(ghost.scoreEvents).toEqual([]);
      expect(ghost.allDotsCleared).toBe(false);
    },
  );

  it.each<EnemyState['mode']>(['chase', 'scatter', 'frightened'])(
    'ignores a %s enemy on the same tile',
    (mode) => {
      const r = checkCollisions({
        kiro,
        enemies: [enemyAt(1, 1, mode)],
        tiles: grid('empty'),
        currentComboIndex: 0,
        ghostModeActive: true,
      });
      expect(r.kiroHit).toBe(false);
      expect(r.enemyEaten).toBeNull();
      expect(r.scoreEvents).toEqual([]);
    },
  );
});
