import { describe, it, expect } from 'vitest';
import { generateScenarios } from './quizer.js';

const passable = (s: ReturnType<typeof generateScenarios>[number], x: number, y: number) => {
  const t = s.maze.tiles[y]?.[x];
  return t !== undefined && t !== 'wall' && t !== 'ghost-house';
};

describe('quizer', () => {
  const a = generateScenarios(42, 200);

  it('is deterministic by seed', () => {
    expect(JSON.stringify(generateScenarios(42, 200))).toBe(JSON.stringify(a));
    expect(JSON.stringify(generateScenarios(43, 50))).not.toBe(JSON.stringify(a.slice(0, 50)));
  });

  it('produces the requested count with unique ids', () => {
    expect(a.length).toBe(200);
    expect(new Set(a.map(s => s.id)).size).toBe(200);
  });

  it('places every entity on a passable tile', () => {
    for (const s of a) {
      expect(passable(s, s.kiro.tileX, s.kiro.tileY), s.id).toBe(true);
      expect(passable(s, s.enemy.tileX, s.enemy.tileY), s.id).toBe(true);
      for (const o of s.others) expect(passable(s, o.tileX, o.tileY), s.id).toBe(true);
    }
  });

  it('covers sizes, personalities, modes and key tags', () => {
    const tags = new Set(a.flatMap(s => s.tags));
    for (const t of ['size-small', 'size-medium', 'size-large', 'enemy-blinky', 'enemy-pinky', 'enemy-inky',
      'enemy-clyde', 'chase', 'scatter', 'straight-corridor', 'facing-away', 'junction', 'dead-end',
      'kiro-ghost-mode', 'clyde-within-8', 'clyde-beyond-8', 'dist-near', 'dist-far']) {
      expect(tags.has(t), t).toBe(true);
    }
  });
});
