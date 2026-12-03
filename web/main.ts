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
  TARGET_TILE_PX,
  MIN_TARGET_TILE_PX,
  MAX_TARGET_TILE_PX,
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
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';
import { fillMazeForTile, fillMazeSize, parseRotation, quantizeRotation, userFrame } from './deviceRotation.js';
import type { Rotation } from './deviceRotation.js';

const params = new URLSearchParams(window.location.search);

/** True inside the Android app (Capacitor native shell). */
const isNative = Capacitor.isNativePlatform();

/**
 * Device mode (Requirement 20): the maze fills the screen and stays fixed to
 * it, the HUD is a translucent row over the outer wall, characters and UI
 * turn upright with the device, and a tap pauses. Always on in the app;
 * `?device=1` turns it on in a browser for testing (with `?rot=` to simulate
 * a rotation).
 */
const deviceMode = isNative || params.get('device') === '1';

if (deviceMode) {
  // Draw edge to edge and keep the game inside the safe area (camera
  // cutout, system bars) via body padding; see index.html.
  document.body.classList.add('device-mode');
  const vp = document.querySelector('meta[name="viewport"]');
  if (vp && !/viewport-fit/.test(vp.getAttribute('content') ?? '')) {
    vp.setAttribute('content', `${vp.getAttribute('content')}, viewport-fit=cover`);
  }
}

/** The area the game may use: the window minus body padding (the safe-area insets in device mode). */
function availableViewport(): { w: number; h: number } {
  const cs = getComputedStyle(document.body);
  const px = (v: string) => parseFloat(v) || 0;
  return {
    w: Math.max(1, window.innerWidth - px(cs.paddingLeft) - px(cs.paddingRight)),
    h: Math.max(1, window.innerHeight - px(cs.paddingTop) - px(cs.paddingBottom)),
  };
}

/** Device rotation in degrees clockwise from natural (always 0 outside device mode). */
let rotation: Rotation = deviceMode ? (parseRotation(params.get('rot')) ?? 0) : 0;

/** Height in pixels reserved below/above the maze for the HUD. */
export const HUD_HEIGHT = 32;

/** Space reserved for the HUD strip: none in device mode, where it overlays the outer wall. */
const hudHeight = deviceMode ? 0 : HUD_HEIGHT;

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

/**
 * Screen-filling maze (Requirement 20.3): on by default, in the app and on
 * the web, unless `?size=` names a preset or custom size (`?size=fill` also
 * selects it explicitly). The tile count follows the window, so tiles keep
 * about the same on-screen size. Recomputed from the viewport whenever a new
 * game is on the start screen.
 */
let fillMode = params.get('size') === 'fill' || !params.has('size');

/** Web tile size in CSS px: `?tile=<px>` (clamped) or TARGET_TILE_PX. */
const tileParam = Number(params.get('tile'));
const targetTilePx =
  params.has('tile') && Number.isFinite(tileParam) && tileParam > 0
    ? Math.max(MIN_TARGET_TILE_PX, Math.min(MAX_TARGET_TILE_PX, tileParam))
    : TARGET_TILE_PX;
function fillSize(): MazeSize {
  const v = availableViewport();
  const usableH = v.h - hudHeight * 1.25;
  // The app keeps a fixed tile count across the short side; the web uses a
  // fixed on-screen tile size so characters stay legible.
  return deviceMode ? fillMazeSize(v.w, usableH) : fillMazeForTile(v.w, usableH, targetTilePx);
}

let mazeSize: MazeSize = fillMode
  ? fillSize()
  : chooseInitialMazeSize(window.location.search, window.innerWidth, window.innerHeight);

/** Logical canvas size (maze + HUD) for the active maze size. */
function logicalSize(): { width: number; height: number } {
  const { cols, rows } = resolveMazeSize(mazeSize);
  return { width: cols * TILE_SIZE, height: rows * TILE_SIZE + hudHeight };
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
  const v = availableViewport();
  const css = computeFitSize(v.w, v.h, width, height);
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

  const renderer = new Renderer(ctx, currentAssets, hudHeight);
  renderer.setTextScale(textScale);
  renderer.setTouchHints(deviceMode);
  renderer.setViewRotation(rotation);
  const hud = new HUD(ctx, {
    width: logicalSize().width,
    // Device mode: one translucent row, one tile tall, over the outer wall.
    height: deviceMode ? TILE_SIZE : HUD_HEIGHT,
    rows: deviceMode ? 1 : 2,
    background: deviceMode ? 'rgba(0, 0, 0, 0.55)' : '#000',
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
  // N toggles all sound (also the Sound button), B toggles music only.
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
    soundBtn.title = `Sound on/off (N) — music ${audio.isMusicOn ? 'on' : 'off'} (B)`;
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
    // N, not S: S moves Kiro down (WASD).
    if (e.key === 'n' || e.key === 'N') {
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
      fillMode = false;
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

  /** Statuses seen by recent taps (debug hook). */
  const tapLog: string[] = [];
  // Latest snapshot status, used by Space to start/restart.
  let latest: GameSnapshot | null = null;
  const input = new InputAdapter(core, {
    touchTarget: canvas,
    getStatus: () => latest?.status ?? 'start',
    // Device mode: tap starts/restarts, or pauses during play (Req 20.9).
    onTap: deviceMode
      ? () => {
          const st = latest?.status ?? 'start';
          tapLog.push(st);
          if (st === 'start' || st === 'game-over') input.sendDirection('left');
          else if (st !== 'paused') core.pause();
        }
      : undefined,
  });
  input.attach();

  // ---------------------------------------------------------------------
  // Device mode: pause menu, rotation, back button, background pause
  // ---------------------------------------------------------------------

  const menu = document.getElementById('pause-menu') as HTMLDivElement | null;
  const menuSound = document.getElementById('menu-sound') as HTMLButtonElement | null;
  const menuMusic = document.getElementById('menu-music') as HTMLButtonElement | null;
  const updateMenuLabels = () => {
    if (menuSound) menuSound.textContent = audio.isSoundOn ? 'Sound: On' : 'Sound: Off';
    if (menuMusic) menuMusic.textContent = audio.isMusicOn ? 'Music: On' : 'Music: Off';
  };
  if (deviceMode) {
    document.body.classList.add('device-mode');
    updateMenuLabels();
    // pointerup, not click: in the Android WebView a tap on these buttons
    // did not always produce a click event.
    const on = (id: string, fn: () => void) =>
      document.getElementById(id)?.addEventListener('pointerup', (ev) => {
        ev.preventDefault();
        fn();
        updateMenuLabels();
        (ev.currentTarget as HTMLElement).blur();
      });
    on('menu-resume', () => core.resume());
    on('menu-theme', () => nextTheme());
    on('menu-sound', () => { audio.toggleSound(); updateSoundButton(); });
    on('menu-music', () => { audio.toggleMusic(); updateSoundButton(); });
  }
  const placeMenu = () => {
    if (menu) menu.style.transform = `translate(-50%, -50%) rotate(${-rotation}deg)`;
  };
  placeMenu();

  // The Android shell reports the sensor angle (degrees, -1 when flat); the
  // web layer quantizes it with hysteresis. Requirement 20.4.
  window.addEventListener('kiroman-device-rotation', (ev) => {
    if (!deviceMode) return;
    const next = quantizeRotation(Number((ev as CustomEvent).detail), rotation);
    if (next === rotation) return;
    rotation = next;
    renderer.setViewRotation(rotation);
    placeMenu();
  });

  if (isNative) {
    // Back: pause during play; otherwise leave the app (Req 20.10).
    void App.addListener('backButton', () => {
      const st = latest?.status;
      if (st === 'playing' || st === 'dying' || st === 'level-transition') core.pause();
      else void App.exitApp();
    });
    // Background: pause and silence; stay paused on return (Req 20.11).
    void App.addListener('appStateChange', ({ isActive }) => {
      if (!isActive) core.pause();
      audio.setSuspended(!isActive);
    });
  }

  // Read-only hook for testing on devices (e.g. over Chrome DevTools):
  // `window.__kiroman.status()` and `.rotation()`.
  (window as unknown as { __kiroman?: unknown }).__kiroman = {
    status: () => latest?.status ?? null,
    taps: () => tapLog.splice(0),
    rotation: () => rotation,
  };

  let lastTime: number | null = null;
  let frameCount = 0;
  let lastViewport = availableViewport();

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

    // A new game on the start screen picks up the current screen size.
    if (fillMode && snapshot.status === 'start') {
      const want = resolveMazeSize(fillSize());
      const have = core.getMazeDimensions();
      if (want.cols !== have.cols || want.rows !== have.rows) {
        mazeSize = want;
        core.setMazeSize(want);
        hud.setWidth(logicalSize().width);
        applyCanvasSize();
        snapshot = core.tick(0);
        latest = snapshot;
      }
    }
    const showMenu = deviceMode && snapshot.status === 'paused';
    if (menu && menu.hidden === showMenu) menu.hidden = !showMenu;
    // Safe-area insets can arrive after startup (Capacitor injects them), and
    // don't fire a resize event, so re-check them a few times a second.
    if (deviceMode && ++frameCount % 15 === 0) {
      const v = availableViewport();
      if (v.w !== lastViewport.w || v.h !== lastViewport.h) {
        lastViewport = v;
        applyCanvasSize();
      }
    }
    if (pauseBtn) {
      const paused = snapshot.status === 'paused';
      pauseBtn.textContent = paused ? 'Resume' : 'Pause';
      pauseBtn.disabled = !paused && !['playing', 'dying', 'level-transition'].includes(snapshot.status);
    }
    const activeTheme = themeRegistry.getActive();
    renderer.draw(snapshot, activeTheme);
    // The HUD runs along the viewer's top edge (Req 20.7); at rotation 0
    // this is the usual strip at the top of the canvas.
    const L = logicalSize();
    const f = userFrame(rotation, L.width, L.height);
    ctx.save();
    ctx.transform(f.a, f.b, f.c, f.d, f.e, f.f);
    hud.setWidth(f.width);
    hud.update(snapshot.hud, snapshot.pendingEvents);
    ctx.restore();
    requestAnimationFrame(loop);
  }
  requestAnimationFrame(loop);
}

void main();
