// All coordinates here are in the shared 1000 × 640 drawing rectangle.
// Precompute short segments only once per frame, never for each candidate.
export function obstaclesFor(objects) {
  const paths = [];
  const segment = (id, [x, y], [u, v]) =>
    paths.push({
      id,
      x,
      y,
      u,
      v,
      left: Math.min(x, u),
      right: Math.max(x, u),
      top: Math.min(y, v),
      bottom: Math.max(y, v),
    });
  const at = (p, i = 0) => [p[i] * 10, p[i + 1] * 6.4];
  for (const { op, p, id, refs } of objects) {
    const [x, y] = at(p);
    let points = [];
    if (["line", "arrow", "path", "trace", "polygon"].includes(op)) {
      for (let i = 0; i < p.length; i += 2) points.push(at(p, i));
      if (op === "polygon") points.push(points[0]);
    } else if (op === "box" || op === "grid") {
      const w = p[2] * 5,
        h = p[3] * 3.2;
      points = [
        [x - w, y - h],
        [x + w, y - h],
        [x + w, y + h],
        [x - w, y + h],
        [x - w, y - h],
      ];
    } else if (op === "circle" || op === "ellipse") {
      for (let i = 0; i <= 48; i++) {
        const a = (2 * Math.PI * i) / 48;
        points.push([
          x + p[2] * 10 * Math.cos(a),
          y + (p[3] || p[2]) * 10 * Math.sin(a),
        ]);
      }
    } else if (op === "curve") {
      const [a, b] = at(p, 2),
        [c, d] = at(p, 4),
        [e, f] = at(p, 6);
      for (let i = 0; i <= 24; i++) {
        const t = i / 24,
          s = 1 - t;
        points.push([
          x * s ** 3 + 3 * a * s * s * t + 3 * c * s * t * t + e * t ** 3,
          y * s ** 3 + 3 * b * s * s * t + 3 * d * s * t * t + f * t ** 3,
        ]);
      }
    } else if (op === "link") {
      const [a, b] = refs.map((k) => objects.find((z) => z.id === k));
      if (a && b) {
        const aa = at(a.p),
          bb = at(b.p);
        segment(id, aa, bb);
        paths.at(-1).anchors = refs;
      }
    }
    for (let i = 1; i < points.length; i++)
      segment(id, points[i - 1], points[i]);
  }
  return paths;
}
export function crossesStroke(paths, id, x, y, w, h) {
  const l = x - w / 2 - 5,
    r = x + w / 2 + 5,
    t = y - h / 2 - 5,
    b = y + h / 2 + 5;
  for (const p of paths) {
    if (
      p.left > r ||
      p.right < l ||
      p.top > b ||
      p.bottom < t ||
      p.anchors?.includes(id)
    )
      continue;
    const dx = p.u - p.x,
      dy = p.v - p.y;
    if (!dx || !dy) return true;
    const start = Math.max(
      0,
      ((dx > 0 ? l : r) - p.x) / dx,
      ((dy > 0 ? t : b) - p.y) / dy,
    );
    const end = Math.min(
      1,
      ((dx > 0 ? r : l) - p.x) / dx,
      ((dy > 0 ? b : t) - p.y) / dy,
    );
    if (start <= end) return true;
  }
  return false;
}
export function guides(placed) {
  const lines = [];
  for (const box of placed) {
    if (!box.anchor) continue;
    const [x, y] = box.anchor,
      dx = x - box.x,
      dy = y - box.y;
    const ratio = Math.min(
      (box.w * 0.5) / Math.abs(dx),
      (box.h * 0.5) / Math.abs(dy),
    );
    const gap = Math.hypot(dx, dy) * (1 - ratio);
    if (!Number.isFinite(gap) || gap < 48) continue;
    const u = box.x + ratio * dx,
      v = box.y + ratio * dy;
    if (
      placed.some(
        (other) =>
          other !== box &&
          crossesStroke(
            [
              {
                x,
                y,
                u,
                v,
                left: Math.min(x, u),
                right: Math.max(x, u),
                top: Math.min(y, v),
                bottom: Math.max(y, v),
              },
            ],
            null,
            other.x,
            other.y,
            other.w,
            other.h,
          ),
      )
    )
      continue;
    lines.push({ x1: x, y1: y, x2: u, y2: v });
  }
  return lines;
}
