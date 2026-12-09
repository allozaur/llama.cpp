export interface Point {
  x: number;
  y: number;
}

export interface Box {
  bottom: number;
  left: number;
  right: number;
  top: number;
}

function cross(a: Point, b: Point, c: Point): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function isInTriangle(p: Point, a: Point, b: Point, c: Point): boolean {
  const d1 = cross(a, b, p);
  const d2 = cross(b, c, p);
  const d3 = cross(c, a, p);
  const hasNegative = d1 < 0 || d2 < 0 || d3 < 0;
  const hasPositive = d1 > 0 || d2 > 0 || d3 > 0;

  return !(hasNegative && hasPositive);
}

export function isInBox(p: Point, box: Box): boolean {
  return (
    p.x >= box.left && p.x <= box.right && p.y >= box.top && p.y <= box.bottom
  );
}

/**
 * Whether a pointer that left something at `apex` is still on its way to `box`: inside the
 * triangle from `apex` to the edge of `box` that faces it (the "safe triangle" of hover menus).
 */
export function isHeadingToBox(p: Point, apex: Point, box: Box): boolean {
  const { bottom, left, right, top } = box;
  let edge: [Point, Point];

  if (apex.x <= left)
    edge = [
      { x: left, y: top },
      { x: left, y: bottom },
    ];
  else if (apex.x >= right)
    edge = [
      { x: right, y: top },
      { x: right, y: bottom },
    ];
  else if (apex.y <= top)
    edge = [
      { x: left, y: top },
      { x: right, y: top },
    ];
  else
    edge = [
      { x: left, y: bottom },
      { x: right, y: bottom },
    ];

  return isInTriangle(p, apex, edge[0], edge[1]);
}
