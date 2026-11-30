/**
 * End-of-mode warning: pure helpers and the one-shot events GameCore emits
 * while Frightened Mode and Ghost Mode run out.
 */
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { GameCore } from './GameCore.js';
import {
  MODE_WARNING_SECONDS,
  frightenedDuration,
  modeWarningSeconds,
  modeWarningShowsNormal,
  modeWarningStep,
} from './config.js';
import type { GameEvent } from './types.js';

beforeEach(() => {
  vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('warning helpers', () => {
  it('warns for the last 2 seconds, or half of a short mode', () => {
    expect(modeWarningSeconds(1)).toBe(MODE_WARNING_SECONDS);
    expect(frightenedDuration(20)).toBe(2);
    expect(modeWarningSeconds(20)).toBe(1);
  });

  it('has no step outside the warning window', () => {
    expect(modeWarningStep(0, 1)).toBeNull();
    expect(modeWarningStep(-1, 1)).toBeNull();
    expect(modeWarningStep(7, 1)).toBeNull();
    expect(modeWarningStep(2.01, 1)).toBeNull();
    expect(modeWarningStep(2, 1)).not.toBeNull();
  });

  it('counts steps down every 0.2 s and alternates the form', () => {
    expect(modeWarningStep(1.95, 1)).toBe(9);
    expect(modeWarningStep(1.75, 1)).toBe(8);
    expect(modeWarningStep(0.05, 1)).toBe(0);
    expect(modeWarningShowsNormal(9)).toBe(true);
    expect(modeWarningShowsNormal(8)).toBe(false);
  });
});

type Internals = {
  kiro: { state: { ghostModeTimer: number } };
  enemies: { state: { mode: string; priorMode: string; frightenedTimer: number } }[];
};

function startedCore(): GameCore {
  const core = new GameCore({ mazeSize: 'small' });
  core.sendInput({ type: 'direction', direction: 'left' });
  core.tick(16);
  core.tick(16);
  return core;
}

function runEvents(core: GameCore, seconds: number, step = 16): GameEvent[] {
  const events: GameEvent[] = [];
  for (let t = 0; t < seconds * 1000; t += step) events.push(...core.tick(step).events);
  return events;
}

describe('warning events', () => {
  it('emits ghost-warning ticks only in the last 2 s, alternating, then ghost-mode-end', () => {
    const core = startedCore();
    (core as unknown as Internals).kiro.state.ghostModeTimer = 3.0;
    const events = runEvents(core, 3.2);
    const types = events.map((e) => e.type);
    expect(types.indexOf('ghost-warning')).toBeGreaterThanOrEqual(0);
    expect(types.indexOf('ghost-warning')).toBeLessThan(types.indexOf('ghost-mode-end'));
    const warnings = events.filter((e) => e.type === 'ghost-warning') as { normal: boolean }[];
    // 2 s at 0.2 s per step is about 10 ticks.
    expect(warnings.length).toBeGreaterThanOrEqual(9);
    expect(warnings.length).toBeLessThanOrEqual(11);
    warnings.forEach((w, i) => i > 0 && expect(w.normal).toBe(!warnings[i - 1].normal));
    expect(types.filter((t) => t === 'ghost-mode-end')).toHaveLength(1);
  });

  it('emits frightened-warning ticks in the last 2 s, then frightened-end', () => {
    const core = startedCore();
    const enemies = (core as unknown as Internals).enemies;
    for (const e of enemies) {
      e.state.priorMode = 'chase';
      e.state.mode = 'frightened';
      e.state.frightenedTimer = 3.0;
    }
    const events = runEvents(core, 3.2);
    const types = events.map((e) => e.type);
    const n = types.filter((t) => t === 'frightened-warning').length;
    expect(n).toBeGreaterThanOrEqual(9);
    expect(n).toBeLessThanOrEqual(11); // one per step, not one per enemy
    expect(types.indexOf('frightened-warning')).toBeLessThan(types.indexOf('frightened-end'));
  });

  it('emits no warning while the timer is above 2 s or when restarted', () => {
    const core = startedCore();
    (core as unknown as Internals).kiro.state.ghostModeTimer = 7;
    const events = runEvents(core, 4);
    expect(events.some((e) => e.type === 'ghost-warning')).toBe(false);
  });

  it('emits nothing while paused', () => {
    const core = startedCore();
    (core as unknown as Internals).kiro.state.ghostModeTimer = 1.5;
    core.pause();
    core.tick(16);
    const events = runEvents(core, 1);
    expect(events.some((e) => e.type === 'ghost-warning')).toBe(false);
  });
});
