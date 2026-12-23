// "Hipotenusa" was written on a leg and "catetos" on the hypotenuse, because who
// draws had to know by heart which side is the second one. Now a triangle with a
// right angle and a rectangle are asked for by what goes on each side, and where
// the side is, and how long, is worked out here. The other shapes are checked.
import { corner } from "./geometry.js";

const flat = (s) => String(s || "").normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
// "6 m", "b = 6 m" and "6,5" are lengths. "lado de 6 m" has one too.
export function length(text) {
  const t = flat(text);
  const all = [...t.matchAll(/(?<![\p{L}\d.,])(\d+(?:[.,]\d+)?)\s*(km|cm|mm|dm|metros?|m)?(?![\p{L}\d²³^°º%])/gu)];
  if (all.length !== 1 || /[+×*/^²³√]/.test(t)) return null;
  const value = Number(all[0][1].replace(",", "."));
  return value > 0 ? { value, unit: (all[0][2] || "").replace(/^metros?$/, "m") } : null;
}
const near = (a, b, by = 0.03) => Math.abs(a - b) <= by * Math.max(a, b);
const box = (w, h) => {
  // Very long and very thin is still drawn as something that can be read.
  const r = Math.min(3.2, Math.max(1 / 3.2, w / h)),
    k = Math.min(74 / r, 66);
  return [r * k, k].map((x) => Number(x.toFixed(2)));
};
const at = (n) => Number(n.toFixed(2));

// What is written on the lying side, on the standing side and on the slanted one.
export function rightTriangle(texts) {
  const both = legs(texts);
  if (!both) return null;
  const [lying, standing, slanted] = texts.map((t) => String(t || "").trim()),
    [w, h] = box(...both),
    [x, y] = [50 - w / 2, 50 - h / 2];
  return {
    kind: "geometry", variant: "polygon", labels: [], form: "triangulo",
    values: [x, y, x, y + h, x + w, y].map(at),
    sides: [standing, slanted, lying],
  };
}
// How long the two sides of the right angle are, or four by three if nothing
// says it. Null if there is no such triangle.
export function legs(texts) {
  const [lying, standing, slanted] = texts.map((t) => String(t || "").trim());
  // The names say where they go, even when they came in another place.
  if ([lying, standing].some((t) => /hipotenusa/.test(flat(t))) || /cateto/.test(flat(slanted))) return null;
  let [a, b, c] = [lying, standing, slanted].map(length);
  const units = new Set([a, b, c].filter(Boolean).map((q) => q.unit));
  if (units.size > 1) return null;
  [a, b, c] = [a, b, c].map((q) => q?.value);
  // A triangle with these three sides has no right angle, or does not exist.
  if (a && b && c && !near(Math.hypot(a, b), c)) return null;
  if (c && [a, b].some((x) => x >= c)) return null;
  if (c && a && !b) b = Math.sqrt(c * c - a * a);
  if (c && b && !a) a = Math.sqrt(c * c - b * b);
  return a && b ? [a, b] : [4, 3];
}
export function rectangle(texts) {
  const [lying, standing] = texts.map((t) => String(t || "").trim());
  const [a, b] = [lying, standing].map(length);
  if (a && b && a.unit !== b.unit) return null;
  const [w, h] = a && b ? box(a.value, b.value) : box(3, 2),
    [x, y] = [50 - w / 2, 50 - h / 2];
  return {
    kind: "geometry", variant: "polygon", labels: [], form: "retangulo",
    values: [x, y, x, y + h, x + w, y + h, x + w, y].map(at),
    sides: [standing, "", "", lying],
  };
}
// Lying, standing, slanted: the number of the side in the drawing.
const order = { triangulo: [3, 1, 2], retangulo: [4, 1] };
export const sideOf = (spec, n) => (spec.form ? order[spec.form]?.[n - 1] : n);

const points = (v) => Array.from({ length: v.length / 2 }, (_, i) => [v[2 * i], v[2 * i + 1]]);
const drawn = (v) => {
  const p = points(v);
  return p.map((a, i) => { const b = p[(i + 1) % p.length]; return Math.hypot(a[0] - b[0], a[1] - b[1]); });
};
const slope = (v, n) => {
  const p = points(v), a = p[n - 1], b = p[n % p.length], [x, y] = [Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1])];
  return y < 0.1 * x ? "deitado" : x < 0.1 * y ? "em pé" : "inclinado";
};
const longest = (v) => { const i = corner(v); return i < 0 ? 0 : ((i + 1) % 3) + 1; };
// The side in words, for whoever checks the picture without seeing it.
export function sideName(spec, n) {
  const names = spec.labels || [], total = spec.values.length / 2;
  const ends = names[n - 1] && names[n % total] ? `, de ${names[n - 1]} a ${names[n % total]}` : "";
  return "lado " + slope(spec.values, n) + (longest(spec.values) === n ? ", que é a hipotenusa" : "") + ends;
}
// A length belongs to a side, and never to a corner.
export function soundCorners(spec) {
  if (spec?.kind !== "geometry" || spec.variant !== "polygon" || !spec.labels?.length) return spec;
  const labels = spec.labels.map((l) => (length(l) || /hipotenusa|cateto|\blado\b/.test(flat(l)) ? "" : l));
  return labels.some((l, i) => l !== spec.labels[i]) ? { ...spec, labels: labels.some(Boolean) ? labels : [] } : spec;
}
// A name goes to the side that has it. Lengths that the drawing denies go out:
// one on a longer side cannot be the shorter one.
export function soundSides(spec, marks) {
  if (spec?.kind !== "geometry" || spec.variant !== "polygon") return marks;
  const size = drawn(spec.values), top = longest(spec.values), total = size.length;
  const legs = [1, 2, 3].filter((n) => n !== top);
  const placed = marks.flatMap((m) => {
    if (m.type === "altura" || !m.text) return [m];
    const name = flat(m.text);
    // "4²" is the area of a square, and not what a side measures.
    if (/[²³^]|\barea\b/.test(name)) { const { text, ...bare } = m; return m.type === "destaque" ? [bare] : []; }
    if (/hipotenusa/.test(name)) return top ? [{ ...m, n: top }] : [];
    if (/cateto/.test(name)) {
      if (!top || total !== 3) return [];
      if (/catetos/.test(name)) return legs.map((n) => ({ ...m, n, text: "cateto" }));
      return [m.n === top ? { ...m, n: legs.find((n) => !marks.some((x) => x !== m && x.n === n)) || legs[0] } : m];
    }
    return [m];
  });
  const long = [
    ...placed.flatMap((m) => { const q = m.type !== "altura" && length(m.text); return q ? [{ n: m.n, ...q }] : []; }),
    ...(spec.sides || []).flatMap((t, i) => { const q = length(t); return q ? [{ n: i + 1, ...q }] : []; }),
  ];
  const denied = long.some((p) => long.some((q) => p.n !== q.n && p.unit === q.unit && p.value > q.value * 1.04 && size[p.n - 1] < size[q.n - 1] * 0.97));
  return denied ? placed.filter((m) => !length(m.text)) : placed;
}
