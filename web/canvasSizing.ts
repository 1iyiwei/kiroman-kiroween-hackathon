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

/**
 * Base HUD/overlay font size in CSS pixels, proportional to the window:
 * 2.2% of the shorter viewport side, clamped to 11–20 px. Text therefore
 * stays the same on-screen size whatever the maze size in tiles.
 */
export function baseFontCssPx(viewportW: number, viewportH: number): number {
  return Math.max(11, Math.min(20, Math.min(viewportW, viewportH) * 0.022));
}

/** How text should be scaled: CSS px per logical unit, and the base font in CSS px. */
export interface TextScale {
  cssPerUnit: number;
  fontCssPx: number;
}

/**
 * Converts a font size in CSS pixels to logical units (the space the game is
 * drawn in). Falls back to the size unchanged when the scale is unknown.
 */
export function cssPxToUnits(cssPx: number, cssPerUnit: number): number {
  return cssPerUnit > 0 && Number.isFinite(cssPerUnit) ? cssPx / cssPerUnit : cssPx;
}

/**
 * Largest font size (≤ `start`, ≥ `min`) at which `fits(size)` is true,
 * shrinking by 10% per step. Returns `min` if nothing fits.
 */
export function fitFontSize(start: number, min: number, fits: (size: number) => boolean): number {
  let size = start;
  while (size > min && !fits(size)) size *= 0.9;
  return Math.max(min, size);
}
