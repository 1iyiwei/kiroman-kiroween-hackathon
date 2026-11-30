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

import {
  TILE_SIZE,
  MAZE_COLS,
  MAZE_ROWS,
  GHOST_MODE_ALPHA,
  modeWarningStep,
  modeWarningShowsNormal,
} from '@core';
// MAZE_COLS/MAZE_ROWS are only the initial size; draw() resizes from the snapshot.
import type { Direction, EnemySnapshot, GameSnapshot, Theme } from '@core';
import { cssPxToUnits, fitFontSize } from './canvasSizing.js';
import type { TextScale } from './canvasSizing.js';

import { drawWalls } from './WallRenderer';
import { perceivedDirection, spriteAngle, toUserFrame, userFrame } from './deviceRotation.js';
import { placeCallouts } from './StartHints.js';
import type { Rect } from './StartHints.js';
import type { Rotation } from './deviceRotation.js';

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
 * True during the end-of-mode warning when the flash shows the normal form
 * (a frightened enemy drawn as itself, Kiro drawn solid). False before the
 * warning, and in the power form phases of it.
 */
export function warningShowsNormalForm(secondsLeft: number, level: number): boolean {
  const step = modeWarningStep(secondsLeft, level);
  return step !== null && modeWarningShowsNormal(step);
}

/**
 * Kiro and normal-mode enemies are drawn this much larger than one tile
 * (centered on the tile) so the characters read clearly, as in classic Pac-Man.
 */
export const CHARACTER_SCALE = 1.3;

/**
 * Largest frame size (device pixels) a sprite is rasterized at. SVG sprites
 * are turned into bitmaps once per on-screen size, so each frame copies
 * pixels 1:1 instead of decoding SVG or scaling (both too slow on phones and
 * tablets).
 */
export const MAX_SPRITE_RASTER_PX = 256;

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

  /**
   * Device rotation (Requirement 20.5): the maze stays fixed to the screen,
   * while characters, pellet sprites and overlay text are turned upright.
   */
  private viewRotation: Rotation = 0;
  /** Touch wording for overlay hints instead of keyboard keys. */
  private touchHints = false;

  setViewRotation(rot: Rotation): void {
    this.viewRotation = rot;
  }

  setTouchHints(on: boolean): void {
    this.touchHints = on;
  }

  /**
   * Draws frame `frame` of `img` centred at (cx, cy), `size` units square,
   * upright for the viewer. `face` applies a facing transform first
   * ('mirror' flips horizontally; a number rotates by that many radians).
   */
  private drawUpright(
    img: HTMLImageElement,
    frame: number,
    cx: number,
    cy: number,
    size: number,
    face: 'mirror' | number = 0,
  ): void {
    const { ctx } = this;
    ctx.save();
    ctx.translate(cx, cy);
    if (this.viewRotation !== 0) ctx.rotate(spriteAngle(this.viewRotation));
    if (face === 'mirror') ctx.scale(-1, 1);
    else if (face !== 0) ctx.rotate(face);
    this.drawFrame(img, frame, -size / 2, -size / 2, size, size);
    ctx.restore();
  }

  /** Replaces the loaded image set (e.g. after a theme change). */
  setAssets(assets: RendererAssets): void {
    this.assets = assets;
  }

  /**
   * Background and walls never change during a level, and drawing the
   * glowing walls (canvas shadow blur) every frame is far too slow on
   * phones, so they are drawn once into this layer and copied each frame.
   */
  private staticLayer: HTMLCanvasElement | null = null;
  private staticKey = '';
  /**
   * Walls plus dots and pellets. Rebuilt only when something is eaten (or
   * the walls layer changes), so a frame copies one bitmap instead of
   * drawing hundreds of dots (Requirement 20; too slow on weak tablet GPUs).
   */
  private itemsLayer: HTMLCanvasElement | null = null;
  private itemsKey = '';
  /** Bitmap copies of SVG sprites, per on-screen frame size in device pixels. */
  private readonly rasters = new WeakMap<HTMLImageElement, Map<number, HTMLCanvasElement>>();
  /** Device pixels per logical unit for the current frame. */
  private scale = 1;

  draw(snapshot: GameSnapshot, theme: Theme): void {
    this.width = snapshot.maze.width * TILE_SIZE;
    this.height = snapshot.maze.height * TILE_SIZE + this.hudHeight;
    const s = this.ctx.canvas.width / this.width;
    this.scale = s;
    if (!this.drawStaticLayer(snapshot, theme, s)) {
      this.ctx.setTransform(s, 0, 0, s, 0, 0);
      this.drawBackground(theme);
      this.drawMaze(snapshot, theme);
      this.drawDots(snapshot, theme);
      this.drawPowerPellets(snapshot, theme);
      this.drawGhostPellets(snapshot, theme);
    }
    this.ctx.setTransform(s, 0, 0, s, 0, 0);
    this.drawEnemies(snapshot, theme);
    this.drawKiro(snapshot, theme);
    this.drawHud(snapshot);
    this.drawStartHints(snapshot);
  }

  /**
   * Copies the cached background, walls, dots and pellets to the canvas.
   * The walls layer is rebuilt when the maze, theme, assets or canvas size
   * change; the items layer (walls plus collectibles) also when something is
   * eaten or the view rotates. Returns false when no offscreen canvas is
   * available (the caller then draws everything directly).
   */
  private drawStaticLayer(snapshot: GameSnapshot, theme: Theme, s: number): boolean {
    const target = this.ctx.canvas;
    if (typeof document === 'undefined' || !target) return false;
    const tiles = snapshot.maze.tiles;
    let walls = 0;
    for (const row of tiles) for (const t of row) if (t === 'wall') walls++;
    const key = [
      snapshot.maze.seed, snapshot.maze.width, snapshot.maze.height, walls,
      theme.id, this.assets.has(theme.assets.mazeTileSet), target.width, target.height, this.hudHeight,
    ].join('|');
    if (key !== this.staticKey || !this.staticLayer) {
      const layer = this.staticLayer ?? document.createElement('canvas');
      layer.width = target.width;
      layer.height = target.height;
      const lctx = layer.getContext('2d');
      if (!lctx) return false;
      const main = this.ctx;
      lctx.imageSmoothingEnabled = true;
      lctx.imageSmoothingQuality = 'high';
      lctx.setTransform(s, 0, 0, s, 0, 0);
      // Draw with the layer's context by swapping it in temporarily.
      (this as unknown as { ctx: CanvasRenderingContext2D }).ctx = lctx;
      try {
        this.drawBackground(theme);
        this.drawMaze(snapshot, theme);
      } finally {
        (this as unknown as { ctx: CanvasRenderingContext2D }).ctx = main;
      }
      this.staticLayer = layer;
      this.staticKey = key;
      this.itemsKey = '';
    }

    let dots = 0;
    let pellets = 0;
    let ghostPellets = 0;
    for (const row of tiles) {
      for (const t of row) {
        if (t === 'dot') dots++;
        else if (t === 'power-pellet') pellets++;
        else if (t === 'ghost-pellet') ghostPellets++;
      }
    }
    const itemsKey = `${key}|${dots}|${pellets}|${ghostPellets}|${this.viewRotation}`;
    if (itemsKey !== this.itemsKey || !this.itemsLayer) {
      const layer = this.itemsLayer ?? document.createElement('canvas');
      if (layer.width !== target.width) layer.width = target.width;
      if (layer.height !== target.height) layer.height = target.height;
      const lctx = layer.getContext('2d');
      if (!lctx) return false;
      lctx.setTransform(1, 0, 0, 1, 0, 0);
      lctx.drawImage(this.staticLayer, 0, 0);
      lctx.imageSmoothingEnabled = true;
      lctx.imageSmoothingQuality = 'high';
      lctx.setTransform(s, 0, 0, s, 0, 0);
      const main = this.ctx;
      (this as unknown as { ctx: CanvasRenderingContext2D }).ctx = lctx;
      try {
        this.drawDots(snapshot, theme);
        this.drawPowerPellets(snapshot, theme);
        this.drawGhostPellets(snapshot, theme);
      } finally {
        (this as unknown as { ctx: CanvasRenderingContext2D }).ctx = main;
      }
      this.itemsLayer = layer;
      this.itemsKey = itemsKey;
    }
    this.ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.ctx.drawImage(this.itemsLayer, 0, 0);
    return true;
  }

  /**
   * Bitmap copy of an SVG sprite strip whose frames are `framePx` device
   * pixels square, made on first use; null if that is not possible.
   */
  private rasterOf(img: HTMLImageElement, framePx: number): HTMLCanvasElement | null {
    if (typeof document === 'undefined' || !(img.naturalWidth > 0) || !(img.naturalHeight > 0)) return null;
    let bySize = this.rasters.get(img);
    if (!bySize) {
      bySize = new Map();
      this.rasters.set(img, bySize);
    }
    const cached = bySize.get(framePx);
    if (cached) return cached;
    const frames = Math.max(1, Math.floor(img.naturalWidth / img.naturalHeight));
    const c = document.createElement('canvas');
    c.width = frames * framePx;
    c.height = framePx;
    const g = c.getContext('2d');
    if (!g) return null;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(img, 0, 0, c.width, c.height);
    bySize.set(framePx, c);
    return c;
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
          this.drawUpright(sprite, 0, px + TILE_SIZE / 2, py + TILE_SIZE / 2, TILE_SIZE);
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
          this.drawUpright(sprite, 0, px + TILE_SIZE / 2, py + TILE_SIZE / 2, TILE_SIZE);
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

      const cx = x + TILE_SIZE / 2;
      const cy = y + TILE_SIZE / 2;
      const seen = perceivedDirection(e.direction, this.viewRotation);

      if (e.mode === 'eaten') {
        this.drawEyes(cx, cy, seen);
        continue;
      }

      // In the last seconds of Frightened Mode the enemy flashes back to its
      // normal form and forth, so the player knows the mode is about to end.
      const frightened =
        e.mode === 'frightened' && !warningShowsNormalForm(e.frightenedSecondsLeft, snapshot.level);
      if (frightened) {
        const choice = chooseFrightenedSprite(theme, e.id, this.assets);
        if (choice.kind !== 'placeholder') {
          const img = this.assets.get(choice.path);
          if (img) {
            this.drawUpright(img, choice.kind === 'sheet' ? e.animFrame : 0, cx, cy, TILE_SIZE);
            continue;
          }
        }
      } else {
        const sheet = this.assets.get(theme.assets.enemySpriteSheets.normal[e.id]);
        if (sheet) {
          // Pac-Man enemies are drawn facing right; turn them to face their
          // direction of travel as the viewer sees it (mirror for left so
          // they are never upside down).
          const face = seen === 'left' ? 'mirror' : ROTATION[seen];
          this.drawUpright(sheet, e.animFrame, cx, cy, TILE_SIZE * CHARACTER_SCALE, face);
          continue;
        }
      }

      this.ctx.fillStyle = frightened ? '#33f' : ENEMY_COLORS[e.id];
      this.ctx.fillRect(x + 1, y + 1, TILE_SIZE - 2, TILE_SIZE - 2);
    }
  }

  /**
   * Floating eyes shown for Eaten-state enemies (Req 4.3), centred at
   * (cx, cy), upright for the viewer, looking toward `seen` (the travel
   * direction as the viewer sees it).
   */
  private drawEyes(cx: number, cy: number, seen: Direction): void {
    const { ctx } = this;
    const dx = seen === 'left' ? -1 : seen === 'right' ? 1 : 0;
    const dy = seen === 'up' ? -1 : seen === 'down' ? 1 : 0;
    ctx.save();
    ctx.translate(cx, cy);
    if (this.viewRotation !== 0) ctx.rotate(spriteAngle(this.viewRotation));
    for (const ex of [-TILE_SIZE * 0.2, TILE_SIZE * 0.2]) {
      const ey = -TILE_SIZE * 0.05;
      ctx.fillStyle = '#fff';
      ctx.beginPath();
      ctx.ellipse(ex, ey, 3, 4, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#22f';
      ctx.beginPath();
      ctx.arc(ex + dx, ey + dy * 2, 1.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  private drawKiro(snapshot: GameSnapshot, theme: Theme): void {
    const { ctx } = this;
    const k = snapshot.kiro;
    const x = k.pixelX;
    const y = this.oy + k.pixelY;
    const sheet = this.assets.get(theme.assets.kiroSpriteSheet);

    ctx.save();
    // Near the end of Ghost Mode Kiro flashes between translucent and solid.
    if (k.ghostMode && !warningShowsNormalForm(k.ghostModeSecondsLeft, snapshot.level)) {
      ctx.globalAlpha = GHOST_MODE_ALPHA;
    }
    ctx.translate(x + TILE_SIZE / 2, y + TILE_SIZE / 2);
    // Kiro is a ghost: it is only turned to stay upright for the viewer,
    // never toward its direction (that would turn it sideways or upside
    // down). It faces right and is mirrored when moving toward the viewer's left.
    if (this.viewRotation !== 0) ctx.rotate(spriteAngle(this.viewRotation));
    if (perceivedDirection(k.direction, this.viewRotation) === 'left') ctx.scale(-1, 1);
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
    this.overlayRect = null;
    const msg = snapshot.hud.overlayMessage;
    if (!msg) return;
    // With touch hints, the DOM pause menu shows PAUSED and the options.
    if (this.touchHints && snapshot.status === 'paused') return;

    const lines: string[] = [];
    if (snapshot.status === 'start') lines.push('KIROMAN');
    const main = this.touchHints && snapshot.status === 'start' ? 'SWIPE OR TAP TO START' : msg;
    lines.push(main);
    if (snapshot.status === 'game-over') {
      lines.push(this.touchHints ? 'TAP TO RESTART' : 'PRESS SPACE OR SWIPE TO RESTART');
    }
    if (snapshot.status === 'paused' && !this.touchHints) {
      // With touch hints the pause menu (DOM) shows the options instead.
      lines.push('P OR ESC TO RESUME');
      lines.push('T TO CHANGE THEME');
    }
    // How to play (Requirement 21.2).
    if (snapshot.status === 'start') {
      if (this.touchHints) {
        lines.push('SWIPE TO MOVE KIRO');
        lines.push('TAP DURING PLAY TO PAUSE');
      } else {
        lines.push('ARROW KEYS, WASD OR SWIPE TO MOVE');
        lines.push('P PAUSE   T THEME   N SOUND');
      }
    }

    // Lay the text out in the viewer's frame so it stays upright.
    const frame = userFrame(this.viewRotation, this.width, this.height);
    const W = frame.width;
    const H = frame.height;
    ctx.save();
    ctx.transform(frame.a, frame.b, frame.c, frame.d, frame.e, frame.f);

    // Font sizes follow the window size (CSS px), not the maze size, and each
    // line shrinks to fit 92% of the width.
    const scale = this.textScale?.();
    const base = scale ? cssPxToUnits(scale.fontCssPx, scale.cssPerUnit) : 12;
    const maxW = W * 0.92;
    const fonts = lines.map((line) => {
      const bold = line === main;
      const start = bold ? base * 1.35 : base;
      const size = fitFontSize(start, start * 0.4, (n) => {
        ctx.font = `${bold ? 'bold ' : ''}${n.toFixed(2)}px monospace`;
        return ctx.measureText(line).width <= maxW;
      });
      return `${bold ? 'bold ' : ''}${size.toFixed(2)}px monospace`;
    });

    const lineH = base * 2;
    const cy = H / 2;
    const top = cy - (lines.length * lineH) / 2;
    this.overlayRect = { x: 0, y: top, w: W, h: lines.length * lineH };
    ctx.fillStyle = 'rgba(0, 0, 0, 0.6)';
    ctx.fillRect(0, top, W, lines.length * lineH);
    ctx.fillStyle = '#fff';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    lines.forEach((line, i) => {
      ctx.font = fonts[i];
      ctx.fillText(line, W / 2, top + lineH * i + lineH / 2);
    });
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    ctx.restore();
  }

  /** Where drawHud last put its text band, in the viewer's frame; null when none was drawn. */
  private overlayRect: Rect | null = null;

  /**
   * Start screen only: pulsing rings around every power and ghost pellet,
   * and a callout bubble for one of each saying what it does. Bubbles are
   * laid out in the viewer's frame so they stay upright and clear of the
   * overlay text, the HUD strip and the pellets.
   */
  private drawStartHints(snapshot: GameSnapshot): void {
    if (snapshot.status !== 'start') return;
    const { ctx } = this;
    const T = TILE_SIZE;
    const kinds = [
      {
        kind: 'ghost',
        color: '#6ff',
        cells: snapshot.maze.ghostPelletPositions,
        lines: ['GHOST PELLET', 'WALK THROUGH WALLS', "ENEMIES CAN'T HURT YOU"],
      },
      {
        kind: 'power',
        color: '#ffd54a',
        cells: snapshot.maze.powerPelletPositions,
        lines: ['POWER PELLET', 'ENEMIES FLEE:', 'EAT THEM FOR POINTS'],
      },
    ];
    const centre = (c: { x: number; y: number }) => ({
      x: c.x * T + T / 2,
      y: this.oy + c.y * T + T / 2,
    });

    // Pulsing rings, in maze coordinates.
    const pulse = 0.5 + 0.5 * Math.sin(performance.now() / 220);
    ctx.save();
    ctx.lineWidth = 1.5;
    for (const k of kinds) {
      ctx.strokeStyle = k.color;
      ctx.globalAlpha = 0.55 + 0.45 * pulse;
      for (const cell of k.cells) {
        const c = centre(cell);
        ctx.beginPath();
        ctx.arc(c.x, c.y, T * (0.6 + 0.15 * pulse), 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();

    // Callout bubbles, in the viewer's frame.
    const rot = this.viewRotation;
    const frame = userFrame(rot, this.width, this.height);
    const W = frame.width;
    const H = frame.height;
    const scale = this.textScale?.();
    const base = scale ? cssPxToUnits(scale.fontCssPx, scale.cssPerUnit) : 12;
    const pad = base * 0.6;
    const toViewer = (c: { x: number; y: number }) => {
      const p = centre(c);
      return toUserFrame(rot, this.width, this.height, p.x, p.y);
    };

    ctx.save();
    ctx.transform(frame.a, frame.b, frame.c, frame.d, frame.e, frame.f);
    const bubbles = kinds.map((k) => {
      const widest = (n: number) => {
        ctx.font = `bold ${n.toFixed(2)}px monospace`;
        return Math.max(...k.lines.map((l) => ctx.measureText(l).width));
      };
      const font = fitFontSize(base * 0.85, base * 0.4, (n) => widest(n) + 2 * pad <= W * 0.5);
      const lineH = font * 1.35;
      return {
        ...k,
        font,
        lineH,
        request: {
          kind: k.kind,
          anchors: k.cells.map(toViewer),
          size: { w: widest(font) + 2 * pad, h: k.lines.length * lineH + 2 * pad },
        },
      };
    });
    const avoid: Rect[] = [];
    if (this.overlayRect) avoid.push(this.overlayRect);
    for (const k of kinds) {
      for (const cell of k.cells) {
        const a = toViewer(cell);
        avoid.push({ x: a.x - T, y: a.y - T, w: 2 * T, h: 2 * T });
      }
    }
    const placed = placeCallouts(
      bubbles.map((b) => b.request),
      { w: W, h: H, top: T * 2 },
      avoid,
      T * 1.2,
      T * 0.5,
    );
    for (const p of placed) {
      const b = bubbles.find((x) => x.kind === p.kind)!;
      const { x, y, w, h } = p.rect;
      const r = Math.min(8, base * 0.6);
      // Tail: from the bubble edge toward the pellet.
      const tailX = Math.max(x + r + 6, Math.min(x + w - r - 6, p.anchor.x));
      const edgeY = p.side === 'below' ? y : y + h;
      const tipY = p.side === 'below' ? p.anchor.y + T * 0.75 : p.anchor.y - T * 0.75;
      ctx.beginPath();
      ctx.moveTo(x + r, y);
      ctx.arcTo(x + w, y, x + w, y + h, r);
      ctx.arcTo(x + w, y + h, x, y + h, r);
      ctx.arcTo(x, y + h, x, y, r);
      ctx.arcTo(x, y, x + w, y, r);
      ctx.closePath();
      ctx.moveTo(tailX - 5, edgeY);
      ctx.lineTo(p.anchor.x, tipY);
      ctx.lineTo(tailX + 5, edgeY);
      ctx.closePath();
      ctx.fillStyle = 'rgba(12, 6, 24, 0.94)';
      ctx.fill();
      ctx.strokeStyle = b.color;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      b.lines.forEach((line, i) => {
        ctx.font = `bold ${b.font.toFixed(2)}px monospace`;
        ctx.fillStyle = i === 0 ? b.color : '#fff';
        ctx.fillText(line, x + w / 2, y + pad + b.lineH * i + b.lineH / 2);
      });
    }
    ctx.restore();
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
    const framePx = Math.max(8, Math.min(MAX_SPRITE_RASTER_PX, Math.ceil(Math.max(dw, dh) * this.scale)));
    const raster = this.rasterOf(img, framePx);
    const src: CanvasImageSource = raster ?? img;
    const w = raster ? raster.width : img.naturalWidth;
    const h = raster ? raster.height : img.naturalHeight;
    const { sx, size } = selectFrame(index, w, h);
    this.ctx.drawImage(src, sx, 0, size, size, dx, dy, dw, dh);
  }
}
