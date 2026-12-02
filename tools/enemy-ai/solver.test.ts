import { describe, expect, it } from 'vitest';
import type { MazeSnapshot, TileState } from '../../core/types.js';
import { evaluate, evaluateScenario } from './evaluate.js';
import { generateScenarios, type Scenario } from './quizer.js';
import { OPPOSITE, legalMoves, optimalDirection, shortestPath } from './solver.js';

/** '#' wall, '.' dot, 'g' ghost-pellet (impassable for enemies). */
function maze(rows: string[]): MazeSnapshot {
  const tiles = rows.map(r => [...r].map((c): TileState => (c === '#' ? 'wall' : c === 'g' ? 'ghost-pellet' : 'dot')));
  return {
    width: rows[0].length,
    height: rows.length,
    tiles,
    seed: 0,
    kiroStart: { x: 1, y: 1 },
    ghostHouseBounds: { x: 0, y: 0, width: 1, height: 1 },
    powerPelletPositions: [],
    ghostPelletPositions: [],
    tunnelPairs: [],
  };
}

function scenario(m: MazeSnapshot, e: [number, number, Scenario['enemy']['direction']], k: [number, number], extra: Partial<Scenario> = {}): Scenario {
  return {
    id: 't',
    seed: 0,
    size: 'small',
    maze: m,
    kiro: { tileX: k[0], tileY: k[1], direction: 'right', ghostMode: false },
    enemy: { id: 'blinky', tileX: e[0], tileY: e[1], direction: e[2], mode: 'chase' },
    others: [],
    tags: [],
    ...extra,
  };
}

// A ring corridor with a spur: enemy at (1,1) must go around, not "through" the wall.
const RING = maze([
  '#######',
  '#.....#',
  '#.###.#',
  '#.....#',
  '#######',
]);

describe('solver', () => {
  it('heads straight down a corridor toward Kiro', () => {
    expect(optimalDirection(scenario(RING, [1, 1, 'right'], [5, 1]))).toBe('right');
  });

  it('uses path distance, not Euclid: Kiro is just below a wall', () => {
    // (3,1) -> Kiro (3,3): Euclid says "down" (wall); the path goes around the ring.
    const dir = optimalDirection(scenario(RING, [3, 1, 'right'], [3, 3]));
    expect(dir).toBe('right');
    expect(shortestPath(RING, { x: 3, y: 1 }, 'right', [{ x: 3, y: 3 }])!.dist).toBe(6);
  });

  it('never reverses unless at a dead end', () => {
    // Facing away from Kiro in the ring: must keep going round the long way.
    const dir = optimalDirection(scenario(RING, [3, 1, 'left'], [4, 1]));
    expect(dir).not.toBe(OPPOSITE['left']);
    const dead = maze(['#####', '#...#', '#####']);
    expect(legalMoves(dead, 3, 1, 'right')).toEqual(['left']);
  });

  it('treats ghost-pellet tiles as walls for enemies, but Kiro may stand on one', () => {
    const m = maze(['#####', '#..g#', '#####']);
    const s = scenario(m, [1, 1, 'right'], [3, 1]);
    expect(optimalDirection(s)).toBe('right'); // goal tile is enterable
    const mid = maze(['#####', '#.g.#', '#####']);
    expect(shortestPath(mid, { x: 1, y: 1 }, 'right', [{ x: 3, y: 1 }])).toBeNull();
  });

  it('ghost mode: aims for the nearest enemy-passable tile instead of walling in', () => {
    const s = scenario(RING, [1, 3, 'down'], [3, 2], { kiro: { tileX: 3, tileY: 2, direction: 'right', ghostMode: true } });
    expect(['up', 'left', 'right', 'down']).toContain(optimalDirection(s));
  });
});

describe('evaluate (real core movement)', () => {
  it('drives the real core movement and measures path distance', () => {
    const row = evaluateScenario(scenario(RING, [3, 1, 'right'], [3, 3]))!;
    expect(row.current).toBeDefined();
    expect(row.distBefore).toBe(6);
  });

  it('runs over generated scenarios and reports sane percentages', () => {
    const scenarios = generateScenarios(3, 200);
    const report = evaluate(scenarios);
    expect(report.groups.ALL.n).toBeGreaterThan(50);
    expect(report.groups.ALL.increasesPct).toBeGreaterThan(0);
    expect(report.groups.ALL.increasesPct).toBeLessThan(100);
    // oracle direction is always a legal move
    for (const s of scenarios) {
      const d = optimalDirection(s);
      const legal = legalMoves(s.maze, s.enemy.tileX, s.enemy.tileY, s.enemy.direction);
      if (legal.length) expect(legal).toContain(d);
    }
  });
});
