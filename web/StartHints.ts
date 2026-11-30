/**
 * Start-screen hints: where to put callout bubbles that explain the power
 * and ghost pellets. Pure geometry in the viewer's frame (origin at the
 * viewer's top-left, y down), so it works for any device rotation.
 */

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CalloutPlacement {
  /** Bubble rectangle. */
  rect: Rect;
  /** Whether the bubble sits above or below the pellet it points at. */
  side: 'above' | 'below';
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
}

/**
 * Places a `size` bubble just below, else just above, `anchor`, `gap` away,
 * shifted sideways to stay `margin` inside `bounds`. Returns null when
 * neither position fits inside the bounds without covering any `avoid` rect.
 * `bounds.top` keeps the bubble clear of the HUD strip.
 */
export function placeCallout(
  anchor: Point,
  size: { w: number; h: number },
  bounds: { w: number; h: number; top: number },
  avoid: readonly Rect[],
  gap: number,
  margin: number,
): CalloutPlacement | null {
  if (size.w > bounds.w - 2 * margin) return null;
  const x = Math.max(margin, Math.min(bounds.w - margin - size.w, anchor.x - size.w / 2));
  const candidates: CalloutPlacement[] = [
    { side: 'below', rect: { x, y: anchor.y + gap, w: size.w, h: size.h } },
    { side: 'above', rect: { x, y: anchor.y - gap - size.h, w: size.w, h: size.h } },
  ];
  for (const c of candidates) {
    const r = c.rect;
    if (r.y < bounds.top || r.y + r.h > bounds.h - margin) continue;
    if (avoid.some((a) => rectsOverlap(r, a))) continue;
    return c;
  }
  return null;
}

export interface CalloutRequest<K extends string = string> {
  kind: K;
  /** Candidate pellet positions, in the viewer's frame; the first that fits gets the bubble. */
  anchors: readonly Point[];
  size: { w: number; h: number };
}

export interface PlacedCallout<K extends string = string> extends CalloutPlacement {
  kind: K;
  anchor: Point;
}

/**
 * Places one bubble per request, in order, each avoiding `avoid` and the
 * bubbles placed before it. A request with no fitting position gets none.
 */
export function placeCallouts<K extends string>(
  requests: readonly CalloutRequest<K>[],
  bounds: { w: number; h: number; top: number },
  avoid: readonly Rect[],
  gap: number,
  margin: number,
): PlacedCallout<K>[] {
  const taken: Rect[] = [...avoid];
  const placed: PlacedCallout<K>[] = [];
  for (const req of requests) {
    for (const anchor of req.anchors) {
      const p = placeCallout(anchor, req.size, bounds, taken, gap, margin);
      if (!p) continue;
      placed.push({ ...p, kind: req.kind, anchor });
      taken.push(p.rect);
      break;
    }
  }
  return placed;
}
