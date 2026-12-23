import { formula } from "./kinetic.js";
const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
export function corner(values) {
  if (values?.length !== 6) return -1;
  for (let i = 0; i < 3; i++) {
    const j = (i + 1) % 3,
      k = (i + 2) % 3;
    const a = values[2 * j] - values[2 * i],
      b = values[2 * j + 1] - values[2 * i + 1],
      c = values[2 * k] - values[2 * i],
      d = values[2 * k + 1] - values[2 * i + 1];
    if (Math.abs(a * d - b * c) > 1 && Math.abs(a * c + b * d) < 0.01) return i;
  }
  return -1;
}
export function cues(s, r) {
  const names = r.labels.map(fold);
  const right = corner(r.values);
  const result = [];
  const edge = (i) => {
    if (i >= 0 && result.at(-1) !== "e" + i) result.push("e" + i);
  };
  const opposite = (i) => edge((i + 1) % 3);
  const regex =
    /\b(hipotenusa|angulo reto|noventa graus|catetos|cateto|lado|segmento|vertice|ponto|base|horizontal|vertical|diagonal|inclinado|altura|[abc](?= ao quadrado))\b(?:\s+([a-z]{1,2})\b)?/g;
  const t = fold(s);
  for (const m of t.matchAll(regex)) {
    const tag = m[1],
      name = m[2] || "";
    if (tag === "altura") {
      result.push("measure:altitude");
      continue;
    }
    if (tag === "diagonal" && names.length >= 4) {
      result.push("measure:diagonal");
      continue;
    }
    if (tag === "hipotenusa" && right >= 0) {
      opposite(right);
      continue;
    }
    if ((tag === "angulo reto" || tag === "noventa graus") && right >= 0) {
      result.push("v" + right);
      continue;
    }
    if (tag === "catetos" && right >= 0) {
      edge(right);
      edge((right + 2) % 3);
      continue;
    }
    if (tag === "vertice" || tag === "ponto") {
      const i = names.indexOf(name);
      if (i >= 0) result.push("v" + i);
      continue;
    }
    if (tag === "inclinado" || tag === "diagonal") {
      if (right >= 0) opposite(right);
      continue;
    }
    if (["vertical", "horizontal", "altura", "base"].includes(tag)) {
      const axis = ["vertical", "altura"].includes(tag) ? 0 : 1;
      edge(
        names.findIndex(
          (_, i) =>
            r.values[2 * i + axis] ===
            r.values[2 * ((i + 1) % names.length) + axis],
        ),
      );
      continue;
    }
    if (name.length === 2) {
      const i = names.indexOf(name[0]),
        j = names.indexOf(name[1]);
      if (i >= 0 && j >= 0) {
        if ((i + 1) % names.length === j) edge(i);
        else if ((j + 1) % names.length === i) edge(j);
      }
    } else if (names.length === 3) {
      const i = names.indexOf(tag.length === 1 ? tag : name);
      if (i >= 0) opposite(i);
    }
  }
  return result;
}

// Plot and validation share the same function, including points on the curve.
export function plotFunction({ values: v, variant: kind }) {
  const [a, b, c] = v;
  if (kind === "poly") return (x) => v.reduce((y, k) => y * x + k, 0);
  if (kind === "points") return () => 0;
  return (x) => a * Math[kind](b * x) + c;
}
function polynomialTitle(ink) {
  const rhs = /^\s*(?:[yf]|[fg]\(x\))\s*=\s*(.+?)\s*$/iu.exec(ink)?.[1];
  if (!rhs) return;
  const s = rhs
    .toLowerCase()
    .replaceAll("²", "^2")
    .replaceAll("³", "^3")
    .replace(/[{}]/g, "")
    .replace(/[·×]/g, "*")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/(\d|\))\s*(?=x|\()/g, "$1*")
    .replaceAll("x", "u");
  if (!/^[u\d+*/\s−.()^-]+$/.test(s)) return;
  try {
    const f = formula(s);
    return (x) => f({ u: x });
  } catch {
    return;
  }
}
export function validateGeometry(r) {
  const { kind, variant, values: v } = r;
  if (kind === "graph" && variant !== "points") {
    const f = plotFunction(r);
    if (variant === "log" && !v[1]) throw Error("graph");
    const equals = (x, y, tol) =>
      Number.isFinite(x) &&
      Number.isFinite(y) &&
      Math.abs(x - y) <= tol * Math.max(1, Math.abs(x), Math.abs(y));
    if (variant === "poly") {
      const g = polynomialTitle(r.ink);
      if (g && [0, 1, -1, 2, -2, 3.5].some((x) => !equals(f(x), g(x), 1e-8)))
        throw Error("graph");
    }
    for (const pair of r.labels) {
      const [x, y] = pair.split(",").map(Number);
      if (!equals(f(x), y, 0.005)) throw Error("graph");
    }
  }
  if (kind === "geometry" && variant === "polygon") {
    if (v.length < 6) throw Error("geometry");
    if (v.length === 6) {
      const [x, y, u, w, a, b] = v;
      if (Math.abs((u - x) * (b - y) - (a - x) * (w - y)) < 1e-6)
        throw Error("geometry");
      if (
        /\b(?:triangulo retangulo|hipotenusa|cateto|angulo reto|noventa graus)\b|90\s*°/.test(
          fold(r.ink + " " + r.speech),
        ) &&
        corner(v) < 0
      )
        throw Error("geometry");
    }
  }
  if (kind === "simulation") {
    if (variant === "projectile" && v.length !== 2) throw Error("simulation");
    if (
      variant === "pendulum" &&
      (v.length > 2 || (v.length === 2 && !(v[1] > 0 && v[1] <= 30)))
    )
      throw Error("simulation");
    if (
      variant === "wave" &&
      (v.length > 3 || v.slice(1).some((x) => x <= 0) || v[2] > 20)
    )
      throw Error("simulation");
  }
}
export function tickRange(value) {
  if (!Number.isFinite(value) || value <= 0) return 1;
  const scale = 10 ** Math.floor(Math.log10(value));
  return (
    [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].find((k) => k * scale >= value) * scale
  );
}
export function trajectory(speed, angle, g = 9.81) {
  const rad = (angle * Math.PI) / 180,
    vx = speed * Math.cos(rad),
    vy = speed * Math.sin(rad);
  const flight = (2 * vy) / g,
    reach = vx * flight,
    height = vy ** 2 / (2 * g);
  const scale = Math.min(490 / reach, 215 / height);
  return {
    flight,
    reach,
    height,
    scale,
    point: (u) => [
      300 + scale * reach * (u - 0.5),
      264 - 4 * scale * height * u * (1 - u),
    ],
  };
}
// The point "3,2.000" of a graph is two thousand, and was drawn at two: the line
// that multiplied by ten fell to the ground. A decimal is not padded with zeros,
// and what the lesson says decides the rest.
export function plainPoint(label, known) {
  const has = (n) => !!known && [...known].some((x) => Math.abs(x - n) < 1e-9);
  return String(label)
    .split(",")
    .map((part) => {
      const [, sign, digits] = part.trim().match(/^([-−–]?)(\d{1,3}(?:\.\d{3})+)$/) || [];
      if (!digits || digits.startsWith("0")) return part;
      const whole = Number(digits.replace(/\./g, ""));
      return digits.split(".").length > 2 || digits.endsWith("00") || (has(whole) && !has(Number(digits))) ? (sign ? "-" : "") + whole : part;
    })
    .join(",");
}
