/**
 * Property tests 31-40 (Ghost Mode movement/reset/snapshot, canvas sizing,
 * sprite frames, wall geometry, frightened sprite precedence).
 * All maze seeds come from fast-check; Date.now is pinned for GameCore.
 */
import { describe, it, expect, afterEach, vi } from 'vitest';
import fc from 'fast-check';
import {
  generateMaze,
  createKiro,
  updateKiroMovement,
  pushOutOfWall,
  checkCollisions,
  GameCore,
  TILE_SIZE,
  setActiveGeometry,
  resetActiveGeometry,
  deriveGeometry,
  MAZE_SIZE_PRESETS,
  halloweenTheme,
} from '@core';
import type { MazeLayout, TileState, Direction } from '@core';
import { computeBackingSize } from '../../web/canvasSizing.js';
import { selectFrame, chooseFrightenedSprite } from '../../web/Renderer.js';
import { computeWallOutline } from '../../web/WallRenderer.js';

const NUM_RUNS = 100;
const DIRS: Direction[] = ['up', 'down', 'left', 'right'];
const DELTA: Record<Direction, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};

afterEach(() => {
  resetActiveGeometry();
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// Generators / helpers
// ---------------------------------------------------------------------------

const presetArb = fc.constantFrom(...Object.values(MAZE_SIZE_PRESETS));
const mazeArb: fc.Arbitrary<MazeLayout> = fc
  .record({
    seed: fc.integer({ min: 0, max: 0xffffffff }),
    size: presetArb,
    complexity: fc.double({ min: 0, max: 1, noNaN: true }),
  })
  .map(({ seed, size, complexity }) =>
    generateMaze({ seed, cols: size.cols, rows: size.rows, complexity, pelletCount: 4 }),
  );

function useGeometry(maze: MazeLayout): void {
  setActiveGeometry(
    deriveGeometry(maze.tiles[0].length, maze.tiles.length, maze.ghostHouseBounds),
  );
}

/** Kiro on (x, y) facing `dir`, advanced by just over one tile in Ghost Mode. */
function stepGhost(maze: MazeLayout, x: number, y: number, dir: Direction) {
  const kiro = createKiro({ x, y });
  kiro.state.currentDirection = dir;
  kiro.state.ghostModeTimer = 5;
  const speed = kiro.state.speedTilesPerSecond;
  // Travel 1.25 tiles; the extra quarter tile stays inside the destination tile.
  updateKiroMovement(kiro.state, maze, (1.25 * TILE_SIZE) / (speed * TILE_SIZE), true);
  return kiro.state;
}

const isTunnelEnd = (maze: MazeLayout, x: number, y: number): boolean =>
  maze.tunnelPairs.some(([a, b]) => (a.x === x && a.y === y) || (b.x === x && b.y === y));

// ---------------------------------------------------------------------------

describe('Properties 31-36: Ghost Mode', () => {
  it('Feature: kiroman-game, Property 31: Ghost mode permits wall movement', () => {
    fc.assert(
      fc.property(mazeArb, fc.nat(), fc.constantFrom(...DIRS), (maze, pick, dir) => {
        useGeometry(maze);
        const rows = maze.tiles.length;
        const cols = maze.tiles[0].length;
        const { dx, dy } = DELTA[dir];
        // Every (wall tile, direction) pair where Kiro stands next to the wall in-bounds.
        const candidates: { x: number; y: number }[] = [];
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const wx = x + dx;
            const wy = y + dy;
            if (wx < 0 || wy < 0 || wx >= cols || wy >= rows) continue;
            if (maze.tiles[wy][wx] !== 'wall' || isTunnelEnd(maze, wx, wy)) continue;
            candidates.push({ x, y });
          }
        }
        fc.pre(candidates.length > 0);
        const k = candidates[pick % candidates.length];
        const s = stepGhost(maze, k.x, k.y, dir);
        expect({ x: s.tileX, y: s.tileY }).toEqual({ x: k.x + dx, y: k.y + dy });
      }),
      { numRuns: NUM_RUNS, seed: 31 },
    );
  });

  it('Feature: kiroman-game, Property 32: Ghost mode boundary wrap', () => {
    fc.assert(
      fc.property(mazeArb, fc.nat(), fc.constantFrom(...DIRS), (maze, pick, dir) => {
        useGeometry(maze);
        const rows = maze.tiles.length;
        const cols = maze.tiles[0].length;
        // Edge tiles whose neighbour in `dir` is out of bounds.
        const edge: { x: number; y: number }[] = [];
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const onEdge =
              (dir === 'left' && x === 0) ||
              (dir === 'right' && x === cols - 1) ||
              (dir === 'up' && y === 0) ||
              (dir === 'down' && y === rows - 1);
            if (onEdge) edge.push({ x, y });
          }
        }
        const k = edge[pick % edge.length];
        const s = stepGhost(maze, k.x, k.y, dir);
        const expected =
          dir === 'left'
            ? { x: cols - 1, y: k.y }
            : dir === 'right'
              ? { x: 0, y: k.y }
              : dir === 'up'
                ? { x: k.x, y: rows - 1 }
                : { x: k.x, y: 0 };
        expect({ x: s.tileX, y: s.tileY }).toEqual(expected);
      }),
      { numRuns: NUM_RUNS, seed: 32 },
    );
  });

  it('Feature: kiroman-game, Property 33: Push-out lands on the nearest non-wall tile', () => {
    fc.assert(
      fc.property(mazeArb, fc.nat(), (maze, pick) => {
        const rows = maze.tiles.length;
        const cols = maze.tiles[0].length;
        const walls: { x: number; y: number }[] = [];
        const open: { x: number; y: number }[] = [];
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            const t = maze.tiles[y][x];
            if (t === 'wall') walls.push({ x, y });
            if (t !== 'wall' && t !== 'ghost-house') open.push({ x, y });
          }
        }
        const start = walls[pick % walls.length];
        const dist = (a: { x: number; y: number }, b: { x: number; y: number }): number => {
          const ddx = Math.abs(a.x - b.x);
          const ddy = Math.abs(a.y - b.y);
          return Math.min(ddx, cols - ddx) + Math.min(ddy, rows - ddy);
        };
        const r = pushOutOfWall(maze, start.x, start.y);
        const t = maze.tiles[r.y][r.x];
        expect(t).not.toBe('wall');
        expect(t).not.toBe('ghost-house');
        const best = Math.min(...open.map((o) => dist(start, o)));
        expect(dist(start, r)).toBe(best);
      }),
      { numRuns: NUM_RUNS, seed: 33 },
    );
  });

  it('Feature: kiroman-game, Property 34: Ghost mode is cleared on reset paths', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 0x7fffffff }),
        fc.double({ min: 0.1, max: 10, noNaN: true }),
        fc.constantFrom('death', 'level-transition', 'reset'),
        (clock, timer, path) => {
          vi.useFakeTimers();
          vi.setSystemTime(clock);
          const core = new GameCore();
          // shortcut: death/level paths call private helpers; the state machine
          // cannot reach them while Ghost Mode blocks collisions.
          const priv = core as unknown as {
            kiro: ReturnType<typeof createKiro>;
            _resetEntityPositions(): void;
            _applyNewLevel(): void;
          };
          priv.kiro.state.ghostModeTimer = timer;
          if (path === 'death') priv._resetEntityPositions();
          else if (path === 'level-transition') priv._applyNewLevel();
          else core.reset();
          expect(priv.kiro.state.ghostModeTimer).toBe(0);
          vi.useRealTimers();
        },
      ),
      { numRuns: NUM_RUNS, seed: 34 },
    );
  });

  it('Feature: kiroman-game, Property 35: Level completes only when ghost pellets are also consumed', () => {
    const tileArb = fc.constantFrom<TileState>('wall', 'empty', 'ghost-house', 'ghost-pellet');
    fc.assert(
      fc.property(
        fc.array(fc.array(tileArb, { minLength: 3, maxLength: 8 }), { minLength: 3, maxLength: 8 }).chain(
          (rows) => {
            const w = rows[0].length;
            return fc.constant(rows.map((r) => Array.from({ length: w }, (_, i) => r[i % r.length])));
          },
        ),
        (grid) => {
          // No dots or power pellets anywhere; Kiro rests on an empty tile.
          grid[0][0] = 'empty';
          const kiro = createKiro({ x: 0, y: 0 });
          const r = checkCollisions({ kiro: kiro.state, enemies: [], tiles: grid, currentComboIndex: 0 });
          const hasGhostPellet = grid.some((row) => row.includes('ghost-pellet'));
          expect(r.allDotsCleared).toBe(!hasGhostPellet);
        },
      ),
      { numRuns: NUM_RUNS, seed: 35 },
    );
  });

  it('Feature: kiroman-game, Property 36: Ghost pellet snapshot round trip', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 0x7fffffff }),
        fc.array(fc.tuple(fc.nat(), fc.nat(), fc.constantFrom<TileState>('ghost-pellet', 'empty', 'dot')), {
          maxLength: 12,
        }),
        fc.oneof(fc.constant(0), fc.double({ min: 0, max: 10, noNaN: true })),
        (clock, edits, timer) => {
          vi.useFakeTimers();
          vi.setSystemTime(clock);
          const core = new GameCore();
          const priv = core as unknown as {
            tiles: TileState[][];
            kiro: ReturnType<typeof createKiro>;
          };
          for (const [a, b, t] of edits) {
            const y = a % priv.tiles.length;
            const x = b % priv.tiles[0].length;
            if (priv.tiles[y][x] !== 'wall' && priv.tiles[y][x] !== 'ghost-house') priv.tiles[y][x] = t;
          }
          priv.kiro.state.ghostModeTimer = timer;
          const snap = core.tick(1); // 1 ms in 'start' state: builds a snapshot, no movement
          const expected: { x: number; y: number }[] = [];
          snap.maze.tiles.forEach((row, y) =>
            row.forEach((t, x) => {
              if (t === 'ghost-pellet') expected.push({ x, y });
            }),
          );
          expect(snap.maze.ghostPelletPositions).toEqual(expected);
          expect(snap.kiro.ghostMode).toBe(snap.kiro.ghostModeSecondsLeft > 0);
          expect(snap.hud.ghostModeSecondsLeft).toBe(snap.kiro.ghostModeSecondsLeft);
          vi.useRealTimers();
        },
      ),
      { numRuns: NUM_RUNS, seed: 36 },
    );
  });
});

// ---------------------------------------------------------------------------

describe('Properties 37-40: web renderer', () => {
  it('Feature: kiroman-game, Property 37: Backing store size equals CSS size times device pixel ratio', () => {
    fc.assert(
      fc.property(
        fc.double({ min: 0.01, max: 4000, noNaN: true }),
        fc.double({ min: 0.01, max: 4000, noNaN: true }),
        fc.double({ min: 0.5, max: 4, noNaN: true }),
        (w, h, dpr) => {
          const s = computeBackingSize(w, h, dpr);
          expect(s.width).toBe(Math.max(1, Math.round(w * dpr)));
          expect(s.height).toBe(Math.max(1, Math.round(h * dpr)));
        },
      ),
      { numRuns: NUM_RUNS, seed: 37 },
    );
  });

  it('Feature: kiroman-game, Property 38: Frame selection is modular and independent of frame size', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: 1, max: 512 }),
        fc.integer({ min: -100000, max: 100000 }),
        (width, height, index) => {
          const f = selectFrame(index, width, height);
          const count = Math.max(1, Math.floor(width / height));
          expect(f.size).toBe(height);
          expect(f.count).toBe(count);
          const mod = ((index % count) + count) % count;
          expect(f.sx).toBe(height * mod);
          expect(f.sx).toBeGreaterThanOrEqual(0);
          expect(f.sx).toBeLessThan(height * count);
          if (count === 1) expect(f.sx).toBe(0);
        },
      ),
      { numRuns: NUM_RUNS, seed: 38 },
    );
  });

  it('Feature: kiroman-game, Property 39: Wall geometry is independent of the theme', () => {
    fc.assert(
      fc.property(mazeArb, (maze) => {
        const a = computeWallOutline(maze.tiles);
        const b = computeWallOutline(maze.tiles.map((r) => [...r]));
        expect(b).toEqual(a);
        // Segments depend only on wall/non-wall: replacing every non-wall tile
        // type by 'empty' leaves them unchanged.
        const flat = maze.tiles.map((r) => r.map((t): TileState => (t === 'wall' ? 'wall' : 'empty')));
        expect(computeWallOutline(flat)).toEqual(a);
        // Every segment lies on the boundary of a wall tile that faces a non-wall
        // tile, and every wall tile that faces a non-wall tile has a segment.
        // (The design text says "covers exactly the wall tiles"; the outline
        // implementation draws only exposed sides, so interior wall tiles have none.)
        const rows = maze.tiles.length;
        const cols = maze.tiles[0].length;
        const isWall = (x: number, y: number) =>
          x < 0 || y < 0 || x >= cols || y >= rows || maze.tiles[y][x] === 'wall';
        let exposedSides = 0;
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            if (maze.tiles[y][x] !== 'wall') continue;
            for (const { dx, dy } of Object.values(DELTA)) if (!isWall(x + dx, y + dy)) exposedSides++;
          }
        }
        expect(a).toHaveLength(exposedSides);
      }),
      { numRuns: NUM_RUNS, seed: 39 },
    );
  });

  it('Feature: kiroman-game, Property 40: Frightened sprite precedence', () => {
    const ids = ['blinky', 'pinky', 'inky', 'clyde'] as const;
    const theme = halloweenTheme;
    const all = [
      ...theme.assets.foodItemSprites,
      theme.assets.enemySpriteSheets.frightened,
      ...Object.values(theme.assets.enemySpriteSheets.normal),
    ];
    fc.assert(
      fc.property(
        fc.constantFrom(...ids),
        fc.subarray([...new Set(all)]),
        (id, loaded) => {
          const assets = new Map(loaded.map((p) => [p, {} as HTMLImageElement]));
          const food = theme.assets.foodItemSprites[ids.indexOf(id)];
          const sheet = theme.assets.enemySpriteSheets.frightened;
          const c = chooseFrightenedSprite(theme, id, assets);
          if (loaded.includes(food)) expect(c).toEqual({ kind: 'food', path: food });
          else if (loaded.includes(sheet)) expect(c).toEqual({ kind: 'sheet', path: sheet });
          else expect(c).toEqual({ kind: 'placeholder' });
        },
      ),
      { numRuns: NUM_RUNS, seed: 40 },
    );
  });
});
