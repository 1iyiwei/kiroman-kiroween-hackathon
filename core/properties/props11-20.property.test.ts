/**
 * Property tests 11-20 for Kiroman (design.md, "Correctness Properties").
 * Every property runs >= 100 randomized iterations. Clocks are pinned
 * (Date.now mocked) so GameCore mazes are deterministic per run.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fc from 'fast-check';

import { GameCore, computeLevelConfig } from '../GameCore.js';
import {
  activateFrightened,
  updateFrightened,
  getPowerDuration,
} from '../systems/FrightenedSystem.js';
import { checkCollisions } from '../systems/CollisionSystem.js';
import { ScoringSystem } from '../systems/ScoringSystem.js';
import { createAllEnemies, type EnemyId, type EnemyState } from '../entities/PacManEnemy.js';
import { createKiro } from '../entities/Kiro.js';
import { ThemeRegistry } from '../themes/ThemeRegistry.js';
import { registerHalloweenTheme } from '../themes/halloween.js';
import { registerThanksgivingTheme } from '../themes/thanksgiving.js';
import { registerChristmasTheme } from '../themes/christmas.js';
import {
  enemySpeedMultiplier,
  kiroSpeedMultiplier,
  COMBO_POINTS,
} from '../config.js';
import type { TileState } from '../types.js';
import { directionFromDelta } from '../../web/InputAdapter.js';

const NUM_RUNS = 100;
const IDS: EnemyId[] = ['blinky', 'pinky', 'inky', 'clyde'];

const levelArb = (max: number) => fc.integer({ min: 1, max });
const priorArb = fc.constantFrom<'chase' | 'scatter'>('chase', 'scatter');

function freshEnemies(): EnemyState[] {
  return createAllEnemies().map((e) => e.state);
}

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
});
afterEach(() => {
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------
describe('Feature: kiroman-game, Property 11: Frightened enemy speed is 50% of normal', () => {
  it('Feature: kiroman-game, Property 11: Frightened enemy speed is 50% of normal', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...IDS),
        levelArb(20),
        priorArb,
        fc.double({ min: 0.5, max: 1.5, noNaN: true }),
        (id, level, mode, prevMult) => {
          const enemy = freshEnemies().find((e) => e.id === id)!;
          enemy.mode = mode;
          enemy.priorMode = mode;
          enemy.speedMultiplier = prevMult;
          activateFrightened([enemy], level);
          expect(enemy.mode).toBe('frightened');
          expect(enemy.speedMultiplier).toBe(0.5);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

// ---------------------------------------------------------------------------
describe('Feature: kiroman-game, Property 12: Eat-enemy bonus points follow the doubling sequence', () => {
  it('Feature: kiroman-game, Property 12: Eat-enemy bonus points follow the doubling sequence', () => {
    const tiles: TileState[][] = Array.from({ length: 5 }, () => Array<TileState>(5).fill('empty'));
    fc.assert(
      fc.property(
        fc.shuffledSubarray(IDS, { minLength: 4, maxLength: 4 }),
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 0, max: 4 }),
        fc.integer({ min: 1, max: 3 }),
        (order, x, y, activations) => {
          const scoring = new ScoringSystem();
          for (let a = 0; a < activations; a++) {
            scoring.resetCombo(); // new Power Pellet activation
            const enemies = freshEnemies();
            enemies.forEach((e) => {
              e.mode = 'frightened';
              e.tileX = -1; // off-grid, no overlap
              e.tileY = -1;
            });
            const kiro = createKiro({ x, y });
            for (let n = 1; n <= 4; n++) {
              const target = enemies.find((e) => e.id === order[n - 1])!;
              target.tileX = x;
              target.tileY = y;
              const res = checkCollisions({
                kiro: kiro.state,
                enemies,
                tiles,
                currentComboIndex: scoring.comboIndex,
              });
              expect(res.enemyEaten).toBe(target.id);
              const ev = res.scoreEvents.find((e) => e.type === 'eat-enemy');
              expect(ev && ev.type === 'eat-enemy' ? ev.points : null).toBe(200 * 2 ** (n - 1));
              const before = scoring.score;
              scoring.applyScoreEvents(res.scoreEvents);
              expect(scoring.score - before).toBe(200 * 2 ** (n - 1));
              target.mode = 'eaten';
              target.tileX = -1;
              target.tileY = -1;
            }
          }
          expect([...COMBO_POINTS]).toEqual([200, 400, 800, 1600]);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

// ---------------------------------------------------------------------------
describe('Feature: kiroman-game, Property 13: Prior mode is restored after Frightened Mode expires', () => {
  it('Feature: kiroman-game, Property 13: Prior mode is restored after Frightened Mode expires', () => {
    fc.assert(
      fc.property(
        fc.array(priorArb, { minLength: 4, maxLength: 4 }),
        levelArb(20),
        fc.array(fc.double({ min: 0.01, max: 1.0, noNaN: true }), { minLength: 1, maxLength: 400 }),
        (modes, level, dts) => {
          const enemies = freshEnemies();
          enemies.forEach((e, i) => {
            e.mode = modes[i];
            e.priorMode = modes[(i + 1) % 4]; // stale priorMode must be overwritten
          });
          activateFrightened(enemies, level);
          const duration = getPowerDuration(level);
          let elapsed = 0;
          for (const dt of dts) {
            updateFrightened(enemies, dt);
            elapsed += dt;
            if (elapsed < duration - 1e-6) {
              enemies.forEach((e) => expect(e.mode).toBe('frightened'));
            }
          }
          // Drive to guaranteed expiry.
          updateFrightened(enemies, duration + 1);
          enemies.forEach((e, i) => {
            expect(e.mode).toBe(modes[i]);
            expect(e.frightenedTimer).toBe(0);
            expect(e.speedMultiplier).toBe(1.0);
          });
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

// ---------------------------------------------------------------------------
describe('Feature: kiroman-game, Property 14: Second Power Pellet resets frightened timer to full duration', () => {
  it('Feature: kiroman-game, Property 14: Second Power Pellet resets frightened timer to full duration', () => {
    fc.assert(
      fc.property(
        levelArb(20),
        fc.double({ min: 0, max: 1, noNaN: true }),
        fc.array(priorArb, { minLength: 4, maxLength: 4 }),
        (level, frac, modes) => {
          const enemies = freshEnemies();
          enemies.forEach((e, i) => {
            e.mode = modes[i];
          });
          const duration = Math.max(2.0, 7.0 - 0.5 * (level - 1));
          activateFrightened(enemies, level);
          const T = Math.min(frac, 0.999) * duration; // strictly inside the window
          updateFrightened(enemies, T);
          enemies.forEach((e) => expect(e.mode).toBe('frightened'));
          activateFrightened(enemies, level);
          enemies.forEach((e, i) => {
            expect(e.frightenedTimer).toBe(duration);
            expect(e.mode).toBe('frightened');
            expect(e.priorMode).toBe(modes[i]);
          });
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

// ---------------------------------------------------------------------------
describe('Feature: kiroman-game, Property 15: Every registered theme has all required asset slots populated', () => {
  const registry = new ThemeRegistry();
  registerHalloweenTheme(registry);
  registerThanksgivingTheme(registry);
  registerChristmasTheme(registry);

  const leaves = (v: unknown, path: string, out: Array<[string, unknown]>): void => {
    if (Array.isArray(v)) v.forEach((x, i) => leaves(x, `${path}[${i}]`, out));
    else if (v !== null && typeof v === 'object')
      Object.entries(v).forEach(([k, x]) => leaves(x, `${path}.${k}`, out));
    else out.push([path, v]);
  };

  it('Feature: kiroman-game, Property 15: Every registered theme has all required asset slots populated', () => {
    expect(registry.list().length).toBeGreaterThanOrEqual(3);
    fc.assert(
      fc.property(fc.constantFrom(...registry.list()), (id) => {
        registry.setActive(id);
        const theme = registry.getActive();
        expect(theme.id).toBe(id);
        const a = theme.assets;
        expect(Object.keys(a).sort()).toEqual(
          [
            'kiroSpriteSheet', 'enemySpriteSheets', 'mazeTileSet', 'dotSprite',
            'powerPelletSprite', 'ghostPelletSprite', 'foodItemSprites',
            'backgroundColor', 'wallColor',
          ].sort(),
        );
        expect(Object.keys(a.enemySpriteSheets.normal).sort()).toEqual([...IDS].sort());
        expect(a.foodItemSprites).toHaveLength(4);
        const out: Array<[string, unknown]> = [];
        leaves(a, 'assets', out);
        for (const [path, v] of out) {
          expect(v, path).not.toBeNull();
          expect(v, path).not.toBeUndefined();
          expect(typeof v, path).toBe('string');
          expect((v as string).trim().length, path).toBeGreaterThan(0);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

// ---------------------------------------------------------------------------
/** Reaches into GameCore private state; test-only. */
type CoreInternals = {
  scoring: { state: { score: number; lives: number } };
  enemies: Array<{ state: EnemyState }>;
  kiro: { state: { tileX: number; tileY: number; pixelOffsetX: number; pixelOffsetY: number } };
  tiles: TileState[][];
};
const internals = (c: GameCore) => c as unknown as CoreInternals;

function startedCore(): GameCore {
  const core = new GameCore();
  core.sendInput({ type: 'direction', direction: 'left' });
  core.tick(16);
  expect(core.tick(1).status).toBe('playing');
  return core;
}

describe('Feature: kiroman-game, Property 16: Game Over is reached after all lives are exhausted', () => {
  it('Feature: kiroman-game, Property 16: Game Over is reached after all lives are exhausted', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5 }), fc.constantFrom<'chase' | 'scatter'>('chase', 'scatter'), (n, mode) => {
        const core = startedCore();
        const i = internals(core);
        i.scoring.state.lives = n;
        let snap = core.tick(1);
        for (let hit = 1; hit <= n; hit++) {
          expect(snap.status).toBe('playing');
          const e = i.enemies[0].state;
          e.mode = mode;
          e.priorMode = mode;
          e.tileX = i.kiro.state.tileX;
          e.tileY = i.kiro.state.tileY;
          e.pixelOffsetX = i.kiro.state.pixelOffsetX;
          e.pixelOffsetY = i.kiro.state.pixelOffsetY;
          snap = core.tick(1);
          expect(snap.lives).toBe(n - hit);
          if (hit < n) {
            expect(snap.status).toBe('dying');
            snap = core.tick(2100); // dying timer expires, entities reset
            expect(snap.status).toBe('playing');
          }
        }
        expect(snap.status).toBe('game-over');
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

// ---------------------------------------------------------------------------
describe('Feature: kiroman-game, Property 17: Enemy speed coefficient follows the level formula', () => {
  it('Feature: kiroman-game, Property 17: Enemy speed coefficient follows the level formula', () => {
    fc.assert(
      fc.property(levelArb(30), (L) => {
        const expected = Math.min(1.5, 1.0 + 0.05 * (L - 1));
        expect(enemySpeedMultiplier(L)).toBeCloseTo(expected, 10);
        expect(computeLevelConfig(L).enemySpeedMult).toBeCloseTo(expected, 10);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

describe('Feature: kiroman-game, Property 18: Kiro speed coefficient follows the level formula', () => {
  it('Feature: kiroman-game, Property 18: Kiro speed coefficient follows the level formula', () => {
    fc.assert(
      fc.property(levelArb(30), (L) => {
        const expected = Math.min(1.2, 1.0 + 0.02 * (L - 1));
        expect(kiroSpeedMultiplier(L)).toBeCloseTo(expected, 10);
        expect(computeLevelConfig(L).kiroSpeedMult).toBeCloseTo(expected, 10);
      }),
      { numRuns: NUM_RUNS },
    );
  });
});

// ---------------------------------------------------------------------------
describe('Feature: kiroman-game, Property 19: Score and lives are preserved across level transitions', () => {
  it('Feature: kiroman-game, Property 19: Score and lives are preserved across level transitions', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 9_000 }).map((n) => n * 10),
        fc.integer({ min: 1, max: 9 }),
        (score, lives) => {
          const core = startedCore();
          const i = internals(core);
          i.scoring.state.score = score;
          i.scoring.state.lives = lives;
          // Clear every dot/pellet: the next playing tick detects all-cleared.
          i.tiles.forEach((row) => row.forEach((_, x, r) => {
            if (r[x] === 'dot' || r[x] === 'power-pellet' || r[x] === 'ghost-pellet') r[x] = 'empty';
          }));
          const clearing = core.tick(1);
          expect(clearing.status).toBe('level-transition');
          expect(clearing.score).toBe(score);
          expect(clearing.lives).toBe(lives);
          const after = core.tick(2100);
          expect(after.status).toBe('playing');
          expect(after.level).toBe(2);
          expect(after.score).toBe(score);
          expect(after.lives).toBe(lives);
          expect(after.hud.score).toBe(score);
          expect(after.hud.lives).toBe(lives);
        },
      ),
      { numRuns: NUM_RUNS },
    );
  });
});

// ---------------------------------------------------------------------------
describe('Feature: kiroman-game, Property 20: Touch swipe direction mapping is consistent with swipe geometry', () => {
  const comp = fc.integer({ min: -400, max: 400 });
  it('Feature: kiroman-game, Property 20: Touch swipe direction mapping is consistent with swipe geometry', () => {
    fc.assert(
      fc.property(comp, comp, (dx, dy) => {
        const dir = directionFromDelta(dx, dy);
        if (Math.hypot(dx, dy) < 20) {
          expect(dir).toBeNull();
        } else if (Math.abs(dx) >= Math.abs(dy)) {
          expect(dir).toBe(dx > 0 ? 'right' : 'left');
        } else {
          expect(dir).toBe(dy > 0 ? 'down' : 'up');
        }
      }),
      { numRuns: 500 },
    );
  });
});
