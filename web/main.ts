/**
 * Web Frontend bootstrap: canvas setup, scaling, asset pre-loading, game loop.
 *
 * Requirements: 8.1, 8.4, 8.5
 */

import {
  GameCore,
  ThemeRegistry,
  registerHalloweenTheme,
  registerThanksgivingTheme,
  registerChristmasTheme,
  MAZE_COLS,
  MAZE_ROWS,
  TILE_SIZE,
} from '@core';
import type { GameSnapshot, Theme } from '@core';
import { Renderer } from './Renderer.js';
import { HUD } from './HUD.js';
import { InputAdapter } from './InputAdapter.js';

/** Height in pixels reserved below/above the maze for the HUD. */
export const HUD_HEIGHT = 32;

/** Maximum dt per frame in ms, preventing a spiral of death after tab stalls. */
export const MAX_DT_MS = 100;

const CANVAS_WIDTH = MAZE_COLS * TILE_SIZE;
const CANVAS_HEIGHT = MAZE_ROWS * TILE_SIZE + HUD_HEIGHT;

// ---------------------------------------------------------------------------
// Canvas setup and scaling
// ---------------------------------------------------------------------------

const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
canvas.width = CANVAS_WIDTH;
canvas.height = CANVAS_HEIGHT;
ctx.imageSmoothingEnabled = false;

/** Fills the viewport while preserving the canvas aspect ratio. */
function resize(): void {
  const scale = Math.min(
    window.innerWidth / (MAZE_COLS * TILE_SIZE),
    window.innerHeight / (MAZE_ROWS * TILE_SIZE + HUD_HEIGHT),
  );
  canvas.style.width = `${MAZE_COLS * TILE_SIZE * scale}px`;
  canvas.style.height = `${(MAZE_ROWS * TILE_SIZE + HUD_HEIGHT) * scale}px`;
}
window.addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------------------
// Asset pre-loading
// ---------------------------------------------------------------------------

/** Loaded images keyed by asset path. Missing assets are absent (placeholder drawn). */
export type LoadedAssets = Map<string, HTMLImageElement>;

function collectAssetPaths(theme: Theme): string[] {
  const a = theme.assets;
  return [
    a.kiroSpriteSheet,
    ...Object.values(a.enemySpriteSheets.normal),
    a.enemySpriteSheets.frightened,
    a.mazeTileSet,
    a.dotSprite,
    a.powerPelletSprite,
    a.ghostPelletSprite,
    ...a.foodItemSprites,
  ];
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => {
      console.warn(`Missing sprite asset, using placeholder: ${src}`);
      resolve(null);
    };
    img.src = src;
  });
}

/** Loads every sprite sheet of the theme; resolves once all have settled. */
export async function preloadTheme(theme: Theme): Promise<LoadedAssets> {
  const paths = [...new Set(collectAssetPaths(theme))];
  const results = await Promise.all(paths.map(loadImage));
  const assets: LoadedAssets = new Map();
  paths.forEach((p, i) => {
    const img = results[i];
    if (img) assets.set(p, img);
  });
  return assets;
}

// ---------------------------------------------------------------------------
// Bootstrap and game loop
// ---------------------------------------------------------------------------

async function main(): Promise<void> {
  const core = new GameCore();

  // Local registry mirrors the core's themes so the frontend can resolve assets.
  const themeRegistry = new ThemeRegistry();
  registerHalloweenTheme(themeRegistry);
  registerThanksgivingTheme(themeRegistry);
  registerChristmasTheme(themeRegistry);

  const theme = themeRegistry.getActive();
  core.setTheme(theme.id);

  // All sprite sheets must be loaded before the loop starts (Req 8.5).
  const assets = await preloadTheme(theme);

  const renderer = new Renderer(ctx, assets, HUD_HEIGHT);
  const hud = new HUD(ctx, {
    width: CANVAS_WIDTH,
    height: HUD_HEIGHT,
    themeName: (id) => { const t = themeRegistry.getActive(); return t.id === id ? t.displayName : id; },
    kiroSprite: () => assets.get(themeRegistry.getActive().assets.kiroSpriteSheet) ?? null,
    spriteFrameSize: assets.get(theme.assets.kiroSpriteSheet)?.height || TILE_SIZE,
  });

  // Latest snapshot status, used by Space to start/restart.
  let latest: GameSnapshot | null = null;
  const input = new InputAdapter(core, {
    touchTarget: canvas,
    getStatus: () => latest?.status ?? 'start',
  });
  input.attach();

  let lastTime: number | null = null;

  function loop(timestamp: number): void {
    const dt = lastTime === null ? 0 : Math.min(timestamp - lastTime, MAX_DT_MS);
    lastTime = timestamp;
    const snapshot = core.tick(Math.max(0, dt));
    latest = snapshot;
    const activeTheme = themeRegistry.getActive();
    renderer.draw(snapshot, activeTheme);
    hud.update(snapshot.hud, snapshot.pendingEvents);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

void main();
