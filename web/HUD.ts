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

/** Subset of CanvasRenderingContext2D used by the HUD (keeps it testable without a DOM). */
export interface HUDContext {
  fillStyle: string | CanvasGradient | CanvasPattern;
  font: string;
  textAlign: CanvasTextAlign;
  textBaseline: CanvasTextBaseline;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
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
  /** Size in pixels of one Kiro life icon. */
  iconSize?: number;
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

export class HUD {
  private readonly iconSize: number;
  private readonly spriteFrameSize: number;
  private view: HUDView = { score: 0, lives: 0, level: 1, themeName: '', ghostModeSecondsLeft: 0 };

  constructor(
    private readonly ctx: HUDContext,
    private readonly options: HUDOptions,
  ) {
    this.iconSize = options.iconSize ?? 16;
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

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, width, height);

    ctx.fillStyle = '#fff';
    ctx.font = '12px monospace';
    ctx.textBaseline = 'middle';

    // Two rows so the HUD fits narrow (small preset) mazes:
    // top row = score + level/theme, bottom row = ghost mode countdown.
    const topY = height * 0.33;
    const bottomY = height * 0.75;

    ctx.textAlign = 'left';
    ctx.fillText(`SCORE ${score}`, 4, topY);

    ctx.textAlign = 'center';
    ctx.fillText(`LVL ${level}  ${themeName}`, width / 2, topY);

    // Ghost mode countdown (hidden when inactive), left side below the score.
    const ghostText = formatGhostModeText(ghostModeSecondsLeft);
    if (ghostText !== null) {
      ctx.fillStyle = '#8cf';
      ctx.textAlign = 'left';
      ctx.fillText(ghostText, 4, bottomY);
      ctx.fillStyle = '#fff';
    }

    // Lives: row of Kiro icons, right-aligned.
    const gap = 2;
    const count = Math.max(0, Math.floor(lives));
    const iconY = (height - this.iconSize) / 2;
    for (let i = 0; i < count; i++) {
      const x = width - 4 - (count - i) * (this.iconSize + gap) + gap;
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
