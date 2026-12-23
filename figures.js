// What a figure of the lesson shows. The author of the pictures only says what
// to look at ("the line through x = 3 and x = 5"). Every position, slope and
// area is worked out here, so a drawing cannot state a number of its own.
import { describe, describeMark, pieceMark } from "./pieces.js";
import { sideName, sideOf } from "./sides.js";
import { plotFunction } from "./geometry.js";
import { formula } from "./kinetic.js";

const point = (l) => l.split(",").map(Number);
export const br = (n) =>
  (Object.is(n, -0) ? 0 : n).toLocaleString("pt-BR", { maximumFractionDigits: 3 });

// The curve of a graph, or nothing when it is only loose points.
export function curve(spec) {
  if (spec.variant === "points") return null;
  if (spec.variant !== "segments") return plotFunction(spec);
  const p = spec.labels.map(point).sort((a, b) => a[0] - b[0]);
  return (x) => {
    const i = p.findIndex((q, k) => k && x <= q[0] + 1e-9);
    if (i < 1 || x < p[0][0] - 1e-9) return NaN;
    const [a, b] = [p[i - 1], p[i]];
    return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0] || 1);
  };
}
const slopeAt = (f, x) => {
  const h = 1e-4 * Math.max(1, Math.abs(x));
  return Number(((f(x + h) - f(x - h)) / (2 * h)).toFixed(5));
};
function under(f, a, b, n = 400) {
  const h = (b - a) / n;
  let s = 0;
  for (let i = 0; i < n; i++) s += f(a + (i + 0.5) * h);
  return s * h;
}
export function strips(f, a, b, n) {
  const h = (b - a) / n;
  return Array.from({ length: n }, (_, i) => ({ x: a + i * h, w: h, y: f(a + (i + 0.5) * h) }));
}
// The numbers behind a mark.
export function facts(spec, m) {
  const f = spec.kind === "graph" ? curve(spec) : null;
  if (!f) return {};
  if (m.type === "ponto") return { x: m.a, y: f(m.a) };
  if (m.type === "secante")
    return { dx: m.b - m.a, dy: f(m.b) - f(m.a), slope: (f(m.b) - f(m.a)) / (m.b - m.a) };
  if (m.type === "tangente") return { x: m.a, y: f(m.a), slope: slopeAt(f, m.a) };
  if (m.type === "area") return { area: Number(under(f, m.a, m.b).toFixed(4)) };
  if (m.type === "retangulos")
    return { area: Number(strips(f, m.a, m.b, m.n).reduce((s, r) => s + r.w * r.y, 0).toFixed(4)) };
  return {};
}

// Which marks each kind of picture understands.
export const marksOf = {
  graph: ["ponto", "secante", "tangente", "area", "retangulos", "vertical", "horizontal", "reta"],
  bars: ["destaque", "diferenca"],
  line: ["destaque", "diferenca"],
  pie: ["destaque"],
  flow: ["mostrar", "destaque"],
  mind: ["mostrar", "destaque"],
  timeline: ["mostrar", "destaque"],
  table: ["mostrar", "destaque"],
  geometry: ["destaque", "altura", "medida"],
  solid: ["fatia", "camadas"],
  parts: ["mostrar", "destaque"],
  axis: ["ponto", "salto", "intervalo"],
  pieces: ["cortar", "pintar", "arrumar", "mostrar"],
};
export const markTypes = [...new Set(Object.values(marksOf).flat())];
const finite = (...ns) => ns.every((n) => Number.isFinite(n) && Math.abs(n) <= 1e6);
export const cells = (spec) => {
  const [top, left] = spec.labels.map((l) => l.split("|"));
  return left.flatMap((a, i) => top.map((b, j) => ({ i, j, a, b })));
};
const size = (spec) =>
  spec.kind === "table" ? spec.variant.split(";").length
  : spec.kind === "parts" ? cells(spec).length
  : spec.labels.length;
export function validMark(spec, raw) {
  const { tipo: type, a, b, n } = raw || {};
  const text = String(raw?.texto || "").trim();
  if (!marksOf[spec.kind]?.includes(type) || !finite(a, b, n)) return null;
  if (text.length > 28 || /[<>\\{}$]|https?:/i.test(text)) return null;
  const m = { type, a, b, n: Math.round(n), ...(text ? { text } : {}) };
  if (spec.kind === "pieces") return pieceMark(spec, type, m.n);
  if (spec.kind === "graph") {
    const f = curve(spec);
    if (type === "vertical" || type === "horizontal") return { ...m, b: 0, n: 0 };
    if (type === "reta") return m;
    if (!f || !finite(f(a))) return null;
    if (type === "ponto" || type === "tangente") {
      if (type === "tangente" && !finite(slopeAt(f, a))) return null;
      return { ...m, b: 0, n: 0 };
    }
    if (a === b || !finite(f(b))) return null;
    const [lo, hi] = a < b ? [a, b] : [b, a];
    if (type !== "secante" && !strips(f, lo, hi, 40).every((s) => finite(s.y))) return null;
    if (type === "retangulos") return m.n >= 1 && m.n <= 40 ? { ...m, a: lo, b: hi } : null;
    return { ...m, a: lo, b: hi, n: 0 };
  }
  if (spec.kind === "axis") return type === "ponto" ? { ...m, b: 0, n: 0 } : a === b ? null : { ...m, n: 0 };
  if (type === "fatia") {
    const u = a / 100;
    return u >= (spec.variant === "sphere" ? -1 : 0) && u <= 1 ? { type, a, b: 0, n: 0 } : null;
  }
  if (type === "camadas") return m.n >= 2 && m.n <= 30 ? { type, a: 0, b: 0, n: m.n } : null;
  const total = spec.kind === "geometry" ? spec.values.length / 2 : size(spec);
  if (spec.kind === "geometry" && spec.variant !== "polygon") return null;
  if (type === "diferenca") return a !== b && [a, b].every((i) => i >= 1 && i <= total) ? { ...m, n: 0 } : null;
  if (type === "destaque" && ["table", "parts"].includes(spec.kind)) {
    const wide = spec.kind === "table" ? spec.labels.length : spec.labels[0].split("|").length,
      tall = spec.kind === "table" ? total : spec.labels[1].split("|").length;
    return a >= 1 && a <= tall && b >= 0 && b <= wide ? { type, a, b, n: 0 } : null;
  }
  if (type === "altura" && total !== 3) return null;
  if (type === "medida" && !text) return null;
  if (spec.form) {
    const n = type === "altura" ? 0 : sideOf(spec, m.n);
    return n ? { type, a: 0, b: 0, n, ...(text ? { text } : {}) } : null;
  }
  return m.n >= 1 && m.n <= total ? { type, a: 0, b: 0, n: m.n, ...(text ? { text } : {}) } : null;
}

const nice = (v) => {
  const s = 10 ** Math.floor(Math.log10(v));
  return ([1, 2, 5, 10].find((k) => k * s >= v * 0.999) || 10) * s;
};
export const step = (lo, hi, n = 6) => nice((hi - lo) / n);
// The part of the plane worth looking at: what is being talked about has to be
// inside it. One window for a whole run, so the curve stays still while the
// marks come in.
// What cannot be less than nothing begins at zero, and a curve that goes on to
// the left shows something that did not happen. Position, charge, balance and
// angle have the other side, and so does anything this list does not know.
const amount = /^(?:o |a )?(?:tempo|dura[cç][aã]o|massa|volume|quantidade|n[uú]mero|pre[cç]o|dist[aâ]ncia percorrida|idade|segundos|minutos|horas|dias|semanas|meses|anos de|litros|quilos|unidades|pessoas|vezes)(?![\p{L}])/iu;
export const begins = (spec, marks, x0) =>
  x0 < 0 && amount.test((spec.axes?.[0] || "").trim()) &&
  !marks.some((m) => m.a < 0 && ["ponto", "secante", "tangente", "area", "retangulos", "vertical"].includes(m.type)) &&
  !(["points", "segments"].includes(spec.variant) && spec.labels.some((l) => point(l)[0] < 0))
    ? 0
    : x0;
export function frame(spec, marks = []) {
  const f = curve(spec),
    loose = ["points", "segments"].includes(spec.variant),
    pts = loose ? spec.labels.map(point) : [];
  const lines = marks.filter((m) => m.type === "reta");
  // Two lines are drawn together to see where they meet.
  const meet = f ? lines.flatMap((m) => crossing((x) => f(x) - (m.a * x + m.b))) : [];
  const xs = [
    ...meet,
    ...marks.flatMap((m) =>
      ["ponto", "tangente", "vertical"].includes(m.type) ? [m.a]
      : ["secante", "area", "retangulos"].includes(m.type) ? [m.a, m.b] : []),
  ];
  const [p, q, r] = spec.values;
  const vertex = spec.variant === "poly" && spec.values.length === 3 && p ? -q / (2 * p) : null;
  const shown = [...xs, ...pts.map((v) => v[0]), ...(vertex !== null && Math.abs(vertex) <= 100 ? [vertex] : [])];
  // Years, kelvins, altitudes: zero belongs to the picture only when it is near.
  const near = (list, times) => !list.length || Math.min(...list.map(Math.abs)) <= times * (Math.max(...list) - Math.min(...list) || 1);
  if (loose ? near(shown, 0.75) : near(shown, 20)) shown.push(0);
  let lo = Math.min(...shown), hi = Math.max(...shown);
  if (["sin", "cos"].includes(spec.variant) && q) hi = Math.max(hi, (2 * Math.PI) / Math.abs(q));
  if (hi - lo < 1e-9) [lo, hi] = spec.variant === "log" ? [0, 6] : lo ? [lo - 1, lo + 1] : [-3, 3];
  const pad = (hi - lo) * 0.24;
  if (lo !== 0 ? !loose || lo < 0 : spec.variant === "poly" && !pts.length && !xs.length) lo -= pad;
  else lo -= pad * 0.35;
  hi += pad;
  // No empty half with negative numbers on it: only room for the axis.
  if (begins(spec, marks, lo) === 0 && hi > 0) lo = -hi * 0.045;
  const levels = [
    ...pts.map((v) => v[1]),
    ...marks.filter((m) => m.type === "horizontal").map((m) => m.a),
    ...(["sin", "cos"].includes(spec.variant) ? [r + Math.abs(p), r - Math.abs(p)] : []),
    ...(f ? [...xs, ...(vertex !== null ? [vertex] : []), ...(loose || lo > 0 || hi < 0 ? [] : [0])].map(f) : []),
  ].filter(Number.isFinite);
  const filled = marks.some((m) => ["area", "retangulos"].includes(m.type));
  const ys = !loose || filled || near(levels, 0.75) ? [0, ...levels] : levels;
  let low = Math.min(...ys), top = Math.max(...ys);
  if (f && !loose && (!xs.length || top - low < 1e-9)) {
    // Nothing in particular is pointed at: show most of the curve, but do not
    // let a distant end squeeze the rest.
    const all = Array.from({ length: 61 }, (_, i) => f(lo + ((hi - lo) * i) / 60)).filter(Number.isFinite).sort((a, b) => a - b);
    low = Math.min(low, all[Math.floor(all.length * 0.08)] ?? low);
    top = Math.max(top, all[Math.ceil(all.length * 0.86) - 1] ?? top);
  }
  if (top - low < 1e-9) [low, top] = [low - 1, top + 1];
  const room = (top - low) * 0.2;
  low -= low !== 0 ? room : room * 0.45;
  top += room;
  return [lo, hi, low, top].map((n) => Number(n.toPrecision(7)));
}
// Where a function changes sign, close to the origin first.
function crossing(g) {
  const found = [];
  for (const [reach, n] of [[20, 800], [400, 1600]]) {
    for (let i = 0; i < n && found.length < 2; i++) {
      let a = -reach + (2 * reach * i) / n, b = a + (2 * reach) / n;
      if (!(g(a) * g(b) <= 0) || g(a) === g(b)) continue;
      for (let k = 0; k < 40; k++) {
        const m = (a + b) / 2;
        if (g(a) * g(m) <= 0) b = m;
        else a = m;
      }
      const x = Number(((a + b) / 2).toPrecision(6));
      if (!found.some((y) => Math.abs(y - x) < 1e-6)) found.push(x);
    }
    if (found.length) break;
  }
  return found;
}
// Is any part of this mark inside the window? A name pointing at nothing is
// worse than no line.
export function inside(m, [x0, x1, y0, y1]) {
  if (m.type === "reta") {
    const a = m.a * x0 + m.b, b = m.a * x1 + m.b;
    return Math.max(a, b) >= y0 && Math.min(a, b) <= y1;
  }
  if (m.type === "horizontal") return m.a >= y0 && m.a <= y1;
  if (m.type === "vertical") return m.a >= x0 && m.a <= x1;
  return true;
}
export function axisWindow(spec, marks = []) {
  const all = [...spec.values, ...marks.flatMap((m) => (m.type === "ponto" ? [m.a] : [m.a, m.b]))];
  const lo = Math.min(...all), hi = Math.max(...all), pad = (hi - lo || 2) * 0.1;
  return [Number((lo - pad).toPrecision(5)), Number((hi + pad).toPrecision(5))];
}

// A function written on the board with one variable: f(x) = x^{2}, v = 3t.
export function written(ink) {
  const m = String(ink).match(/^\s*[a-zA-Z]'*(?:_\{?\w+\}?)?\s*(?:\(\s*([a-zA-Z])\s*\))?\s*=\s*([^=]+)$/);
  if (!m) return null;
  let s = m[2].replace(/\{,\}/g, ".").replace(/(\d),(\d)/g, "$1.$2").replace(/\\(?:left|right|[,;:! ])/g, "");
  for (let i = 0; i < 3; i++) s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, "(($1)/($2))");
  s = s.replace(/\\(?:cdot|times)(?![a-z])|[·×]/g, "*").replace(/²/g, "^2").replace(/³/g, "^3").replace(/[{}]/g, "").replace(/−/g, "-");
  if (/\\/.test(s)) return null;
  const letters = new Set(s.match(/[a-zA-Z]/g));
  if (letters.size !== 1 || (m[1] && !letters.has(m[1]))) return null;
  s = s.replace(/[a-zA-Z]/g, "u").replace(/(\d|u|\))\s*(?=u|\()/g, "$1*").replace(/(\)|u)\s*(?=\d)/g, "$1*");
  try {
    const f = formula(s);
    return Number.isFinite(f({ u: 2 })) || Number.isFinite(f({ u: 0.5 })) ? (x) => f({ u: x }) : null;
  } catch {
    return null;
  }
}
export function agrees(spec, functions) {
  const f = curve(spec);
  const near = (a, b) => (!Number.isFinite(a) && !Number.isFinite(b)) || Math.abs(a - b) <= 1e-6 * Math.max(1, Math.abs(a), Math.abs(b));
  return functions.some((g) => [0.5, 1, 2, 3.5, 5].every((x) => near(f(x), g(x))));
}

// Product of two parts of a rectangle: 3 × h is 3h, h × h is h².
export function product(a, b) {
  const read = (s) => {
    const m = s.trim().replace(/,/g, ".").match(/^(-?\d+(?:\.\d+)?)?\s*([a-zA-Z])?([²])?$/);
    return m && (m[1] || m[2]) ? { k: m[1] ? Number(m[1]) : 1, v: m[2] || "", e: m[2] ? (m[3] ? 2 : 1) : 0 } : null;
  };
  const x = read(a), y = read(b);
  if (!x || !y || (a.includes("²") && !x.v) || (b.includes("²") && !y.v)) return a.trim() + " × " + b.trim();
  const k = Number((x.k * y.k).toFixed(6)), powers = {};
  for (const t of [x, y]) if (t.v) powers[t.v] = (powers[t.v] || 0) + t.e;
  const letters = Object.entries(powers).map(([v, e]) => v + (["", "", "²", "³", "⁴"][e] ?? "")).join("");
  return (k === 1 && letters ? "" : k === -1 && letters ? "-" : br(k)) + letters;
}

// The picture in words, for whoever checks it against the lesson.
const names = {
  poly: "função", segments: "linha por pontos", points: "pontos", sin: "seno", cos: "cosseno", exp: "exponencial", log: "logaritmo",
};
function equation({ variant, values: v, labels }, axes) {
  if (["points", "segments"].includes(variant)) return labels.map((l) => "(" + l.replace(",", "; ") + ")").join(" ");
  if (variant !== "poly") return `${axes[1]} = ${br(v[0])}·${variant}(${br(v[1])}·${axes[0]}) + ${br(v[2])}`;
  const top = v.length - 1;
  return axes[1] + " = " + v.map((k, i) => (k ? (Math.abs(k) === 1 && top - i ? (k < 0 ? "-" : "") : br(k)) + (top - i ? axes[0] + (top - i > 1 ? "^" + (top - i) : "") : "") : "")).filter(Boolean).join(" + ");
}
export function tell(spec, marks) {
  const axes = spec.axes || ["x", "y"];
  if (spec.kind === "pieces") return [describe(spec), ...marks.map((m) => describeMark(spec, m, marks))].join("; ");
  const said = marks.map((m) => {
    const f = facts(spec, m), name = m.text ? ` “${m.text}”` : "";
    return {
      ponto: () => (spec.kind === "axis" ? `ponto em ${br(m.a)}` : `ponto da curva em ${br(f.x)}, altura ${br(f.y)}`),
      secante: () => `reta pelos pontos da curva em ${br(m.a)} e ${br(m.b)}, inclinação ${br(f.slope)}`,
      tangente: () => `reta tangente em ${br(m.a)}, inclinação ${br(f.slope)}`,
      area: () => `área pintada entre a curva e o eixo de ${br(m.a)} a ${br(m.b)}, valor ${br(f.area)}`,
      retangulos: () => `${m.n} retângulos de ${br(m.a)} a ${br(m.b)}, altura no meio de cada faixa, soma ${br(f.area)}`,
      vertical: () => `linha vertical em ${br(m.a)}`,
      horizontal: () => `linha horizontal em ${br(m.a)}`,
      reta: () => `outra reta y = ${br(m.a)}x + ${br(m.b)}`,
      salto: () => `salto de ${br(m.a)} até ${br(m.b)}`,
      intervalo: () => `trecho pintado de ${br(m.a)} a ${br(m.b)}`,
      fatia: () => `fatia destacada a ${br(m.a)}% ${spec.variant === "sphere" ? "do raio, a partir do centro" : "da altura, a partir da base"}`,
      camadas: () => `${m.n} camadas empilhadas`,
      mostrar: () => `aparecem só os ${m.n} primeiros itens`,
      destaque: () => (spec.kind === "geometry" ? `destaque no ${sideName(spec, m.n)}` : m.a ? `destaque na linha ${m.a}${m.b ? ", coluna " + m.b : ""}` : `destaque no item ${m.n}`),
      diferenca: () => `diferença entre os itens ${m.a} e ${m.b}`,
      altura: () => `altura a partir do vértice ${m.n}`,
      medida: () => `escrito no ${sideName(spec, m.n)}:`,
    }[m.type]() + name;
  });
  const what =
    spec.kind === "graph" ? `gráfico (${names[spec.variant]}) ${equation(spec, axes)}; eixo horizontal: ${axes[0]}; eixo vertical: ${axes[1]}`
    : spec.kind === "solid" ? `sólido ${spec.variant}${spec.section && spec.section !== "whole" ? " em corte (" + spec.section + ")" : ""}`
    : spec.kind === "parts" ? `retângulo dividido: em cima ${spec.labels[0].split("|").join(" e ")}; ao lado ${spec.labels[1].split("|").join(" e ")}; pedaços ${cells(spec).map((c) => product(c.a, c.b)).join(", ")}`
    : spec.kind === "axis" ? `reta numérica com ${spec.values.map(br).join(", ")}`
    : spec.kind === "table" ? `tabela ${spec.labels.join(" | ")}: ${spec.variant}`
    : spec.sides ? `${spec.form === "retangulo" ? "retângulo" : "triângulo com ângulo reto"}: ` + spec.sides.map((t, i) => t && `“${t}” no ${sideName(spec, i + 1)}`).filter(Boolean).join("; ")
    : `${spec.kind} ${spec.variant || ""} ${spec.labels.map((l, i) => l + (["bars", "line", "pie"].includes(spec.kind) ? " = " + br(spec.values[i]) : "")).join(", ")}`;
  return [what, ...said].join("; ");
}

// The picture is the same while only its marks change. Then nothing is redrawn
// but what is new.
export const figureKey = (r) =>
  ["graph", "solid", "parts", "axis", "geometry", "pieces"].includes(r.kind)
    // A side whose measure is found keeps its place. Only its name changes.
    ? JSON.stringify([r.kind, r.variant, r.kind === "pieces" ? r.values : r.kind === "parts" ? r.labels : r.kind === "solid" ? "" : [r.values, r.labels, ...(r.sides ? [r.sides] : [])]])
    : r.kind + (r.run ?? "");
// Does what is on the board already show these marks?
export function covers(window, spec, marks) {
  if (window.length === 2) return marks.every((m) => [m.a, ...(m.type === "ponto" ? [] : [m.b])].every((x) => x >= window[0] && x <= window[1]));
  const f = curve(spec), [x0, x1, y0, y1] = window;
  return marks.every((m) => {
    if (["reta", "horizontal", "vertical"].includes(m.type)) return inside(m, window);
    const xs = ["ponto", "tangente"].includes(m.type) ? [m.a] : [m.a, m.b];
    return xs.every((x) => x >= x0 && x <= x1 && (!f || (f(x) >= y0 && f(x) <= y1)));
  });
}
