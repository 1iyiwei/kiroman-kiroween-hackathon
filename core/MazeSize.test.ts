/**
 * Smoke tests for the maze size presets (small / medium / large).
 */
import { describe, it, expect } from 'vitest';
import { generateMaze } from './MazeGenerator.js';
import {
  MAZE_SIZE_PRESETS,
  MIN_MAZE_DIM,
  MAX_MAZE_DIM,
  parseMazeSize,
  resolveMazeSize,
} from './config.js';
import type { MazeSizePreset } from './config.js';
import { GameCore } from './GameCore.js';
import { getActiveGeometry } from './geometry.js';

const PRESETS = Object.keys(MAZE_SIZE_PRESETS) as MazeSizePreset[];
const nav = (t: string) => t === 'dot' || t === 'power-pellet' || t === 'ghost-pellet' || t === 'empty';

describe.each(PRESETS)('maze preset %s', (preset) => {
  const { cols, rows } = MAZE_SIZE_PRESETS[preset];

  it('generates valid, connected mazes with the right size', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const m = generateMaze({ seed, cols, rows, complexity: (seed % 10) / 10, pelletCount: 4 });
      expect(m.tiles.length).toBe(rows);
      expect(m.tiles.every((r) => r.length === cols)).toBe(true);

      // Connectivity from Kiro's start.
      const seen = new Set<string>();
      const q = [m.kiroStart];
      seen.add(`${m.kiroStart.x},${m.kiroStart.y}`);
      while (q.length) {
        const c = q.shift()!;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const x = c.x + dx, y = c.y + dy;
          if (x < 0 || y < 0 || x >= cols || y >= rows) continue;
          if (!nav(m.tiles[y][x]) || seen.has(`${x},${y}`)) continue;
          seen.add(`${x},${y}`);
          q.push({ x, y });
        }
      }
      let navCount = 0;
      m.tiles.forEach((r) => r.forEach((t) => { if (nav(t)) navCount++; }));
      expect(seen.size).toBe(navCount);

      // Anchors in range, ghost pellets placed, tunnel inside the grid.
      expect(m.ghostPelletPositions.length).toBe(2);
      expect(m.powerPelletPositions.length).toBeGreaterThan(0);
      const [a, b] = m.tunnelPairs[0];
      expect(a.x).toBe(0);
      expect(b.x).toBe(cols - 1);
      // Ghost house exit tile (above the house) must be navigable.
      const exitX = m.ghostHouseBounds.x + 2;
      const exitY = m.ghostHouseBounds.y - 1;
      expect(exitY).toBeGreaterThanOrEqual(0);
      expect(nav(m.tiles[exitY][exitX])).toBe(true);
    }
  });

  it('GameCore exposes the preset dimensions and runs without errors', () => {
    const core = new GameCore({ mazeSize: preset });
    expect(core.getMazeSize()).toBe(preset);
    expect(getActiveGeometry().cols).toBe(cols);
    core.sendInput({ type: 'direction', direction: 'left' });
    let snap = core.tick(16);
    for (let i = 0; i < 600; i++) snap = core.tick(16);
    expect(snap.maze.width).toBe(cols);
    expect(snap.maze.height).toBe(rows);
    expect(snap.debugLog ?? []).toEqual([]);
  });
});

describe('setMazeSize', () => {
  it('switches size and returns to the start screen', () => {
    const core = new GameCore();
    core.setMazeSize('small');
    const snap = core.tick(16);
    expect(snap.maze.width).toBe(MAZE_SIZE_PRESETS.small.cols);
    expect(snap.status).toBe('start');
    core.setMazeSize('large');
  });
});

describe('custom maze sizes', () => {
  it('parses presets and WxH strings', () => {
    expect(parseMazeSize('small')).toBe('small');
    expect(parseMazeSize('10x12')).toEqual({ cols: 10, rows: 12 });
    expect(parseMazeSize(' 16X20 ')).toEqual({ cols: 16, rows: 20 });
    expect(parseMazeSize('10')).toBeNull();
    expect(parseMazeSize('axb')).toBeNull();
    expect(parseMazeSize(null)).toBeNull();
  });

  it('clamps to the supported range and evens the width', () => {
    expect(resolveMazeSize({ cols: 10, rows: 12 })).toEqual({ cols: 10, rows: 12 });
    expect(resolveMazeSize({ cols: 11, rows: 12 })).toEqual({ cols: 12, rows: 12 });
    expect(resolveMazeSize({ cols: 2, rows: 3 })).toEqual({ cols: MIN_MAZE_DIM, rows: MIN_MAZE_DIM });
    expect(resolveMazeSize({ cols: 999, rows: 999 })).toEqual({ cols: MAX_MAZE_DIM, rows: MAX_MAZE_DIM });
  });

  it.each([
    [10, 12],
    [8, 8],
    [11, 9],
    [40, 30],
    [64, 64],
  ])('GameCore runs a %ix%i maze', (cols, rows) => {
    const core = new GameCore({ mazeSize: { cols, rows } });
    const dims = resolveMazeSize({ cols, rows });
    expect(core.getMazeDimensions()).toEqual(dims);
    core.sendInput({ type: 'direction', direction: 'left' });
    let snap = core.tick(16);
    for (let i = 0; i < 600; i++) snap = core.tick(16);
    expect(snap.maze.width).toBe(dims.cols);
    expect(snap.maze.height).toBe(dims.rows);
    expect(snap.debugLog ?? []).toEqual([]);
    for (let seed = 1; seed <= 20; seed++) {
      const m = generateMaze({ seed, ...dims, complexity: (seed % 10) / 10, pelletCount: 4 });
      const b = m.ghostHouseBounds;
      expect(nav(m.tiles[b.y - 1][b.x + 2])).toBe(true);
      expect(m.kiroStart.y).toBeGreaterThan(b.y + b.height - 1);
    }
  });
});
