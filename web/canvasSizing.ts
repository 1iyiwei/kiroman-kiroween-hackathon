/**
 * Pure canvas sizing helpers (no DOM access).
 *
 * Requirements: 13.1, 13.5, 13.6
 */

export interface Size {
  width: number;
  height: number;
}

/**
 * Backing store size for a CSS size at a device pixel ratio.
 * A non-positive or non-finite ratio is treated as 1; each axis is at least 1.
 */
export function computeBackingSize(cssW: number, cssH: number, dpr: number): Size {
  const r = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  return {
    width: Math.max(1, Math.round(cssW * r)),
    height: Math.max(1, Math.round(cssH * r)),
  };
}

/** Largest CSS size with the logical aspect ratio that fits inside the viewport. */
export function computeFitSize(
  viewportW: number,
  viewportH: number,
  logicalW: number,
  logicalH: number,
): Size {
  const scale = Math.min(viewportW / logicalW, viewportH / logicalH);
  return { width: logicalW * scale, height: logicalH * scale };
}
