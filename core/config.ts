/**
 * GameConfig — immutable constants shared across the entire codebase.
 * Zero platform imports.
 */

/** Pixels per tile. */
export const TILE_SIZE = 16;

/**
 * Target on-screen tile size in CSS pixels for the screen-filling maze on the
 * web. The maze gets as many whole tiles of this size as fit the window, so
 * characters stay the same legible size at any window size. Override with
 * `?tile=<px>`.
 */
export const TARGET_TILE_PX = 32;
/** Smallest and largest accepted `?tile=` values, in CSS pixels. */
export const MIN_TARGET_TILE_PX = 16;
export const MAX_TARGET_TILE_PX = 128;
/** Maze width in tiles. */
export const MAZE_COLS = 28;

/** Maze height in tiles. */
export const MAZE_ROWS = 31;

/** Available maze size presets. `large` equals the original fixed size. */
export type MazeSizePreset = 'small' | 'medium' | 'large';

/**
 * Maze dimensions per preset, in tiles. Columns must be even so the maze can
 * be mirrored left-to-right. Fewer tiles at the same screen size means each
 * tile is drawn larger.
 */
export const MAZE_SIZE_PRESETS: Record<MazeSizePreset, { cols: number; rows: number }> = {
  small:  { cols: 20, rows: 21 },
  medium: { cols: 24, rows: 25 },
  large:  { cols: MAZE_COLS, rows: MAZE_ROWS },
};

/** Preset used when none is requested. */
export const DEFAULT_MAZE_SIZE: MazeSizePreset = 'large';

/** A maze size: a named preset or explicit dimensions in tiles. */
export type MazeSize = MazeSizePreset | { cols: number; rows: number };

/** Smallest and largest supported maze dimensions, in tiles (per side). */
export const MIN_MAZE_DIM = 8;
export const MAX_MAZE_DIM = 64;

/**
 * Resolves a maze size to concrete dimensions.
 * Custom sizes are rounded to integers and clamped to
 * [MIN_MAZE_DIM, MAX_MAZE_DIM]; an odd column count is rounded up to the next
 * even number because the maze is mirrored left to right.
 */
export function resolveMazeSize(size: MazeSize): { cols: number; rows: number } {
  if (typeof size === 'string') {
    return { ...(MAZE_SIZE_PRESETS[size] ?? MAZE_SIZE_PRESETS[DEFAULT_MAZE_SIZE]) };
  }
  const clamp = (n: number) =>
    Math.max(MIN_MAZE_DIM, Math.min(MAX_MAZE_DIM, Math.round(Number.isFinite(n) ? n : MIN_MAZE_DIM)));
  let cols = clamp(size.cols);
  const rows = clamp(size.rows);
  if (cols % 2 === 1) cols = cols < MAX_MAZE_DIM ? cols + 1 : cols - 1;
  return { cols, rows };
}

/**
 * Parses a size string: a preset name (`small`, `medium`, `large`) or
 * `<width>x<height>` in tiles, e.g. `10x12`. Returns null when unrecognised.
 * Dimensions are not clamped here; use `resolveMazeSize`.
 */
export function parseMazeSize(text: string | null | undefined): MazeSize | null {
  if (!text) return null;
  const t = text.trim().toLowerCase();
  if (t in MAZE_SIZE_PRESETS) return t as MazeSizePreset;
  const m = /^(\d{1,3})\s*[x×*]\s*(\d{1,3})$/.exec(t);
  if (!m) return null;
  return { cols: Number(m[1]), rows: Number(m[2]) };
}

/**
 * Kiro's movement speed at Level 1, in tiles per second. 20% of the
 * original 7.5 (Requirement 21.1); level scaling multiplies this.
 */
export const BASE_KIRO_SPEED = 1.5;

/** Enemy base movement speed at Level 1, in tiles per second (20% of the original 7.5). */
export const BASE_ENEMY_SPEED = 1.5;

/** Frightened Mode duration at Level 1, in seconds. */
export const BASE_FRIGHTENED_DURATION = 7.0;

/** Duration reduction per level, in seconds. */
export const FRIGHTENED_STEP = 0.5;

/** Minimum Frightened Mode duration regardless of level, in seconds. */
export const MIN_FRIGHTENED_DURATION = 2.0;

/** Points awarded for collecting a Dot. */
export const DOT_POINTS = 10;

/** Points awarded for collecting a Power Pellet. */
export const PELLET_POINTS = 50;

/** Points awarded for collecting a Ghost Pellet (same as a Power Pellet). */
export const GHOST_PELLET_POINTS = 50;

/** Number of Ghost Pellets placed in a freshly generated Maze. */
export const GHOST_PELLET_COUNT = 2;

/** Minimum Manhattan distance in tiles between any two Ghost Pellets. */
export const GHOST_PELLET_MIN_SPACING = 8;

/** Opacity used to render Kiro while Ghost Mode is active. */
export const GHOST_MODE_ALPHA = 0.5;

/** Score threshold for a bonus life (awarded once per session). */
export const BONUS_LIFE_THRESHOLD = 10_000;

/** Starting number of lives for a new game. */
export const INITIAL_LIVES = 3;

/** Per-level fractional speed increase for Kiro (2% per level). */
export const KIRO_SPEED_INCREMENT = 0.02;

/** Maximum speed multiplier for Kiro (120% of base). */
export const KIRO_MAX_SPEED_MULT = 1.20;

/** Per-level fractional speed increase for enemies (5% per level). */
export const ENEMY_SPEED_INCREMENT = 0.05;

/** Maximum speed multiplier for enemies (150% of base). */
export const ENEMY_MAX_SPEED_MULT = 1.50;

// ---------------------------------------------------------------------------
// Derived helpers (computed from the constants above, not independently magic)
// ---------------------------------------------------------------------------

/**
 * Returns the frightened duration for a given level.
 * Formula: max(MIN_FRIGHTENED_DURATION, BASE_FRIGHTENED_DURATION - FRIGHTENED_STEP * (level - 1))
 */
export function frightenedDuration(level: number): number {
  return Math.max(
    MIN_FRIGHTENED_DURATION,
    BASE_FRIGHTENED_DURATION - FRIGHTENED_STEP * (level - 1),
  );
}

/**
 * Returns Kiro's speed multiplier for a given level.
 * Formula: min(KIRO_MAX_SPEED_MULT, 1.0 + KIRO_SPEED_INCREMENT * (level - 1))
 */
export function kiroSpeedMultiplier(level: number): number {
  return Math.min(KIRO_MAX_SPEED_MULT, 1.0 + KIRO_SPEED_INCREMENT * (level - 1));
}

/**
 * Returns the enemy speed multiplier for a given level.
 * Formula: min(ENEMY_MAX_SPEED_MULT, 1.0 + ENEMY_SPEED_INCREMENT * (level - 1))
 */
export function enemySpeedMultiplier(level: number): number {
  return Math.min(ENEMY_MAX_SPEED_MULT, 1.0 + ENEMY_SPEED_INCREMENT * (level - 1));
}

/**
 * Returns the maze complexity for a given level.
 * Formula: min(1.0, (level - 1) / 9)
 */
export function mazeComplexity(level: number): number {
  return Math.min(1.0, (level - 1) / 9);
}

/** Combo points for successive enemy eats within one Power Pellet activation. */
export const COMBO_POINTS: [200, 400, 800, 1600] = [200, 400, 800, 1600];

// ---------------------------------------------------------------------------
// End-of-mode warning (Frightened Mode and Ghost Mode)
// ---------------------------------------------------------------------------
/** Length of the end-of-mode warning, in seconds before the mode ends. */
export const MODE_WARNING_SECONDS = 2.0;
/** Seconds each phase of the warning flash lasts (power form, then normal form). */
export const MODE_WARNING_FLASH_PERIOD = 0.2;

/**
 * Length of the warning for a level: MODE_WARNING_SECONDS, but never more
 * than half the mode, so short late-level modes don't flash from the start.
 */
export function modeWarningSeconds(level: number): number {
  return Math.min(MODE_WARNING_SECONDS, frightenedDuration(level) / 2);
}

/**
 * Flash step for a mode with `secondsLeft` remaining, or null when the mode
 * is inactive or not yet in its warning. The step counts down by one every
 * MODE_WARNING_FLASH_PERIOD; a change of step is one tick of the warning.
 */
export function modeWarningStep(secondsLeft: number, level: number): number | null {
  if (!(secondsLeft > 0) || secondsLeft > modeWarningSeconds(level)) return null;
  return Math.floor(secondsLeft / MODE_WARNING_FLASH_PERIOD);
}

/**
 * True when a flash step shows the normal form (odd steps); even steps show
 * the power form (frightened enemy, translucent ghost-mode Kiro).
 */
export function modeWarningShowsNormal(step: number): boolean {
  return step % 2 !== 0;
}
