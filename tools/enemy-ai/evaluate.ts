/**
 * Evaluate: how often does the CURRENT game move an enemy away from Kiro?
 *
 * The current direction is obtained by driving the real `updateEnemyMovement`
 * (so core's private chooseDirection / computeTargetTile run unmodified): the
 * enemy is placed 0.01px before the target tile, one tick carries it across,
 * and the direction chosen on arrival is read back.
 *
 * Run: VITEST= npx vite-node tools/enemy-ai/evaluate.ts [seed] [count]
 */
import { TILE_SIZE, BASE_ENEMY_SPEED } from '../../core/config.js';
import { deriveGeometry, getActiveGeometry, setActiveGeometry } from '../../core/geometry.js';
import { createPersonalityMap } from '../../core/entities/EnemyPersonalities.js';
import type { EnemyPersonality, EnemyState } from '../../core/entities/PacManEnemy.js';
import type { KiroState } from '../../core/entities/Kiro.js';
import type { MazeLayout } from '../../core/MazeGenerator.js';
import { updateEnemyMovement } from '../../core/systems/MovementSystem.js';
import type { Direction } from '../../core/types.js';
import { generateScenarios, type Scenario } from './quizer.js';
import {
  DELTA,
  OPPOSITE,
  directChaseDirection,
  optimalDirection,
  passableForEnemy,
  scatterCorner,
  stepTile,
  walkDistance,
} from './solver.js';

export type Cause =
  | 'kiro-on-unenterable-tile'
  | 'forced-by-no-reverse'
  | 'clyde-retreat'
  | 'target-on-wall-or-offgrid'
  | 'target-displaced-by-personality'
  | 'euclidean-greedy';

export interface Row {
  id: string;
  tags: string[];
  enemyId: string;
  mode: 'chase' | 'scatter';
  ghostMode: boolean;
  current: Direction | null; // null when not measurable (tunnel tile etc.)
  optimal: Direction;
  distBefore: number;
  distAfter: number; // walk distance to Kiro after the current move
  increases: boolean;
  optimalIncreases: boolean; // does the shortest-path-to-Kiro move also increase distance?
  cause?: Cause;
  matchesOptimal: boolean;
  /** Extra steps the no-reverse rule costs vs. an unconstrained shortest walk. */
  detour: number;
}

/** Run core's real movement code for one tile arrival and return the chosen direction. */
export function currentDirection(
  s: Scenario,
  personalityOverride?: (id: string) => EnemyPersonality,
): { dir: Direction; target: { x: number; y: number } } | null {
  const prev = getActiveGeometry();
  const m = s.maze;
  setActiveGeometry(deriveGeometry(m.width, m.height, m.ghostHouseBounds));
  try {
    const { tileX: x, tileY: y, direction: d, id } = s.enemy;
    if (!passableForEnemy(m, x, y)) return null;
    if (m.tunnelPairs.some(([a, b]) => (a.x === x && a.y === y) || (b.x === x && b.y === y))) return null;

    const map = createPersonalityMap();
    const personality = (pid: string) => personalityOverride?.(pid) ?? map[pid];
    const mk = (eid: string, tx: number, ty: number, mode: 'chase' | 'scatter'): EnemyState => ({
      id: eid as EnemyState['id'],
      tileX: tx,
      tileY: ty,
      pixelOffsetX: 0,
      pixelOffsetY: 0,
      currentDirection: 'left',
      mode,
      priorMode: mode,
      frightenedTimer: 0,
      speedMultiplier: 1,
      releaseTimer: -1, // neither "waiting in house" (>0) nor "exiting" (===0)
      personality: personality(eid),
      animFrame: 0,
    });
    const others = s.others.map(o => mk(o.id, o.tileX, o.tileY, s.enemy.mode));
    const enemy = mk(id, x - DELTA[d].dx, y - DELTA[d].dy, s.enemy.mode);
    enemy.currentDirection = d;
    const sign = d === 'right' || d === 'down' ? 1 : -1;
    if (d === 'left' || d === 'right') enemy.pixelOffsetX = sign * (TILE_SIZE - 0.01);
    else enemy.pixelOffsetY = sign * (TILE_SIZE - 0.01);

    const kiro = {
      tileX: s.kiro.tileX,
      tileY: s.kiro.tileY,
      pixelOffsetX: 0,
      pixelOffsetY: 0,
      currentDirection: s.kiro.direction,
      queuedDirection: null,
      speedTilesPerSecond: 0,
      animTimer: 0,
      animFrame: 0,
      ghostModeTimer: s.kiro.ghostMode ? 5 : 0,
    } as KiroState;

    const dt = 0.02 / (BASE_ENEMY_SPEED * TILE_SIZE);
    const layout = m as unknown as MazeLayout;
    updateEnemyMovement(enemy, layout, kiro, [enemy, ...others], dt, 1);
    if (enemy.tileX !== x || enemy.tileY !== y) return null; // did not land where intended
    const target =
      s.enemy.mode === 'chase'
        ? enemy.personality.getTargetTile(enemy, kiro, [enemy, ...others])
        : scatterCorner(m, id);
    return { dir: enemy.currentDirection, target };
  } finally {
    setActiveGeometry(prev);
  }
}

function classify(s: Scenario, target: { x: number; y: number }, forced: boolean): Cause {
  const m = s.maze;
  const k = { x: s.kiro.tileX, y: s.kiro.tileY };
  if (!passableForEnemy(m, k.x, k.y)) return 'kiro-on-unenterable-tile';
  if (forced) return 'forced-by-no-reverse';
  if (s.enemy.id === 'clyde' && Math.hypot(s.enemy.tileX - k.x, s.enemy.tileY - k.y) <= 8) return 'clyde-retreat';
  const t = m.tiles[target.y]?.[target.x];
  if (t === undefined || t === 'wall') return 'target-on-wall-or-offgrid';
  if (target.x !== k.x || target.y !== k.y) return 'target-displaced-by-personality';
  return 'euclidean-greedy';
}

export function evaluateScenario(s: Scenario): Row | null {
  const cur = currentDirection(s);
  if (!cur) return null;
  const e = { x: s.enemy.tileX, y: s.enemy.tileY };
  const k = { x: s.kiro.tileX, y: s.kiro.tileY };
  const before = walkDistance(s.maze, e, k);
  const next = stepTile(s.maze, e.x, e.y, cur.dir, new Set([k.y * s.maze.width + k.x]));
  const after = next ? walkDistance(s.maze, next, k) : Infinity;
  const direct = directChaseDirection(s);
  let optimalIncreases = false;
  if (direct?.dir) {
    const n = stepTile(s.maze, e.x, e.y, direct.dir, new Set([k.y * s.maze.width + k.x]));
    optimalIncreases = !!n && walkDistance(s.maze, n, k) > before;
  }
  const increases = after > before;
  const row: Row = {
    id: s.id,
    tags: s.tags,
    enemyId: s.enemy.id,
    mode: s.enemy.mode,
    ghostMode: s.kiro.ghostMode,
    current: cur.dir,
    optimal: optimalDirection(s),
    distBefore: before,
    distAfter: after,
    increases,
    optimalIncreases,
    matchesOptimal: false,
    detour: direct && Number.isFinite(before) ? direct.dist - before : 0,
  };
  row.matchesOptimal = row.current === row.optimal;
  if (increases && s.enemy.mode === 'chase') row.cause = classify(s, cur.target, optimalIncreases);
  return row;
}

/** Fraction of chase-mode rows (Kiro tangible) where the game's move raises path distance. */
export function pct(rows: Row[], f: (r: Row) => boolean = r => r.increases): number {
  return rows.length ? (100 * rows.filter(f).length) / rows.length : 0;
}

export interface Report {
  total: number;
  skipped: number;
  chase: Row[];
  groups: Record<string, { n: number; increasesPct: number; avoidablePct: number }>;
  causes: Record<string, number>;
  scatter: { n: number; matchesOptimalPct: number };
  ghostMode: { n: number; increasesPct: number };
  detour: { mean: number; meanFacingAway: number; maxFacingAway: number };
  ablation: { realPct: number; allTargetKiroPct: number; oracleForcedPct: number; n: number };
}

const mean = (a: number[]) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : 0);

export function evaluate(scenarios: Scenario[]): Report {
  const all = scenarios.map(evaluateScenario);
  const rows = all.filter((r): r is Row => r !== null);
  const chase = rows.filter(r => r.mode === 'chase' && !r.ghostMode);
  const groups: Report['groups'] = {};
  const add = (name: string, rs: Row[]) => {
    if (rs.length)
      groups[name] = { n: rs.length, increasesPct: pct(rs), avoidablePct: pct(rs, r => r.increases && !r.optimalIncreases) };
  };
  add('ALL', chase);
  for (const id of ['blinky', 'pinky', 'inky', 'clyde']) add(`enemy-${id}`, chase.filter(r => r.enemyId === id));
  const tags = new Set(chase.flatMap(r => r.tags));
  for (const t of [...tags].sort()) add(`tag:${t}`, chase.filter(r => r.tags.includes(t)));

  const causes: Record<string, number> = {};
  for (const r of chase) if (r.cause) causes[r.cause] = (causes[r.cause] ?? 0) + 1;

  const scen = scenarios.filter(s => all[scenarios.indexOf(s)]);
  const kiroTarget: EnemyPersonality = { getTargetTile: (_e, kiro) => ({ x: kiro.tileX, y: kiro.tileY }) };
  const chaseScen = scen.filter(s => s.enemy.mode === 'chase' && !s.kiro.ghostMode);
  let abl = 0;
  let ablN = 0;
  for (const s of chaseScen) {
    const c = currentDirection(s, () => kiroTarget);
    if (!c) continue;
    const e = { x: s.enemy.tileX, y: s.enemy.tileY };
    const k = { x: s.kiro.tileX, y: s.kiro.tileY };
    const n = stepTile(s.maze, e.x, e.y, c.dir, new Set([k.y * s.maze.width + k.x]));
    ablN++;
    if (!n || walkDistance(s.maze, n, k) > walkDistance(s.maze, e, k)) abl++;
  }

  const sc = rows.filter(r => r.mode === 'scatter');
  const gm = rows.filter(r => r.ghostMode);
  return {
    total: scenarios.length,
    skipped: scenarios.length - rows.length,
    chase,
    groups,
    causes,
    scatter: { n: sc.length, matchesOptimalPct: pct(sc, r => r.matchesOptimal) },
    ghostMode: { n: gm.length, increasesPct: pct(gm) },
    detour: {
      mean: mean(chase.map(r => r.detour)),
      meanFacingAway: mean(chase.filter(r => r.tags.includes('facing-away')).map(r => r.detour)),
      maxFacingAway: Math.max(0, ...chase.filter(r => r.tags.includes('facing-away')).map(r => r.detour)),
    },
    ablation: {
      realPct: pct(chase),
      allTargetKiroPct: ablN ? (100 * abl) / ablN : 0,
      oracleForcedPct: pct(chase, r => r.optimalIncreases),
      n: ablN,
    },
  };
}

export function formatReport(r: Report): string {
  const f = (n: number) => n.toFixed(1).padStart(5) + '%';
  const lines = [`scenarios: ${r.total} (skipped/unmeasurable: ${r.skipped})`, '', 'group                          n   moves-away  avoidable'];
  for (const [k, g] of Object.entries(r.groups)) lines.push(`${k.padEnd(28)} ${String(g.n).padStart(4)}  ${f(g.increasesPct)}   ${f(g.avoidablePct)}`);
  lines.push('', 'causes of away-moves (chase, Kiro tangible):');
  for (const [k, n] of Object.entries(r.causes).sort((a, b) => b[1] - a[1])) lines.push(`  ${k.padEnd(34)} ${n}`);
  lines.push(
    '',
    `ablation (chase, n=${r.ablation.n}): real=${f(r.ablation.realPct)}  every-personality-targets-Kiro-tile=${f(r.ablation.allTargetKiroPct)}  shortest-path-oracle-forced=${f(r.ablation.oracleForcedPct)}`,
    `no-reverse detour (steps): mean=${r.detour.mean.toFixed(2)}, facing-away mean=${r.detour.meanFacingAway.toFixed(2)} max=${r.detour.maxFacingAway}`,
    `scatter: n=${r.scatter.n}, current move == oracle move ${f(r.scatter.matchesOptimalPct)}`,
    `kiro ghost mode: n=${r.ghostMode.n}, game's move raises distance ${f(r.ghostMode.increasesPct)} (enemies aim at the nearest reachable tile to Kiro)`,
  );
  return lines.join('\n');
}

if (process.env.ENEMY_AI_EVAL) {
  const seed = Number(process.argv[2] ?? 1);
  const count = Number(process.argv[3] ?? 1100);
  console.log(formatReport(evaluate(generateScenarios(seed, count))));
}
// OPPOSITE re-exported for tests that want to assert no-reverse behaviour.
export { OPPOSITE };
