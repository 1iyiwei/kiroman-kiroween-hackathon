/**
 * HUD overlay: score, lives (Kiro sprite icons), level number, active theme name.
 *
 * `update()` draws synchronously, so every value in the snapshot's HUDSnapshot
 * (which the core already updates in the same tick as the causing event) is
 * on screen within the same rendered frame. Call it after `renderer.draw()`.
 *
 * Requirements: 10.1, 10.2, 10.3, 10.4, 10.5, 12.22
 */

import type { HUDSnapshot, ScoreEvent } from '@core';
import { cssPxToUnits, fitFontSize } from './canvasSizing.js';
import type { TextScale } from './canvasSizing.js';

/** Subset of CanvasRenderingContext2D used by the HUD (keeps it testable without a DOM). */
export interface HUDContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
  beginPath(): void;
  arc(x: number, y: number, r: number, start: number, end: number): void;
  lineTo(x: number, y: number): void;
  closePath(): void;
  fill(): void;
  drawImage(
    image: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void;
}

export interface HUDOptions {
  /** Canvas width in pixels. */
  width: number;
  /** Height in pixels of the HUD strip at the top of the canvas. */
  height: number;
  /**
   * Returns the current text scale. When given, the font is sized in CSS
   * pixels from the window (not in maze tiles), so small mazes don't get
   * oversized, crowded text. Without it a 12-unit font is used.
   */
  textScale?: () => TextScale;
  /**
   * 2 (default): score, level/theme and lives on top, ghost countdown below.
   * 1: everything on one row; the ghost countdown replaces the theme name
   * while active. Used in device mode, where the HUD is one tile tall.
   */
  rows?: 1 | 2;
  /** Strip background (CSS color). Defaults to opaque black. */
  background?: string;
  /** Fallback frame size when the sprite image does not report its height. */
  spriteFrameSize?: number;
  /** Resolves a theme id (HUDSnapshot.theme) to a display name. Falls back to the id. */
  themeName?: (themeId: string) => string;
  /** Returns the active theme's Kiro sprite sheet, or null to draw a placeholder icon. */
  kiroSprite?: () => CanvasImageSource | null;
}

export interface HUDView {
  score: number;
  lives: number;
  level: number;
  themeName: string;
  /** Remaining ghost mode seconds; 0 when ghost mode is inactive. */
  ghostModeSecondsLeft: number;
}

/** Text shown for the ghost mode countdown, or null when it should be hidden. */
export function formatGhostModeText(secondsLeft: number): string | null {
  return secondsLeft > 0 ? `GHOST ${secondsLeft.toFixed(1)}s` : null;
}

/** Font size limits in CSS pixels after fitting; below MIN the theme name is dropped. */
const MIN_FONT_CSS_PX = 9;

export class HUD {
  private iconSize = 16;
  private readonly spriteFrameSize: number;
  private view: HUDView = { score: 0, lives: 0, level: 1, themeName: '', ghostModeSecondsLeft: 0 };

  constructor(
    private readonly ctx: HUDContext,
    private readonly options: HUDOptions,
  ) {
    this.spriteFrameSize = options.spriteFrameSize ?? 16;
  }

  /** Updates the logical canvas width (e.g. after a maze size change). */
  setWidth(width: number): void {
    this.options.width = width;
  }

  /** Latest values shown by the HUD. */
  getView(): Readonly<HUDView> {
    return this.view;
  }

  /**
   * Refreshes the HUD from the snapshot and draws it immediately.
   * `pendingEvents` is accepted so callers can pass the snapshot's score events;
   * the displayed score always comes from `hud.score`, which already includes them.
   */
  update(hud: HUDSnapshot, _pendingEvents: readonly ScoreEvent[] = []): void {
    this.view = {
      score: hud.score,
      lives: hud.lives,
      level: hud.level,
      themeName: this.options.themeName?.(hud.theme) ?? hud.theme,
      ghostModeSecondsLeft: hud.ghostModeSecondsLeft,
    };
    this.draw();
  }

  private draw(): void {
    const { ctx } = this;
    const { width, height } = this.options;
    const { score, lives, level, themeName, ghostModeSecondsLeft } = this.view;

    const oneRow = this.options.rows === 1;
    ctx.fillStyle = this.options.background ?? '#000';
    ctx.fillRect(0, 0, width, height);

    // Font size: base size in CSS px (proportional to the window) converted to
    // logical units, limited so two rows fit in the strip.
    const scale = this.options.textScale?.();
    const unitsPerCss = scale ? cssPxToUnits(1, scale.cssPerUnit) : 1;
    const start = Math.min(scale ? scale.fontCssPx * unitsPerCss : 12, height * (oneRow ? 0.7 : 0.38));
    const min = Math.min(MIN_FONT_CSS_PX * unitsPerCss, start);

    const pad = 4;
    const gap = Math.max(2, start * 0.6);
    const count = Math.max(0, Math.floor(lives));
    const scoreText = `SCORE ${score}`;
    const ghostText = formatGhostModeText(ghostModeSecondsLeft);
    const ghostInCenter = oneRow && ghostText !== null;
    const fullCenter = ghostInCenter ? `LVL ${level}  ${ghostText}` : `LVL ${level}  ${themeName}`;
    const shortCenter = ghostInCenter ? (ghostText as string) : `LVL ${level}`;

    const setFont = (size: number) => { ctx.font = `${size.toFixed(2)}px monospace`; };
    const iconFor = (size: number) => Math.min(size * 1.25, height * (oneRow ? 0.85 : 0.45));
    const livesWidth = (size: number) => count * (iconFor(size) + 2);
    // The top row fits when the centered text clears the score (left) and lives (right).
    const fits = (size: number, center: string) => {
      setFont(size);
      const half = ctx.measureText(center).width / 2;
      const left = pad + ctx.measureText(scoreText).width + gap;
      const right = width - pad - livesWidth(size) - gap;
      return left <= width / 2 - half && width / 2 + half <= right;
    };

    let center = fullCenter;
    let size = fitFontSize(start, min, (n) => fits(n, fullCenter));
    if (!fits(size, fullCenter)) {
      // Too narrow for the theme name: show only the level, then fit again.
      center = shortCenter;
      size = fitFontSize(start, min * 0.8, (n) => fits(n, shortCenter));
    }
    setFont(size);
    this.iconSize = iconFor(size);

    ctx.fillStyle = '#fff';
    ctx.textBaseline = 'middle';

    // Two rows: top = score, level/theme, lives; bottom = ghost mode countdown.
    const topY = oneRow ? height / 2 : height * 0.33;
    const bottomY = height * 0.75;

    ctx.textAlign = 'left';
    ctx.fillText(scoreText, pad, topY);

    ctx.textAlign = 'center';
    if (ghostInCenter) ctx.fillStyle = '#8cf';
    ctx.fillText(center, width / 2, topY);
    ctx.fillStyle = '#fff';

    // Ghost mode countdown (hidden when inactive), left side below the score.
    if (ghostText !== null && !oneRow) {
      ctx.fillStyle = '#8cf';
      ctx.textAlign = 'left';
      ctx.fillText(ghostText, pad, bottomY);
      ctx.fillStyle = '#fff';
    }

    // Lives: row of Kiro icons, right-aligned on the top row.
    const iconY = topY - this.iconSize / 2;
    for (let i = 0; i < count; i++) {
      const x = width - pad - (count - i) * (this.iconSize + 2) + 2;
      this.drawLifeIcon(x, iconY);
    }
    ctx.textAlign = 'left';
  }

  private drawLifeIcon(x: number, y: number): void {
    const { ctx, iconSize } = this;
    const sheet = this.options.kiroSprite?.() ?? null;
    if (sheet) {
      // Frames are square, so the frame size is the current image's height (read per draw,
      // so a theme switch needs no HUD rebuild).
      const img = sheet as { naturalHeight?: number; height?: number };
      const f = img.naturalHeight || img.height || this.spriteFrameSize;
      ctx.drawImage(sheet, 0, 0, f, f, x, y, iconSize, iconSize);
      return;
    }
    // Placeholder when the sprite asset is missing.
    ctx.fillStyle = '#ff0';
    ctx.beginPath();
    ctx.arc(x + iconSize / 2, y + iconSize / 2, iconSize / 2 - 1, 0, Math.PI * 2);
    ctx.fill();
  }
}
