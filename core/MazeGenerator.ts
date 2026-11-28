/**
 * MazeGenerator — procedural maze generation for Kiroman.
 *
 * Algorithm: Recursive backtracking (depth-first search) on the left half of
 * a cols×rows grid (any MazeSizePreset; cols must be even), mirrored to the right half for bilateral symmetry. Fixed
 * anchors (Ghost House, tunnel exits, Kiro start) are stamped after DFS.
 * A flood-fill connectivity check guarantees every navigable tile is reachable
 * from Kiro's starting position.
 *
 * Zero platform imports.
 */

import {
  MAZE_COLS,
  MAZE_ROWS,
  GHOST_PELLET_COUNT,
  GHOST_PELLET_MIN_SPACING,
} from './config.js';
import type { TileState, MazeSnapshot } from './types.js';

// ---------------------------------------------------------------------------
// Public interfaces
// ---------------------------------------------------------------------------

export interface MazeGeneratorOptions {
  /** 32-bit unsigned integer seed for the PRNG. */
  seed: number;
  /** Grid width in tiles — must be even (see MAZE_SIZE_PRESETS). */
  cols: number;
  /** Grid height in tiles. */
  rows: number;
  /**
   * Wall density in [0.0, 1.0].
   * 0.0 = most open (almost every carve succeeds),
   * 1.0 = densest walls (carving frequently suppressed).
   */
  complexity: number;
  /** Number of power pellets to place in the maze. */
  pelletCount: number;
  /** Number of ghost pellets to place. Defaults to GHOST_PELLET_COUNT. */
  ghostPelletCount?: number;
}

export interface MazeLayout {
  tiles: TileState[][];
  tunnelPairs: [{ x: number; y: number }, { x: number; y: number }][];
  kiroStart: { x: number; y: number };
  ghostHouseBounds: { x: number; y: number; width: number; height: number };
  powerPelletPositions: { x: number; y: number }[];
  ghostPelletPositions: { x: number; y: number }[];
  seed: number;
}

// ---------------------------------------------------------------------------
// Anchors — derived from the grid dimensions
// ---------------------------------------------------------------------------

/**
 * Fixed positions (Ghost House, tunnel, Kiro start) for a given grid size.
 * For the large preset (28×31) these equal the original constants:
 * Kiro start (13, 23), Ghost House bounds {11, 12, 6, 4}, tunnel row 14.
 */
interface Anchors {
  kiroStart: { x: number; y: number };
  ghostHouseBounds: { x: number; y: number; width: number; height: number };
  interiorCols: number[];
  interiorRows: number[];
  tunnelRow: number;
  tunnelLeftCol: number;
  tunnelRightCol: number;
}

function computeAnchors(cols: number, rows: number): Anchors {
  const bx = Math.floor(cols / 2) - 3;
  const by = Math.floor(rows / 2) - 3;
  const kiroY = rows - 2 - Math.round((rows - 2) * 0.2);
  return {
    kiroStart: { x: Math.floor(cols / 2) - 1, y: kiroY },
    ghostHouseBounds: { x: bx, y: by, width: 6, height: 4 },
    interiorCols: [bx + 1, bx + 2, bx + 3, bx + 4],
    interiorRows: [by + 1, by + 2],
    tunnelRow: by + 2,
    tunnelLeftCol: 0,
    tunnelRightCol: cols - 1,
  };
}

// ---------------------------------------------------------------------------
// Seeded PRNG — mulberry32
// ---------------------------------------------------------------------------

/**
 * Returns a mulberry32 PRNG function seeded with `seed`.
 * Each call to the returned function yields a float in [0, 1).
 */
function createPRNG(seed: number): () => number {
  let s = seed >>> 0; // ensure unsigned 32-bit
  return function () {
    s += 0x6d2b79f5;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

type Grid = TileState[][];

function createGrid(rows: number, cols: number, fill: TileState): Grid {
  return Array.from({ length: rows }, () => Array(cols).fill(fill) as TileState[]);
}

/** Shuffle an array in-place using Fisher-Yates with the supplied PRNG. */
function shuffle<T>(arr: T[], rand: () => number): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

/** Returns the four cardinal neighbours of (x, y) within the left half. */
function leftHalfNeighbours(
  x: number,
  y: number,
  cols: number,
  rows: number,
): { x: number; y: number }[] {
  const leftMax = Math.floor(cols / 2) - 1; // 13 for 28-col grid
  const result: { x: number; y: number }[] = [];
  if (x - 1 >= 0) result.push({ x: x - 1, y });
  if (x + 1 <= leftMax) result.push({ x: x + 1, y });
  if (y - 1 >= 0) result.push({ x, y: y - 1 });
  if (y + 1 < rows) result.push({ x, y: y + 1 });
  return result;
}

function isNavigable(tile: TileState): boolean {
  return tile === 'dot' || tile === 'power-pellet' || tile === 'ghost-pellet' || tile === 'empty';
}

// ---------------------------------------------------------------------------
// DFS maze carver (left half only)
// ---------------------------------------------------------------------------

/**
 * Carves a maze into `grid` using iterative DFS on the left half
 * (columns 0 to `leftMax` inclusive).
 *
 * At each carve step there is a `complexity`-proportional chance the
 * carve is skipped (wall density = 1 - complexity's inverse).
 * We interpret this as: carve succeeds with probability `1.0 - complexity`.
 * So at complexity=0.0 we always carve; at complexity=1.0 we rarely carve.
 *
 * DFS starts from the cell nearest to Kiro's start (clamped to left half).
 */
function dfsCarveLeft(
  grid: Grid,
  rows: number,
  cols: number,
  complexity: number,
  rand: () => number,
  anchors: Anchors,
): void {
  const leftMax = Math.floor(cols / 2) - 1;

  // Start cell: Kiro's start clamped into the left half.
  const startX = Math.min(anchors.kiroStart.x, leftMax);
  const startY = anchors.kiroStart.y;

  const visited: boolean[][] = Array.from({ length: rows }, () =>
    Array(leftMax + 1).fill(false),
  );

  grid[startY][startX] = 'empty';
  visited[startY][startX] = true;

  // Iterative DFS using an explicit stack of [current, shuffled-neighbours].
  type StackEntry = { x: number; y: number; neighbours: { x: number; y: number }[] };
  const stack: StackEntry[] = [
    {
      x: startX,
      y: startY,
      neighbours: shuffle(leftHalfNeighbours(startX, startY, cols, rows), rand),
    },
  ];

  while (stack.length > 0) {
    const top = stack[stack.length - 1];
    const next = top.neighbours.pop();

    if (!next) {
      stack.pop();
      continue;
    }

    if (visited[next.y][next.x]) continue;

    // Decide whether to carve this passage.
    // Skip (keep as wall) with probability `complexity`.
    if (rand() < complexity) continue;

    visited[next.y][next.x] = true;
    grid[next.y][next.x] = 'empty';

    stack.push({
      x: next.x,
      y: next.y,
      neighbours: shuffle(leftHalfNeighbours(next.x, next.y, cols, rows), rand),
    });
  }
}

// ---------------------------------------------------------------------------
// Mirroring
// ---------------------------------------------------------------------------

/**
 * Mirrors the left half (columns 0–leftMax) to the right half
 * (columns leftMax+1 through cols-1) for bilateral symmetry.
 * Ghost-house tiles on the left are mirrored as ghost-house on the right.
 */
function mirrorLeftToRight(grid: Grid, rows: number, cols: number): void {
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < Math.floor(cols / 2); x++) {
      const mirrorX = cols - 1 - x;
      grid[y][mirrorX] = grid[y][x];
    }
  }
}

// ---------------------------------------------------------------------------
// Fixed anchor stamping
// ---------------------------------------------------------------------------

/**
 * Stamps the Ghost House enclosure unconditionally.
 *
 * Layout (cols 11–16, rows 12–15):
 *   - Row 12: wall border (cols 11–16)
 *   - Rows 13–14: col 11 = wall, cols 12–15 = ghost-house, col 16 = wall
 *   - Row 15: wall border (cols 11–16)
 */
function stampGhostHouse(grid: Grid, anchors: Anchors): void {
  const { x: bx, y: by, width: bw, height: bh } = anchors.ghostHouseBounds;

  // Outer border — all wall.
  for (let dx = 0; dx < bw; dx++) {
    grid[by][bx + dx] = 'wall';
    grid[by + bh - 1][bx + dx] = 'wall';
  }
  for (let dy = 1; dy < bh - 1; dy++) {
    grid[by + dy][bx] = 'wall';
    grid[by + dy][bx + bw - 1] = 'wall';
  }

  // Interior — ghost-house tiles.
  for (const row of anchors.interiorRows) {
    for (const col of anchors.interiorCols) {
      grid[row][col] = 'ghost-house';
    }
  }
}

function stampTunnelsAndStart(grid: Grid, anchors: Anchors): void {
  grid[anchors.tunnelRow][anchors.tunnelLeftCol] = 'empty';
  grid[anchors.tunnelRow][anchors.tunnelRightCol] = 'empty';
  grid[anchors.kiroStart.y][anchors.kiroStart.x] = 'empty';
}

// ---------------------------------------------------------------------------
// Flood-fill connectivity check
// ---------------------------------------------------------------------------

/**
 * Performs a BFS flood-fill starting from `kiroStart`.
 * Returns the set of reachable navigable tiles as a boolean grid.
 */
function floodFill(grid: Grid, rows: number, cols: number, anchors: Anchors): boolean[][] {
  const KIRO_START = anchors.kiroStart;
  const reached: boolean[][] = Array.from({ length: rows }, () =>
    Array(cols).fill(false),
  );

  if (!isNavigable(grid[KIRO_START.y][KIRO_START.x])) return reached;

  const queue: { x: number; y: number }[] = [{ x: KIRO_START.x, y: KIRO_START.y }];
  reached[KIRO_START.y][KIRO_START.x] = true;

  while (queue.length > 0) {
    const { x, y } = queue.shift()!;
    const neighbours = [
      { x: x - 1, y },
      { x: x + 1, y },
      { x, y: y - 1 },
      { x, y: y + 1 },
    ];
    for (const n of neighbours) {
      if (n.x < 0 || n.x >= cols || n.y < 0 || n.y >= rows) continue;
      if (reached[n.y][n.x]) continue;
      if (!isNavigable(grid[n.y][n.x])) continue;
      reached[n.y][n.x] = true;
      queue.push(n);
    }
  }

  return reached;
}

/**
 * Returns true if every navigable tile is reachable from kiroStart.
 * As a side-effect, converts any unreached navigable tile to 'wall'.
 */
function enforceConnectivity(grid: Grid, rows: number, cols: number, anchors: Anchors): boolean {
  const reached = floodFill(grid, rows, cols, anchors);
  let hadIsolated = false;

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (isNavigable(grid[y][x]) && !reached[y][x]) {
        grid[y][x] = 'wall';
        hadIsolated = true;
      }
    }
  }

  // After correction, verify no navigable tile remains isolated.
  if (hadIsolated) {
    const reached2 = floodFill(grid, rows, cols, anchors);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (isNavigable(grid[y][x]) && !reached2[y][x]) {
          return false; // still isolated tiles — caller should retry
        }
      }
    }
  }

  return true;
}

// ---------------------------------------------------------------------------
// Dot population
// ---------------------------------------------------------------------------

/** Returns true when (x, y) is one of the fixed tunnel exit tiles. */
function isTunnelExit(x: number, y: number, anchors: Anchors): boolean {
  return y === anchors.tunnelRow && (x === anchors.tunnelLeftCol || x === anchors.tunnelRightCol);
}

/**
 * Fills every navigable (empty) tile that is not a power pellet, ghost-house,
 * Kiro's start, or a tunnel exit with a dot.
 */
function populateDots(grid: Grid, rows: number, cols: number, anchors: Anchors): void {
  const KIRO_START = anchors.kiroStart;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (
        grid[y][x] === 'empty' &&
        !(x === KIRO_START.x && y === KIRO_START.y) &&
        !isTunnelExit(x, y, anchors)
      ) {
        grid[y][x] = 'dot';
      }
    }
  }
}

// ---------------------------------------------------------------------------
// Power pellet placement
// ---------------------------------------------------------------------------

/**
 * Returns a measure of how "isolated" a tile is — the Manhattan distance to
 * the nearest wall (or grid edge) in all four directions. Higher = more open.
 * We rank candidates by this value descending, so corner-pocket tiles float up.
 */
function isolationScore(grid: Grid, rows: number, cols: number, x: number, y: number): number {
  let minDist = Infinity;
  const dirs = [
    { dx: 1, dy: 0 },
    { dx: -1, dy: 0 },
    { dx: 0, dy: 1 },
    { dx: 0, dy: -1 },
  ];
  for (const { dx, dy } of dirs) {
    let dist = 0;
    let nx = x + dx;
    let ny = y + dy;
    while (nx >= 0 && nx < cols && ny >= 0 && ny < rows && grid[ny][nx] !== 'wall') {
      dist++;
      nx += dx;
      ny += dy;
    }
    if (dist < minDist) minDist = dist;
  }
  return minDist === Infinity ? 0 : minDist;
}

/**
 * Selects `pelletCount` navigable tiles from the four quadrant corners,
 * ranked by isolation score (distance from nearest wall). Returns their
 * positions and marks them as 'power-pellet' in the grid.
 */
function placePowerPellets(
  grid: Grid,
  rows: number,
  cols: number,
  pelletCount: number,
): { x: number; y: number }[] {
  const midX = Math.floor(cols / 2);
  const midY = Math.floor(rows / 2);

  // Four quadrant regions (not including exact midpoints).
  const quadrants = [
    { minX: 0, maxX: midX, minY: 0, maxY: midY },
    { minX: midX, maxX: cols, minY: 0, maxY: midY },
    { minX: 0, maxX: midX, minY: midY, maxY: rows },
    { minX: midX, maxX: cols, minY: midY, maxY: rows },
  ];

  // Gather navigable candidates per quadrant.
  const allCandidates: { x: number; y: number; score: number }[] = [];

  for (const q of quadrants) {
    const candidates: { x: number; y: number; score: number }[] = [];
    for (let y = q.minY; y < q.maxY; y++) {
      for (let x = q.minX; x < q.maxX; x++) {
        // Only dot tiles are eligible (empty = kiroStart or tunnel exits, skip)
        if (grid[y][x] !== 'dot') continue;
        candidates.push({ x, y, score: isolationScore(grid, rows, cols, x, y) });
      }
    }
    // Sort descending by isolation, pick the best candidate from this quadrant.
    candidates.sort((a, b) => b.score - a.score);
    allCandidates.push(...candidates);
  }

  // Deduplicate, pick top pelletCount.
  allCandidates.sort((a, b) => b.score - a.score);

  const positions: { x: number; y: number }[] = [];
  const seen = new Set<string>();

  for (const c of allCandidates) {
    if (positions.length >= pelletCount) break;
    const key = `${c.x},${c.y}`;
    if (seen.has(key)) continue;
    seen.add(key);
    positions.push({ x: c.x, y: c.y });
    grid[c.y][c.x] = 'power-pellet';
  }

  return positions;
}

// ---------------------------------------------------------------------------
// Ghost pellet placement
// ---------------------------------------------------------------------------

/**
 * Places `count` ghost pellets on `dot` tiles using a seeded shuffle.
 * A candidate is accepted when its Manhattan distance to every accepted
 * pellet is at least `minSpacing`. If candidates run out first, the spacing
 * is halved and the pass repeats. Accepted tiles become 'ghost-pellet'.
 */
function placeGhostPellets(
  grid: Grid,
  rows: number,
  cols: number,
  count: number,
  rand: () => number,
): { x: number; y: number }[] {
  const positions: { x: number; y: number }[] = [];
  if (!(count > 0)) return positions;
  // Spacing scales with maze size so small mazes can still fit the pellets
  // well apart: min(GHOST_PELLET_MIN_SPACING, floor((cols + rows) / 6)).
  const baseSpacing = Math.min(GHOST_PELLET_MIN_SPACING, Math.floor((cols + rows) / 6));

  const candidates: { x: number; y: number }[] = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (grid[y][x] === 'dot') candidates.push({ x, y });
    }
  }
  shuffle(candidates, rand);

  let spacing = baseSpacing;
  for (;;) {
    for (const c of candidates) {
      if (positions.length >= count) break;
      if (grid[c.y][c.x] !== 'dot') continue;
      const ok = positions.every(
        (p) => Math.abs(p.x - c.x) + Math.abs(p.y - c.y) >= spacing,
      );
      if (!ok) continue;
      positions.push({ x: c.x, y: c.y });
      grid[c.y][c.x] = 'ghost-pellet';
    }
    if (positions.length >= count || spacing === 0) break;
    spacing = Math.floor(spacing / 2);
  }

  return positions;
}

// ---------------------------------------------------------------------------
// Tunnel pair mapping
// ---------------------------------------------------------------------------

function buildTunnelPairs(anchors: Anchors): [{ x: number; y: number }, { x: number; y: number }][] {
  return [
    [
      { x: anchors.tunnelLeftCol, y: anchors.tunnelRow },
      { x: anchors.tunnelRightCol, y: anchors.tunnelRow },
    ],
  ];
}

// ---------------------------------------------------------------------------
// Core generation function
// ---------------------------------------------------------------------------

/**
 * Generates a maze layout using the options provided.
 *
 * Retries up to 10 times with derived seeds if flood-fill finds isolated tiles
 * that cannot be fixed in a single pass. Falls back to complexity = 0.0 if all
 * retries are exhausted.
 */
export function generateMaze(options: MazeGeneratorOptions): MazeLayout {
  const cols = options.cols ?? MAZE_COLS;
  const rows = options.rows ?? MAZE_ROWS;
  const anchors = computeAnchors(cols, rows);

  const MAX_ATTEMPTS = 10;

  for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
    // Derive seed for this attempt.
    let seed = (options.seed >>> 0);
    if (attempt > 0) {
      seed = ((seed ^ 0xdeadbeef) + attempt) >>> 0;
    }

    // Fall back to complexity=0 on the last attempt.
    const complexity = attempt === MAX_ATTEMPTS - 1 ? 0.0 : options.complexity;

    const rand = createPRNG(seed);
    const grid: Grid = createGrid(rows, cols, 'wall');

    // 1. DFS carve left half.
    dfsCarveLeft(grid, rows, cols, complexity, rand, anchors);

    // 2. Mirror to right half.
    mirrorLeftToRight(grid, rows, cols);

    // 3. Stamp fixed anchors (overwrites whatever DFS produced).
    stampGhostHouse(grid, anchors);
    stampTunnelsAndStart(grid, anchors);

    // 4. Connectivity enforcement (single-pass correction).
    const connected = enforceConnectivity(grid, rows, cols, anchors);
    if (!connected) continue; // retry with derived seed

    // 4b. Reject unplayable layouts: the Ghost House exit tile must be
    // reachable, and at least 25% of tiles must be navigable. High complexity
    // can otherwise collapse the carve to a handful of tiles. The final
    // attempt (complexity 0) always passes.
    const exitX = anchors.ghostHouseBounds.x + 2;
    const exitY = anchors.ghostHouseBounds.y - 1;
    let navigable = 0;
    for (const row of grid) for (const t of row) if (isNavigable(t)) navigable++;
    if (
      attempt < MAX_ATTEMPTS - 1 &&
      (!isNavigable(grid[exitY][exitX]) || navigable < rows * cols * 0.25)
    ) {
      continue;
    }

    // 5. Populate dots first so placePowerPellets can select from dot tiles.
    populateDots(grid, rows, cols, anchors);

    // 6. Place power pellets (upgrades selected dot tiles to power-pellet).
    const powerPelletPositions = placePowerPellets(grid, rows, cols, options.pelletCount);

    // 6b. Place ghost pellets (same PRNG stream, after power pellets).
    const ghostPelletPositions = placeGhostPellets(
      grid,
      rows,
      cols,
      options.ghostPelletCount ?? GHOST_PELLET_COUNT,
      rand,
    );

    // 7. Build tunnel pairs.
    const tunnelPairs = buildTunnelPairs(anchors);

    return {
      tiles: grid,
      tunnelPairs,
      kiroStart: { ...anchors.kiroStart },
      ghostHouseBounds: { ...anchors.ghostHouseBounds },
      powerPelletPositions,
      ghostPelletPositions,
      seed,
    };
  }

  // Should be unreachable — the last attempt uses complexity=0.0 which always succeeds.
  throw new Error('MazeGenerator: failed to generate a connected maze after 10 attempts.');
}

// ---------------------------------------------------------------------------
// getMazeSnapshot helper
// ---------------------------------------------------------------------------

/**
 * Produces a `MazeSnapshot` from a `MazeLayout`. The snapshot is the
 * serializable, read-only view consumed by all platform layers.
 */
export function getMazeSnapshot(layout: MazeLayout): MazeSnapshot {
  return {
    width: layout.tiles[0]?.length ?? MAZE_COLS,
    height: layout.tiles.length,
    tiles: layout.tiles,
    seed: layout.seed,
    kiroStart: layout.kiroStart,
    ghostHouseBounds: layout.ghostHouseBounds,
    powerPelletPositions: layout.powerPelletPositions,
    ghostPelletPositions: layout.ghostPelletPositions,
    tunnelPairs: layout.tunnelPairs,
  };
}
