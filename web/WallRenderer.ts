/**
 * WallRenderer: draws maze walls as neon outlines, classic Pac-Man style.
 *
 * Each connected wall area gets a translucent fill and a glowing outline
 * drawn slightly inside its boundary. Only edges that face a non-wall tile
 * are outlined, so a large wall block reads as one shape (no per-tile seams).
 *
 * computeWallOutline is pure and takes only the tile grid (no color), so two
 * Themes produce identical wall geometry (Req 13.18, 13.19). drawWalls applies
 * the theme's wallColor and optional mazeTileSet texture (Req 13.22).
 * All coordinates are logical units.
 */

import { TILE_SIZE } from '@core';
import type { TileState } from '@core';

/** Distance of the outline from the wall's boundary, inside the wall. */
export const WALL_INSET = 3;
export const WALL_STROKE_WIDTH = 2;
export const WALL_GLOW_BLUR = 6;
export const WALL_FILL_ALPHA = 0.18;
export const WALL_TEXTURE_ALPHA = 0.3;

/** One straight piece of wall outline, in logical units (maze origin). */
export interface WallEdge {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

const SIDES = [
  { nx: 0, ny: -1 }, // top
  { nx: 0, ny: 1 }, // bottom
  { nx: -1, ny: 0 }, // left
  { nx: 1, ny: 0 }, // right
] as const;

/**
 * Outline segments for all wall tiles. A wall tile side is outlined when the
 * neighbour on that side is not a wall (tiles outside the grid count as wall,
 * so the outer border is outlined only on its inner side). Each segment ends
 * are adjusted so outlines meet at convex and concave corners.
 */
export function computeWallOutline(tiles: readonly (readonly TileState[])[]): WallEdge[] {
  const rows = tiles.length;
  const cols = tiles[0]?.length ?? 0;
  const isWall = (x: number, y: number): boolean =>
    x < 0 || y < 0 || x >= cols || y >= rows || tiles[y][x] === 'wall';
  const half = TILE_SIZE / 2;
  const edges: WallEdge[] = [];

  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (tiles[y][x] !== 'wall') continue;
      const cx = x * TILE_SIZE + half;
      const cy = y * TILE_SIZE + half;
      for (const { nx, ny } of SIDES) {
        if (isWall(x + nx, y + ny)) continue;
        // Along-edge direction (perpendicular to the normal).
        const tx = -ny;
        const ty = nx;
        // Line centre: offset from tile centre toward the open side.
        const lx = cx + nx * (half - WALL_INSET);
        const ly = cy + ny * (half - WALL_INSET);
        const extent = (sign: 1 | -1): number => {
          const ax = x + sign * tx;
          const ay = y + sign * ty;
          if (!isWall(ax, ay)) return half - WALL_INSET; // convex corner
          if (isWall(ax + nx, ay + ny)) return half + WALL_INSET; // concave corner
          return half; // straight run continues into the next tile
        };
        const e1 = extent(-1);
        const e2 = extent(1);
        edges.push({
          x1: lx - tx * e1,
          y1: ly - ty * e1,
          x2: lx + tx * e2,
          y2: ly + ty * e2,
        });
      }
    }
  }
  return edges;
}

/**
 * Draws walls: translucent fill over all wall tiles, then the glowing outline
 * in `wallColor`. `oy` is the vertical offset (HUD height). When `texture` is
 * given it is drawn clipped to the wall cells at 30% alpha. Canvas state is
 * restored afterwards.
 */
export function drawWalls(
  ctx: CanvasRenderingContext2D,
  tiles: readonly (readonly TileState[])[],
  wallColor: string,
  oy: number,
  texture?: HTMLImageElement,
): void {
  ctx.save();

  // Fill: one path of abutting tile rects, so blocks have no seams.
  ctx.beginPath();
  tiles.forEach((row, y) =>
    row.forEach((tile, x) => {
      if (tile === 'wall') ctx.rect(x * TILE_SIZE, oy + y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
    }),
  );
  ctx.globalAlpha = WALL_FILL_ALPHA;
  ctx.fillStyle = wallColor;
  ctx.fill();

  if (texture && texture.naturalWidth > 0 && texture.naturalHeight > 0) {
    ctx.save();
    ctx.clip();
    ctx.globalAlpha = WALL_TEXTURE_ALPHA;
    const size = texture.naturalHeight;
    tiles.forEach((row, y) =>
      row.forEach((tile, x) => {
        if (tile === 'wall') {
          ctx.drawImage(texture, 0, 0, size, size, x * TILE_SIZE, oy + y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
        }
      }),
    );
    ctx.restore();
  }

  // Outline with glow.
  ctx.beginPath();
  for (const e of computeWallOutline(tiles)) {
    ctx.moveTo(e.x1, oy + e.y1);
    ctx.lineTo(e.x2, oy + e.y2);
  }
  ctx.globalAlpha = 1;
  ctx.strokeStyle = wallColor;
  ctx.lineWidth = WALL_STROKE_WIDTH;
  ctx.lineCap = 'round';
  ctx.shadowColor = wallColor;
  ctx.shadowBlur = WALL_GLOW_BLUR;
  ctx.stroke();

  ctx.restore();
}
