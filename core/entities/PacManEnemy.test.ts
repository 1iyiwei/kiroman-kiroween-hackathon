/**
 * Enemy chomp animation: frames advance at 12 FPS through a 4-frame cycle,
 * freeze while paused, and stay put for eaten enemies.
 */
import { describe, it, expect } from 'vitest';
import { PacManEnemy, ENEMY_ANIM_FRAMES, ENEMY_ANIM_FRAME_DURATION } from './PacManEnemy.js';
import { GameCore } from '../GameCore.js';

describe('enemy animation', () => {
  it('cycles through the chomp frames', () => {
    const e = new PacManEnemy('blinky');
    const seen: number[] = [];
    for (let i = 0; i < ENEMY_ANIM_FRAMES * 2; i++) {
      e.advanceAnimTimer(ENEMY_ANIM_FRAME_DURATION + 1e-9);
      seen.push(e.state.animFrame);
    }
    expect(seen).toEqual([1, 2, 3, 0, 1, 2, 3, 0]);
  });

  it('does not animate eaten enemies, and reset returns to frame 0', () => {
    const e = new PacManEnemy('pinky');
    e.advanceAnimTimer(ENEMY_ANIM_FRAME_DURATION * 1.5);
    expect(e.state.animFrame).toBe(1);
    e.state.mode = 'eaten';
    e.advanceAnimTimer(1);
    expect(e.state.animFrame).toBe(1);
    e.reset();
    expect(e.state.animFrame).toBe(0);
  });

  it('animates during play and freezes while paused', () => {
    const core = new GameCore();
    core.sendInput({ type: 'direction', direction: 'left' });
    const frames = new Set<number>();
    for (let i = 0; i < 30; i++) frames.add(core.tick(16).enemies[0].animFrame);
    expect(frames.size).toBe(ENEMY_ANIM_FRAMES);

    core.pause();
    const before = core.tick(16).enemies.map((e) => e.animFrame);
    for (let i = 0; i < 30; i++) core.tick(16);
    expect(core.tick(16).enemies.map((e) => e.animFrame)).toEqual(before);
  });
});
