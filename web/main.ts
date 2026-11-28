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
import { computeBackingSize, computeFitSize } from './canvasSizing.js';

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

/**
 * Fits the canvas to the viewport (CSS size) and sizes the backing store to
 * CSS size x devicePixelRatio. Setting canvas.width resets context state, so
 * smoothing is re-enabled here.
 */
function applyCanvasSize(): void {
  const css = computeFitSize(window.innerWidth, window.innerHeight, CANVAS_WIDTH, CANVAS_HEIGHT);
  canvas.style.width = `${css.width}px`;
  canvas.style.height = `${css.height}px`;
  const backing = computeBackingSize(css.width, css.height, window.devicePixelRatio);
  canvas.width = backing.width;
  canvas.height = backing.height;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
}

/** Re-armed after each change so the listener always tracks the current ratio. */
function watchDevicePixelRatio(): void {
  if (typeof window.matchMedia !== 'function') return;
  const mql = window.matchMedia(`(resolution: ${window.devicePixelRatio}dppx)`);
  mql.addEventListener(
    'change',
    () => {
      applyCanvasSize();
      watchDevicePixelRatio();
    },
    { once: true },
  );
}

window.addEventListener('resize', applyCanvasSize);
applyCanvasSize();
watchDevicePixelRatio();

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
    img.onload = () => {
      // An SVG without usable width/height reports 0 in some browsers; treat as unusable.
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(img);
      } else {
        console.warn(`Sprite asset has no intrinsic size, using placeholder: ${src}`);
        resolve(null);
      }
    };
    img.onerror = () => {
      console.warn(`Missing sprite asset, using placeholder: ${src}`);
      resolve(null);
    };
    img.src = src;
  });
}

/** Cache of preload results per theme id (the promise is cached, so concurrent calls share it). */
const preloadCache = new Map<string, Promise<LoadedAssets>>();

/**
 * Loads every sprite sheet of the theme; resolves once all have settled.
 * Results are cached per theme id. Failed assets are omitted and logged.
 */
export function preloadTheme(theme: Theme): Promise<LoadedAssets> {
  const cached = preloadCache.get(theme.id);
  if (cached) return cached;
  const paths = [...new Set(collectAssetPaths(theme))];
  const promise = Promise.all(paths.map(loadImage)).then((results) => {
    const assets: LoadedAssets = new Map();
    paths.forEach((p, i) => {
      const img = results[i];
      if (img) assets.set(p, img);
    });
    return assets;
  });
  preloadCache.set(theme.id, promise);
  return promise;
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

  // ThemeRegistry exposes no lookup by id, so keep the theme objects by id here.
  const themesById = new Map<string, Theme>();
  for (const id of themeRegistry.list()) {
    themeRegistry.setActive(id);
    themesById.set(id, themeRegistry.getActive());
  }
  themeRegistry.setActive('halloween');

  const theme = themeRegistry.getActive();
  core.setTheme(theme.id);

  // All sprite sheets must be loaded before the loop starts (Req 8.5).
  let currentAssets = await preloadTheme(theme);

  const renderer = new Renderer(ctx, currentAssets, HUD_HEIGHT);
  const hud = new HUD(ctx, {
    width: CANVAS_WIDTH,
    height: HUD_HEIGHT,
    themeName: (id) => { const t = themeRegistry.getActive(); return t.id === id ? t.displayName : id; },
    kiroSprite: () => currentAssets.get(themeRegistry.getActive().assets.kiroSpriteSheet) ?? null,
  });

  // The old theme keeps rendering until the new one's preload resolves, then
  // core theme, registry, and renderer assets change together.
  let switching = false;
  async function switchTheme(id: string): Promise<void> {
    const target = themesById.get(id);
    if (!target || switching || themeRegistry.getActive().id === id) return;
    switching = true;
    try {
      const loaded = await preloadTheme(target);
      currentAssets = loaded;
      core.setTheme(id);
      themeRegistry.setActive(id);
      renderer.setAssets(loaded);
    } finally {
      switching = false;
    }
  }

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key !== 't' && e.key !== 'T') return;
    const ids = themeRegistry.list();
    const nextId = ids[(ids.indexOf(themeRegistry.getActive().id) + 1) % ids.length];
    void switchTheme(nextId);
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
