/**
 * Active maze geometry.
 *
 * Systems that need maze-dependent anchors (Ghost House position, exit tile,
 * scatter corners) read them from here instead of using fixed constants.
 * GameCore calls `setActiveGeometry` whenever it generates a maze. The default
 * is the large preset, so code that never sets it behaves as before.
 *
 * Only one GameCore (one maze size) is supported at a time.
 *
 * Zero platform imports.
 */

import { MAZE_COLS, MAZE_ROWS } from './config.js';

export interface MazeGeometry {
  cols: number;
  rows: number;
  /** Left column of the Ghost House interior (4 tiles wide). */
  houseLeft: number;
  /** Top row of the Ghost House interior (2 tiles tall). */
  houseTop: number;
  /** Tile just above the Ghost House that enemies walk to when leaving. */
  exit: { x: number; y: number };
}

/** Derives geometry from the grid size and the Ghost House bounds (incl. walls). */
export function deriveGeometry(
  cols: number,
  rows: number,
  bounds: { x: number; y: number; width: number; height: number },
): MazeGeometry {
  return {
    cols,
    rows,
    houseLeft: bounds.x + 1,
    houseTop: bounds.y + 1,
    exit: { x: bounds.x + 2, y: bounds.y - 1 },
  };
}

const LARGE_DEFAULT: MazeGeometry = deriveGeometry(MAZE_COLS, MAZE_ROWS, {
  x: 11,
  y: 12,
  width: 6,
  height: 4,
});

let active: MazeGeometry = LARGE_DEFAULT;

export function setActiveGeometry(g: MazeGeometry): void {
  active = g;
}

export function getActiveGeometry(): MazeGeometry {
  return active;
}

/** Restores the default (large) geometry. Intended for tests. */
export function resetActiveGeometry(): void {
  active = LARGE_DEFAULT;
}
