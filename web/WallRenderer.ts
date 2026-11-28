/**
 * WallRenderer: draws maze walls as rounded neon segments.
 *
 * computeWallSegments is pure and takes only the tile grid (no color), so two
 * Themes produce identical wall geometry (Req 13.18, 13.19). drawWalls applies
 * the theme's wallColor and optional mazeTileSet texture (Req 13.22).
 * All coordinates are logical units.
 */

import { TILE_SIZE } from '@core';
import type { TileState } from '@core';

/** Gap between a wall tile's edge and its drawn rounded rectangle. */
export const WALL_INSET = 2;
export const WALL_CORNER_RADIUS = 3;
export const WALL_STROKE_WIDTH = 2;
export const WALL_GLOW_BLUR = 6;
export const WALL_FILL_ALPHA = 0.25;
export const WALL_TEXTURE_ALPHA = 0.3;

export interface WallSegment {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Corner radius; 0 for bridges. */
  radius: number;
  kind: 'tile' | 'bridge';
}

/** Inset rounded rectangles for each wall tile plus bridges to right/down wall neighbors. */
export function computeWallSegments(tiles: readonly (readonly TileState[])[]): WallSegment[] {
  const segments: WallSegment[] = [];
  const isWall = (x: number, y: number): boolean => tiles[y]?.[x] === 'wall';
  const inner = TILE_SIZE - 2 * WALL_INSET;
  tiles.forEach((row, y) =>
    row.forEach((tile, x) => {
      if (tile !== 'wall') return;
      const px = x * TILE_SIZE;
      const py = y * TILE_SIZE;
      segments.push({
        x: px + WALL_INSET,
        y: py + WALL_INSET,
        w: inner,
        h: inner,
        radius: WALL_CORNER_RADIUS,
        kind: 'tile',
      });
      if (isWall(x + 1, y)) {
        segments.push({
          x: px + TILE_SIZE - WALL_INSET,
          y: py + WALL_INSET,
          w: 2 * WALL_INSET,
          h: inner,
          radius: 0,
          kind: 'bridge',
        });
      }
      if (isWall(x, y + 1)) {
        segments.push({
          x: px + WALL_INSET,
          y: py + TILE_SIZE - WALL_INSET,
          w: inner,
          h: 2 * WALL_INSET,
          radius: 0,
          kind: 'bridge',
        });
      }
    }),
  );
  return segments;
}

function tracePath(ctx: CanvasRenderingContext2D, segments: readonly WallSegment[], oy: number): void {
  ctx.beginPath();
  for (const s of segments) {
    if (s.radius > 0) {
      ctx.roundRect(s.x, s.y + oy, s.w, s.h, s.radius);
    } else {
      ctx.rect(s.x, s.y + oy, s.w, s.h);
    }
  }
}

/**
 * Draws walls with a translucent fill, stroke and glow in `wallColor`.
 * `oy` is the vertical offset (HUD height). When `texture` is given it is
 * drawn clipped to the wall cells at 30% alpha. Canvas state is restored.
 */
export function drawWalls(
  ctx: CanvasRenderingContext2D,
  tiles: readonly (readonly TileState[])[],
  wallColor: string,
  oy: number,
  texture?: HTMLImageElement,
): void {
  const segments = computeWallSegments(tiles);
  if (segments.length === 0) return;

  ctx.save();
  tracePath(ctx, segments, oy);

  ctx.shadowColor = wallColor;
  ctx.shadowBlur = WALL_GLOW_BLUR;
  ctx.globalAlpha = WALL_FILL_ALPHA;
  ctx.fillStyle = wallColor;
  ctx.fill();

  ctx.globalAlpha = 1;
  ctx.strokeStyle = wallColor;
  ctx.lineWidth = WALL_STROKE_WIDTH;
  ctx.stroke();

  // Reset shadow so other layers are unaffected.
  ctx.shadowBlur = 0;
  ctx.shadowColor = 'transparent';

  if (texture && texture.naturalWidth > 0 && texture.naturalHeight > 0) {
    ctx.save();
    ctx.beginPath();
    tiles.forEach((row, y) =>
      row.forEach((tile, x) => {
        if (tile === 'wall') ctx.rect(x * TILE_SIZE, oy + y * TILE_SIZE, TILE_SIZE, TILE_SIZE);
      }),
    );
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
  ctx.restore();
}
