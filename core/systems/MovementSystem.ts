/**
 * MovementSystem — advances entity pixel offsets and handles tile-boundary logic.
 *
 * Responsibilities:
 *  - Sub-tile pixel interpolation: advance pixelOffset by speed × dt each tick.
 *  - Direction queuing: apply queued direction at tile centre if the target is passable.
 *  - Tile-boundary movement: continue in current direction or stop at a wall.
 *  - Tunnel wraparound: swap to the paired tunnel tile on crossing.
 *
 * Zero platform imports.
 */

import { TILE_SIZE } from '../config.js';
import { getActiveGeometry } from '../geometry.js';
import type { Direction } from '../types.js';
import type { KiroState } from '../entities/Kiro.js';
import type { MazeLayout } from '../MazeGenerator.js';

// ---------------------------------------------------------------------------
// Direction helpers
// ---------------------------------------------------------------------------

/** Returns the (dx, dy) tile delta for a given direction. */
function directionDelta(dir: Direction): { dx: number; dy: number } {
  switch (dir) {
    case 'up':    return { dx:  0, dy: -1 };
    case 'down':  return { dx:  0, dy:  1 };
    case 'left':  return { dx: -1, dy:  0 };
    case 'right': return { dx:  1, dy:  0 };
  }
}

/** Returns the pixel-axis component that moves for the given direction. */
function movingAxis(dir: Direction): 'x' | 'y' {
  return dir === 'left' || dir === 'right' ? 'x' : 'y';
}

/** Returns +1 (right/down) or -1 (left/up) for sub-pixel advancement. */
function axisSign(dir: Direction): number {
  return dir === 'right' || dir === 'down' ? 1 : -1;
}

// ---------------------------------------------------------------------------
// Passability check
// ---------------------------------------------------------------------------

/**
 * Returns true if `(tileX, tileY)` is a tile Kiro (or any non-ghost entity)
 * can enter: empty, dot, power-pellet, or tunnel-exit.
 */
function isPassable(
  maze: MazeLayout,
  tileX: number,
  tileY: number,
  ghostMode = false,
): boolean {
  // Ghost Mode (Req 12.8): every tile is enterable, including walls and the
  // Ghost House. Out-of-bounds coordinates are wrapped by the caller.
  if (ghostMode) return true;
  const rows = maze.tiles.length;
  const cols = maze.tiles[0]?.length ?? 0;
  if (tileX < 0 || tileX >= cols || tileY < 0 || tileY >= rows) return false;
  const tile = maze.tiles[tileY][tileX];
  return tile === 'empty' || tile === 'dot' || tile === 'power-pellet' || tile === 'ghost-pellet';
}

// ---------------------------------------------------------------------------
// Tunnel lookup
// ---------------------------------------------------------------------------

/**
 * If `(tileX, tileY)` is one of the tunnel-pair endpoints, returns the
 * opposite endpoint. Otherwise returns null.
 */
function findTunnelPair(
  maze: MazeLayout,
  tileX: number,
  tileY: number,
): { x: number; y: number } | null {
  for (const [a, b] of maze.tunnelPairs) {
    if (a.x === tileX && a.y === tileY) return { x: b.x, y: b.y };
    if (b.x === tileX && b.y === tileY) return { x: a.x, y: a.y };
  }
  return null;
}

// ---------------------------------------------------------------------------
// Ghost Mode helpers (Requirement 12)
// ---------------------------------------------------------------------------

/** Wraps a tile coordinate onto the opposite side of the maze (Req 12.9). */
function wrapTile(tileX: number, tileY: number): { x: number; y: number } {
  const { cols, rows } = getActiveGeometry();
  return {
    x: ((tileX % cols) + cols) % cols,
    y: ((tileY % rows) + rows) % rows,
  };
}

/** Wall-like tiles Kiro cannot rest on when Ghost Mode ends. */
function isSolidForPushOut(tile: string | undefined): boolean {
  return tile === undefined || tile === 'wall' || tile === 'ghost-house';
}

/**
 * Returns the nearest non-wall, non-ghost-house tile to `(tileX, tileY)`,
 * found by breadth-first search over the 4-neighbourhood with boundary wrap.
 * Neighbours are expanded in the order up, down, left, right so ties resolve
 * deterministically. If the start tile is already open it is returned as-is.
 * Falls back to `maze.kiroStart` if no open tile is found.
 *
 * Requirements: 12.13, 12.14
 */
export function pushOutOfWall(
  maze: MazeLayout,
  tileX: number,
  tileY: number,
): { x: number; y: number } {
  const rows = maze.tiles.length;
  const cols = maze.tiles[0]?.length ?? 0;
  if (rows === 0 || cols === 0) return { ...maze.kiroStart };

  const wrap = (x: number, y: number) => ({
    x: ((x % cols) + cols) % cols,
    y: ((y % rows) + rows) % rows,
  });

  const start = wrap(tileX, tileY);
  const visited = new Set<number>([start.y * cols + start.x]);
  const queue: { x: number; y: number }[] = [start];
  const order: Direction[] = ['up', 'down', 'left', 'right'];

  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (!isSolidForPushOut(maze.tiles[cur.y][cur.x])) return { x: cur.x, y: cur.y };
    for (const dir of order) {
      const { dx, dy } = directionDelta(dir);
      const n = wrap(cur.x + dx, cur.y + dy);
      const key = n.y * cols + n.x;
      if (visited.has(key)) continue;
      visited.add(key);
      queue.push(n);
    }
  }
  return { ...maze.kiroStart };
}

// ---------------------------------------------------------------------------
// Direction-queue helpers (applied by GameCore; MovementSystem reads the queue)
// ---------------------------------------------------------------------------

/**
 * Enqueues `direction` on `state.queuedDirection`.
 *
 * The queue holds at most 1 pending direction (newest overwrites oldest).
 * This satisfies the design's "bounded queue of 2; newest overwrites oldest"
 * when combined with the current-direction slot: together they represent the
 * active direction and one buffered input.
 */
export function enqueueDirection(state: KiroState, direction: Direction): void {
  state.queuedDirection = direction;
}

// ---------------------------------------------------------------------------
// Core movement update
// ---------------------------------------------------------------------------

/**
 * Advances Kiro's movement by `dt` seconds.
 *
 * The algorithm:
 *  1. Convert dt to pixels: `pixelStep = speedTilesPerSecond × TILE_SIZE × dt`.
 *  2. Advance the sub-tile offset along the current direction's axis.
 *  3. When the offset passes `TILE_SIZE / 2` (tile centre), process the queued
 *     direction and/or the tunnel pair for the *next* tile.
 *  4. When the offset reaches `TILE_SIZE` (tile boundary), advance the tile
 *     coordinate, reset the offset to 0, and check for wall-stop.
 *
 * Returns the mutated `state` (same reference).
 */
export function updateKiroMovement(
  state: KiroState,
  maze: MazeLayout,
  dt: number,
  ghostMode: boolean = state.ghostModeTimer > 0,
): KiroState {
  if (dt <= 0) return state;

  const pixelStep = state.speedTilesPerSecond * TILE_SIZE * dt;

  // Track remaining step within this tick — large dt could span multiple tiles.
  let remaining = pixelStep;

  while (remaining > 0) {
    const axis = movingAxis(state.currentDirection);
    const sign = axisSign(state.currentDirection);

    // How many pixels until the next tile boundary from the current offset?
    const currentOffset = axis === 'x' ? state.pixelOffsetX : state.pixelOffsetY;

    // Positive offsets mean we have moved `currentOffset` px into the current
    // tile in the positive direction. Negative offsets (left/up) are stored as
    // negative values so that 0 always represents the tile corner.
    //
    // For simplicity we store offsets as 0–TILE_SIZE for right/down directions
    // and 0–(−TILE_SIZE) for left/up, but we normalise to 0 at tile corners.
    // Here we work in absolute progress: 0 = at tile corner, TILE_SIZE = at
    // next tile corner.

    const progress = Math.abs(currentOffset); // 0 → TILE_SIZE
    const distToNextBoundary = TILE_SIZE - progress;

    const step = Math.min(remaining, distToNextBoundary);
    remaining -= step;

    // Advance the offset.
    if (axis === 'x') {
      state.pixelOffsetX += sign * step;
    } else {
      state.pixelOffsetY += sign * step;
    }

    const newProgress = Math.abs(axis === 'x' ? state.pixelOffsetX : state.pixelOffsetY);

    // -----------------------------------------------------------------------
    // Tile-centre crossing (TILE_SIZE / 2): try to apply queued direction.
    // -----------------------------------------------------------------------
    const halfTile = TILE_SIZE / 2;
    // We crossed the centre if progress was < halfTile and newProgress >= halfTile.
    if (progress < halfTile && newProgress >= halfTile) {
      if (state.queuedDirection !== null) {
        const { dx, dy } = directionDelta(state.queuedDirection);
        const targetX = state.tileX + dx;
        const targetY = state.tileY + dy;

        if (isPassable(maze, targetX, targetY, ghostMode)) {
          // Apply the queued direction immediately.
          // We need to "rewind" to tile centre, change direction, then
          // apply the remaining progress from centre in the new direction.
          const overshoot = newProgress - halfTile;

          // Reset offset to centre position in the *new* direction.
          const newAxis = movingAxis(state.queuedDirection);
          const newSign = axisSign(state.queuedDirection);

          // Clear both offsets; the new direction will re-advance from centre.
          state.pixelOffsetX = 0;
          state.pixelOffsetY = 0;

          // Set the new direction's axis to half-tile (centre of current tile).
          if (newAxis === 'x') {
            state.pixelOffsetX = newSign * halfTile;
          } else {
            state.pixelOffsetY = newSign * halfTile;
          }

          state.currentDirection = state.queuedDirection;
          state.queuedDirection = null;

          // Re-add the overshoot from centre into the remaining budget so the
          // loop continues with the new direction.
          remaining += overshoot;
          continue;
        }
        // Queued direction is blocked — leave it in queue; will retry next frame.
      }
    }

    // -----------------------------------------------------------------------
    // Tile-boundary crossing (TILE_SIZE): advance tile coordinate.
    // -----------------------------------------------------------------------
    if (newProgress >= TILE_SIZE) {
      const excess = newProgress - TILE_SIZE;
      const { dx, dy } = directionDelta(state.currentDirection);
      let nextTileX = state.tileX + dx;
      let nextTileY = state.tileY + dy;

      // Reset offset to 0 (at tile boundary).
      state.pixelOffsetX = 0;
      state.pixelOffsetY = 0;

      // Check tunnel wraparound before advancing.
      const tunnelDest = findTunnelPair(maze, nextTileX, nextTileY);
      if (tunnelDest !== null) {
        state.tileX = tunnelDest.x;
        state.tileY = tunnelDest.y;
        // Keep direction, reset offsets to 0 (landed at the paired tile corner).
        remaining += excess;
        continue;
      }

      // Ghost Mode: wrap across all four outer boundaries (Req 12.9).
      if (ghostMode) {
        const wrapped = wrapTile(nextTileX, nextTileY);
        nextTileX = wrapped.x;
        nextTileY = wrapped.y;
      }

      // Check if the next tile is passable.
      if (!isPassable(maze, nextTileX, nextTileY, ghostMode)) {
        // Wall ahead — stop at the current tile boundary.
        remaining = 0;
        continue;
      }

      // Advance to the next tile.
      state.tileX = nextTileX;
      state.tileY = nextTileY;

      // Now at the new tile corner (offset 0). Check if we also need to apply
      // the queued direction (tile-centre check for the new tile at offset 0
      // counts as already past the centre of the previous tile).
      // The loop will naturally handle the remaining `excess` pixels in the
      // next iteration, re-triggering centre/boundary checks as needed.
      remaining += excess;
    }
  }

  return state;
}

// ---------------------------------------------------------------------------
// Utility: compute rendered pixel position from tile + offset
// ---------------------------------------------------------------------------

/**
 * Returns the absolute pixel (top-left corner) of the entity in maze-pixel
 * space, suitable for use in `EntitySnapshot.pixelX / pixelY`.
 */
export function computePixelPosition(state: KiroState): { pixelX: number; pixelY: number } {
  return {
    pixelX: state.tileX * TILE_SIZE + state.pixelOffsetX,
    pixelY: state.tileY * TILE_SIZE + state.pixelOffsetY,
  };
}

// ===========================================================================
// Enemy Movement — added in task 4.3
// Requirements: 2.2, 2.3, 2.4
// ===========================================================================

import { BASE_ENEMY_SPEED, ENEMY_SPEED_INCREMENT, ENEMY_MAX_SPEED_MULT } from '../config.js';
import type { EnemyState } from '../entities/PacManEnemy.js';
import { SCATTER_CORNERS } from '../entities/EnemyPersonalities.js';

// ---------------------------------------------------------------------------
// Ghost House layout — derived from the active maze geometry.
// Large preset: interior columns 12–15, rows 13–14; exit tile (13, 11).
// ---------------------------------------------------------------------------

/** The tile just above the Ghost House door — enemies walk here to exit. */
function ghostHouseExit(): { x: number; y: number } {
  return getActiveGeometry().exit;
}

/** Column enemies align to when exiting the Ghost House. */
function ghostHouseExitCol(): number {
  return getActiveGeometry().exit.x;
}

// ---------------------------------------------------------------------------
// Chase/Scatter phase table
// Design §5: Mode Timing Table for Level 1
// Higher levels shorten scatter durations and lengthen chase durations.
// ---------------------------------------------------------------------------

interface Phase {
  mode: 'chase' | 'scatter';
  /** Duration in seconds; Infinity means "indefinitely". */
  duration: number;
}

/** Level 1 base phase table (seconds). */
const BASE_PHASES: Phase[] = [
  { mode: 'scatter', duration: 7 },
  { mode: 'chase',   duration: 20 },
  { mode: 'scatter', duration: 7 },
  { mode: 'chase',   duration: 20 },
  { mode: 'scatter', duration: 5 },
  { mode: 'chase',   duration: 20 },
  { mode: 'scatter', duration: 5 },
  { mode: 'chase',   duration: Infinity },
];

/**
 * Returns the phase table for a given level.
 *
 * At higher levels scatter durations shorten (by 0.5 s per level beyond 1,
 * minimum 2 s) and chase durations lengthen by the same amount.  The final
 * infinite chase phase is never modified.
 *
 * Requirements: 2.4
 */
export function getPhasesForLevel(level: number): Phase[] {
  const reduction = Math.min(2.5, (level - 1) * 0.5); // max 2.5s reduction

  return BASE_PHASES.map((phase) => {
    if (phase.duration === Infinity) return { ...phase };
    if (phase.mode === 'scatter') {
      return { ...phase, duration: Math.max(2, phase.duration - reduction) };
    }
    // chase phase gets longer by the same amount that scatter shrank
    return { ...phase, duration: phase.duration + reduction };
  });
}

// ---------------------------------------------------------------------------
// ChaseScatterClock — per-game state tracking the current phase
// ---------------------------------------------------------------------------

export interface ChaseScatterClock {
  /** Index into the phase table (0-based). */
  phaseIndex: number;
  /** Accumulated time within the current phase, in seconds. */
  phaseTimer: number;
}

/**
 * Creates a fresh clock at phase 0 (first scatter phase).
 */
export function createChaseScatterClock(): ChaseScatterClock {
  return { phaseIndex: 0, phaseTimer: 0 };
}

/**
 * Advances the chase/scatter clock by `dt` seconds and applies the resulting
 * mode to all non-frightened, non-eaten enemies.
 *
 * Returns the mutated `clock` (same reference).
 *
 * Requirements: 2.4
 */
export function updateChaseScatterPhase(
  clock: ChaseScatterClock,
  enemies: EnemyState[],
  dt: number,
  level: number,
  maze?: MazeLayout,
  kiroState?: KiroState,
): ChaseScatterClock {
  if (dt <= 0) return clock;

  const phases = getPhasesForLevel(level);
  clock.phaseTimer += dt;

  // Advance through phases as the timer overflows each phase duration.
  while (clock.phaseIndex < phases.length - 1) {
    const currentPhase = phases[clock.phaseIndex];
    if (clock.phaseTimer < currentPhase.duration) break;
    clock.phaseTimer -= currentPhase.duration;
    clock.phaseIndex += 1;
  }

  // Apply the current mode to all eligible enemies.
  const currentMode = phases[clock.phaseIndex].mode;
  // With maze + Kiro known, enemies close to Kiro keep their heading on a flip
  // instead of making a U-turn that looks like running away.
  let kiroMap: Uint16Array | null = null;
  for (const enemy of enemies) {
    if (enemy.mode === 'frightened' || enemy.mode === 'eaten') continue;
    // Track a mode change so enemies reverse direction.
    if (enemy.mode !== currentMode) {
      enemy.mode = currentMode;
      enemy.priorMode = currentMode;
      // Reverse direction on mode change (design §5: "no reversals except on mode change").
      if (maze && kiroState) {
        kiroMap ??= buildDistMap(maze, snapToPassable(maze, kiroState.tileX, kiroState.tileY));
        const cols = maze.tiles[0]?.length ?? 0;
        if (tileDist(kiroMap, cols, enemy.tileX, enemy.tileY) <= PHASE_FLIP_KEEP_HEADING_STEPS) continue;
      }
      enemy.currentDirection = reverseDirection(enemy.currentDirection);
    }
  }

  return clock;
}

// ---------------------------------------------------------------------------
// Ghost release countdown
// ---------------------------------------------------------------------------

/** Level 1 base release timers in seconds (from PacManEnemy.ts). */
const BASE_RELEASE_TIMERS: Record<string, number> = {
  blinky: 0,
  pinky:  3,
  inky:   8,
  clyde:  15,
};

const RELEASE_TIMER_REDUCTION_PER_LEVEL = 0.12; // ~12% per level

/**
 * Returns the release timer (seconds) for a given enemy and level.
 *
 * Each level beyond level 1 reduces the timer by ~12%, down to a minimum of 0.
 *
 * Requirements: 2.3
 */
export function releaseTimerForLevel(enemyId: string, level: number): number {
  const base = BASE_RELEASE_TIMERS[enemyId] ?? 0;
  const factor = Math.pow(1 - RELEASE_TIMER_REDUCTION_PER_LEVEL, level - 1);
  return Math.max(0, base * factor);
}

/**
 * Counts down each in-house enemy's release timer by `dt` seconds.
 * When a timer reaches 0 the enemy stays in the Ghost House until
 * `updateEnemyMovement` moves it along the exit path.
 *
 * Requirements: 2.3
 */
export function updateGhostRelease(
  enemies: EnemyState[],
  dt: number,
  _level: number,
): void {
  for (const enemy of enemies) {
    if (enemy.releaseTimer > 0 && isInsideGhostHouse(enemy)) {
      enemy.releaseTimer = Math.max(0, enemy.releaseTimer - dt);
    }
  }
}

// ---------------------------------------------------------------------------
// Passability helpers (enemies can traverse ghost-house tiles)
// ---------------------------------------------------------------------------

/**
 * Returns true if `(tileX, tileY)` is passable for a regular (non-ghost-house)
 * entity — mirrors the existing `isPassable` above but also allows `ghost-house`.
 */
function isPassableForEnemy(maze: MazeLayout, tileX: number, tileY: number): boolean {
  const rows = maze.tiles.length;
  const cols = maze.tiles[0]?.length ?? 0;
  if (tileX < 0 || tileX >= cols || tileY < 0 || tileY >= rows) return false;
  const tile = maze.tiles[tileY][tileX];
  return (
    tile === 'empty' ||
    tile === 'dot' ||
    tile === 'power-pellet' ||
    tile === 'ghost-pellet' ||
    tile === 'ghost-house'
  );
}

/** Returns true if the enemy is currently inside the Ghost House enclosure. */
function isInsideGhostHouse(enemy: EnemyState): boolean {
  const { houseLeft, houseTop } = getActiveGeometry();
  return (
    enemy.tileX >= houseLeft &&
    enemy.tileX <= houseLeft + 3 &&
    enemy.tileY >= houseTop &&
    enemy.tileY <= houseTop + 1
  );
}

/** Returns true if the enemy is on the Ghost House exit tile or above it. */
function isAtOrAboveExit(enemy: EnemyState): boolean {
  return enemy.tileX === ghostHouseExitCol() && enemy.tileY <= ghostHouseExit().y;
}

// ---------------------------------------------------------------------------
// Direction helpers (local copies to avoid circular dependencies)
// ---------------------------------------------------------------------------

function dirDelta(dir: Direction): { dx: number; dy: number } {
  switch (dir) {
    case 'up':    return { dx:  0, dy: -1 };
    case 'down':  return { dx:  0, dy:  1 };
    case 'left':  return { dx: -1, dy:  0 };
    case 'right': return { dx:  1, dy:  0 };
  }
}

function reverseDirection(dir: Direction): Direction {
  switch (dir) {
    case 'up':    return 'down';
    case 'down':  return 'up';
    case 'left':  return 'right';
    case 'right': return 'left';
  }
}

const ALL_DIRECTIONS: Direction[] = ['up', 'down', 'left', 'right'];

// ---------------------------------------------------------------------------
// Path distance (BFS) — tunnel pair is an edge
// ---------------------------------------------------------------------------

const UNREACHABLE = 0xffff;

/** A reversal is allowed when the best forward path is this many steps longer than going back. */
const REVERSE_GAIN_STEPS = 4;

/** On a chase/scatter flip an enemy within this many path steps of Kiro keeps its heading. */
const PHASE_FLIP_KEEP_HEADING_STEPS = 10;

/**
 * The tile an enemy ends up on when it steps from `(x, y)` in `dir`, or null
 * when blocked. Entering a tunnel endpoint lands on the paired endpoint
 * (mirrors the teleport in `_moveInMaze`).
 */
function stepTile(
  maze: MazeLayout,
  x: number,
  y: number,
  dir: Direction,
): { x: number; y: number } | null {
  const { dx, dy } = dirDelta(dir);
  const nx = x + dx;
  const ny = y + dy;
  const pair = findTunnelPair(maze, nx, ny);
  if (pair !== null) return pair;
  return isPassableForEnemy(maze, nx, ny) ? { x: nx, y: ny } : null;
}

/** Nearest enemy-passable tile to `(x, y)` (clamped to the grid), BFS through walls. */
function snapToPassable(maze: MazeLayout, x: number, y: number): { x: number; y: number } {
  const rows = maze.tiles.length;
  const cols = maze.tiles[0]?.length ?? 0;
  const sx = Math.min(cols - 1, Math.max(0, x));
  const sy = Math.min(rows - 1, Math.max(0, y));
  if (isPassableForEnemy(maze, sx, sy)) return { x: sx, y: sy };
  const seen = new Uint8Array(rows * cols);
  const queue: number[] = [sy * cols + sx];
  seen[queue[0]] = 1;
  for (let head = 0; head < queue.length; head++) {
    const cx = queue[head] % cols;
    const cy = (queue[head] - cx) / cols;
    for (const dir of ALL_DIRECTIONS) {
      const { dx, dy } = dirDelta(dir);
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows || seen[ny * cols + nx]) continue;
      if (isPassableForEnemy(maze, nx, ny)) return { x: nx, y: ny };
      seen[ny * cols + nx] = 1;
      queue.push(ny * cols + nx);
    }
  }
  return { x: sx, y: sy };
}

/** Index of a heading inside a distance map: `(y * cols + x) * 4 + DIR_INDEX[dir]`. */
const DIR_INDEX: Record<Direction, number> = { up: 0, down: 1, left: 2, right: 3 };

/**
 * Walking distance to `target` for every (tile, heading) pair, where heading is
 * the direction the enemy arrived with. Paths follow the game's own rules: no
 * immediate reversal (except at a dead end) and the tunnel pair is an edge. So
 * the value is the length of the path the enemy would really have to walk,
 * not the unconstrained shortest path. Unreachable states hold `UNREACHABLE`.
 *
 * One backward BFS over at most 64x64x4 states; called only at tile decisions.
 */
function buildDistMap(maze: MazeLayout, target: { x: number; y: number }): Uint16Array {
  const rows = maze.tiles.length;
  const cols = maze.tiles[0]?.length ?? 0;
  const dist = new Uint16Array(rows * cols * 4).fill(UNREACHABLE);
  if (target.x < 0 || target.x >= cols || target.y < 0 || target.y >= rows) return dist;
  const queue: number[] = [];
  for (let d = 0; d < 4; d++) {
    const state = (target.y * cols + target.x) * 4 + d;
    dist[state] = 0;
    queue.push(state);
  }
  for (let head = 0; head < queue.length; head++) {
    const state = queue[head];
    const e = ALL_DIRECTIONS[state & 3];
    const cell = state >> 2;
    const cx = cell % cols;
    const cy = (cell - cx) / cols;
    const { dx, dy } = dirDelta(e);
    const pair = findTunnelPair(maze, cx, cy);
    // Predecessor tiles: the tile behind us, or behind our tunnel partner.
    for (const base of pair ? [{ x: cx, y: cy }, pair] : [{ x: cx, y: cy }]) {
      const px = base.x - dx;
      const py = base.y - dy;
      if (px < 0 || px >= cols || py < 0 || py >= rows) continue;
      if (!isPassableForEnemy(maze, px, py)) continue;
      const landed = stepTile(maze, px, py, e);
      if (landed === null || landed.x !== cx || landed.y !== cy) continue;
      for (const d of ALL_DIRECTIONS) {
        const idx = (py * cols + px) * 4 + DIR_INDEX[d];
        if (dist[idx] !== UNREACHABLE) continue;
        // Arriving at (px, py) heading d, the move e is legal unless it reverses d,
        // and a reversal is legal only at a dead end.
        if (e === reverseDirection(d) && !isDeadEnd(maze, px, py, d)) continue;
        dist[idx] = dist[state] + 1;
        queue.push(idx);
      }
    }
  }
  return dist;
}

/** True when an enemy arriving at `(x, y)` heading `heading` has no non-reversing move. */
function isDeadEnd(maze: MazeLayout, x: number, y: number, heading: Direction): boolean {
  const back = reverseDirection(heading);
  return ALL_DIRECTIONS.every((d) => d === back || stepTile(maze, x, y, d) === null);
}

/** Shortest walking distance from a tile to the target, whatever the heading. */
function tileDist(dist: Uint16Array, cols: number, x: number, y: number): number {
  const base = (y * cols + x) * 4;
  return Math.min(dist[base], dist[base + 1], dist[base + 2], dist[base + 3]);
}

// ---------------------------------------------------------------------------
// Pathfinding — pick the move with the shortest walking distance to target
// ---------------------------------------------------------------------------

/**
 * Returns the direction the enemy should take from its current tile:
 *   - Enumerate the four neighbor tiles (tunnel endpoints lead to their pair).
 *   - Exclude walls / out-of-bounds tiles.
 *   - Pick the move whose real path (no-reversal rule, tunnels included) to
 *     `targetTile` is shortest (ties: smaller straight-line distance, then
 *     up/down/left/right order).
 *   - Reversal is excluded unless the best forward path is at least
 *     `REVERSE_GAIN_STEPS` longer than the path back, or no forward move exists.
 *
 * `targetTile` is snapped to the nearest passable tile. Pass `distMap` (built
 * for that snapped target) to skip the BFS.
 *
 * Requirements: 2.2
 */
function chooseDirection(
  maze: MazeLayout,
  tileX: number,
  tileY: number,
  fromDir: Direction,
  targetTile: { x: number; y: number },
  distMap?: Uint16Array,
): Direction {
  const reverseDir = reverseDirection(fromDir);
  const target = snapToPassable(maze, targetTile.x, targetTile.y);
  const cols = maze.tiles[0]?.length ?? 0;
  const dist = distMap ?? buildDistMap(maze, target);

  let bestDir: Direction = fromDir;
  let bestPath = Infinity;
  let bestEuclid = Infinity;
  let reversePath: number | null = null;
  let hasForward = false;

  for (const dir of ALL_DIRECTIONS) {
    const n = stepTile(maze, tileX, tileY, dir);
    if (n === null) continue;
    const path = dist[(n.y * cols + n.x) * 4 + DIR_INDEX[dir]];
    if (dir === reverseDir) {
      reversePath = path;
      continue;
    }
    hasForward = true;
    const euclid = (n.x - target.x) ** 2 + (n.y - target.y) ** 2;
    if (path < bestPath || (path === bestPath && euclid < bestEuclid)) {
      bestPath = path;
      bestEuclid = euclid;
      bestDir = dir;
    }
  }

  if (!hasForward) {
    // Dead end — allow reversal.
    return reverseDir;
  }
  if (reversePath !== null && reversePath !== UNREACHABLE && bestPath - reversePath >= REVERSE_GAIN_STEPS) {
    return reverseDir;
  }
  return bestDir;
}

/**
 * Picks the next direction for an enemy at a tile decision: builds the mode's
 * target (snapped to a passable tile; Kiro's own tile too, so Ghost Mode inside
 * a wall targets the nearest open tile) and runs `chooseDirection`.
 */
function planDirection(
  maze: MazeLayout,
  enemy: EnemyState,
  kiroState: KiroState,
  allEnemies: EnemyState[],
): Direction {
  if (enemy.mode !== 'chase') {
    const target = computeTargetTile(enemy, kiroState, allEnemies);
    return chooseDirection(maze, enemy.tileX, enemy.tileY, enemy.currentDirection, target);
  }
  const cols = maze.tiles[0]?.length ?? 0;
  const kiroTile = snapToPassable(maze, kiroState.tileX, kiroState.tileY);
  const kiroMap = buildDistMap(maze, kiroTile);
  const kiro =
    kiroTile.x === kiroState.tileX && kiroTile.y === kiroState.tileY
      ? kiroState
      : { ...kiroState, tileX: kiroTile.x, tileY: kiroTile.y };
  const pathToKiro = tileDist(kiroMap, cols, enemy.tileX, enemy.tileY);
  const raw = enemy.personality.getTargetTile(
    enemy,
    kiro,
    allEnemies,
    pathToKiro === UNREACHABLE ? undefined : pathToKiro,
  );
  const target = snapToPassable(maze, raw.x, raw.y);
  const direct = target.x === kiroTile.x && target.y === kiroTile.y;
  return chooseDirection(maze, enemy.tileX, enemy.tileY, enemy.currentDirection, target, direct ? kiroMap : undefined);
}

// ---------------------------------------------------------------------------
// Ghost House exit path
// ---------------------------------------------------------------------------

/**
 * Chooses a direction that moves the enemy toward the Ghost House exit.
 *
 * Exit sequence:
 *   1. If not already in the exit column, move horizontally toward col 13.
 *   2. Once aligned, move up until reaching the exit tile.
 *
 * Requirements: 2.3
 */
function chooseExitDirection(enemy: EnemyState): Direction {
  if (enemy.tileX < ghostHouseExitCol()) return 'right';
  if (enemy.tileX > ghostHouseExitCol()) return 'left';
  // Aligned — move up.
  return 'up';
}

// ---------------------------------------------------------------------------
// Scatter corner lookup
// ---------------------------------------------------------------------------

function scatterCorner(id: string): { x: number; y: number } {
  return (SCATTER_CORNERS as Record<string, { x: number; y: number }>)[id] ?? { x: 0, y: 0 };
}

// ---------------------------------------------------------------------------
// Per-enemy movement tick
// ---------------------------------------------------------------------------

/**
 * Advances one enemy's movement by `dt` seconds.
 *
 * The enemy state is mutated in place (consistent with Kiro's updateKiroMovement).
 *
 * Requirements: 2.2, 2.3, 2.4
 */
export function updateEnemyMovement(
  enemy: EnemyState,
  maze: MazeLayout,
  kiroState: KiroState,
  allEnemies: EnemyState[],
  dt: number,
  level: number,
): void {
  if (dt <= 0) return;

  // Determine effective speed (tiles/s).
  const levelMult = Math.min(ENEMY_MAX_SPEED_MULT, 1.0 + ENEMY_SPEED_INCREMENT * (level - 1));
  const speedMult = enemy.speedMultiplier * levelMult;
  const speedTilesPerSec = BASE_ENEMY_SPEED * speedMult;
  const pixelStep = speedTilesPerSec * TILE_SIZE * dt;

  // --- Ghost House: waiting for release ---
  if (isInsideGhostHouse(enemy) && enemy.releaseTimer > 0) {
    // Bounce left-right inside the house to show visual activity.
    _bounceInsideHouse(enemy, maze, pixelStep);
    return;
  }

  // --- Ghost House: exiting ---
  if (isInsideGhostHouse(enemy) && enemy.releaseTimer === 0) {
    _moveAlongExitPath(enemy, maze, pixelStep);
    return;
  }

  // --- Eaten: returning to Ghost House ---
  if (enemy.mode === 'eaten') {
    _moveTowardGhostHouse(enemy, maze, pixelStep);
    return;
  }

  // --- Normal maze movement (chase / scatter / frightened) ---
  _moveInMaze(enemy, maze, kiroState, allEnemies, pixelStep);
}

// ---------------------------------------------------------------------------
// Sub-movement helpers
// ---------------------------------------------------------------------------

/**
 * Moves enemy pixel-by-pixel along its current direction, bouncing at walls
 * within the Ghost House interior while awaiting release.
 */
function _bounceInsideHouse(enemy: EnemyState, _maze: MazeLayout, pixelStep: number): void {
  // Simple horizontal bounce between col 12 (left wall) and col 15 (right wall).
  // The enemy starts with direction 'left'; flip on hitting interior bounds.
  const axis = movingAxis(enemy.currentDirection);
  if (axis !== 'x') {
    // Should not happen but guard against stale direction.
    enemy.currentDirection = 'left';
  }

  const sign = axisSign(enemy.currentDirection);
  enemy.pixelOffsetX += sign * pixelStep;

  // Clamp and reverse direction when reaching the interior walls (cols 12–15).
  const leftBound  = -(TILE_SIZE / 2); // col 12 interior left edge
  const rightBound =  (TILE_SIZE / 2); // col 14-15 boundary relative to col 13
  if (enemy.pixelOffsetX <= leftBound) {
    enemy.pixelOffsetX = leftBound;
    enemy.currentDirection = 'right';
  } else if (enemy.pixelOffsetX >= rightBound) {
    enemy.pixelOffsetX = rightBound;
    enemy.currentDirection = 'left';
  }
}

/**
 * Moves the enemy along the fixed Ghost House exit path.
 * Returns once the enemy has reached the exit tile.
 */
function _moveAlongExitPath(enemy: EnemyState, _maze: MazeLayout, pixelStep: number): void {
  let remaining = pixelStep;

  while (remaining > 0) {
    // Pick the next exit direction based on current position.
    const exitDir = chooseExitDirection(enemy);
    enemy.currentDirection = exitDir;

    const axis = movingAxis(exitDir);
    const sign = axisSign(exitDir);
    const currentOffset = axis === 'x' ? enemy.pixelOffsetX : enemy.pixelOffsetY;
    const progress = Math.abs(currentOffset);
    const distToNextBoundary = TILE_SIZE - progress;
    const step = Math.min(remaining, distToNextBoundary);
    remaining -= step;

    if (axis === 'x') {
      enemy.pixelOffsetX += sign * step;
    } else {
      enemy.pixelOffsetY += sign * step;
    }

    const newProgress = Math.abs(axis === 'x' ? enemy.pixelOffsetX : enemy.pixelOffsetY);

    if (newProgress >= TILE_SIZE) {
      const excess = newProgress - TILE_SIZE;
      const { dx, dy } = dirDelta(exitDir);
      const nextX = enemy.tileX + dx;
      const nextY = enemy.tileY + dy;

      enemy.pixelOffsetX = 0;
      enemy.pixelOffsetY = 0;
      enemy.tileX = nextX;
      enemy.tileY = nextY;

      remaining += excess;

      // Check if we have fully exited.
      if (isAtOrAboveExit(enemy)) {
        // Snap to the exit tile and transition to normal mode.
        enemy.tileX = ghostHouseExit().x;
        enemy.tileY = ghostHouseExit().y;
        enemy.pixelOffsetX = 0;
        enemy.pixelOffsetY = 0;
        // The enemy enters the maze in scatter mode (will be overridden by clock).
        enemy.mode = enemy.priorMode;
        enemy.currentDirection = 'left';
        return;
      }
    }
  }
}

/**
 * Moves an eaten enemy back toward the Ghost House entrance tile (col 13, row 11).
 * Uses greedy pathfinding targeting the exit tile.  On arrival, resets to scatter.
 */
function _moveTowardGhostHouse(enemy: EnemyState, maze: MazeLayout, pixelStep: number): void {
  // Move at double speed (eaten ghosts race back in classic Pac-Man).
  _moveEntityAlongPath(enemy, maze, { ...ghostHouseExit() }, pixelStep * 2);

  if (enemy.tileX === ghostHouseExit().x && enemy.tileY === ghostHouseExit().y) {
    // Re-enter the Ghost House and reset.
    enemy.mode = 'scatter';
    enemy.priorMode = 'scatter';
    enemy.speedMultiplier = 1.0;
    enemy.frightenedTimer = 0;
    enemy.releaseTimer = 0; // re-release immediately (matches classic Pac-Man)
    enemy.pixelOffsetX = 0;
    enemy.pixelOffsetY = 0;
  }
}

/**
 * Generic greedy path movement that moves `enemy` toward `targetTile` by
 * up to `pixelStep` pixels.  Direction is chosen at each tile boundary.
 */
function _moveEntityAlongPath(
  enemy: EnemyState,
  maze: MazeLayout,
  targetTile: { x: number; y: number },
  pixelStep: number,
): void {
  let remaining = pixelStep;

  while (remaining > 0) {
    const axis = movingAxis(enemy.currentDirection);
    const sign = axisSign(enemy.currentDirection);
    const currentOffset = axis === 'x' ? enemy.pixelOffsetX : enemy.pixelOffsetY;
    const progress = Math.abs(currentOffset);
    const distToNextBoundary = TILE_SIZE - progress;
    const step = Math.min(remaining, distToNextBoundary);
    remaining -= step;

    if (axis === 'x') {
      enemy.pixelOffsetX += sign * step;
    } else {
      enemy.pixelOffsetY += sign * step;
    }

    const newProgress = Math.abs(axis === 'x' ? enemy.pixelOffsetX : enemy.pixelOffsetY);

    if (newProgress >= TILE_SIZE) {
      const excess = newProgress - TILE_SIZE;
      const { dx, dy } = dirDelta(enemy.currentDirection);
      const nextX = enemy.tileX + dx;
      const nextY = enemy.tileY + dy;

      enemy.pixelOffsetX = 0;
      enemy.pixelOffsetY = 0;
      enemy.tileX = nextX;
      enemy.tileY = nextY;
      remaining += excess;

      // Choose new direction at the tile boundary.
      enemy.currentDirection = chooseDirection(
        maze,
        enemy.tileX,
        enemy.tileY,
        enemy.currentDirection,
        targetTile,
      );
    }
  }
}

/**
 * Moves the enemy through the main maze using greedy pathfinding toward its
 * current mode's target tile.
 */
function _moveInMaze(
  enemy: EnemyState,
  maze: MazeLayout,
  kiroState: KiroState,
  allEnemies: EnemyState[],
  pixelStep: number,
): void {
  let remaining = pixelStep;

  while (remaining > 0) {
    // At a tile centre, never head into a wall: the direction may have been
    // set from outside (chase/scatter reversal, leaving the Ghost House).
    // Without this check the enemy slid into the wall, snapped back, and
    // repeated forever.
    if (enemy.pixelOffsetX === 0 && enemy.pixelOffsetY === 0 && !canEnemyAdvance(maze, enemy)) {
      enemy.currentDirection = planDirection(maze, enemy, kiroState, allEnemies);
      if (!canEnemyAdvance(maze, enemy)) return; // boxed in: wait
    }

    const axis = movingAxis(enemy.currentDirection);
    const sign = axisSign(enemy.currentDirection);
    const currentOffset = axis === 'x' ? enemy.pixelOffsetX : enemy.pixelOffsetY;

    // After a reversal the enemy heads back toward its tile centre: stop
    // there first, so the centre check above can pick a valid direction.
    if (currentOffset !== 0 && Math.sign(currentOffset) !== sign) {
      const back = Math.min(remaining, Math.abs(currentOffset));
      remaining -= back;
      const next = Math.abs(currentOffset) - back < 1e-9 ? 0 : currentOffset + sign * back;
      if (axis === 'x') enemy.pixelOffsetX = next;
      else enemy.pixelOffsetY = next;
      continue;
    }

    const progress = Math.abs(currentOffset);
    const distToNextBoundary = TILE_SIZE - progress;
    const step = Math.min(remaining, distToNextBoundary);
    remaining -= step;

    if (axis === 'x') {
      enemy.pixelOffsetX += sign * step;
    } else {
      enemy.pixelOffsetY += sign * step;
    }

    const newProgress = Math.abs(axis === 'x' ? enemy.pixelOffsetX : enemy.pixelOffsetY);

    if (newProgress >= TILE_SIZE) {
      const excess = newProgress - TILE_SIZE;
      const { dx, dy } = dirDelta(enemy.currentDirection);
      const nextX = enemy.tileX + dx;
      const nextY = enemy.tileY + dy;

      enemy.pixelOffsetX = 0;
      enemy.pixelOffsetY = 0;

      // Tunnel wraparound.
      const tunnelDest = findTunnelPair(maze, nextX, nextY);
      if (tunnelDest !== null) {
        enemy.tileX = tunnelDest.x;
        enemy.tileY = tunnelDest.y;
        remaining += excess;
        continue;
      }

      // Advance tile. (Only reachable after a mid-tile direction change;
      // the centre check above re-chooses the direction next iteration.)
      if (!isPassableForEnemy(maze, nextX, nextY)) {
        remaining += excess;
        continue;
      }

      enemy.tileX = nextX;
      enemy.tileY = nextY;
      remaining += excess;

      // Choose next direction toward the mode's target.
      enemy.currentDirection = planDirection(maze, enemy, kiroState, allEnemies);
    }
  }
}

/** True when the tile ahead of the enemy (in its current direction) can be entered. */
function canEnemyAdvance(maze: MazeLayout, enemy: EnemyState): boolean {
  const { dx, dy } = dirDelta(enemy.currentDirection);
  const nx = enemy.tileX + dx;
  const ny = enemy.tileY + dy;
  return findTunnelPair(maze, nx, ny) !== null || isPassableForEnemy(maze, nx, ny);
}

// ---------------------------------------------------------------------------
// Target tile computation
// ---------------------------------------------------------------------------

/**
 * Returns the target tile for an enemy given its current mode.
 *
 *  - chase:      personality-defined target tile
 *  - scatter:    scatter corner for this enemy
 *  - frightened: a pseudo-random tile (naive: just reverse direction; a full
 *                random walk is added in FrightenedSystem but we provide a
 *                default scatter-corner target here as a fallback)
 *  - eaten:      Ghost House exit (handled before calling this)
 *
 * Requirements: 2.2
 */
function computeTargetTile(
  enemy: EnemyState,
  kiroState: KiroState,
  allEnemies: EnemyState[],
): { x: number; y: number } {
  switch (enemy.mode) {
    case 'chase':
      return enemy.personality.getTargetTile(enemy, kiroState, allEnemies);
    case 'scatter':
      return scatterCorner(enemy.id);
    case 'frightened':
      // No specific target in frightened mode — enemies wander.
      // Return the scatter corner as a fallback; FrightenedSystem can override.
      return scatterCorner(enemy.id);
    case 'eaten':
      return { ...ghostHouseExit() };
  }
}
