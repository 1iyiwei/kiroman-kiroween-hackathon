import { describe, it, expect } from 'vitest';
import { placeCallout, placeCallouts, rectsOverlap } from './StartHints.js';
import { toUserFrame, userFrame } from './deviceRotation.js';
import type { Rotation } from './deviceRotation.js';

const bounds = { w: 320, h: 400, top: 32 };
const size = { w: 100, h: 50 };

describe('placeCallout', () => {
  it('puts the bubble below the pellet when there is room', () => {
    const p = placeCallout({ x: 160, y: 100 }, size, bounds, [], 19, 8)!;
    expect(p.side).toBe('below');
    expect(p.rect).toEqual({ x: 110, y: 119, w: 100, h: 50 });
  });

  it('goes above near the bottom, and clamps sideways at the edges', () => {
    const p = placeCallout({ x: 10, y: 380 }, size, bounds, [], 19, 8)!;
    expect(p.side).toBe('above');
    expect(p.rect.x).toBe(8);
    expect(p.rect.y).toBe(380 - 19 - 50);
    const q = placeCallout({ x: 315, y: 100 }, size, bounds, [], 19, 8)!;
    expect(q.rect.x + q.rect.w).toBe(320 - 8);
  });

  it('stays below the HUD strip and avoids covered areas', () => {
    expect(placeCallout({ x: 160, y: 40 }, size, { ...bounds, h: 90 }, [], 19, 8)).toBeNull();
    const band = { x: 0, y: 110, w: 320, h: 80 };
    const p = placeCallout({ x: 160, y: 100 }, size, bounds, [band], 19, 8);
    // below is blocked by the band and above would reach into the HUD strip
    expect(p).toBeNull();
    const p2 = placeCallout({ x: 160, y: 250 }, size, bounds, [band], 19, 8)!;
    expect(rectsOverlap(p2.rect, band)).toBe(false);
  });

  it('gives up when the bubble is wider than the screen', () => {
    expect(placeCallout({ x: 50, y: 100 }, { w: 400, h: 20 }, bounds, [], 19, 8)).toBeNull();
  });
});

describe('placeCallouts', () => {
  it('uses the first anchor that fits and keeps bubbles apart', () => {
    const placed = placeCallouts(
      [
        { kind: 'a', anchors: [{ x: 160, y: 380 }, { x: 160, y: 100 }], size },
        { kind: 'b', anchors: [{ x: 170, y: 130 }, { x: 160, y: 300 }], size },
      ],
      bounds,
      [],
      19,
      8,
    );
    expect(placed.map((p) => p.kind)).toEqual(['a', 'b']);
    expect(placed[0].rect.y).toBe(311); // above the first anchor
    expect(rectsOverlap(placed[0].rect, placed[1].rect)).toBe(false);
  });

  it('skips a request that cannot be placed', () => {
    const placed = placeCallouts(
      [{ kind: 'a', anchors: [{ x: 160, y: 100 }], size }],
      bounds,
      [{ x: 0, y: 0, w: 320, h: 400 }],
      19,
      8,
    );
    expect(placed).toEqual([]);
  });
});

describe('toUserFrame', () => {
  it('inverts userFrame for every rotation', () => {
    for (const rot of [0, 90, 180, 270] as Rotation[]) {
      const W = 320;
      const H = 400;
      const f = userFrame(rot, W, H);
      const u = { x: 37, y: 91 };
      // viewer frame -> canvas via the frame transform, then back
      const cx = f.a * u.x + f.c * u.y + f.e;
      const cy = f.b * u.x + f.d * u.y + f.f;
      const back = toUserFrame(rot, W, H, cx, cy);
      expect(back.x).toBeCloseTo(u.x);
      expect(back.y).toBeCloseTo(u.y);
    }
  });
});
