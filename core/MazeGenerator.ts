/**
 * MazeGenerator — procedural maze generation for Kiroman.
 *
 * Algorithm: a looping lattice maze (recursive backtracker + dead-end removal
 * + extra loops) carved on the left half of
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

function isNavigable(tile: TileState): boolean {
  return tile === 'dot' || tile === 'power-pellet' || tile === 'ghost-pellet' || tile === 'empty';
}

// ---------------------------------------------------------------------------
// Lattice maze carver (left half only)
// ---------------------------------------------------------------------------

/**
 * Carves a Pac-Man-style maze into the left half (columns 0..leftMax).
 *
 * 1. Cells sit on odd coordinates (x, y), with wall tiles between them. An
 *    iterative depth-first search (recursive backtracker) carves a spanning
 *    tree, so every cell is reachable. Cells inside the Ghost House area
 *    (bounds plus a one-tile ring) are skipped; the ring is opened later.
 * 2. Dead ends are removed by opening one more wall at each dead-end cell,
 *    giving the looping corridors of classic Pac-Man.
 * 3. Extra loops are added with probability `0.05 + 0.35 × (1 − complexity)`
 *    per remaining inner wall: level 1 is open, later levels have more walls.
 *
 * Several DFS roots are used if the excluded Ghost House area splits the
 * lattice; `connectComponents` joins everything afterwards.
 */
function carveLatticeLeft(
  grid: Grid,
  rows: number,
  cols: number,
  complexity: number,
  rand: () => number,
  anchors: Anchors,
): void {
  const leftMax = Math.floor(cols / 2) - 1;
  const { x: bx, y: by, width: bw, height: bh } = anchors.ghostHouseBounds;
  const inHouseArea = (x: number, y: number) =>
    x >= bx - 1 && x <= bx + bw && y >= by - 1 && y <= by + bh;

  const cellXs: number[] = [];
  for (let x = 1; x < leftMax; x += 2) cellXs.push(x);
  const cellYs: number[] = [];
  for (let y = 1; y <= rows - 2; y += 2) cellYs.push(y);
  // The centre column is never a cell: mirroring would turn a vertical
  // corridor there into a 2-wide one. Halves link through openRingAndCrossings.
  const isCell = (x: number, y: number) =>
    x >= 1 && x < leftMax && y >= 1 && y <= rows - 2 && x % 2 === 1 && y % 2 === 1 &&
    !inHouseArea(x, y);

  const visited = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;
  const steps = [
    { dx: 2, dy: 0 },
    { dx: -2, dy: 0 },
    { dx: 0, dy: 2 },
    { dx: 0, dy: -2 },
  ];
  const cellNeighbours = (x: number, y: number) =>
    steps.map((d) => ({ x: x + d.dx, y: y + d.dy })).filter((n) => isCell(n.x, n.y));
  const open = (x: number, y: number) => {
    if (grid[y][x] !== 'ghost-house') grid[y][x] = 'empty';
  };

  // 1. Spanning trees from every not-yet-visited cell.
  for (const sy of cellYs) {
    for (const sx of cellXs) {
      if (!isCell(sx, sy) || visited.has(key(sx, sy))) continue;
      visited.add(key(sx, sy));
      open(sx, sy);
      const stack = [{ x: sx, y: sy, next: shuffle(cellNeighbours(sx, sy), rand) }];
      while (stack.length > 0) {
        const top = stack[stack.length - 1];
        const n = top.next.pop();
        if (!n) {
          stack.pop();
          continue;
        }
        if (visited.has(key(n.x, n.y))) continue;
        visited.add(key(n.x, n.y));
        open((top.x + n.x) / 2, (top.y + n.y) / 2);
        open(n.x, n.y);
        stack.push({ x: n.x, y: n.y, next: shuffle(cellNeighbours(n.x, n.y), rand) });
      }
    }
  }

  const passageOpen = (x: number, y: number, n: { x: number; y: number }) =>
    grid[(y + n.y) / 2][(x + n.x) / 2] === 'empty';

  // 2. Remove dead ends.
  for (const y of cellYs) {
    for (const x of cellXs) {
      if (!isCell(x, y)) continue;
      const ns = cellNeighbours(x, y);
      const links = ns.filter((n) => passageOpen(x, y, n)).length;
      if (links > 1) continue;
      const closed = shuffle(ns.filter((n) => !passageOpen(x, y, n)), rand);
      if (closed.length > 0) open((x + closed[0].x) / 2, (y + closed[0].y) / 2);
    }
  }

  // 3. Extra loops, fewer at higher complexity.
  const pLoop = 0.05 + 0.35 * (1 - Math.max(0, Math.min(1, complexity)));
  for (const y of cellYs) {
    for (const x of cellXs) {
      if (!isCell(x, y)) continue;
      for (const n of [{ x: x + 2, y }, { x, y: y + 2 }]) {
        if (!isCell(n.x, n.y) || passageOpen(x, y, n)) continue;
        if (rand() < pLoop) open((x + n.x) / 2, (y + n.y) / 2);
      }
    }
  }
}

/**
 * Opens the one-tile ring around the Ghost House (the corridor enemies leave
 * through) and links the centre column to its mirror image on a few rows so
 * the two halves connect. Applied to the left half before mirroring.
 */
function openRingAndCrossings(
  grid: Grid,
  rows: number,
  cols: number,
  anchors: Anchors,
  rand: () => number,
  complexity: number,
): void {
  const leftMax = Math.floor(cols / 2) - 1;
  const { x: bx, y: by, width: bw, height: bh } = anchors.ghostHouseBounds;
  const setEmpty = (x: number, y: number) => {
    if (x < 0 || y < 0 || x > leftMax || y >= rows) return;
    if (grid[y][x] === 'wall') grid[y][x] = 'empty';
  };
  for (let x = bx - 1; x <= bx + bw; x++) {
    setEmpty(x, by - 1);
    setEmpty(x, by + bh);
  }
  for (let y = by - 1; y <= by + bh; y++) setEmpty(bx - 1, y);

  // Centre crossings: open the centre column on the first and last cell rows
  // and on Kiro's row (the mirror copies it, making a two-tile opening).
  // Other cell rows outside the Ghost House area get a crossing with
  // probability 0.2 + 0.3 × (1 − complexity), and one is forced whenever
  // the last crossing is 6 rows back, so the middle never has a solid wall
  // slab taller than 5 tiles (visible on tall phone mazes).
  const lastCellRow = rows - 2 - ((rows - 2) % 2 === 0 ? 1 : 0);
  const pCross = 0.2 + 0.3 * (1 - Math.max(0, Math.min(1, complexity)));
  const crossRows = new Set([1, lastCellRow, anchors.kiroStart.y]);
  let lastCross = 1;
  for (let y = 3; y < lastCellRow; y += 2) {
    if (y >= by - 1 && y <= by + bh) {
      lastCross = by + bh; // the ring row below the house is open
      continue;
    }
    if (crossRows.has(y) || rand() < pCross || y - lastCross >= 6) {
      crossRows.add(y);
      lastCross = y;
    }
  }
  for (const y of crossRows) {
    for (let x = leftMax; x >= 1; x--) {
      if (grid[y][x] === 'empty' && x !== leftMax) break;
      setEmpty(x, y);
    }
  }
}

/**
 * Joins every navigable component to the one containing Kiro's start by
 * carving L-shaped corridors in the left half (mirrored to the right), so the
 * maze is fully connected by construction. Paths never cross the Ghost House.
 * Returns false only if some component could not be joined.
 */
function connectComponents(grid: Grid, rows: number, cols: number, anchors: Anchors): boolean {
  const leftMax = Math.floor(cols / 2) - 1;
  const { x: bx, y: by, width: bw, height: bh } = anchors.ghostHouseBounds;
  const inHouse = (x: number, y: number) => x >= bx && x < bx + bw && y >= by && y < by + bh;

  for (let guard = 0; guard < 200; guard++) {
    // Label components.
    const label: number[][] = Array.from({ length: rows }, () => Array(cols).fill(-1));
    let count = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        if (label[y][x] !== -1 || !isNavigable(grid[y][x])) continue;
        const q = [{ x, y }];
        label[y][x] = count;
        while (q.length) {
          const c = q.pop()!;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = c.x + dx;
            const ny = c.y + dy;
            if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
            if (label[ny][nx] !== -1 || !isNavigable(grid[ny][nx])) continue;
            label[ny][nx] = count;
            q.push({ x: nx, y: ny });
          }
        }
        count++;
      }
    }
    const main = label[anchors.kiroStart.y][anchors.kiroStart.x];
    if (count <= 1 || main === -1) return main !== -1;

    // Nearest (main, other) pair of left-half tiles with a house-free L path.
    const mainTiles: { x: number; y: number }[] = [];
    const otherTiles: { x: number; y: number }[] = [];
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x <= leftMax; x++) {
        if (label[y][x] === -1) continue;
        (label[y][x] === main ? mainTiles : otherTiles).push({ x, y });
      }
    }
    if (otherTiles.length === 0) return true; // only right-half-only parts left: mirrored already
    let best: { a: { x: number; y: number }; b: { x: number; y: number }; d: number; path: { x: number; y: number }[] } | null = null;
    for (const b of otherTiles) {
      for (const a of mainTiles) {
        const d = Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
        if (best && d >= best.d) continue;
        for (const horizontalFirst of [true, false]) {
          const path: { x: number; y: number }[] = [];
          const corner = horizontalFirst ? { x: b.x, y: a.y } : { x: a.x, y: b.y };
          const walk = (from: { x: number; y: number }, to: { x: number; y: number }) => {
            const sx = Math.sign(to.x - from.x);
            const sy = Math.sign(to.y - from.y);
            let x = from.x;
            let y = from.y;
            while (x !== to.x || y !== to.y) {
              if (x !== to.x) x += sx;
              else y += sy;
              path.push({ x, y });
            }
          };
          walk(a, corner);
          walk(corner, b);
          if (path.some((p) => inHouse(p.x, p.y))) continue;
          best = { a, b, d, path };
          break;
        }
      }
    }
    if (!best) return false;
    for (const p of best.path) {
      if (grid[p.y][p.x] === 'wall') {
        grid[p.y][p.x] = 'empty';
        grid[p.y][cols - 1 - p.x] = 'empty';
      }
    }
  }
  return false;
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
  // The tile next to each exit must be open, or the tunnel cannot be entered.
  grid[anchors.tunnelRow][anchors.tunnelLeftCol + 1] = 'empty';
  grid[anchors.tunnelRow][anchors.tunnelRightCol - 1] = 'empty';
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
 * Places `pelletCount` power pellets in corner-like spots: pellets are dealt
 * round-robin to the four quadrants, and each goes on the dot tile closest
 * (Manhattan distance) to its quadrant's outer corner that is at least 3 tiles
 * from every pellet already placed. Deterministic for a given layout.
 * Returns their positions and marks them as 'power-pellet' in the grid.
 */
function placePowerPellets(
  grid: Grid,
  rows: number,
  cols: number,
  pelletCount: number,
): { x: number; y: number }[] {
  const midX = Math.floor(cols / 2);
  const midY = Math.floor(rows / 2);
  const quadrants = [
    { minX: 0, maxX: midX, minY: 0, maxY: midY, cx: 0, cy: 0 },
    { minX: midX, maxX: cols, minY: 0, maxY: midY, cx: cols - 1, cy: 0 },
    { minX: 0, maxX: midX, minY: midY, maxY: rows, cx: 0, cy: rows - 1 },
    { minX: midX, maxX: cols, minY: midY, maxY: rows, cx: cols - 1, cy: rows - 1 },
  ];

  // Candidates per quadrant, nearest to the corner first (ties: row, column).
  const lists = quadrants.map((q) => {
    const c: { x: number; y: number; d: number }[] = [];
    for (let y = q.minY; y < q.maxY; y++) {
      for (let x = q.minX; x < q.maxX; x++) {
        if (grid[y][x] === 'dot') c.push({ x, y, d: Math.abs(x - q.cx) + Math.abs(y - q.cy) });
      }
    }
    return c.sort((a, b) => a.d - b.d || a.y - b.y || a.x - b.x);
  });

  const positions: { x: number; y: number }[] = [];
  const farEnough = (x: number, y: number, min: number) =>
    positions.every((p) => Math.abs(p.x - x) + Math.abs(p.y - y) >= min);

  for (const min of [3, 1]) {
    for (let i = 0, misses = 0; positions.length < pelletCount && misses < 4; i++) {
      const list = lists[i % 4];
      const pick = list.find((c) => grid[c.y][c.x] === 'dot' && farEnough(c.x, c.y, min));
      if (!pick) {
        misses++;
        continue;
      }
      misses = 0;
      positions.push({ x: pick.x, y: pick.y });
      grid[pick.y][pick.x] = 'power-pellet';
    }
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
  // The spec spacing applies to every maze size. If the candidates run out
  // first (very small custom sizes), the loop below halves it.
  const baseSpacing = GHOST_PELLET_MIN_SPACING;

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

    // 1. Carve the left half as a looping lattice maze, then open the ring
    //    around the Ghost House and the centre crossings.
    carveLatticeLeft(grid, rows, cols, complexity, rand, anchors);
    openRingAndCrossings(grid, rows, cols, anchors, rand, complexity);

    // 2. Mirror to right half.
    mirrorLeftToRight(grid, rows, cols);

    // 3. Stamp fixed anchors (overwrites whatever the carver produced).
    stampGhostHouse(grid, anchors);
    stampTunnelsAndStart(grid, anchors);

    // 3b. Join any disconnected parts (e.g. tunnel exits, Kiro's start).
    if (!connectComponents(grid, rows, cols, anchors) && attempt < MAX_ATTEMPTS - 1) continue;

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
