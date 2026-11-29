/**
 * Canvas Renderer: maps a GameSnapshot to draw calls in a fixed order:
 * background → maze tiles → dots → power pellets → enemies → Kiro → overlay message.
 * The score/lives/level HUD strip is drawn by HUD.ts after draw().
 *
 * Sprite_Strip convention: sprites come from the active Theme as horizontal
 * strips of square frames. Frame size = image height (natural size, so SVGs
 * of any intrinsic size work), frame count = max(1, floor(width / height)),
 * and animation indexes wrap modulo the count. A single-frame image is a
 * strip of one. Any sprite missing from the loaded assets is replaced with a
 * placeholder shape. No asset loading happens here; images must be pre-loaded.
 *
 * All drawing is in logical units (maze cols × TILE_SIZE wide, taken from the
 * snapshot so every maze size preset works). draw() sets a
 * transform that scales logical units to the canvas backing store, so output
 * stays crisp at any CSS size or devicePixelRatio.
 *
 * Requirements: 8.1, 4.3, 5.5, 13.2, 13.3, 13.7, 13.8, 13.9, 13.20, 13.22
 */

import { TILE_SIZE, MAZE_COLS, MAZE_ROWS, GHOST_MODE_ALPHA } from '@core';
// MAZE_COLS/MAZE_ROWS are only the initial size; draw() resizes from the snapshot.
import type { Direction, EnemySnapshot, GameSnapshot, Theme } from '@core';
import { cssPxToUnits, fitFontSize } from './canvasSizing.js';
import type { TextScale } from './canvasSizing.js';

import { drawWalls } from './WallRenderer';

/** Loaded images keyed by asset path. Missing assets are simply absent. */
export type RendererAssets = ReadonlyMap<string, HTMLImageElement>;

const DEFAULT_HUD_HEIGHT = 32;

const ENEMY_COLORS: Record<EnemySnapshot['id'], string> = {
  blinky: '#f00',
  pinky: '#f8c',
  inky: '#0ff',
  clyde: '#fa0',
};
const ENEMY_SLOT: Record<EnemySnapshot['id'], number> = {
  blinky: 0,
  pinky: 1,
  inky: 2,
  clyde: 3,
};

const ROTATION: Record<Direction, number> = {
  right: 0,
  down: Math.PI / 2,
  left: 0, // handled by mirroring
  up: -Math.PI / 2,
};

/** Source x offset, frame size and frame count for an animation index. */
export function selectFrame(
  index: number,
  imgWidth: number,
  imgHeight: number,
): { sx: number; size: number; count: number } {
  const size = imgHeight > 0 ? imgHeight : TILE_SIZE;
  const count = Math.max(1, Math.floor(imgWidth / size));
  const frame = ((Math.floor(index) % count) + count) % count;
  return { sx: frame * size, size, count };
}

/** Which sprite slot a frightened enemy uses: food item, frightened sheet, or placeholder. */
export type FrightenedSpriteChoice =
  | { kind: 'food'; path: string }
  | { kind: 'sheet'; path: string }
  | { kind: 'placeholder' };

/** Precedence: food item sprite (if loaded), then frightened sheet (if loaded), then placeholder. */
export function chooseFrightenedSprite(
  theme: Theme,
  enemyId: EnemySnapshot['id'],
  assets: RendererAssets,
): FrightenedSpriteChoice {
  const foodPath = theme.assets.foodItemSprites[ENEMY_SLOT[enemyId]];
  if (foodPath !== undefined && assets.has(foodPath)) return { kind: 'food', path: foodPath };
  const sheetPath = theme.assets.enemySpriteSheets.frightened;
  if (assets.has(sheetPath)) return { kind: 'sheet', path: sheetPath };
  return { kind: 'placeholder' };
}

/**
 * Kiro and normal-mode enemies are drawn this much larger than one tile
 * (centered on the tile) so the characters read clearly, as in classic Pac-Man.
 */
export const CHARACTER_SCALE = 1.3;

export class Renderer {
  private width = MAZE_COLS * TILE_SIZE;
  private height: number;

  constructor(
    private readonly ctx: CanvasRenderingContext2D,
    private assets: RendererAssets = new Map(),
    private readonly hudHeight: number = DEFAULT_HUD_HEIGHT,
  ) {
    this.height = MAZE_ROWS * TILE_SIZE + hudHeight;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
  }

  /** Replaces the loaded image set (e.g. after a theme change). */
  setAssets(assets: RendererAssets): void {
    this.assets = assets;
  }

  draw(snapshot: GameSnapshot, theme: Theme): void {
    this.width = snapshot.maze.width * TILE_SIZE;
    this.height = snapshot.maze.height * TILE_SIZE + this.hudHeight;
    const s = this.ctx.canvas.width / this.width;
    this.ctx.setTransform(s, 0, 0, s, 0, 0);
    this.drawBackground(theme);
    this.drawMaze(snapshot, theme);
    this.drawDots(snapshot, theme);
    this.drawPowerPellets(snapshot, theme);
    this.drawGhostPellets(snapshot, theme);
    this.drawEnemies(snapshot, theme);
    this.drawKiro(snapshot, theme);
    this.drawHud(snapshot);
  }

  // -------------------------------------------------------------------------

  private get oy(): number {
    return this.hudHeight;
  }

  private drawBackground(theme: Theme): void {
    this.ctx.fillStyle = theme.assets.backgroundColor;
    this.ctx.fillRect(0, 0, this.width, this.height);
  }

  private drawMaze(snapshot: GameSnapshot, theme: Theme): void {
    const tileSet = this.assets.get(theme.assets.mazeTileSet);
    drawWalls(this.ctx, snapshot.maze.tiles, theme.assets.wallColor, this.oy, tileSet);
  }

  private drawDots(snapshot: GameSnapshot, theme: Theme): void {
    const sprite = this.assets.get(theme.assets.dotSprite);
    snapshot.maze.tiles.forEach((row, y) =>
      row.forEach((tile, x) => {
        if (tile !== 'dot') return;
        const px = x * TILE_SIZE;
        const py = this.oy + y * TILE_SIZE;
        if (sprite) {
          this.drawFrame(sprite, 0, px, py, TILE_SIZE, TILE_SIZE);
        } else {
          this.ctx.fillStyle = '#ffd';
          this.ctx.fillRect(px + TILE_SIZE / 2 - 1, py + TILE_SIZE / 2 - 1, 2, 2);
        }
      }),
    );
  }

  private drawPowerPellets(snapshot: GameSnapshot, theme: Theme): void {
    const sprite = this.assets.get(theme.assets.powerPelletSprite);
    snapshot.maze.tiles.forEach((row, y) =>
      row.forEach((tile, x) => {
        if (tile !== 'power-pellet') return;
        const px = x * TILE_SIZE;
        const py = this.oy + y * TILE_SIZE;
        if (sprite) {
          this.drawFrame(sprite, 0, px, py, TILE_SIZE, TILE_SIZE);
        } else {
          this.ctx.fillStyle = '#ffd';
          this.ctx.beginPath();
          this.ctx.arc(px + TILE_SIZE / 2, py + TILE_SIZE / 2, TILE_SIZE / 4, 0, Math.PI * 2);
          this.ctx.fill();
        }
      }),
    );
  }

  /** Ghost pellets: sprite, or a cyan ghost-shaped glyph when the sprite is missing (Req 12.19, 12.21). */
  private drawGhostPellets(snapshot: GameSnapshot, theme: Theme): void {
    const { ctx } = this;
    const sprite = this.assets.get(theme.assets.ghostPelletSprite);
    snapshot.maze.tiles.forEach((row, y) =>
      row.forEach((tile, x) => {
        if (tile !== 'ghost-pellet') return;
        const px = x * TILE_SIZE;
        const py = this.oy + y * TILE_SIZE;
        if (sprite) {
          this.drawFrame(sprite, 0, px, py, TILE_SIZE, TILE_SIZE);
          return;
        }
        // Ghost silhouette: dome head, straight sides, scalloped hem.
        const cx = px + TILE_SIZE / 2;
        const r = TILE_SIZE * 0.3;
        const top = py + TILE_SIZE / 2 - r;
        const bottom = py + TILE_SIZE / 2 + r;
        const bumps = 3;
        const bw = (2 * r) / bumps;
        ctx.fillStyle = '#6ff';
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.arc(cx, top + r, r, Math.PI, 0);
        ctx.lineTo(cx + r, bottom);
        for (let i = 0; i < bumps; i++) {
          const x0 = cx + r - i * bw;
          ctx.quadraticCurveTo(x0 - bw / 4, bottom - r * 0.5, x0 - bw / 2, bottom);
          ctx.quadraticCurveTo(x0 - (3 * bw) / 4, bottom - r * 0.5, x0 - bw, bottom);
        }
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
      }),
    );
  }

  private drawEnemies(snapshot: GameSnapshot, theme: Theme): void {
    for (const e of snapshot.enemies) {
      const x = e.pixelX;
      const y = this.oy + e.pixelY;

      if (e.mode === 'eaten') {
        this.drawEyes(x, y, e.direction);
        continue;
      }

      const frightened = e.mode === 'frightened';
      if (frightened) {
        const choice = chooseFrightenedSprite(theme, e.id, this.assets);
        if (choice.kind !== 'placeholder') {
          const img = this.assets.get(choice.path);
          if (img) {
            this.drawFrame(img, choice.kind === 'sheet' ? e.animFrame : 0, x, y, TILE_SIZE, TILE_SIZE);
            continue;
          }
        }
      } else {
        const sheet = this.assets.get(theme.assets.enemySpriteSheets.normal[e.id]);
        if (sheet) {
          // Pac-Man enemies are drawn facing right; turn them to face their
          // direction of travel (mirror for left so they are not upside down).
          const ctx = this.ctx;
          const size = TILE_SIZE * CHARACTER_SCALE;
          ctx.save();
          ctx.translate(x + TILE_SIZE / 2, y + TILE_SIZE / 2);
          if (e.direction === 'left') ctx.scale(-1, 1);
          else ctx.rotate(ROTATION[e.direction]);
          this.drawFrame(sheet, e.animFrame, -size / 2, -size / 2, size, size);
          ctx.restore();
          continue;
        }
      }

      this.ctx.fillStyle = frightened
        ? e.frightenedSecondsLeft > 0 && e.frightenedSecondsLeft < 2 && Math.floor(e.frightenedSecondsLeft * 4) % 2 === 0
          ? '#fff'
          : '#33f'
        : ENEMY_COLORS[e.id];
      this.ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    }
  }

  /** Floating eyes shown for Eaten-state enemies (Req 4.3). */
  private drawEyes(x: number, y: number, dir: Direction): void {
    const { ctx } = this;
    const dx = dir === 'left' ? -1 : dir === 'right' ? 1 : 0;
    const dy = dir === 'up' ? -1 : dir === 'down' ? 1 : 0;
    for (const ex of [TILE_SIZE * 0.3, TILE_SIZE * 0.7]) {
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(x + ex, y + TILE_SIZE * 0.45, 3, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22f';
      ctx.beginPath();
      ctx.arc(x + ex + dx, y + TILE_SIZE * 0.45 + dy * 2, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawKiro(snapshot: GameSnapshot, theme: Theme): void {
    const { ctx } = this;
    const k = snapshot.kiro;
    const x = k.pixelX;
    const y = this.oy + k.pixelY;
    const sheet = this.assets.get(theme.assets.kiroSpriteSheet);

    ctx.save();
    if (k.ghostMode) ctx.globalAlpha = GHOST_MODE_ALPHA;
    ctx.translate(x + TILE_SIZE / 2, y + TILE_SIZE / 2);
    // Kiro is a ghost: it is never rotated (that would turn it sideways or
    // upside down). It faces right by default and is mirrored when moving left.
    if (k.direction === 'left') ctx.scale(-1, 1);
    if (sheet) {
      const size = TILE_SIZE * CHARACTER_SCALE;
      this.drawFrame(sheet, k.animFrame, -size / 2, -size / 2, size, size);
    } else {
      ctx.fillStyle = '#ff0';
      ctx.beginPath();
      ctx.arc(0, 0, TILE_SIZE / 2 - 1, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  /**
   * Centered overlay message. The score/lives/level strip is drawn by HUD.ts
   * (called after draw()), so it is intentionally not drawn here.
   * Start and game-over screens add a title and the input needed to proceed.
   */
  private drawHud(snapshot: GameSnapshot): void {
    const { ctx } = this;
    const msg = snapshot.hud.overlayMessage;
    if (!msg) return;

    const lines: string[] = [];
    if (snapshot.status === 'start') lines.push('KIROMAN');
    lines.push(msg);
    if (snapshot.status === 'game-over') lines.push('PRESS SPACE OR SWIPE TO RESTART');
    if (snapshot.status === 'paused') {
      lines.push('P OR ESC TO RESUME');
      lines.push('T TO CHANGE THEME');
    }

    // Font sizes follow the window size (CSS px), not the maze size, and each
    // line shrinks to fit 92% of the width.
    const scale = this.textScale?.();
    const base = scale ? cssPxToUnits(scale.fontCssPx, scale.cssPerUnit) : 12;
    const maxW = this.width * 0.92;
    const fonts = lines.map((line) => {
      const bold = line === msg;
      const start = bold ? base * 1.35 : base;
      const size = fitFontSize(start, start * 0.4, (n) => {
        ctx.font = `${bold ? 'bold ' : ''}${n.toFixed(2)}px monospace`;
        return ctx.measureText(line).width <= maxW;
      });
      return `${bold ? 'bold ' : ''}${size.toFixed(2)}px monospace`;
    });

    const lineH = base * 2;
    const cy = this.height / 2;
    const top = cy - (lines.length * lineH) / 2;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, top, this.width, lines.length * lineH);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      ctx.font = fonts[i];
      ctx.fillText(line, this.width / 2, top + lineH * i + lineH / 2);
    });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }

  /** Supplies the text scale used for overlay fonts (see canvasSizing.TextScale). */
  setTextScale(fn: () => TextScale): void {
    this.textScale = fn;
  }

  private textScale?: () => TextScale;

  /** Draws frame `index` (wrapped) of a horizontal strip of square frames. */
  private drawFrame(
    img: HTMLImageElement,
    index: number,
    dx: number,
    dy: number,
    dw: number,
    dh: number,
  ): void {
    const { sx, size } = selectFrame(index, img.naturalWidth, img.naturalHeight);
    this.ctx.drawImage(img, sx, 0, size, size, dx, dy, dw, dh);
  }
}
