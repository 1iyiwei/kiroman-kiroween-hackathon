/**
 * Quizer: deterministic scenario generator for the enemy-AI evaluation.
 *
 * Run `npx vite-node tools/enemy-ai/quizer.ts [seed] [count]` to rewrite
 * tools/enemy-ai/scenarios.json.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { generateMaze, getMazeSnapshot } from '../../core/MazeGenerator.js';
import { MAZE_SIZE_PRESETS } from '../../core/config.js';
import type { Direction, MazeSnapshot } from '../../core/types.js';

export type EnemyId = 'blinky' | 'pinky' | 'inky' | 'clyde';
export type Size = 'small' | 'medium' | 'large';

export interface Scenario {
  id: string;
  seed: number;
  size: Size;
  maze: MazeSnapshot;
  kiro: { tileX: number; tileY: number; direction: Direction; ghostMode: boolean };
  enemy: { id: EnemyId; tileX: number; tileY: number; direction: Direction; mode: 'chase' | 'scatter' };
  others: { id: EnemyId; tileX: number; tileY: number }[];
  tags: string[];
}

const SIZES: Size[] = ['small', 'medium', 'large'];
const ENEMIES: EnemyId[] = ['blinky', 'pinky', 'inky', 'clyde'];
const DIRS: Direction[] = ['up', 'down', 'left', 'right'];
const DELTA: Record<Direction, { dx: number; dy: number }> = {
  up: { dx: 0, dy: -1 },
  down: { dx: 0, dy: 1 },
  left: { dx: -1, dy: 0 },
  right: { dx: 1, dy: 0 },
};
const OPPOSITE: Record<Direction, Direction> = { up: 'down', down: 'up', left: 'right', right: 'left' };

/** Scenario kinds, cycled in order so every kind gets about equal coverage. */
const KINDS = [
  'corridor-chase',
  'facing-away',
  'junction',
  'dead-end',
  'wrap',
  'ghost-mode',
  'clyde-within-8',
  'clyde-beyond-8',
  'scatter',
  'near',
  'far',
] as const;
type Kind = (typeof KINDS)[number];

type Rand = () => number;
function mulberry32(seed: number): Rand {
  let s = seed >>> 0;
  return () => {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(r: Rand, a: readonly T[]): T => a[Math.floor(r() * a.length)];

type Pt = { x: number; y: number };

function passable(m: MazeSnapshot, x: number, y: number): boolean {
  const t = m.tiles[y]?.[x];
  return t !== undefined && t !== 'wall' && t !== 'ghost-house';
}
function openDirs(m: MazeSnapshot, x: number, y: number): Direction[] {
  return DIRS.filter(d => passable(m, x + DELTA[d].dx, y + DELTA[d].dy));
}
const manhattan = (a: Pt, b: Pt) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const euclid = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** BFS walking distance over passable tiles (no wrap); Infinity if unreachable. */
function bfs(m: MazeSnapshot, from: Pt): Map<number, number> {
  const w = m.width;
  const dist = new Map<number, number>([[from.y * w + from.x, 0]]);
  const q: Pt[] = [from];
  for (let i = 0; i < q.length; i++) {
    const p = q[i];
    const d = dist.get(p.y * w + p.x)!;
    for (const dir of openDirs(m, p.x, p.y)) {
      const n = { x: p.x + DELTA[dir].dx, y: p.y + DELTA[dir].dy };
      const k = n.y * w + n.x;
      if (!dist.has(k)) {
        dist.set(k, d + 1);
        q.push(n);
      }
    }
  }
  return dist;
}

interface MazeInfo {
  maze: MazeSnapshot;
  seed: number;
  size: Size;
  tiles: Pt[];
}

function buildMaze(size: Size, seed: number): MazeInfo {
  const { cols, rows } = MAZE_SIZE_PRESETS[size];
  const layout = generateMaze({ seed, cols, rows, complexity: 0.5, pelletCount: 4 });
  const maze = JSON.parse(JSON.stringify(getMazeSnapshot(layout))) as MazeSnapshot;
  const tiles: Pt[] = [];
  for (let y = 0; y < maze.height; y++)
    for (let x = 0; x < maze.width; x++) if (passable(maze, x, y)) tiles.push({ x, y });
  return { maze, seed, size, tiles };
}

/** Straight clear line between two tiles in the same row or column; returns direction a->b. */
function lineDir(m: MazeSnapshot, a: Pt, b: Pt): Direction | null {
  if (a.x !== b.x && a.y !== b.y) return null;
  const dir: Direction = a.x === b.x ? (b.y > a.y ? 'down' : 'up') : b.x > a.x ? 'right' : 'left';
  let x = a.x;
  let y = a.y;
  while (x !== b.x || y !== b.y) {
    x += DELTA[dir].dx;
    y += DELTA[dir].dy;
    if (!passable(m, x, y)) return null;
  }
  return dir;
}

/** Try to build one scenario of `kind`; null if this attempt found nothing. */
function attempt(info: MazeInfo, kind: Kind, r: Rand, idx: number): Omit<Scenario, 'id' | 'tags'> & { extra: string[] } | null {
  const { maze, tiles } = info;
  const extra: string[] = [];
  let enemyId = pick(r, ENEMIES);
  let mode: 'chase' | 'scatter' = kind === 'scatter' ? 'scatter' : 'chase';
  let ghostMode = kind === 'ghost-mode';
  let enemyPos: Pt;
  let kiroPos: Pt;
  let enemyDir: Direction;

  const randomTile = () => pick(r, tiles);

  if (kind === 'corridor-chase' || kind === 'facing-away') {
    enemyPos = randomTile();
    const dir = pick(r, DIRS);
    const len = 2 + Math.floor(r() * 9);
    kiroPos = { x: enemyPos.x + DELTA[dir].dx * len, y: enemyPos.y + DELTA[dir].dy * len };
    if (lineDir(maze, enemyPos, kiroPos) !== dir) return null;
    enemyDir = kind === 'corridor-chase' ? dir : OPPOSITE[dir];
    extra.push('straight-corridor');
  } else if (kind === 'junction') {
    const js = tiles.filter(t => openDirs(maze, t.x, t.y).length >= 3);
    if (!js.length) return null;
    enemyPos = pick(r, js);
    enemyDir = pick(r, openDirs(maze, enemyPos.x, enemyPos.y));
    kiroPos = randomTile();
  } else if (kind === 'dead-end') {
    const ds = tiles.filter(t => openDirs(maze, t.x, t.y).length === 1);
    if (!ds.length) return null;
    enemyPos = pick(r, ds);
    const open = openDirs(maze, enemyPos.x, enemyPos.y)[0];
    // Half the time the enemy faces the wall, half the time it faces the exit.
    enemyDir = r() < 0.5 ? OPPOSITE[open] : open;
    kiroPos = randomTile();
  } else if (kind === 'wrap') {
    const pair = maze.tunnelPairs[0];
    if (!pair) return null;
    const left = r() < 0.5;
    const e = left ? pair[0] : pair[1];
    const k = left ? pair[1] : pair[0];
    const off = 1 + Math.floor(r() * 3);
    enemyPos = { x: e.x + (left ? off : -off), y: e.y };
    kiroPos = { x: k.x + (left ? -off : off), y: k.y };
    if (!passable(maze, enemyPos.x, enemyPos.y) || !passable(maze, kiroPos.x, kiroPos.y)) return null;
    enemyDir = left ? 'left' : 'right';
    extra.push('wrap-edge');
  } else {
    // Generic placement; distance band set by kind.
    enemyPos = randomTile();
    kiroPos = randomTile();
    if (kind === 'clyde-within-8' || kind === 'clyde-beyond-8') {
      enemyId = 'clyde';
      const d = euclid(enemyPos, kiroPos);
      if (kind === 'clyde-within-8' ? d > 8 : d <= 8) return null;
      // Probe the boundary region half the time.
      if (idx % 2 === 0 && Math.abs(d - 8) > 2) return null;
    }
    if (kind === 'near' && manhattan(enemyPos, kiroPos) > 5) return null;
    if (kind === 'far' && manhattan(enemyPos, kiroPos) < 15) return null;
    enemyDir = pick(r, DIRS);
  }

  if (enemyPos.x === kiroPos.x && enemyPos.y === kiroPos.y) return null;
  if (!passable(maze, kiroPos.x, kiroPos.y) || !passable(maze, enemyPos.x, enemyPos.y)) return null;
  // Enemy must be able to reach Kiro (the maze is connected, tunnels aside).
  if (kind !== 'wrap' && !bfs(maze, enemyPos).has(kiroPos.y * maze.width + kiroPos.x)) return null;

  if (!ghostMode && kind !== 'ghost-mode' && r() < 0.1) ghostMode = true;

  const kiroOpen = openDirs(maze, kiroPos.x, kiroPos.y);
  const kiroDir = kiroOpen.length ? pick(r, kiroOpen) : pick(r, DIRS);

  const occupied = new Set([enemyPos.y * maze.width + enemyPos.x]);
  const others = ENEMIES.filter(id => id !== enemyId).map(id => {
    let p = randomTile();
    for (let i = 0; i < 20 && occupied.has(p.y * maze.width + p.x); i++) p = randomTile();
    occupied.add(p.y * maze.width + p.x);
    return { id, tileX: p.x, tileY: p.y };
  });

  return {
    seed: info.seed,
    size: info.size,
    maze,
    kiro: { tileX: kiroPos.x, tileY: kiroPos.y, direction: kiroDir, ghostMode },
    enemy: { id: enemyId, tileX: enemyPos.x, tileY: enemyPos.y, direction: enemyDir, mode },
    others,
    extra,
  };
}

/**
 * Generates `count` scenarios. Same (seed, count) always yields identical output.
 * Mazes come from 3 sizes x several derived maze seeds.
 */
export function generateScenarios(seed: number, count: number): Scenario[] {
  const r = mulberry32(seed);
  const mazeCache = new Map<string, MazeInfo>();
  const mazesPerSize = 4;
  const out: Scenario[] = [];
  let guard = 0;
  while (out.length < count && guard++ < count * 200) {
    const n = out.length;
    const kind = KINDS[n % KINDS.length];
    const size = SIZES[Math.floor(n / KINDS.length) % SIZES.length];
    const mazeSeed = (Math.imul(seed >>> 0, 1000003) + Math.floor(r() * mazesPerSize) * 7919 + SIZES.indexOf(size)) >>> 0;
    const key = `${size}:${mazeSeed}`;
    let info = mazeCache.get(key);
    if (!info) {
      info = buildMaze(size, mazeSeed);
      mazeCache.set(key, info);
    }
    let s: ReturnType<typeof attempt> = null;
    for (let i = 0; i < 300 && !s; i++) s = attempt(info, kind, r, n);
    if (!s) {
      // Kind impossible in this maze (e.g. no dead ends); advance by a filler kind.
      guard += 10;
      continue;
    }
    const { extra, ...rest } = s;
    const tags = [kind, `enemy-${rest.enemy.id}`, rest.enemy.mode, `size-${size}`, ...extra];
    const ep = { x: rest.enemy.tileX, y: rest.enemy.tileY };
    const kp = { x: rest.kiro.tileX, y: rest.kiro.tileY };
    const md = manhattan(ep, kp);
    tags.push(md <= 5 ? 'dist-near' : md >= 15 ? 'dist-far' : 'dist-mid');
    if (rest.kiro.ghostMode) tags.push('kiro-ghost-mode');
    if (rest.enemy.id === 'clyde') tags.push(euclid(ep, kp) <= 8 ? 'clyde-within-8' : 'clyde-beyond-8');
    const nOpen = openDirs(rest.maze, ep.x, ep.y);
    if (nOpen.length >= 3 && !tags.includes('junction')) tags.push('junction');
    if (nOpen.length === 1 && !tags.includes('dead-end')) tags.push('dead-end');
    const toKiro = lineDir(rest.maze, ep, kp);
    if (toKiro && !tags.includes('straight-corridor')) tags.push('straight-corridor');
    if (toKiro && rest.enemy.direction === OPPOSITE[toKiro] && !tags.includes('facing-away')) tags.push('facing-away');
    out.push({ id: `s${seed}-${String(n).padStart(3, '0')}`, ...rest, tags: [...new Set(tags)] });
  }
  return out;
}

// CLI: write scenarios.json when run directly.
if (/vite-node/.test(process.argv[1] ?? '') && !process.env.VITEST) {
  const args = process.argv.filter(a => /^\d+$/.test(a));
  const seed = Number(args[0] ?? 42);
  const count = Number(args[1] ?? 200);
  const file = fileURLToPath(new URL('./scenarios.json', import.meta.url));
  const list = generateScenarios(seed, count);
  writeFileSync(file, JSON.stringify(list));
  console.log(`wrote ${list.length} scenarios to ${file}`);
}
