/**
 * Pause / resume: game state is frozen while paused, theme changes are
 * allowed, and resuming continues exactly where the game stopped.
 */
import { describe, it, expect } from 'vitest';
import { GameCore } from './GameCore.js';
import type { GameSnapshot } from './types.js';

function frozenView(s: GameSnapshot) {
  return {
    score: s.hud.score,
    lives: s.hud.lives,
    level: s.hud.level,
    kiro: [s.kiro.pixelX, s.kiro.pixelY, s.kiro.animFrame, s.kiro.ghostModeSecondsLeft],
    enemies: s.enemies.map((e) => [e.pixelX, e.pixelY, e.mode, e.frightenedSecondsLeft]),
    tiles: JSON.stringify(s.maze.tiles),
  };
}

function startedGame(): GameCore {
  const core = new GameCore();
  core.sendInput({ type: 'direction', direction: 'left' });
  for (let i = 0; i < 60; i++) core.tick(16);
  return core;
}

describe('pause', () => {
  it('freezes the game and shows PAUSED', () => {
    const core = startedGame();
    const before = core.tick(16);
    expect(before.status).toBe('playing');

    core.pause();
    let snap = core.tick(16);
    expect(snap.status).toBe('paused');
    expect(snap.hud.overlayMessage).toBe('PAUSED');
    const frozen = frozenView(snap);

    core.sendInput({ type: 'direction', direction: 'up' }); // ignored while paused
    for (let i = 0; i < 200; i++) snap = core.tick(16);
    expect(frozenView(snap)).toEqual(frozen);
  });

  it('allows theme changes without changing game state', () => {
    const core = startedGame();
    core.pause();
    const frozen = frozenView(core.tick(16));
    core.setTheme('christmas');
    const snap = core.tick(16);
    expect(snap.hud.theme).toBe('christmas');
    expect(snap.status).toBe('paused');
    expect(frozenView(snap)).toEqual(frozen);
  });

  it('resumes where it stopped', () => {
    const core = startedGame();
    core.pause();
    core.tick(16);
    core.resume();
    const snap = core.tick(16);
    expect(snap.status).toBe('playing');
    expect(snap.hud.overlayMessage).toBeNull();
  });

  it('togglePause flips state and is a no-op on the start screen', () => {
    const fresh = new GameCore();
    expect(fresh.togglePause()).toBe(false);
    expect(fresh.tick(16).status).toBe('start');

    const core = startedGame();
    expect(core.togglePause()).toBe(true);
    expect(core.togglePause()).toBe(false);
    expect(core.tick(16).status).toBe('playing');
  });
});
