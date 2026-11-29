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
  TILE_SIZE,
  parseMazeSize,
  resolveMazeSize,
} from '@core';
import type { GameEvent, GameSnapshot, MazeSize, MazeSizePreset, Theme } from '@core';
import { AudioEngine } from './audio/AudioEngine.js';
import { Renderer } from './Renderer.js';
import { HUD } from './HUD.js';
import { InputAdapter } from './InputAdapter.js';
import { baseFontCssPx, computeBackingSize, computeFitSize } from './canvasSizing.js';
import type { TextScale } from './canvasSizing.js';

/** Height in pixels reserved below/above the maze for the HUD. */
export const HUD_HEIGHT = 32;

/** Maximum dt per frame in ms, preventing a spiral of death after tab stalls. */
export const MAX_DT_MS = 100;

/** Allowed range for the `?speed=` game speed multiplier. */
export const MIN_SPEED = 0.25;
export const MAX_SPEED = 4;

/** Largest simulated step in ms, so fast speeds don't skip collisions. */
const MAX_STEP_MS = 1000 / 60;

/**
 * Reads `?speed=<multiplier>` (e.g. `0.5`, `1.5`). The whole game runs at that
 * rate: movement, timers, and animations. Clamped to [MIN_SPEED, MAX_SPEED];
 * missing or invalid values give 1.
 */
export function parseSpeed(search: string): number {
  const raw = new URLSearchParams(search).get('speed');
  if (raw === null) return 1;
  const n = Number(raw);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.max(MIN_SPEED, Math.min(MAX_SPEED, n));
}

const gameSpeed = parseSpeed(window.location.search);

// ---------------------------------------------------------------------------
// Maze size selection
// ---------------------------------------------------------------------------

const SIZE_ORDER: MazeSizePreset[] = ['small', 'medium', 'large'];

/**
 * Picks the starting maze size:
 *   1. `?size=small|medium|large` or `?size=<width>x<height>` (tiles, e.g.
 *      `10x12`) in the URL, if valid. Custom sizes are clamped to 8–64 per
 *      side and an odd width is rounded up to even (see resolveMazeSize).
 *   2. Otherwise `small` on narrow or portrait viewports
 *      (min(width, height) < 700 CSS px, or height > width), else `large`.
 * Fewer tiles at the same screen size means each tile is drawn larger.
 */
export function chooseInitialMazeSize(
  search: string,
  viewportW: number,
  viewportH: number,
): MazeSize {
  const requested = parseMazeSize(new URLSearchParams(search).get('size'));
  if (requested) return typeof requested === 'string' ? requested : resolveMazeSize(requested);
  const narrow = Math.min(viewportW, viewportH) < 700 || viewportH > viewportW;
  return narrow ? 'small' : 'large';
}

let mazeSize: MazeSize = chooseInitialMazeSize(
  window.location.search,
  window.innerWidth,
  window.innerHeight,
);

/** Logical canvas size (maze + HUD) for the active maze size. */
function logicalSize(): { width: number; height: number } {
  const { cols, rows } = resolveMazeSize(mazeSize);
  return { width: cols * TILE_SIZE, height: rows * TILE_SIZE + HUD_HEIGHT };
}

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
  const { width, height } = logicalSize();
  const css = computeFitSize(window.innerWidth, window.innerHeight, width, height);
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
  const core = new GameCore({ mazeSize });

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
  // Starting theme: `?theme=halloween|thanksgiving|christmas`, default Halloween.
  const requestedTheme = new URLSearchParams(window.location.search).get('theme');
  themeRegistry.setActive(requestedTheme && themesById.has(requestedTheme) ? requestedTheme : 'halloween');

  const theme = themeRegistry.getActive();
  core.setTheme(theme.id);

  // All sprite sheets must be loaded before the loop starts (Req 8.5).
  let currentAssets = await preloadTheme(theme);

  // Text is sized in CSS pixels from the window, then converted to the
  // logical units the game is drawn in.
  const textScale = (): TextScale => ({
    cssPerUnit: (parseFloat(canvas.style.width) || canvas.clientWidth) / logicalSize().width,
    fontCssPx: baseFontCssPx(window.innerWidth, window.innerHeight),
  });

  const renderer = new Renderer(ctx, currentAssets, HUD_HEIGHT);
  renderer.setTextScale(textScale);
  const hud = new HUD(ctx, {
    width: logicalSize().width,
    height: HUD_HEIGHT,
    textScale,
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

  function nextTheme(): void {
    const ids = themeRegistry.list();
    const nextId = ids[(ids.indexOf(themeRegistry.getActive().id) + 1) % ids.length];
    void switchTheme(nextId);
  }

  // Pause: P / Escape / the Pause button. Theme switching works while paused
  // and does not change game state. The game also pauses when the tab is hidden.
  const pauseBtn = document.getElementById('btn-pause') as HTMLButtonElement | null;
  const themeBtn = document.getElementById('btn-theme') as HTMLButtonElement | null;
  const soundBtn = document.getElementById('btn-sound') as HTMLButtonElement | null;
  function togglePause(): void {
    core.togglePause();
  }

  // Audio: synthesized SFX and theme music. Browsers only allow audio after a
  // user gesture, so the context is created on the first key, click or touch.
  // S toggles all sound (also the Sound button), B toggles music only.
  const storage = (() => {
    try {
      return window.localStorage;
    } catch {
      return null;
    }
  })();
  const audio = new AudioEngine(storage);
  const updateSoundButton = () => {
    if (!soundBtn) return;
    soundBtn.textContent = audio.isSoundOn ? 'Sound: On' : 'Sound: Off';
    soundBtn.title = `Sound on/off (S) — music ${audio.isMusicOn ? 'on' : 'off'} (B)`;
  };
  updateSoundButton();
  for (const type of ['keydown', 'pointerdown', 'touchstart'] as const) {
    window.addEventListener(type, () => audio.unlock(), { capture: true, passive: true });
  }
  soundBtn?.addEventListener('click', () => {
    audio.toggleSound();
    updateSoundButton();
    soundBtn.blur();
  });
  // Buttons lose focus after a click so Space/arrow keys keep driving the game.
  pauseBtn?.addEventListener('click', () => { togglePause(); pauseBtn.blur(); });
  themeBtn?.addEventListener('click', () => { nextTheme(); themeBtn.blur(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) core.pause();
  });

  window.addEventListener('keydown', (e: KeyboardEvent) => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'p' || e.key === 'P' || e.key === 'Escape') {
      e.preventDefault();
      togglePause();
      return;
    }
    if (e.key === 's' || e.key === 'S') {
      audio.toggleSound();
      updateSoundButton();
      return;
    }
    if (e.key === 'b' || e.key === 'B') {
      audio.toggleMusic();
      updateSoundButton();
      return;
    }
    if (e.key === 'm' || e.key === 'M') {
      // Cycle maze size; this starts a fresh game at the start screen.
      // A custom size cycles to the first preset.
      const idx = typeof mazeSize === 'string' ? SIZE_ORDER.indexOf(mazeSize) : -1;
      mazeSize = SIZE_ORDER[(idx + 1) % SIZE_ORDER.length];
      core.setMazeSize(mazeSize);
      hud.setWidth(logicalSize().width);
      applyCanvasSize();
      const url = new URL(window.location.href);
      url.searchParams.set('size', mazeSize as MazeSizePreset);
      window.history.replaceState(null, '', url);
      return;
    }
    if (e.key !== 't' && e.key !== 'T') return;
    nextTheme();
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
    // Scale real time by the game speed and simulate it in steps of at most
    // MAX_STEP_MS, so a fast game still checks collisions every ~16 ms.
    // Events from every sub-step are kept so no sound is missed (Req 18.11).
    let remaining = Math.max(0, dt) * gameSpeed;
    let snapshot = core.tick(0);
    const events: GameEvent[] = [...snapshot.events];
    while (remaining > 0) {
      const step = Math.min(remaining, MAX_STEP_MS);
      snapshot = core.tick(step);
      events.push(...snapshot.events);
      remaining -= step;
    }
    latest = snapshot;
    audio.update(snapshot, themeRegistry.getActive().id, events);
    if (pauseBtn) {
      const paused = snapshot.status === 'paused';
      pauseBtn.textContent = paused ? 'Resume' : 'Pause';
      pauseBtn.disabled = !paused && !['playing', 'dying', 'level-transition'].includes(snapshot.status);
    }
    const activeTheme = themeRegistry.getActive();
    renderer.draw(snapshot, activeTheme);
    hud.update(snapshot.hud, snapshot.pendingEvents);
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

void main();
