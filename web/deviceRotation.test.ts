import { describe, it, expect } from 'vitest';
import {
  fillMazeForTile,
  fillMazeSize,
  parseRotation,
  perceivedDirection,
  quantizeRotation,
  spriteAngle,
  userFrame,
} from './deviceRotation.js';

describe('quantizeRotation', () => {
  it('snaps near quadrant centres and keeps the current value in between', () => {
    expect(quantizeRotation(5, 0)).toBe(0);
    expect(quantizeRotation(85, 0)).toBe(90);
    expect(quantizeRotation(50, 0)).toBe(0); // dead band
    expect(quantizeRotation(50, 90)).toBe(90);
    expect(quantizeRotation(181, 90)).toBe(180);
    expect(quantizeRotation(275, 180)).toBe(270);
    expect(quantizeRotation(350, 270)).toBe(0);
    expect(quantizeRotation(-1, 270)).toBe(270); // flat / unknown
    expect(quantizeRotation(NaN, 90)).toBe(90);
  });
});

describe('parseRotation', () => {
  it('accepts only the four rotations', () => {
    expect(parseRotation('90')).toBe(90);
    expect(parseRotation('0')).toBe(0);
    expect(parseRotation('45')).toBeNull();
    expect(parseRotation('')).toBeNull();
    expect(parseRotation(null)).toBeNull();
  });
});

describe('perceivedDirection', () => {
  it('rotates maze directions clockwise by the device rotation', () => {
    expect(perceivedDirection('right', 0)).toBe('right');
    expect(perceivedDirection('right', 90)).toBe('down');
    expect(perceivedDirection('up', 90)).toBe('right');
    expect(perceivedDirection('left', 180)).toBe('right');
    expect(perceivedDirection('down', 270)).toBe('right');
  });
});

describe('userFrame', () => {
  const W = 320;
  const H = 704;
  const apply = (rot: 0 | 90 | 180 | 270, ux: number, uy: number) => {
    const t = userFrame(rot, W, H);
    return [t.a * ux + t.c * uy + t.e, t.b * ux + t.d * uy + t.f];
  };

  it('maps the viewer frame onto the whole canvas at every rotation', () => {
    for (const rot of [0, 90, 180, 270] as const) {
      const t = userFrame(rot, W, H);
      const corners = [
        apply(rot, 0, 0),
        apply(rot, t.width, 0),
        apply(rot, 0, t.height),
        apply(rot, t.width, t.height),
      ].map(([x, y]) => `${Math.round(x)},${Math.round(y)}`);
      expect(new Set(corners)).toEqual(new Set(['0,0', `${W},0`, `0,${H}`, `${W},${H}`]));
    }
  });

  it("puts the viewer's top edge on the right device edge", () => {
    // Device turned clockwise (left edge up): viewer's top = canvas x = 0.
    expect(apply(90, 100, 0)[0]).toBe(0);
    // Turned counter-clockwise (right edge up): viewer's top = canvas x = W.
    expect(apply(270, 100, 0)[0]).toBe(W);
    // Upside down: viewer's top = canvas y = H.
    expect(apply(180, 100, 0)[1]).toBe(H);
  });

  it('agrees with perceivedDirection', () => {
    // Moving right on the canvas (+x) at rot 90 looks like moving down.
    const t = userFrame(90, W, H);
    // Viewer "down" (0, 1) maps to canvas direction (c, d).
    expect([t.c, t.d]).toEqual([1, 0]);
    expect(perceivedDirection('right', 90)).toBe('down');
  });
});

describe('spriteAngle', () => {
  it('counter-rotates by the device rotation', () => {
    expect(spriteAngle(0)).toBeCloseTo(0);
    expect(spriteAngle(90)).toBeCloseTo(-Math.PI / 2);
    expect(spriteAngle(180)).toBeCloseTo(-Math.PI);
  });
});

describe('fillMazeSize', () => {
  it('fills a portrait phone with 20 tiles across', () => {
    expect(fillMazeSize(412, 915)).toEqual({ cols: 20, rows: 43 });
  });

  it('fills a landscape screen with 20 tiles down and an even width', () => {
    const s = fillMazeSize(915, 412);
    expect(s.rows).toBe(19);
    expect(s.cols % 2).toBe(0);
    expect(s.cols).toBe(44);
  });

  it('clamps to the supported range', () => {
    expect(fillMazeSize(100, 5000)).toEqual({ cols: 20, rows: 63 });
    expect(fillMazeSize(500, 500, 4)).toEqual({ cols: 8, rows: 9 });
  });
});
describe('fillMazeForTile', () => {
  it('fits whole tiles of the given size, even columns and odd rows', () => {
    expect(fillMazeForTile(1400, 760, 48)).toEqual({ cols: 28, rows: 15 });
    expect(fillMazeForTile(500, 860, 48)).toEqual({ cols: 10, rows: 17 });
  });
  it('shrinks tiles instead of going below the minimum maze size', () => {
    expect(fillMazeForTile(300, 300, 64)).toEqual({ cols: 8, rows: 9 });
  });
  it('clamps to the maximum maze size', () => {
    expect(fillMazeForTile(5000, 5000, 16)).toEqual({ cols: 64, rows: 63 });
  });
});
