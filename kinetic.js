// Grammar for real-valued coordinates. No JS, property lookup, assignment or source generation.
const unary = {
  sin: Math.sin,
  cos: Math.cos,
  abs: Math.abs,
  sqrt: Math.sqrt,
  exp: Math.exp,
  log: Math.log,
  round: Math.round,
  floor: Math.floor,
  frac: (x) => x - Math.floor(x),
};
const binary = {
  min: Math.min,
  max: Math.max,
  atan2: Math.atan2,
  pow: Math.pow,
};
const fail = () => {
  throw Error("drawing");
};
export const limit = (v, a, b) => Math.max(a, Math.min(v, b));
const cache = new Map();
export function formula(s) {
  if (typeof s !== "string" || s.length > 128) fail();
  if (cache.has(s)) return cache.get(s);
  const tokens = s
    .toLowerCase()
    .replaceAll("π", "pi")
    .replaceAll("−", "-")
    .match(/\d+(?:\.\d*)?|\.\d+|[a-z]+\d*|\S/g);
  // Bound parser depth separately from the work done on every animation sample.
  if (
    !tokens?.length ||
    tokens.length > 96 ||
    tokens.filter((t) => !["(", ")", ","].includes(t)).length > 66
  )
    fail();
  let k = 0;
  const eat = (z) => tokens[k] === z && ++k;
  const must = (z) => {
    if (!eat(z)) fail();
  };
  function atom() {
    if (eat("-")) {
      const expr = pow();
      return (o) => -expr(o);
    }
    if (eat("+")) return pow();
    if (eat("(")) {
      const v = sum();
      must(")");
      return v;
    }
    const tok = tokens[k++];
    if (!tok) fail();
    if (/^[\d.]/.test(tok) && Number.isFinite(+tok) && +tok <= 1e6)
      return () => +tok;
    if (tok === "pi") return () => Math.PI;
    if (tok === "tau") return () => 2 * Math.PI;
    if (tok === "e") return () => Math.E;
    if (/^[tsuiabcdf]$/.test(tok)) return (o) => o[tok];
    if (Object.hasOwn(unary, tok)) {
      must("(");
      const v = sum();
      must(")");
      return (o) => unary[tok](v(o));
    }
    if (Object.hasOwn(binary, tok)) {
      must("(");
      const l = sum();
      must(",");
      const r = sum();
      must(")");
      return (o) => binary[tok](l(o), r(o));
    }
    fail();
  }
  function pow() {
    const a = atom();
    if (!eat("^")) return a;
    const b = pow();
    return (o) => a(o) ** b(o);
  }
  function mul() {
    let e = pow();
    while (["*", "/", "%"].includes(tokens[k])) {
      const op = tokens[k++],
        a = e,
        b = pow();
      e =
        op === "*"
          ? (o) => a(o) * b(o)
          : op === "/"
            ? (o) => a(o) / b(o)
            : (o) => a(o) % b(o);
    }
    return e;
  }
  function sum() {
    let e = mul();
    while (["+", "-"].includes(tokens[k])) {
      const op = tokens[k++],
        a = e,
        b = mul();
      e = op === "+" ? (o) => a(o) + b(o) : (o) => a(o) - b(o);
    }
    return e;
  }
  const out = sum();
  if (k !== tokens.length) fail();
  if (cache.size > 512) cache.clear();
  cache.set(s, out);
  return out;
}
export const shapes = {
  walk: [5],
  wave: [4, 5],
  sum: [1],
  slide: [5],
  dot: [2, 3],
  orb: [3],
  path: [2],
  area: [2],
  cloud: [3, 4],
  vector: [4],
  line: [4],
  bar: [4],
  label: [2],
  trail: [3],
  curve3: [3],
  ball3: [4],
  body: [6],
  param: [1],
  spring: [5],
  field: [2],
  bond: [0],
};
export const values = () => ({
  t: 0,
  s: 0,
  u: 0,
  i: 0,
  a: 1,
  b: 1,
  c: 1,
  d: 1,
  e: Math.E,
  f: 1,
});
export function parameterRefs(expr) {
  return [
    ...new Set(
      expr.flatMap((s) => s.toLowerCase().match(/\b[abcdf]\b/g) || []),
    ),
  ];
}
export function checkFigure(a, parameters) {
  const { shape, expr, id } = a;
  if (
    !Object.hasOwn(shapes, shape) ||
    !Array.isArray(expr) ||
    !shapes[shape].includes(expr.length)
  )
    fail();
  if (["label", "slide"].includes(shape) && !a.text.trim()) fail();
  if (shape === "param" && !/^[abcdf]$/.test(id)) fail();
  if (shape === "bond" || shape === "sum") {
    if (!/^[a-zA-Z0-9_]+\|[a-zA-Z0-9_]+(\|[^|]*)?$/.test(a.text)) fail();
    if (shape === "bond") return;
  }
  if (a.text.length > 60) fail();
  if (shape === "cloud" && !expr.slice(0, 2).some((q) => /\b[iu]\b/.test(q)))
    fail();
  const fn = expr.map(formula);
  if (shape === "param" && /\b[uis]\b/i.test(expr[0])) fail();
  // Parameter-dependent domains must use the declared values, never
  // defaults. The complete scene calls back once the parameter table exists.
  if (!parameters && parameterRefs(expr).length) return;
  const v = values();
  // Inspect the stated 4–8 second cycles, plus later instants for long turns.
  // Bounds protect the input parser separately from these domain probes.
  const dynamic =
    expr.some((s) => /\b[ts]\b/i.test(s)) || parameters?.some((q) => q.dynamic);
  const sweep = expr.some((s) => /\b[iu]\b/i.test(s));
  const samples = dynamic
    ? [
        0,
        0.23,
        1.1,
        3.5,
        ...Array.from({ length: 64 }, (_, i) => (i + 1) / 4),
        20,
        25,
        30,
        60,
      ]
    : [0];
  for (const t of samples)
    for (const u of sweep ? [0, 0.31, 0.5, 0.89, 1] : [0]) {
      v.s = v.t = t;
      v.u = u;
      v.i = shape === "field" ? u : Math.round(u * 2);
      if (parameters)
        for (const { id, f } of parameters) {
          const z = f(v);
          if (!Number.isFinite(z) || Math.abs(z) > 10000) fail();
          v[id] = z;
        }
      const p = fn.map((f) => f(v));
      if (shape === "param" && Math.abs(p[0]) > 10000) fail();
      if (p.some((x) => !Number.isFinite(x) || Math.abs(x) > 1e5)) fail();
      if (shape === "walk" && (p[2] < 2 || p[3] <= 0 || p[4] <= 0)) fail();
      if (shape === "wave" && (!p[1] || !p[2] || !p[3])) fail();
      if (
        shape === "body" &&
        (p[4] <= 0 ||
          p[4] > 1e4 ||
          p[5] <= 0 ||
          p[5] > 16 ||
          p[0] < 0 ||
          p[0] > 100 ||
          p[1] < 0 ||
          p[1] > 64)
      )
        fail();
    }
}
export function auditWorld(objects) {
  const items = objects.filter((o) => o.op === "motion");
  if (
    items.length > 28 ||
    items.filter((o) => o.shape === "body").length > 8 ||
    items.reduce(
      (n, o) =>
        n +
        ([
          "curve3",
          "path",
          "cloud",
          "area",
          "field",
          "wave",
          "sum",
          "walk",
        ].includes(o.shape)
          ? 1
          : 0),
      0,
    ) > 12
  )
    fail();
  const parameters = [];
  // An edited figure keeps its z-order, even when it starts using a new
  // parameter appended after it. Match evaluateWorld's two-pass order.
  const ordered = items
    .filter((a) => a.shape === "param")
    .concat(items.filter((a) => a.shape !== "param"));
  for (const a of ordered) {
    const needed = parameterRefs(a.expr);
    if (needed.length) {
      if (needed.some((k) => !parameters.some((q) => q.id === k))) fail();
      checkFigure(a, parameters);
    }
    if (a.shape === "param")
      parameters.push({
        id: a.id,
        f: formula(a.expr[0]),
        dynamic: /\bt\b/i.test(a.expr[0]),
      });
  }
  for (const a of items)
    if (a.shape === "sum") {
      for (const id of a.text.split("|").slice(0, 2))
        if (!items.some((o) => o.id === id && o.shape === "wave")) fail();
    } else if (a.shape === "bond") {
      for (const id of a.text.split("|").slice(0, 2))
        if (
          !items.some(
            (o) => o.id === id && o.shape !== "bond" && o.shape !== "param",
          )
        )
          fail();
    }
}
export function world() {
  return {
    t: 0,
    changes: new Map(),
    slides: new Map(),
    walks: new Map(),
    bodies: new Map(),
    traces: new Map(),
    born: new Map(),
    vars: values(),
  };
}
export function equations(objects) {
  return objects
    .filter((o) => o.op === "motion")
    .map((o) => ({ ...o, fn: o.expr.map(formula) }));
}
// Pairwise Newtonian force, G=1 in scene units. Velocity Verlet substeps keep the centre of mass free.
export function integrate(bodies, dt) {
  if (!dt || !bodies.length) return;
  const steps = Math.ceil(dt * 120),
    h = dt / steps;
  function kick() {
    for (let i = 0; i < bodies.length; i++)
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i],
          b = bodies[j],
          dx = b.x - a.x,
          dy = b.y - a.y;
        const k = (0.5 * h) / Math.max(0.5, Math.hypot(dx, dy)) ** 3;
        a.vx += dx * b.mass * k;
        a.vy += dy * b.mass * k;
        b.vx -= dx * a.mass * k;
        b.vy -= dy * a.mass * k;
      }
  }
  for (let i = 0; i < steps; i++) {
    kick();
    for (const b of bodies) {
      b.x += b.vx * h;
      b.y += b.vy * h;
    }
    kick();
  }
}
// Reproducible independent random walks. Fixed integration steps, reflecting walls.
function walk(state, id, dt, p, items) {
  const [x, y, N, d, r] = p;
  if (!p.every(Number.isFinite)) return [];
  const n = limit(Math.round(N), 2, 120);
  let w = state.walks.get(id);
  if (!w) {
    w = {
      pts: [],
      debt: 0,
      seed: Array.from(id).reduce(
        (s, c) => Math.imul(33, s) ^ c.charCodeAt(0),
        2713,
      ),
    };
    state.walks.set(id, w);
  }
  const random = () => {
    w.seed = (Math.imul(1664525, w.seed) + 1013904223) >>> 0;
    return w.seed / 4294967296;
  };
  // Use connected segments as walls as well as explicit rectangles.
  // A drop directly above an opening enters the container before mixing.
  let left = 4,
    top = 4,
    width = 92,
    height = 56,
    best = Infinity;
  const inset = limit(r, 0.3, 1.5) + 0.24;
  const consider = (a, b, c, d) => {
    if (
      ![a, b, c, d].every(Number.isFinite) ||
      c - a < 8 ||
      d - b < 8 ||
      a < 0 ||
      c > 100 ||
      b < 0 ||
      d > 64
    )
      return;
    if (x < a || x > c || y > d || y < b - 6) return;
    const score = (c - a) * (d - b) + (y < b ? 10000 : 0);
    if (score >= best) return;
    best = score;
    left = a + inset;
    top = b + inset;
    width = c - a - 2 * inset;
    height = d - b - 2 * inset;
  };
  const walls = [],
    floor = [];
  for (const item of items) {
    if (
      !["bar", "line"].includes(item.shape) ||
      item.expr.some((s) => /\b[tsui]\b/.test(s))
    )
      continue;
    const [a, b, c, d] = item.fn.map((fn) => fn(state.vars));
    if (item.shape === "bar")
      consider(a - c / 2, b - d / 2, a + c / 2, b + d / 2);
    else if (Math.abs(a - c) < 0.1)
      walls.push([a, Math.min(b, d), Math.max(b, d)]);
    else if (Math.abs(b - d) < 0.1)
      floor.push([Math.min(a, c), Math.max(a, c), b]);
  }
  for (const [l, h, yEnd] of floor) {
    const side = (x) =>
      walls.find(
        ([a, , d]) => Math.abs(a - x) < 0.1 && Math.abs(d - yEnd) < 0.1,
      );
    const a = side(l),
      b = side(h);
    if (a && b) consider(l, Math.max(a[1], b[1]), h, yEnd);
  }
  const fold = (x, w) => w - Math.abs((((x % (2 * w)) + 2 * w) % (2 * w)) - w);
  while (w.pts.length < n)
    w.pts.push([limit(x, left, left + width), limit(y, top, top + height)]);
  w.pts.length = n;
  w.debt += dt * 40;
  const step = Math.sqrt((limit(d, 0.1, 400) * 4) / 40);
  while (w.debt >= 1) {
    w.debt--;
    for (const q of w.pts) {
      const angle = random() * Math.PI * 2;
      q[0] = left + fold(q[0] - left + step * Math.cos(angle), width);
      q[1] = top + fold(q[1] - top + step * Math.sin(angle), height);
    }
  }
  return w.pts.map((q) => [...q, limit(r, 0.3, 1.5)]);
}
export function evaluateWorld(state, items, dt) {
  const v = state.vars;
  state.t += limit(dt, 0, 0.1);
  Object.assign(v, values(), { t: state.t });
  const ids = new Set(items.map((o) => o.id));
  for (const m of [
    state.changes,
    state.slides,
    state.walks,
    state.bodies,
    state.traces,
    state.born,
  ])
    for (const k of m.keys()) if (!ids.has(k)) m.delete(k);
  for (const a of items)
    if (a.shape === "param") {
      const val = a.fn[0](v);
      v[a.id] = Number.isFinite(val) ? limit(val, -10000, 10000) : 1;
    }
  const bodies = [];
  for (const a of items) {
    const signature = a.shape + "|" + a.expr.join(";");
    if (state.changes.get(a.id) !== signature) {
      state.born.set(a.id, state.t);
      state.changes.set(a.id, signature);
    }
    v.s = state.t - state.born.get(a.id);
    if (a.shape !== "body") {
      state.bodies.delete(a.id);
      continue;
    }
    const [x, y, vx, vy, m, r] = a.fn
      .map((f) => f(v))
      .map((x) => (Number.isFinite(x) ? limit(x, -1e5, 1e5) : 0));
    const b = state.bodies.get(a.id) ?? { x, y, vx, vy };
    b.mass = limit(m, 0.01, 1e4);
    b.r = limit(r, 0.2, 16);
    state.bodies.set(a.id, b);
    bodies.push(b);
  }
  integrate(bodies, limit(dt, 0, 0.1));
  const out = [];
  for (const a of items) {
    if (a.shape === "param") continue;
    const age = state.t - state.born.get(a.id);
    v.s = age;
    if (a.shape === "walk") {
      out.push({
        ...a,
        pts: walk(
          state,
          a.id,
          limit(dt, 0, 0.1),
          a.fn.map((f) => f(v)),
          items,
        ),
        age,
      });
      continue;
    }
    if (a.shape === "wave" || a.shape === "sum") {
      const sum = a.shape === "sum";
      const sources = sum
        ? a.text
            .split("|")
            .slice(0, 2)
            .map((id) => items.find((m) => m.id === id))
        : [a];
      if (sources.some((q) => !q)) continue;
      const waves = sources.map((q) => q.fn.map((f) => f(v)));
      const baseline = a.fn[0](v),
        pts = [];
      for (let i = 0; i <= 260; i++) {
        const u = i / 260;
        const signal = waves.reduce(
          (h, [, amp, k, hz, phi = 0]) =>
            h +
            amp * Math.sin(Math.PI * 2 * (hz * state.t - k * (u - 0.5)) + phi),
          0,
        );
        const y = baseline - signal;
        if (Number.isFinite(y) && Math.abs(y) < 1e5) pts.push([7 + 86 * u, y]);
      }
      const measures = waves.map(
        ([, amp, , hz, phi = 0]) =>
          amp * Math.sin(2 * Math.PI * hz * state.t + phi),
      );
      out.push({
        ...a,
        measures,
        text: sum ? a.text.split("|")[2] || "" : a.text,
        pts,
        baseline,
        age,
      });
      continue;
    }
    const path = ["path", "area", "curve3"].includes(a.shape),
      cloud = a.shape === "cloud",
      field = a.shape === "field";
    const n = path
      ? 141
      : cloud
        ? limit(Math.round(a.fn[2](v)), 1, 120)
        : field
          ? 84
          : 1;
    const pts = [];
    for (let i = 0; i < n; i++) {
      v.i = i;
      v.u = i / Math.max(n - 1, 1);
      if (field) {
        v.u = ((i % 12) + 0.5) / 12;
        v.i = (Math.floor(i / 12) + 0.5) / 7;
      }
      let p = a.fn.map((f) => f(v));
      if (a.shape === "body") {
        const b = state.bodies.get(a.id);
        p = [b.x, b.y, b.r];
      }
      if (a.shape === "slide") {
        const [ax, ay, bx, by, duration] = p;
        const signature = a.expr.join(";") + a.text;
        if (state.slides.get(a.id) !== signature) {
          state.born.set(a.id, state.t);
          state.slides.set(a.id, signature);
        }
        const s = limit(
            (state.t - state.born.get(a.id)) / limit(duration, 0.5, 8),
            0,
            1,
          ),
          k = s * s * (3 - 2 * s);
        const arc =
          Math.abs(ax - bx) > 22 && Math.abs(ay - by) < 4
            ? Math.sign(ax - bx) *
              Math.sin(Math.PI * s) *
              Math.min(7, ay - 3, 61 - ay)
            : 0;
        p = [ax + (bx - ax) * k, ay + (by - ay) * k + arc];
      }
      if (field) {
        const len = Math.hypot(...p) || 1,
          x = 100 * v.u,
          y = 64 * v.i;
        p = [x, y, x + (3.6 * p[0]) / len, y + (3.6 * p[1]) / len];
      }
      if (cloud) p = [p[0], p[1], p[3] ?? 0.48];
      if (a.shape === "curve3" || a.shape === "ball3") {
        const [x, y, z, r] = p;
        const k = 140 / (140 + limit(z, -65, 150));
        p = [50 + (x - 50) * k, 32 + (y - 32) * k, (r ?? 1) * k, z];
      }
      if (p.every(Number.isFinite) && p.every((x) => Math.abs(x) < 1e5))
        pts.push(p);
    }
    v.i = v.u = 0;
    const trail = a.shape === "trail" || a.shape === "body";
    if (trail && pts.length) {
      const q = state.traces.get(a.id) || [];
      if (dt > 0) q.push(pts[0]);
      if (q.length > 190) q.shift();
      state.traces.set(a.id, q);
    }
    out.push({
      ...a,
      pts,
      trail: trail ? state.traces.get(a.id) : null,
      age: state.t - state.born.get(a.id),
    });
  }
  return out;
}
