/**
 * Device-fixed maze support (Requirement 20): the maze stays fixed to the
 * screen while the phone rotates, and characters and UI are turned upright.
 *
 * Rotation `rot` is how far the device is turned clockwise from its natural
 * orientation (Android OrientationEventListener convention): 90 means the
 * device's left edge is at the top. Content fixed to the screen then looks
 * turned clockwise by `rot` to the viewer.
 *
 * All functions are pure.
 */

import type { Direction } from '@core';

export type Rotation = 0 | 90 | 180 | 270;

const ROTATIONS: Rotation[] = [0, 90, 180, 270];

/** Quadrant switches only when the reading is this close to the new quadrant. */
export const ROTATION_SNAP_DEGREES = 30;

/**
 * Turns a raw sensor angle (0–359, or negative when unknown / flat) into a
 * rotation, with hysteresis: the result changes only when `deg` is within
 * ROTATION_SNAP_DEGREES of another quadrant's centre.
 */
export function quantizeRotation(deg: number, current: Rotation): Rotation {
  if (!Number.isFinite(deg) || deg < 0) return current;
  const d = ((deg % 360) + 360) % 360;
  const nearest = ROTATIONS[Math.round(d / 90) % 4];
  if (nearest === current) return current;
  const diff = Math.abs(((d - nearest + 540) % 360) - 180);
  return diff <= ROTATION_SNAP_DEGREES ? nearest : current;
}

/** Parses `?rot=` style values; anything else gives null. */
export function parseRotation(text: string | null | undefined): Rotation | null {
  const n = Number(text);
  return (ROTATIONS as number[]).includes(n) && text !== null && text !== '' ? (n as Rotation) : null;
}

const CLOCKWISE: Direction[] = ['up', 'right', 'down', 'left'];

/** The direction the viewer sees for a maze (screen) direction. */
export function perceivedDirection(dir: Direction, rot: Rotation): Direction {
  return CLOCKWISE[(CLOCKWISE.indexOf(dir) + rot / 90) % 4];
}

/** Canvas rotation (radians) that makes a sprite look upright to the viewer. */
export function spriteAngle(rot: Rotation): number {
  return (-rot * Math.PI) / 180;
}

/**
 * Transform from the viewer's frame (origin at the viewer's top-left, x to
 * the viewer's right, y down) to canvas coordinates of a W×H area, as
 * `ctx.transform(a, b, c, d, e, f)` arguments, plus the viewer-frame size.
 */
export function userFrame(
  rot: Rotation,
  W: number,
  H: number,
): { a: number; b: number; c: number; d: number; e: number; f: number; width: number; height: number } {
  switch (rot) {
    case 90:
      return { a: 0, b: -1, c: 1, d: 0, e: 0, f: H, width: H, height: W };
    case 180:
      return { a: -1, b: 0, c: 0, d: -1, e: W, f: H, width: W, height: H };
    case 270:
      return { a: 0, b: 1, c: -1, d: 0, e: W, f: 0, width: H, height: W };
    default:
      return { a: 1, b: 0, c: 0, d: 1, e: 0, f: 0, width: W, height: H };
  }
}

/**
 * Maps a point of the W×H canvas area to the viewer's frame (the inverse of
 * `userFrame`, whose linear part is a rotation).
 */
export function toUserFrame(rot: Rotation, W: number, H: number, x: number, y: number): { x: number; y: number } {
  const f = userFrame(rot, W, H);
  const dx = x - f.e;
  const dy = y - f.f;
  return { x: f.a * dx + f.b * dy, y: f.c * dx + f.d * dy };
}

/** Tiles across the shorter screen side for the screen-filling maze. */
export const FILL_SHORT_SIDE_TILES = 20;

/**
 * Maze dimensions that fill a `viewW × viewH` screen: FILL_SHORT_SIDE_TILES
 * across the shorter side and as many whole tiles of the same size as fit
 * along the longer side. Columns are even (the maze is mirrored) and rows
 * odd (no double bottom wall); each side is clamped to 8–64.
 */
export function fillMazeSize(
  viewW: number,
  viewH: number,
  shortTiles = FILL_SHORT_SIDE_TILES,
): { cols: number; rows: number } {
  const tile = Math.min(Math.max(1, viewW), Math.max(1, viewH)) / shortTiles;
  return fillMazeForTile(viewW, viewH, tile);
}
/**
 * Maze dimensions that fill a `viewW × viewH` area with whole tiles of
 * `tilePx` pixels: as many as fit on each side. Columns are even, rows odd,
 * each side clamped to 8–64 (so a very small area shrinks the tiles instead).
 */
export function fillMazeForTile(viewW: number, viewH: number, tilePx: number): { cols: number; rows: number } {
  const clamp = (n: number) => Math.max(8, Math.min(64, n));
  const w = Math.max(1, viewW);
  const h = Math.max(1, viewH);
  const tile = Math.max(1, tilePx);
  let cols = clamp(Math.floor(w / tile + 1e-9));
  const rows = clamp(Math.floor(h / tile + 1e-9));
  // (rows is made odd below.)
  let r = rows;
  if (cols % 2 === 1) cols -= 1;
  // An even row count leaves a double wall at the bottom (the lattice uses
  // odd rows), so use one row fewer.
  if (r % 2 === 0) r -= 1;
  return { cols: Math.max(8, cols), rows: Math.max(9, r) };
}
