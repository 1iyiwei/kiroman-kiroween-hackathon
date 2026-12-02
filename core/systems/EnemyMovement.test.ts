/**
 * Regression: enemies must keep moving through the maze. An enemy whose
 * direction pointed at a wall used to slide into it, snap back and repeat
 * forever (found when the base speed was lowered).
 */
import { describe, it, expect, vi, afterEach } from 'vitest';
import { GameCore } from '../GameCore.js';

afterEach(() => {
  vi.restoreAllMocks();
});

describe('enemy movement', () => {
  it.each([1_700_000_000_000, 1_600_000_000_000, 1_650_000_000_123])(
    'every released enemy keeps exploring the maze (seed clock %i)',
    (now) => {
      vi.spyOn(Date, 'now').mockReturnValue(now);
      const core = new GameCore({ mazeSize: 'small' });
      core.sendInput({ type: 'direction', direction: 'left' });
      const visited = new Map<string, Set<string>>();
      const stuck = new Map<string, number>();
      let last = new Map<string, string>();
      let caught = false;
      for (let t = 0; t < 120_000; t += 16) {
        const s = core.tick(16);
        if (s.status !== 'playing') {
          // The enemies now hunt a stationary Kiro down; being caught early is expected.
          caught = true;
          break;
        }
        const next = new Map<string, string>();
        const b = s.maze.ghostHouseBounds;
        for (const e of s.enemies) {
          // Waiting in the Ghost House for release is expected.
          if (e.tileX >= b.x && e.tileX < b.x + b.width && e.tileY >= b.y && e.tileY < b.y + b.height) continue;
          const key = `${e.tileX},${e.tileY}`;
          if (!visited.has(e.id)) visited.set(e.id, new Set());
          visited.get(e.id)!.add(key);
          next.set(e.id, key);
          // Count ticks spent on the same tile while not frightened/eaten.
          stuck.set(e.id, last.get(e.id) === key ? (stuck.get(e.id) ?? 0) + 1 : 0);
        }
        last = next;
        for (const [id, n] of stuck) {
          // At 1.5 tiles/s a tile takes ~0.67 s (~42 ticks); 10 s on one tile means stuck.
          expect(n, `${id} stuck on ${last.get(id)}`).toBeLessThan(625);
        }
      }
      // Anything moving for the whole run visits > 5 tiles.
      if (!caught) for (const [id, tiles] of visited) expect(tiles.size, id).toBeGreaterThan(5);
    },
  );
});
