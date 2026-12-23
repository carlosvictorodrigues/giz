// The model supplies anchors and dependencies. Resolve metric constraints
// in the viewport, not in percentages of unequal width and height.
export const constructions = [
  "midpoint",
  "tangent",
  "parallel",
  "perpendicular",
  "rightTriangle",
];
const fail = () => {
  throw Error("drawing");
};
const point = ([x, y]) => [10 * x, 6.4 * y];
const close = (a, b) => Math.abs(a - b) < 1e-6;
const checked = (p) => {
  if (p.some((z) => !Number.isFinite(z) || z < 0 || z > 100)) fail();
  return p;
};
const ray = (x, y, dx, dy, span) => {
  if (!Number.isFinite(span) || span <= 0) fail();
  const n = Math.hypot(dx, dy);
  if (n < 1e-6) fail();
  const k = Math.min(
    (5 * span) / n,
    dx ? Math.min(x, 1000 - x) / Math.abs(dx) : Infinity,
    dy ? Math.min(y, 640 - y) / Math.abs(dy) : Infinity,
  );
  if (k * n < 3) fail();
  return checked([
    (x - k * dx) / 10,
    (y - k * dy) / 6.4,
    (x + k * dx) / 10,
    (y + k * dy) / 6.4,
  ]);
};
function construct(o, source) {
  const { op, p } = o,
    text = o.text.split("|").slice(1).join(" ");
  if (op === "rightTriangle") {
    if (p.length !== 2 || p.some((x) => x <= 0)) fail();
    const k = Math.min(700 / p[0], 455 / p[1]),
      w = (k * p[0]) / 10,
      h = (k * p[1]) / 6.4;
    return {
      ...o,
      op: "polygon",
      text: o.text,
      legs: p,
      p: [
        50 - w / 2,
        50 + h / 2,
        50 + w / 2,
        50 + h / 2,
        50 - w / 2,
        50 - h / 2,
      ],
    };
  }
  if (!source || source.rotate || source.scale) fail();
  const [x, y] = point(source.p);
  if (op === "tangent") {
    if (source.op !== "circle" || p.length !== 2) fail();
    const angle = (-p[0] * Math.PI) / 180;
    const dx = Math.cos(angle),
      dy = Math.sin(angle),
      r = source.p[2] * 10;
    return {
      ...o,
      op: "line",
      text,
      p: ray(x + dx * r, y + dy * r, dy, -dx, p[1]),
    };
  }
  if (source.op !== "line") fail();
  const [u, v] = point(source.p.slice(2)),
    dx = u - x,
    dy = v - y;
  if (op === "midpoint") {
    if (p.length !== 0) fail();
    return { ...o, op: "dot", text, p: [(x + u) / 20, (y + v) / 12.8] };
  }
  if (p.length !== 3) fail();
  const [a, b] = point(p);
  return {
    ...o,
    op: "line",
    text,
    p: op === "parallel" ? ray(a, b, dx, dy, p[2]) : ray(a, b, dy, -dx, p[2]),
  };
}
// A polygon's input uses the same units along both axes. The translation
// and 0.64 conversion are shared by the figure, marks, points and labels.
export function projectGeometry(objects) {
  const metric = objects.some((o) => o.op === "polygon");
  const byId = new Map();
  const output = objects.map((o) => {
    let q = o;
    if (constructions.includes(o.op)) {
      const source = byId.get(o.refs?.[0]);
      if (metric && ["parallel", "perpendicular"].includes(o.op))
        q = { ...o, p: [18 + o.p[0] * 0.64, o.p[1], o.p[2]] };
      q = construct(q, source);
    } else if (metric) {
      const p = o.p.slice();
      if (
        [
          "dot",
          "text",
          "math",
          "arrow",
          "line",
          "polygon",
          "path",
          "curve",
          "trace",
        ].includes(o.op)
      ) {
        for (let i = 0; i < p.length; i += 2) p[i] = 18 + 0.64 * p[i];
      } else if (["circle", "ellipse", "box", "grid"].includes(o.op)) {
        p[0] = 18 + 0.64 * p[0];
        p[2] *= 0.64;
        if (o.op === "ellipse") p[3] *= 0.64;
      }
      q = { ...o, p };
    }
    byId.set(o.id, q);
    return q;
  });
  return output;
}
function pairs(p) {
  const a = [];
  for (let i = 0; i < p.length; i += 2) a.push(point(p.slice(i)));
  return a;
}
export function checkGeometry(objects) {
  const projected = projectGeometry(objects);
  const circles = projected.filter((o) => o.op === "circle");
  const lines = projected.filter((o) => o.op === "line");
  const shapes = projected.filter((o) => o.op === "polygon");
  for (const item of projected) {
    const { op, p, text } = item;
    if (op === "polygon" && p.length === 6) {
      const vertices = pairs(p);
      const lengths = vertices
        .map(([x, y], i) => {
          const [u, v] = vertices[(i + 1) % 3];
          return Math.hypot(x - u, y - v);
        })
        .sort((a, b) => a - b);
      const [a, b, c] = lengths;
      if (a + b <= c + 1e-6) fail();
      if (
        /tri[aâ]ngulo ret[aâ]ngulo|[aâ]ngulo reto/iu.test(text) &&
        !close(a * a + b * b, c * c)
      )
        fail();
    }
    if (op === "line" && /^tangente$/i.test(text) && circles.length === 1) {
      const [[x, y], [u, v]] = pairs(p),
        [a, b] = point(circles[0].p);
      const distance =
        Math.abs((v - y) * (a - x) - (u - x) * (b - y)) /
        Math.hypot(u - x, v - y);
      const foot =
        ((a - x) * (u - x) + (b - y) * (v - y)) / ((u - x) ** 2 + (v - y) ** 2);
      if (!close(distance, circles[0].p[2] * 10) || foot < 0 || foot > 1)
        fail();
    }
    if (op === "dot" && /\bponto m[ée]dio\b/i.test(text) && lines.length) {
      const [x, y] = point(p);
      if (
        !lines.some((o) => {
          const [[a, b], [c, d]] = pairs(o.p);
          return close(x, (a + c) / 2) && close(y, (b + d) / 2);
        })
      )
        fail();
    }
    const label =
      op === "text" || op === "math"
        ? /^(\d+(?:[.,]\d+)?)\s*(?:°|\^\{?\\circ\}?)$/.exec(text)
        : null;
    if (label && shapes.length === 1) {
      const vertices = pairs(shapes[0].p),
        [x, y] = point(p);
      const distance = ([a, b]) => Math.hypot(a - x, b - y);
      const index = vertices.reduce(
        (best, p, i) => (distance(p) < distance(vertices[best]) ? i : best),
        0,
      );
      const [a, b] = vertices[index];
      if (distance(vertices[index]) > 97) continue;
      const [u, v] = vertices[(index + 1) % vertices.length],
        [c, d] = vertices[(index + vertices.length - 1) % vertices.length];
      const real =
        (Math.atan2(
          Math.abs((u - a) * (d - b) - (v - b) * (c - a)),
          (u - a) * (c - a) + (v - b) * (d - b),
        ) *
          180) /
        Math.PI;
      if (Math.abs(real - Number(label[1].replace(",", "."))) > 0.55) fail();
    }
  }
}
