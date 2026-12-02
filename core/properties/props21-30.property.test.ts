/**
 * Property tests 21-30 for Feature: kiroman-game (see .kiro/specs/kiroman-game/design.md).
 * Clock is pinned (Date.now) so GameCore mazes are deterministic. All tests run >= 100 times.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fc from 'fast-check';
import { GameCore } from '../GameCore.js';
import { generateMaze } from '../MazeGenerator.js';
import type { MazeLayout } from '../MazeGenerator.js';
import { checkCollisions } from '../systems/CollisionSystem.js';
import { activateFrightened, getPowerDuration } from '../systems/FrightenedSystem.js';
import { activateGhostMode, createKiro } from '../entities/Kiro.js';
import { createAllEnemies } from '../entities/PacManEnemy.js';
import {
  GHOST_PELLET_COUNT,
  GHOST_PELLET_MIN_SPACING,
  MAZE_SIZE_PRESETS,
} from '../config.js';
import type { TileState } from '../types.js';

const NUM_RUNS = 100;
const seedArb = fc.integer({ min: 0, max: 0xffffffff });
const complexityArb = fc.double({ min: 0, max: 1, noNaN: true });
const levelArb = fc.integer({ min: 1, max: 20 });
const presetArb = fc.constantFrom<'small' | 'medium' | 'large'>('small', 'medium', 'large');
const THEME_IDS = ['halloween', 'thanksgiving', 'christmas'];

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const mazeCache = new Map<string, MazeLayout>();
function maze(seed: number, complexity: number, preset: 'small' | 'medium' | 'large', pelletCount = 4): MazeLayout {
  const key = `${seed}|${complexity}|${preset}|${pelletCount}`;
  let m = mazeCache.get(key);
  if (!m) {
    const { cols, rows } = MAZE_SIZE_PRESETS[preset];
    m = generateMaze({ seed, cols, rows, complexity, pelletCount });
    mazeCache.set(key, m);
  }
  return m;
}

const navigable = (t: TileState) =>
  t === 'dot' || t === 'power-pellet' || t === 'ghost-pellet' || t === 'empty';

function navigableTiles(tiles: TileState[][]): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  tiles.forEach((row, y) => row.forEach((t, x) => navigable(t) && out.push({ x, y })));
  return out;
}

/** A GameCore in `playing` state with all entities frozen in place (speed 0). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Internals = any;
function playingCore(seed: number, level = 1): { core: GameCore; c: Internals } {
  (Date.now as unknown as ReturnType<typeof vi.fn>).mockReturnValue(seed);
  const core = new GameCore({ mazeSize: 'small' });
  core.sendInput({ type: 'direction', direction: 'left' });
  core.tick(16); // start -> playing
  const c = core as Internals;
  c.level = level;
  c.kiro.state.speedTilesPerSecond = 0;
  c.kiro.state.queuedDirection = null;
  for (const e of c.enemies) {
    e.state.releaseTimer = 1e9;
    e.state.speedMultiplier = 0;
  }
  return { core, c };
}

function placeKiro(c: Internals, p: { x: number; y: number }): void {
  c.kiro.state.tileX = p.x;
  c.kiro.state.tileY = p.y;
  c.kiro.state.pixelOffsetX = 0;
  c.kiro.state.pixelOffsetY = 0;
}

const pick = <T>(arr: T[], i: number): T => arr[i % arr.length];

// ---------------------------------------------------------------------------
// Property 21
// ---------------------------------------------------------------------------

describe('properties 21-30', () => {
  it('Feature: kiroman-game, Property 21: HUD snapshot reflects state changes within the same tick', () => {
    fc.assert(
      fc.property(
        seedArb,
        fc.constantFrom('score', 'life', 'level', 'bonus-life'),
        fc.nat(),
        fc.integer({ min: 0, max: 9 }),
        (seed, kind, idx, bonusOffset) => {
          const { core, c } = playingCore(seed);
          const tiles: TileState[][] = c.tiles;
          const prevScore = c.scoring.score;
          const prevLives = c.scoring.lives;

          if (kind === 'score') {
            const items: { x: number; y: number }[] = [];
            tiles.forEach((row, y) =>
              row.forEach((t, x) => (t === 'dot' || t === 'power-pellet' || t === 'ghost-pellet') && items.push({ x, y })),
            );
            const p = pick(items, idx);
            const pts = tiles[p.y][p.x] === 'dot' ? 10 : 50;
            placeKiro(c, p);
            const s = core.tick(16);
            expect(s.score).toBe(prevScore + pts);
            expect(s.hud.score).toBe(prevScore + pts);
          } else if (kind === 'life') {
            const p = pick(navigableTiles(tiles), idx);
            placeKiro(c, p);
            const enemy = pick(c.enemies as Internals[], idx).state;
            enemy.tileX = p.x;
            enemy.tileY = p.y;
            enemy.mode = 'chase';
            const s = core.tick(16);
            expect(s.lives).toBe(prevLives - 1);
            expect(s.hud.lives).toBe(prevLives - 1);
            expect(s.hud.score).toBe(s.score);
          } else if (kind === 'bonus-life') {
            const dots: { x: number; y: number }[] = [];
            tiles.forEach((row, y) => row.forEach((t, x) => t === 'dot' && dots.push({ x, y })));
            placeKiro(c, pick(dots, idx));
            c.scoring.state.score = 9990 + bonusOffset; // +10 crosses 10,000
            const s = core.tick(16);
            expect(s.hud.score).toBeGreaterThanOrEqual(10_000);
            expect(s.lives).toBe(prevLives + 1);
            expect(s.hud.lives).toBe(prevLives + 1);
          } else {
            // Clear everything except one dot under Kiro, then eat it.
            const dots: { x: number; y: number }[] = [];
            tiles.forEach((row, y) => row.forEach((t, x) => t === 'dot' && dots.push({ x, y })));
            const p = pick(dots, idx);
            tiles.forEach((row, y) =>
              row.forEach((t, x) => {
                if (t === 'dot' || t === 'power-pellet' || t === 'ghost-pellet') tiles[y][x] = 'empty';
              }),
            );
            tiles[p.y][p.x] = 'dot';
            placeKiro(c, p);
            const s = core.tick(16);
            expect(s.status).toBe('level-transition');
            expect(s.hud.score).toBe(prevScore + 10);
            expect(s.hud.level).toBe(s.level);
            expect(s.hud.overlayMessage).toMatch(/LEVEL \d+/);
          }
          // HUD mirrors the top-level snapshot fields in every case.
          const snap = core.tick(0);
          expect(snap.hud.score).toBe(snap.score);
          expect(snap.hud.lives).toBe(snap.lives);
          expect(snap.hud.level).toBe(snap.level);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  // -------------------------------------------------------------------------
  // Properties 22-26: maze generation
  // -------------------------------------------------------------------------

  it('Feature: kiroman-game, Property 22: Maze connectivity', () => {
    fc.assert(
      fc.property(seedArb, complexityArb, presetArb, (seed, complexity, preset) => {
        const m = maze(seed, complexity, preset);
        const rows = m.tiles.length;
        const cols = m.tiles[0].length;
        const seen = Array.from({ length: rows }, () => Array<boolean>(cols).fill(false));
        const stack = [{ ...m.kiroStart }];
        expect(navigable(m.tiles[m.kiroStart.y][m.kiroStart.x])).toBe(true);
        seen[m.kiroStart.y][m.kiroStart.x] = true;
        while (stack.length) {
          const { x, y } = stack.pop()!;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
            if (seen[ny][nx] || !navigable(m.tiles[ny][nx])) continue;
            seen[ny][nx] = true;
            stack.push({ x: nx, y: ny });
          }
        }
        for (let y = 0; y < rows; y++) {
          for (let x = 0; x < cols; x++) {
            if (navigable(m.tiles[y][x])) expect(seen[y][x], `isolated tile (${x},${y})`).toBe(true);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: kiroman-game, Property 23: Theme-geometry independence', () => {
    fc.assert(
      fc.property(
        seedArb,
        fc.constantFrom(...THEME_IDS),
        fc.constantFrom(...THEME_IDS),
        (seed, a, b) => {
          (Date.now as unknown as ReturnType<typeof vi.fn>).mockReturnValue(seed);
          const core = new GameCore({ mazeSize: 'small' });
          core.setTheme(a);
          const sa = core.tick(0);
          const tilesA = JSON.parse(JSON.stringify(sa.maze.tiles));
          expect(sa.theme).toBe(a);
          core.setTheme(b);
          const sb = core.tick(0);
          expect(sb.theme).toBe(b);
          expect(sb.maze.tiles).toEqual(tilesA);
          expect(sb.maze.seed).toBe(sa.maze.seed);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: kiroman-game, Property 24: Ghost pellet count and placement validity', () => {
    fc.assert(
      fc.property(seedArb, complexityArb, presetArb, (seed, complexity, preset) => {
        const m = maze(seed, complexity, preset);
        const rows = m.tiles.length;
        const cols = m.tiles[0].length;
        expect(m.ghostPelletPositions).toHaveLength(GHOST_PELLET_COUNT);
        let onGrid = 0;
        for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) if (m.tiles[y][x] === 'ghost-pellet') onGrid++;
        expect(onGrid).toBe(GHOST_PELLET_COUNT);

        // Reachability from kiroStart.
        const seen = new Set<string>([`${m.kiroStart.x},${m.kiroStart.y}`]);
        const stack = [{ ...m.kiroStart }];
        while (stack.length) {
          const { x, y } = stack.pop()!;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows || seen.has(`${nx},${ny}`)) continue;
            if (!navigable(m.tiles[ny][nx])) continue;
            seen.add(`${nx},${ny}`);
            stack.push({ x: nx, y: ny });
          }
        }
        const same = (p: { x: number; y: number }, q: { x: number; y: number }) => p.x === q.x && p.y === q.y;
        const hb = m.ghostHouseBounds;
        for (const p of m.ghostPelletPositions) {
          expect(m.tiles[p.y][p.x]).toBe('ghost-pellet');
          expect(seen.has(`${p.x},${p.y}`)).toBe(true);
          expect(m.powerPelletPositions.some((q) => same(p, q))).toBe(false);
          expect(same(p, m.kiroStart)).toBe(false);
          expect(m.tunnelPairs.some((pair) => pair.some((q) => same(p, q)))).toBe(false);
          expect(m.tiles[p.y][p.x]).not.toBe('ghost-house');
          const inHouse = p.x >= hb.x && p.x < hb.x + hb.width && p.y >= hb.y && p.y < hb.y + hb.height;
          expect(inHouse).toBe(false);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: kiroman-game, Property 25: Ghost pellet minimum spacing', () => {
    // Spec value GHOST_PELLET_MIN_SPACING applies to the default (large) maze.
    fc.assert(
      fc.property(seedArb, complexityArb, (seed, complexity) => {
        const m = maze(seed, complexity, 'large');
        const ps = m.ghostPelletPositions;
        for (let i = 0; i < ps.length; i++) {
          for (let j = i + 1; j < ps.length; j++) {
            const d = Math.abs(ps[i].x - ps[j].x) + Math.abs(ps[i].y - ps[j].y);
            expect(d).toBeGreaterThanOrEqual(GHOST_PELLET_MIN_SPACING);
          }
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: kiroman-game, Property 26: Ghost pellet placement is deterministic', () => {
    fc.assert(
      fc.property(seedArb, complexityArb, presetArb, (seed, complexity, preset) => {
        const { cols, rows } = MAZE_SIZE_PRESETS[preset];
        const opts = { seed, cols, rows, complexity, pelletCount: 4 };
        const a = generateMaze(opts);
        const b = generateMaze(opts);
        expect(b.ghostPelletPositions).toEqual(a.ghostPelletPositions);
        expect(b.tiles).toEqual(a.tiles);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  // -------------------------------------------------------------------------
  // Properties 27-30: ghost mode
  // -------------------------------------------------------------------------

  it('Feature: kiroman-game, Property 27: Ghost pellet collection awards points, removes the pellet, and activates ghost mode', () => {
    fc.assert(
      fc.property(seedArb, levelArb, fc.nat(), (seed, level, idx) => {
        const { core, c } = playingCore(seed, level);
        const layout: MazeLayout = c.mazeLayout;
        const p = pick(layout.ghostPelletPositions, idx);
        expect(c.tiles[p.y][p.x]).toBe('ghost-pellet');
        const before = c.scoring.score;
        placeKiro(c, p);
        const s = core.tick(16);
        expect(s.score).toBe(before + 50);
        expect(c.tiles[p.y][p.x]).toBe('empty');
        expect(s.maze.ghostPelletPositions.some((q) => q.x === p.x && q.y === p.y)).toBe(false);
        expect(s.kiro.ghostMode).toBe(true);
        expect(s.kiro.ghostModeSecondsLeft).toBeCloseTo(getPowerDuration(level), 9);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: kiroman-game, Property 28: Ghost mode duration equals frightened duration; nothing is collected in ghost mode', () => {
    // (a) duration formula and equality with frightened duration.
    fc.assert(
      fc.property(levelArb, (level) => {
        const expected = Math.max(2.0, 7.0 - 0.5 * (level - 1));
        const kiro = createKiro({ x: 1, y: 1 });
        activateGhostMode(kiro, level);
        expect(kiro.state.ghostModeTimer).toBe(expected);
        const enemies = createAllEnemies().map((e) => e.state);
        activateFrightened(enemies, level);
        expect(enemies[0].frightenedTimer).toBe(kiro.state.ghostModeTimer);
      }),
      { numRuns: NUM_RUNS },
    );

    // (b) collision pass collects nothing while ghost mode is active, any grid / position.
    const tileArb = fc.constantFrom<TileState>('wall', 'dot', 'power-pellet', 'ghost-pellet', 'empty', 'ghost-house');
    fc.assert(
      fc.property(
        fc.array(fc.array(tileArb, { minLength: 6, maxLength: 6 }), { minLength: 6, maxLength: 6 }),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 5 }),
        (tiles, x, y) => {
          const kiro = createKiro({ x, y });
          const enemies = createAllEnemies().map((e) => e.state);
          const r = checkCollisions({ kiro: kiro.state, enemies, tiles, currentComboIndex: 0, ghostModeActive: true });
          expect(r.dotCollected).toBe(false);
          expect(r.pelletCollected).toBe(false);
          expect(r.ghostPelletCollected).toBe(false);
          expect(r.scoreEvents).toEqual([]);
        },
      ),
      { numRuns: NUM_RUNS },
    );

    // (c) in a live game: ghost-pellet under Kiro during ghost mode is not collected
    // and the timer is not reset (it only counts down).
    fc.assert(
      fc.property(seedArb, levelArb, fc.nat(), fc.double({ min: 0, max: 0.9, noNaN: true }), (seed, level, idx, frac) => {
        const { core, c } = playingCore(seed, level);
        const p = pick((c.mazeLayout as MazeLayout).ghostPelletPositions, idx);
        placeKiro(c, p);
        const start = getPowerDuration(level) * (1 - frac * 0.5) - 0.5; // strictly below full, above dt
        const timer = Math.max(0.1, start);
        c.kiro.state.ghostModeTimer = timer;
        const before = c.scoring.score;
        const s = core.tick(16);
        expect(s.score).toBe(before);
        expect(c.tiles[p.y][p.x]).toBe('ghost-pellet');
        expect(c.kiro.state.ghostModeTimer).toBeCloseTo(Math.max(0, timer - 0.016), 9);
        expect(c.kiro.state.ghostModeTimer).toBeLessThan(timer);
        expect(s.pendingEvents).toEqual([]);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: kiroman-game, Property 29: Ghost mode makes Kiro invulnerable', () => {
    fc.assert(
      fc.property(
        seedArb,
        levelArb,
        fc.nat(),
        fc.nat(),
        fc.constantFrom<'chase' | 'scatter'>('chase', 'scatter'),
        (seed, level, tileIdx, enemyIdx, mode) => {
          const { core, c } = playingCore(seed, level);
          const p = pick(navigableTiles(c.tiles), tileIdx);
          placeKiro(c, p);
          c.kiro.state.ghostModeTimer = getPowerDuration(level);
          const enemy = pick(c.enemies as Internals[], enemyIdx).state;
          enemy.tileX = p.x;
          enemy.tileY = p.y;
          enemy.mode = mode;
          const lives = c.scoring.lives;
          const s = core.tick(16);
          expect(s.lives).toBe(lives);
          expect(s.hud.lives).toBe(lives);
          expect(s.status).not.toBe('dying');
          expect(s.status).not.toBe('game-over');
          expect(s.events.some((e) => e.type === 'death')).toBe(false);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: kiroman-game, Property 30: Ghost mode disables eating enemies', () => {
    fc.assert(
      fc.property(seedArb, levelArb, fc.nat(), fc.nat(), (seed, level, tileIdx, enemyIdx) => {
        const { core, c } = playingCore(seed, level);
        const p = pick(navigableTiles(c.tiles), tileIdx);
        placeKiro(c, p);
        c.kiro.state.ghostModeTimer = getPowerDuration(level);
        const enemy = pick(c.enemies as Internals[], enemyIdx).state;
        enemy.tileX = p.x;
        enemy.tileY = p.y;
        enemy.mode = 'frightened';
        enemy.priorMode = 'chase';
        enemy.frightenedTimer = getPowerDuration(level);
        const score = c.scoring.score;
        const s = core.tick(16);
        expect(enemy.mode).toBe('frightened');
        expect(s.score).toBe(score);
        expect(s.events.some((e) => e.type === 'eat-enemy')).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
