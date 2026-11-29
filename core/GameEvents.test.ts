/**
 * GameSnapshot.events (Requirement 18.1): one-shot events, each reported in
 * exactly one snapshot.
 */
import { describe, it, expect } from 'vitest';
import { GameCore } from './GameCore.js';
import type { GameEvent, GameSnapshot, TileState } from './types.js';

function count(tiles: TileState[][], t: TileState): number {
  return tiles.reduce((n, row) => n + row.filter((x) => x === t).length, 0);
}

function run(core: GameCore, ms: number, step = 16): { events: GameEvent[]; last: GameSnapshot } {
  const events: GameEvent[] = [];
  let last = core.tick(step);
  events.push(...last.events);
  for (let t = step; t < ms; t += step) {
    last = core.tick(step);
    events.push(...last.events);
  }
  return { events, last };
}

const types = (events: GameEvent[], type: GameEvent['type']) => events.filter((e) => e.type === type);

describe('game events', () => {
  it('reports game-start once and one dot event per eaten dot', () => {
    const core = new GameCore();
    const before = core.tick(16);
    expect(before.events).toEqual([]);
    const dotsBefore = count(before.maze.tiles, 'dot');

    core.sendInput({ type: 'direction', direction: 'left' });
    const { events, last } = run(core, 1500);
    expect(types(events, 'game-start')).toHaveLength(1);
    expect(events[0]).toEqual({ type: 'game-start' });

    const eaten = dotsBefore - count(last.maze.tiles, 'dot');
    expect(eaten).toBeGreaterThan(0);
    expect(types(events, 'dot')).toHaveLength(eaten);
  });

  it('reports pause and resume once each, and nothing while paused', () => {
    const core = new GameCore();
    core.sendInput({ type: 'direction', direction: 'left' });
    run(core, 200);
    core.pause();
    core.pause(); // already paused: no second event
    const paused = run(core, 500);
    expect(types(paused.events, 'pause')).toHaveLength(1);
    expect(paused.events).toHaveLength(1);
    core.resume();
    const resumed = core.tick(16);
    expect(types(resumed.events, 'resume')).toHaveLength(1);
  });

  it('reports deaths with remaining lives and a single game-over', () => {
    // Kiro stays near the start; enemies eventually catch it every life.
    const core = new GameCore({ mazeSize: 'small' });
    const lives = core.tick(16).lives;
    core.sendInput({ type: 'direction', direction: 'left' });
    const { events, last } = run(core, 400_000);
    expect(last.status).toBe('game-over');
    const deaths = types(events, 'death') as { type: 'death'; livesLeft: number }[];
    expect(deaths.length).toBeGreaterThanOrEqual(lives);
    expect(deaths[deaths.length - 1].livesLeft).toBe(0);
    expect(types(events, 'game-over')).toHaveLength(1);
  });

  it('does not repeat events across snapshots', () => {
    const core = new GameCore();
    core.sendInput({ type: 'direction', direction: 'left' });
    core.tick(16);
    const a = core.tick(16);
    const b = core.tick(0);
    expect(b.events).toEqual([]);
    expect(a.events.some((e) => e.type === 'game-start')).toBe(false);
  });
});
