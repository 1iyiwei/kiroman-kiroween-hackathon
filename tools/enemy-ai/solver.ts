/**
 * Solver: path-distance oracle for the enemy AI.
 *
 * `optimalDirection(scenario)` answers "which way should this enemy step at
 * this tile?" using BFS over the real maze, with the same movement rules the
 * game uses:
 *   - an enemy that arrived moving `direction` may not reverse, unless every
 *     other direction is blocked (dead end),
 *   - passability is the game's `isPassableForEnemy` (copied: it is not
 *     exported from core/systems/MovementSystem.ts),
 *   - stepping onto a tunnel endpoint lands on the paired endpoint.
 *
 * Zero edits to core/.
 */
import type { Direction, MazeSnapshot } from '../../core/types.js';
import type { Scenario } from './quizer.js';

export type Pt = { x: number; y: number };

export const DIRS: Direction[] = ['up', 'down', 'left', 'right'];
export const DELTA: Record<Direction, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};
export const OPPOSITE: Record<Direction, Direction> = { up: 'down', down: 'up', left: 'right', right: 'left' };

const key = (m: MazeSnapshot, x: number, y: number) => y * m.width + x;

/** Copy of core's isPassableForEnemy (ghost-pellet is passable since the enemy-AI fix). */
export function passableForEnemy(m: MazeSnapshot, x: number, y: number): boolean {
  const t = m.tiles[y]?.[x];
  return t === 'empty' || t === 'dot' || t === 'power-pellet' || t === 'ghost-pellet' || t === 'ghost-house';
}

/** Tiles Kiro can stand on (core isPassable without ghost mode). */
export function walkableForKiro(m: MazeSnapshot, x: number, y: number): boolean {
  const t = m.tiles[y]?.[x];
  return t === 'empty' || t === 'dot' || t === 'power-pellet' || t === 'ghost-pellet';
}

function tunnelPartner(m: MazeSnapshot, x: number, y: number): Pt | null {
  for (const [a, b] of m.tunnelPairs) {
    if (a.x === x && a.y === y) return { x: b.x, y: b.y };
    if (b.x === x && b.y === y) return { x: a.x, y: a.y };
  }
  return null;
}

/**
 * Tile reached by stepping `dir` from (x, y), or null if blocked. Tiles in
 * `goal` can always be entered (Kiro may stand on a tile enemies cannot).
 */
export function stepTile(m: MazeSnapshot, x: number, y: number, dir: Direction, goal?: Set<number>): Pt | null {
  const nx = x + DELTA[dir].dx;
  const ny = y + DELTA[dir].dy;
  if (nx < 0 || ny < 0 || nx >= m.width || ny >= m.height) return null;
  if (goal?.has(key(m, nx, ny))) return { x: nx, y: ny };
  const p = tunnelPartner(m, nx, ny);
  if (p) return p;
  return passableForEnemy(m, nx, ny) ? { x: nx, y: ny } : null;
}

/** Directions the game lets an enemy take: non-reverse moves, or reverse at a dead end. */
export function legalMoves(m: MazeSnapshot, x: number, y: number, arrived: Direction, goal?: Set<number>): Direction[] {
  const fwd = DIRS.filter(d => d !== OPPOSITE[arrived] && stepTile(m, x, y, d, goal));
  if (fwd.length) return fwd;
  return stepTile(m, x, y, OPPOSITE[arrived], goal) ? [OPPOSITE[arrived]] : [];
}

/**
 * Shortest no-reversal path from (start, arrived) to any goal tile.
 * Returns the first move and the path length, `dir: null` when already on a
 * goal, or null when unreachable.
 */
export function shortestPath(
  m: MazeSnapshot,
  start: Pt,
  arrived: Direction,
  goals: Pt[],
): { dir: Direction | null; dist: number } | null {
  const goal = new Set(goals.map(g => key(m, g.x, g.y)));
  if (goal.has(key(m, start.x, start.y))) return { dir: null, dist: 0 };
  const seen = new Set<number>();
  const sk = (x: number, y: number, d: Direction) => key(m, x, y) * 4 + DIRS.indexOf(d);
  type Node = { x: number; y: number; d: Direction; first: Direction; dist: number };
  const q: Node[] = [];
  seen.add(sk(start.x, start.y, arrived));
  const expand = (x: number, y: number, d: Direction, first: Direction | null, dist: number) => {
    for (const mv of legalMoves(m, x, y, d, goal)) {
      const n = stepTile(m, x, y, mv, goal)!;
      const f = first ?? mv;
      if (goal.has(key(m, n.x, n.y))) return { dir: f, dist: dist + 1 };
      const k = sk(n.x, n.y, mv);
      if (seen.has(k)) continue;
      seen.add(k);
      q.push({ x: n.x, y: n.y, d: mv, first: f, dist: dist + 1 });
    }
    return null;
  };
  const hit = expand(start.x, start.y, arrived, null, 0);
  if (hit) return hit;
  for (let i = 0; i < q.length; i++) {
    const c = q[i];
    const h = expand(c.x, c.y, c.d, c.first, c.dist);
    if (h) return h;
  }
  return null;
}

/** Unconstrained (reversal allowed) walking distance from `from` to `to`; Infinity if unreachable. */
export function walkDistance(m: MazeSnapshot, from: Pt, to: Pt): number {
  const goal = new Set([key(m, to.x, to.y)]);
  if (goal.has(key(m, from.x, from.y))) return 0;
  const dist = new Map<number, number>([[key(m, from.x, from.y), 0]]);
  const q: Pt[] = [from];
  for (let i = 0; i < q.length; i++) {
    const p = q[i];
    const d = dist.get(key(m, p.x, p.y))!;
    for (const dir of DIRS) {
      const n = stepTile(m, p.x, p.y, dir, goal);
      if (!n) continue;
      const k = key(m, n.x, n.y);
      if (dist.has(k)) continue;
      if (goal.has(k)) return d + 1;
      dist.set(k, d + 1);
      q.push(n);
    }
  }
  return Infinity;
}

/** Enemy-passable tile (not ghost house) nearest to `p` by Euclid, wrapping at the borders. */
export function nearestPassable(m: MazeSnapshot, p: Pt, wrap = false): Pt {
  let best: Pt = { x: p.x, y: p.y };
  let bestD = Infinity;
  for (let y = 0; y < m.height; y++) {
    for (let x = 0; x < m.width; x++) {
      if (!passableForEnemy(m, x, y) || m.tiles[y][x] === 'ghost-house') continue;
      let dx = Math.abs(x - p.x);
      let dy = Math.abs(y - p.y);
      if (wrap) {
        dx = Math.min(dx, m.width - dx);
        dy = Math.min(dy, m.height - dy);
      }
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = { x, y };
      }
    }
  }
  return best;
}

/** Walk up to `n` tiles from `from` along `dir`, stopping before a tile Kiro cannot enter. */
export function aheadOf(m: MazeSnapshot, from: Pt, dir: Direction, n: number): Pt {
  let { x, y } = from;
  for (let i = 0; i < n; i++) {
    const nx = x + DELTA[dir].dx;
    const ny = y + DELTA[dir].dy;
    if (!walkableForKiro(m, nx, ny)) break;
    x = nx;
    y = ny;
  }
  return { x, y };
}

export function scatterCorner(m: MazeSnapshot, id: string): Pt {
  const corner: Record<string, Pt> = {
    blinky: { x: m.width - 1, y: 0 },
    pinky: { x: 0, y: 0 },
    inky: { x: m.width - 1, y: m.height - 1 },
    clyde: { x: 0, y: m.height - 1 },
  };
  return corner[id] ?? { x: 0, y: 0 };
}

/** The tile(s) the oracle wants the enemy to head for. */
export function intendedGoal(s: Scenario): { goal: Pt; direct: boolean } {
  const m = s.maze;
  const e: Pt = { x: s.enemy.tileX, y: s.enemy.tileY };
  const k: Pt = { x: s.kiro.tileX, y: s.kiro.tileY };

  // Kiro intangible: it cannot be caught, so aim for the nearest tile an enemy can
  // actually occupy next to where Kiro is (wrapping, as Kiro's push-out does).
  if (s.kiro.ghostMode) return { goal: nearestPassable(m, k, true), direct: true };

  if (s.enemy.mode === 'scatter') return { goal: nearestPassable(m, scatterCorner(m, s.enemy.id)), direct: false };

  const direct = { goal: k, direct: true };
  const near = (walkDistance(m, e, k) || 0) <= 10;
  switch (s.enemy.id) {
    case 'blinky':
    case 'clyde': // classic Clyde retreats inside 8 tiles; the oracle keeps pressure on.
      return direct;
    case 'pinky': {
      if (near) return direct;
      return { goal: aheadOf(m, k, s.kiro.direction, 4), direct: false };
    }
    case 'inky': {
      if (near) return direct;
      const pivot = aheadOf(m, k, s.kiro.direction, 2);
      const b = s.others.find(o => o.id === 'blinky');
      if (!b) return { goal: pivot, direct: false };
      const t = { x: 2 * pivot.x - b.tileX, y: 2 * pivot.y - b.tileY };
      const clamped = { x: Math.max(0, Math.min(m.width - 1, t.x)), y: Math.max(0, Math.min(m.height - 1, t.y)) };
      return { goal: nearestPassable(m, clamped), direct: false };
    }
  }
  return direct;
}

/** Any legal move, preferring to keep going straight (used when already on the goal: "wait"). */
function holdDirection(s: Scenario): Direction {
  const { tileX: x, tileY: y, direction } = s.enemy;
  const moves = legalMoves(s.maze, x, y, direction);
  return moves.includes(direction) ? direction : (moves[0] ?? direction);
}

/** Best step for `s.enemy` under its personality's intent (see intendedGoal). */
export function optimalDirection(s: Scenario): Direction {
  const { goal } = intendedGoal(s);
  const r = shortestPath(s.maze, { x: s.enemy.tileX, y: s.enemy.tileY }, s.enemy.direction, [goal]);
  if (!r) return holdDirection(s);
  return r.dir ?? holdDirection(s);
}

/** Pure shortest-path step toward Kiro's tile, ignoring personality and ghost mode. */
export function directChaseDirection(s: Scenario): { dir: Direction | null; dist: number } | null {
  return shortestPath(s.maze, { x: s.enemy.tileX, y: s.enemy.tileY }, s.enemy.direction, [
    { x: s.kiro.tileX, y: s.kiro.tileY },
  ]);
}
