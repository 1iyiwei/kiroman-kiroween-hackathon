/**
 * Smoke tests for MazeGenerator — quick sanity checks.
 * These are run as part of task 2.1 verification; more thorough unit and
 * property tests live in tasks 2.2–2.5.
 */
import { describe, it, expect } from 'vitest';
import { generateMaze, getMazeSnapshot } from './MazeGenerator.js';
import type { MazeGeneratorOptions } from './MazeGenerator.js';

const BASE_OPTS: MazeGeneratorOptions = {
  seed: 42,
  cols: 28,
  rows: 31,
  complexity: 0.3,
  pelletCount: 4,
};

function isNavigable(tile: string): boolean {
  return tile === 'dot' || tile === 'power-pellet' || tile === 'empty';
}

function floodFill(
  tiles: string[][],
  startX: number,
  startY: number,
): boolean[][] {
  const rows = tiles.length;
  const cols = tiles[0].length;
  const reached: boolean[][] = Array.from({ length: rows }, () =>
    Array(cols).fill(false),
  );
  const queue: { x: number; y: number }[] = [{ x: startX, y: startY }];
  reached[startY][startX] = true;
  while (queue.length) {
    const { x, y } = queue.shift()!;
    for (const [dx, dy] of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as [number, number][]) {
      const nx = x + dx;
      const ny = y + dy;
      if (nx < 0 || nx >= cols || ny < 0 || ny >= rows) continue;
      if (reached[ny][nx]) continue;
      if (!isNavigable(tiles[ny][nx])) continue;
      reached[ny][nx] = true;
      queue.push({ x: nx, y: ny });
    }
  }
  return reached;
}

describe('MazeGenerator — smoke tests', () => {
  it('seed reproducibility: same seed produces byte-identical tiles', () => {
    const a = generateMaze(BASE_OPTS);
    const b = generateMaze(BASE_OPTS);
    const identical = a.tiles.every((row, y) =>
      row.every((t, x) => t === b.tiles[y][x]),
    );
    expect(identical).toBe(true);
  });

  it('places exactly pelletCount power pellets', () => {
    const layout = generateMaze(BASE_OPTS);
    const count = layout.tiles.flat().filter(t => t === 'power-pellet').length;
    expect(count).toBe(BASE_OPTS.pelletCount);
  });

  it('left tunnel exit is empty', () => {
    const layout = generateMaze(BASE_OPTS);
    expect(layout.tiles[14][0]).toBe('empty');
  });

  it('right tunnel exit is empty', () => {
    const layout = generateMaze(BASE_OPTS);
    expect(layout.tiles[14][27]).toBe('empty');
  });

  it('kiroStart tile is empty', () => {
    const layout = generateMaze(BASE_OPTS);
    expect(layout.tiles[23][13]).toBe('empty');
  });

  it('ghost house interior tiles are ghost-house', () => {
    const layout = generateMaze(BASE_OPTS);
    for (const col of [12, 13, 14, 15]) {
      for (const row of [13, 14]) {
        expect(layout.tiles[row][col]).toBe('ghost-house');
      }
    }
  });

  it('ghost house outer border tiles are wall', () => {
    const layout = generateMaze(BASE_OPTS);
    // Top and bottom border row
    for (let col = 11; col <= 16; col++) {
      expect(layout.tiles[12][col]).toBe('wall');
      expect(layout.tiles[15][col]).toBe('wall');
    }
    // Left and right border columns
    for (let row = 12; row <= 15; row++) {
      expect(layout.tiles[row][11]).toBe('wall');
      expect(layout.tiles[row][16]).toBe('wall');
    }
  });

  it('all navigable tiles are connected from kiroStart', () => {
    const layout = generateMaze(BASE_OPTS);
    const reached = floodFill(layout.tiles, layout.kiroStart.x, layout.kiroStart.y);
    for (let y = 0; y < 31; y++) {
      for (let x = 0; x < 28; x++) {
        if (isNavigable(layout.tiles[y][x])) {
          expect(reached[y][x]).toBe(true);
        }
      }
    }
  });

  it('tunnel pairs map left edge to right edge at row 14', () => {
    const layout = generateMaze(BASE_OPTS);
    expect(layout.tunnelPairs).toHaveLength(1);
    const [left, right] = layout.tunnelPairs[0];
    expect(left).toEqual({ x: 0, y: 14 });
    expect(right).toEqual({ x: 27, y: 14 });
  });

  it('getMazeSnapshot returns all required fields', () => {
    const layout = generateMaze(BASE_OPTS);
    const snap = getMazeSnapshot(layout);
    expect(snap.seed).toBe(42);
    expect(snap.width).toBe(28);
    expect(snap.height).toBe(31);
    expect(snap.kiroStart).toEqual({ x: 13, y: 23 });
    expect(snap.ghostHouseBounds).toBeDefined();
    expect(snap.tunnelPairs).toHaveLength(1);
    expect(snap.powerPelletPositions).toHaveLength(4);
    expect(snap.tiles).toHaveLength(31);
    expect(snap.tiles[0]).toHaveLength(28);
  });

  it('left-right symmetry (outside ghost house and tunnel row)', () => {
    const layout = generateMaze(BASE_OPTS);
    for (let y = 0; y < 31; y++) {
      if (y === 14) continue; // tunnel row
      for (let x = 0; x < 14; x++) {
        // skip ghost house area cols 11–16
        if (x >= 11 && x <= 13) continue;
        const mirrorX = 27 - x;
        // Ghost pellets are placed asymmetrically; compare them as dots.
        const norm = (t: string) => (t === 'ghost-pellet' ? 'dot' : t);
        expect(norm(layout.tiles[y][x])).toBe(norm(layout.tiles[y][mirrorX]));
      }
    }
  });

  it('kiroStart tile is NOT a dot (empty, not filled with dot)', () => {
    const layout = generateMaze(BASE_OPTS);
    // After dot population, kiroStart should remain 'empty', not 'dot'
    expect(layout.tiles[23][13]).toBe('empty');
  });

  it('different seeds produce different tile layouts', () => {
    const a = generateMaze({ ...BASE_OPTS, seed: 1 });
    const b = generateMaze({ ...BASE_OPTS, seed: 999999 });
    const identical = a.tiles.every((row, y) =>
      row.every((t, x) => t === b.tiles[y][x]),
    );
    expect(identical).toBe(false);
  });
});
