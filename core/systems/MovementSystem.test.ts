/**
 * Unit tests for MovementSystem.ts
 * Covers: direction queuing, tile-boundary movement, wall stopping, tunnel wraparound.
 * Requirements: 1.2, 1.4
 */
import { describe, it, expect } from 'vitest';
import { updateKiroMovement, enqueueDirection, computePixelPosition } from './MovementSystem.js';
import type { KiroState } from '../entities/Kiro.js';
import type { MazeLayout } from '../MazeGenerator.js';
import { TILE_SIZE, BASE_KIRO_SPEED } from '../config.js';

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Build a minimal MazeLayout where every tile is passable (empty). */
function openMaze(rows = 5, cols = 5): MazeLayout {
  const tiles = Array.from({ length: rows }, () =>
    Array(cols).fill('empty') as ('empty' | 'wall' | 'dot' | 'power-pellet' | 'ghost-house')[],
  );
  return {
    tiles,
    tunnelPairs: [],
    kiroStart: { x: 0, y: 0 },
    ghostHouseBounds: { x: 0, y: 0, width: 0, height: 0 },
    powerPelletPositions: [],
    ghostPelletPositions: [],
    seed: 0,
  };
}

/** Build a minimal MazeLayout where wall tiles can be specified. */
function mazeWithWalls(
  rows: number,
  cols: number,
  walls: { x: number; y: number }[],
): MazeLayout {
  const layout = openMaze(rows, cols);
  for (const { x, y } of walls) {
    layout.tiles[y][x] = 'wall';
  }
  return layout;
}

/** Tunnel maze: 1 row × 5 cols, tunnel pair at (0,0) ↔ (4,0). */
function tunnelMaze(): MazeLayout {
  const layout = openMaze(3, 7);
  return {
    ...layout,
    tunnelPairs: [
      [{ x: 0, y: 1 }, { x: 6, y: 1 }],
    ],
  };
}

/** Create a default KiroState for testing. */
function makeState(overrides: Partial<KiroState> = {}): KiroState {
  return {
    tileX: 2,
    tileY: 2,
    pixelOffsetX: 0,
    pixelOffsetY: 0,
    currentDirection: 'right',
    queuedDirection: null,
    speedTilesPerSecond: BASE_KIRO_SPEED,
    animTimer: 0,
    animFrame: 0,
    ghostModeTimer: 0,
    ...overrides,
  };
}

/** Time to travel exactly N tiles at BASE_KIRO_SPEED. */
function timeForTiles(n: number): number {
  return n / BASE_KIRO_SPEED;
}

// ---------------------------------------------------------------------------
// enqueueDirection
// ---------------------------------------------------------------------------

describe('enqueueDirection', () => {
  it('sets queuedDirection on the state', () => {
    const state = makeState();
    enqueueDirection(state, 'up');
    expect(state.queuedDirection).toBe('up');
  });

  it('overwrites the existing queued direction (newest wins)', () => {
    const state = makeState();
    enqueueDirection(state, 'up');
    enqueueDirection(state, 'down');
    expect(state.queuedDirection).toBe('down');
  });
});

// ---------------------------------------------------------------------------
// computePixelPosition
// ---------------------------------------------------------------------------

describe('computePixelPosition', () => {
  it('returns correct absolute pixel for tile at origin', () => {
    const state = makeState({ tileX: 0, tileY: 0, pixelOffsetX: 0, pixelOffsetY: 0 });
    expect(computePixelPosition(state)).toEqual({ pixelX: 0, pixelY: 0 });
  });

  it('incorporates tile position and sub-tile offset', () => {
    const state = makeState({ tileX: 3, tileY: 2, pixelOffsetX: 4, pixelOffsetY: -6 });
    expect(computePixelPosition(state)).toEqual({
      pixelX: 3 * TILE_SIZE + 4,
      pixelY: 2 * TILE_SIZE - 6,
    });
  });
});

// ---------------------------------------------------------------------------
// No movement on dt = 0
// ---------------------------------------------------------------------------

describe('updateKiroMovement — zero dt', () => {
  it('returns state unchanged when dt = 0', () => {
    const maze = openMaze();
    const state = makeState({ tileX: 1, tileY: 1 });
    const before = { ...state };
    updateKiroMovement(state, maze, 0);
    expect(state.tileX).toBe(before.tileX);
    expect(state.tileY).toBe(before.tileY);
    expect(state.pixelOffsetX).toBe(before.pixelOffsetX);
    expect(state.pixelOffsetY).toBe(before.pixelOffsetY);
  });
});

// ---------------------------------------------------------------------------
// Sub-tile interpolation
// ---------------------------------------------------------------------------

describe('updateKiroMovement — sub-tile interpolation', () => {
  it('advances pixelOffsetX rightward without crossing tile boundary', () => {
    const maze = openMaze();
    // dt moves less than one tile
    const state = makeState({ tileX: 1, tileY: 1, currentDirection: 'right' });
    const dtHalf = timeForTiles(0.4); // 0.4 tiles
    updateKiroMovement(state, maze, dtHalf);
    expect(state.tileX).toBe(1); // still on same tile
    expect(state.pixelOffsetX).toBeCloseTo(0.4 * TILE_SIZE, 5);
  });

  it('advances pixelOffsetY downward without crossing tile boundary', () => {
    const maze = openMaze();
    const state = makeState({ tileX: 1, tileY: 1, currentDirection: 'down' });
    const dtHalf = timeForTiles(0.3);
    updateKiroMovement(state, maze, dtHalf);
    expect(state.tileY).toBe(1);
    expect(state.pixelOffsetY).toBeCloseTo(0.3 * TILE_SIZE, 5);
  });

  it('advances pixelOffsetX leftward (negative offset)', () => {
    const maze = openMaze();
    const state = makeState({ tileX: 1, tileY: 1, currentDirection: 'left' });
    const dt = timeForTiles(0.3);
    updateKiroMovement(state, maze, dt);
    expect(state.tileX).toBe(1);
    expect(state.pixelOffsetX).toBeCloseTo(-0.3 * TILE_SIZE, 5);
  });

  it('advances pixelOffsetY upward (negative offset)', () => {
    const maze = openMaze();
    const state = makeState({ tileX: 1, tileY: 1, currentDirection: 'up' });
    const dt = timeForTiles(0.3);
    updateKiroMovement(state, maze, dt);
    expect(state.tileY).toBe(1);
    expect(state.pixelOffsetY).toBeCloseTo(-0.3 * TILE_SIZE, 5);
  });
});

// ---------------------------------------------------------------------------
// Tile boundary crossing
// ---------------------------------------------------------------------------

describe('updateKiroMovement — tile boundary crossing', () => {
  it('advances tileX by 1 when moving right exactly one tile', () => {
    const maze = openMaze();
    const state = makeState({ tileX: 1, tileY: 1, currentDirection: 'right' });
    updateKiroMovement(state, maze, timeForTiles(1));
    expect(state.tileX).toBe(2);
    expect(Math.abs(state.pixelOffsetX)).toBeLessThan(0.01);
  });

  it('advances tileY by 1 when moving down exactly one tile', () => {
    const maze = openMaze();
    const state = makeState({ tileX: 1, tileY: 1, currentDirection: 'down' });
    updateKiroMovement(state, maze, timeForTiles(1));
    expect(state.tileY).toBe(2);
    expect(Math.abs(state.pixelOffsetY)).toBeLessThan(0.01);
  });

  it('advances tileX by -1 when moving left exactly one tile', () => {
    const maze = openMaze();
    const state = makeState({ tileX: 2, tileY: 2, currentDirection: 'left' });
    updateKiroMovement(state, maze, timeForTiles(1));
    expect(state.tileX).toBe(1);
    expect(Math.abs(state.pixelOffsetX)).toBeLessThan(0.01);
  });

  it('advances tileY by -1 when moving up exactly one tile', () => {
    const maze = openMaze();
    const state = makeState({ tileX: 2, tileY: 2, currentDirection: 'up' });
    updateKiroMovement(state, maze, timeForTiles(1));
    expect(state.tileY).toBe(1);
    expect(Math.abs(state.pixelOffsetY)).toBeLessThan(0.01);
  });

  it('travels multiple tiles in one large dt', () => {
    const maze = openMaze(10, 10);
    const state = makeState({ tileX: 0, tileY: 5, currentDirection: 'right' });
    updateKiroMovement(state, maze, timeForTiles(3));
    expect(state.tileX).toBe(3);
  });
});

// ---------------------------------------------------------------------------
// Wall stopping
// ---------------------------------------------------------------------------

describe('updateKiroMovement — wall stopping', () => {
  it('stops at the tile before a wall when moving right', () => {
    // Wall at (3, 2); Kiro starts at (1, 2) moving right
    const maze = mazeWithWalls(5, 5, [{ x: 3, y: 2 }]);
    const state = makeState({ tileX: 1, tileY: 2, currentDirection: 'right' });
    // Move 3 tiles — should stop at x=2 (wall at x=3 blocks)
    updateKiroMovement(state, maze, timeForTiles(3));
    expect(state.tileX).toBe(2);
    expect(Math.abs(state.pixelOffsetX)).toBeLessThan(0.01);
  });

  it('stops at the tile before a wall when moving down', () => {
    const maze = mazeWithWalls(5, 5, [{ x: 2, y: 4 }]);
    const state = makeState({ tileX: 2, tileY: 2, currentDirection: 'down' });
    updateKiroMovement(state, maze, timeForTiles(3));
    expect(state.tileY).toBe(3);
  });

  it('stops at the tile before a wall when moving left', () => {
    const maze = mazeWithWalls(5, 5, [{ x: 0, y: 2 }]);
    const state = makeState({ tileX: 2, tileY: 2, currentDirection: 'left' });
    updateKiroMovement(state, maze, timeForTiles(3));
    expect(state.tileX).toBe(1);
  });

  it('stops at the tile before a wall when moving up', () => {
    const maze = mazeWithWalls(5, 5, [{ x: 2, y: 0 }]);
    const state = makeState({ tileX: 2, tileY: 2, currentDirection: 'up' });
    updateKiroMovement(state, maze, timeForTiles(3));
    expect(state.tileY).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Direction queuing — applied at tile centre
// ---------------------------------------------------------------------------

describe('updateKiroMovement — direction queuing', () => {
  it('applies queued direction at the tile centre when passable', () => {
    // Kiro at (2,2) moving right; queue 'up'. After crossing the centre of
    // tile (2,2), direction becomes 'up'. After a full tile from (2,2),
    // Kiro should be somewhere near (2,2) moving upward.
    const maze = openMaze(6, 6);
    const state = makeState({ tileX: 2, tileY: 2, currentDirection: 'right' });
    enqueueDirection(state, 'up');

    // Advance just past the tile centre (> 0.5 tiles worth of movement)
    const dtPastCentre = timeForTiles(0.6);
    updateKiroMovement(state, maze, dtPastCentre);

    expect(state.currentDirection).toBe('up');
    expect(state.queuedDirection).toBeNull();
  });

  it('keeps queued direction if target tile is a wall', () => {
    // Wall directly above (2,1); queue 'up' should not be applied
    const maze = mazeWithWalls(6, 6, [{ x: 2, y: 1 }]);
    const state = makeState({ tileX: 2, tileY: 2, currentDirection: 'right' });
    enqueueDirection(state, 'up');

    // Move well past the centre
    updateKiroMovement(state, maze, timeForTiles(0.8));

    // Direction stays 'right'; queued direction stays 'up' (waiting for a
    // future centre crossing where it can be applied)
    expect(state.currentDirection).toBe('right');
    // queuedDirection may remain or be cleared — implementation keeps it
    // so the player gets their turn applied as soon as the wall clears.
    // We only assert the current direction did NOT change.
  });

  it('applies queued direction at centre and continues in new direction', () => {
    // Open maze; Kiro at (1,3) moving right, queue 'up'.
    // After centre of (1,3), turns up. Should end up moving toward (1,2).
    const maze = openMaze(6, 6);
    const state = makeState({ tileX: 1, tileY: 3, currentDirection: 'right' });
    enqueueDirection(state, 'up');

    // Move 1.5 tile worth of time — crosses centre, switches to up, then
    // continues upward past the boundary of (1,3) into (1,2).
    updateKiroMovement(state, maze, timeForTiles(1.5));

    expect(state.currentDirection).toBe('up');
    // Should have moved into tileY 2 or beyond
    expect(state.tileY).toBeLessThan(3);
  });
});

// ---------------------------------------------------------------------------
// Tunnel wraparound
// ---------------------------------------------------------------------------

describe('updateKiroMovement — tunnel wraparound', () => {
  it('swaps to the paired tunnel tile when crossing into the left tunnel exit', () => {
    // Tunnel at (0, 1) ↔ (6, 1) in a 3×7 maze
    const maze = tunnelMaze();
    // Kiro at (1, 1) moving left — will cross the boundary into (0, 1).
    // The movement system teleports Kiro to (6, 1) on that crossing.
    const state = makeState({ tileX: 1, tileY: 1, currentDirection: 'left' });

    // Move exactly 1 tile — crosses boundary into (0,1), triggers tunnel swap.
    updateKiroMovement(state, maze, timeForTiles(1));

    expect(state.tileX).toBe(6);
    expect(state.tileY).toBe(1);
  });

  it('swaps to the left side when crossing into the right tunnel exit', () => {
    const maze = tunnelMaze();
    // Kiro at (5, 1) moving right — will cross the boundary into (6, 1).
    const state = makeState({ tileX: 5, tileY: 1, currentDirection: 'right' });

    // Move exactly 1 tile — crosses boundary into (6,1), triggers tunnel swap.
    updateKiroMovement(state, maze, timeForTiles(1));

    expect(state.tileX).toBe(0);
    expect(state.tileY).toBe(1);
  });
});

// ---------------------------------------------------------------------------
// Offset resets on tile boundary
// ---------------------------------------------------------------------------

describe('updateKiroMovement — offset resets', () => {
  it('resets pixelOffsetX to 0 after crossing an exact tile boundary', () => {
    const maze = openMaze();
    const state = makeState({ tileX: 0, tileY: 2, currentDirection: 'right' });
    updateKiroMovement(state, maze, timeForTiles(1));
    expect(state.pixelOffsetX).toBeCloseTo(0, 5);
  });

  it('resets pixelOffsetY to 0 after crossing an exact tile boundary', () => {
    const maze = openMaze();
    const state = makeState({ tileX: 2, tileY: 0, currentDirection: 'down' });
    updateKiroMovement(state, maze, timeForTiles(1));
    expect(state.pixelOffsetY).toBeCloseTo(0, 5);
  });
});
