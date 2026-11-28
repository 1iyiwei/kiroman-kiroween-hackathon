/**
 * InputAdapter — translates browser input into core InputEvents.
 *
 * Keyboard (task 12.1) lives here. Touch swipe (task 12.2) can be added in
 * this file using `directionFromDelta` and `InputAdapter.sendDirection`.
 *
 * Requirements: 8.2, 8.3
 */

import type { Direction, GameSnapshot, IGameCore } from '../core/index.js';

/** Keyboard key (KeyboardEvent.key) → Direction. Letters are lowercase. */
export const KEY_TO_DIRECTION: Readonly<Record<string, Direction>> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  w: 'up',
  s: 'down',
  a: 'left',
  d: 'right',
};

/** Returns the Direction for a KeyboardEvent.key, or null if unmapped. */
export function directionFromKey(key: string): Direction | null {
  const k = key.length === 1 ? key.toLowerCase() : key;
  return Object.prototype.hasOwnProperty.call(KEY_TO_DIRECTION, k) ? KEY_TO_DIRECTION[k] : null;
}

/**
 * Converts a pointer/touch displacement (screen coordinates, y grows down)
 * into a Direction using the dominant axis. Returns null when the movement
 * is shorter than `minDistance` pixels. Intended for swipe support (12.2).
 */
export function directionFromDelta(dx: number, dy: number, minDistance = 20): Direction | null {
  if (Math.hypot(dx, dy) < minDistance) return null;
  if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
  return dy > 0 ? 'down' : 'up';
}

export interface InputAdapterOptions {
  /** Event target for key listeners. Defaults to `window`. */
  target?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
  /**
   * Returns the current game status. Used for the Space key: the core has no
   * dedicated start/restart event, and it starts (or restarts from game-over)
   * on the first direction input. When status is 'start' or 'game-over',
   * Space sends `startDirection` to trigger that. Otherwise Space is ignored.
   */
  getStatus?: () => GameSnapshot['status'];
  /** Direction sent by Space to start/restart. Defaults to 'left'. */
  startDirection?: Direction;
  /** Event target for touch listeners (typically the canvas). Touch input is disabled if omitted. */
  touchTarget?: Pick<EventTarget, 'addEventListener' | 'removeEventListener'>;
}

export class InputAdapter {
  private readonly target: NonNullable<InputAdapterOptions['target']>;
  private readonly getStatus?: () => GameSnapshot['status'];
  private readonly startDirection: Direction;
  private readonly touchTarget?: InputAdapterOptions['touchTarget'];
  private touchStart: { x: number; y: number } | null = null;

  constructor(private readonly core: Pick<IGameCore, 'sendInput'>, options: InputAdapterOptions = {}) {
    this.target = options.target ?? window;
    this.getStatus = options.getStatus;
    this.startDirection = options.startDirection ?? 'left';
    this.touchTarget = options.touchTarget;
  }

  /** Start listening for keyboard input. */
  attach(): void {
    this.target.addEventListener('keydown', this.onKeyDown as EventListener);
    this.touchTarget?.addEventListener('touchstart', this.onTouchStart as EventListener, { passive: true });
    this.touchTarget?.addEventListener('touchend', this.onTouchEnd as EventListener);
    this.touchTarget?.addEventListener('touchcancel', this.onTouchCancel as EventListener);
  }

  /** Stop listening. */
  detach(): void {
    this.target.removeEventListener('keydown', this.onKeyDown as EventListener);
    this.touchTarget?.removeEventListener('touchstart', this.onTouchStart as EventListener);
    this.touchTarget?.removeEventListener('touchend', this.onTouchEnd as EventListener);
    this.touchTarget?.removeEventListener('touchcancel', this.onTouchCancel as EventListener);
    this.touchStart = null;
  }

  /** Forward a direction to the core. Shared by keyboard and swipe input. */
  sendDirection(direction: Direction): void {
    this.core.sendInput({ type: 'direction', direction });
  }

  private readonly onTouchStart = (e: TouchEvent): void => {
    const t = e.touches[0] ?? e.changedTouches[0];
    this.touchStart = t ? { x: t.clientX, y: t.clientY } : null;
  };

  private readonly onTouchEnd = (e: TouchEvent): void => {
    const start = this.touchStart;
    this.touchStart = null;
    const t = e.changedTouches[0];
    if (!start || !t) return;
    const dir = directionFromDelta(t.clientX - start.x, t.clientY - start.y, 20);
    if (dir === null) return;
    e.preventDefault();
    this.sendDirection(dir);
  };

  private readonly onTouchCancel = (): void => {
    this.touchStart = null;
  };

  private readonly onKeyDown = (e: KeyboardEvent): void => {
    if (e.key === ' ' || e.code === 'Space') {
      const status = this.getStatus?.();
      if (status === 'start' || status === 'game-over') {
        e.preventDefault();
        this.sendDirection(this.startDirection);
      }
      return;
    }
    const dir = directionFromKey(e.key);
    if (dir === null) return;
    e.preventDefault();
    this.sendDirection(dir);
  };
}
