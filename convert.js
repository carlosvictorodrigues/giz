// "2,5 h = 9.000 s" hides the multiplication, which is the hard part of it.
// Every change of unit is shown with its operation, in any subject.
import { quantity } from "./answers.js";
import { arithmetic } from "./arithmetic.js";

const table = [
  ["km", "m", 1000], ["m", "cm", 100], ["m", "mm", 1000], ["cm", "mm", 10],
  ["t", "kg", 1000], ["kg", "g", 1000], ["g", "mg", 1000], ["L", "mL", 1000],
  ["h", "min", 60], ["min", "s", 60], ["h", "s", 3600], ["kJ", "J", 1000], ["kW", "W", 1000],
];
const names = {
  km: "um quilômetro", m: "um metro", cm: "um centímetro", t: "uma tonelada", kg: "um quilograma", g: "um grama",
  L: "um litro", h: "uma hora", min: "um minuto", kJ: "um quilojoule", kW: "um quilowatt",
};
const plural = {
  m: "metros", cm: "centímetros", mm: "milímetros", kg: "quilogramas", g: "gramas", mg: "miligramas", mL: "mililitros",
  min: "minutos", s: "segundos", J: "joules", W: "watts", km: "quilômetros", t: "toneladas", L: "litros", h: "horas", kJ: "quilojoules", kW: "quilowatts",
};
const side = /^\s*(\d[\d.]*(?:(?:\{,\}|,)\d+)?)\s*(?:\\[,; ]|\s)*(?:\\(?:text|mathrm)\{\s*([a-zA-Z]+)\s*\}|([a-zA-Z]+))\s*$/;
const show = (n) => n.toLocaleString("pt-BR", { maximumFractionDigits: 6 });
const tex = (s) => s.replace(",", "{,}");
function open(piece) {
  const sides = piece.split("=");
  if (sides.length !== 2) return null;
  const [a, b] = sides.map((s) => s.match(side));
  if (!a || !b) return null;
  const from = a[2] || a[3],
    to = b[2] || b[3];
  const value = quantity(a[1])?.value,
    result = quantity(b[1])?.value;
  const down = table.find(([x, y]) => x === from && y === to),
    up = table.find(([x, y]) => x === to && y === from);
  const factor = (down || up)?.[2];
  if (!factor || !value || value === 1) return null;
  if (Math.abs((down ? value * factor : value / factor) - result) > 1e-9) return null;
  const big = down ? from : to,
    small = down ? to : from;
  const ink = `${tex(show(value))}\\ \\text{${from}} = ${tex(show(value))} ${down ? "\\times" : "\\div"} ${show(factor)}\\ \\text{${to}} = ${tex(show(result))}\\ \\text{${to}}`;
  return {
    ink,
    speech: `${names[big][0].toUpperCase() + names[big].slice(1)} tem ${show(factor)} ${plural[small]}. ${show(value)} ${down ? "vezes" : "dividido por"} ${show(factor)} é ${show(result)} ${plural[to]}.`,
  };
}
export function openConversions(rows, limit) {
  const out = [];
  let room = limit - rows.length;
  for (const row of rows) {
    const pieces = ["math", "text"].includes(row.kind)
      ? row.ink.split(/(?<!\\);(?:\\q?quad|\s)*|(?<!\\),(?![\d}])(?:\\q?quad|\s)*|\s+e\s+(?=\d)/).map((s) => s.trim()).filter(Boolean)
      : [];
    const opened = pieces.map(open);
    if (!pieces.length || !opened.some(Boolean) || opened.length - 1 > room || opened.some((x, i) => !x && !/=/.test(pieces[i]))) {
      out.push(row);
      continue;
    }
    room -= opened.length - 1;
    pieces.forEach((piece, i) =>
      out.push({ ...row, kind: "math", ...(opened[i] || { ink: piece }), highlight: false }),
    );
  }
  return out;
}
// "C = 20 g/0,5 L" and then "C = 20/0,5" is the same line twice.
const bare = (ink) =>
  ink
    .replace(/\{,\}/g, ",")
    .replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, "$1/$2")
    .replace(/\\(?:text|mathrm)\{[^{}]*\}(?:\^\{?\d\}?)?/g, "")
    .replace(/(\d)\s*(?:km|cm|mm|kg|mg|mL|mol|min|[mshgLNJWVKA])(?:\/(?:km|kg|mol|min|[mshL]))?(?:²|³|\^\{?\d\}?)?(?![a-zA-Z])/g, "$1")
    .replace(/\\(?:times|cdot)|×|·/g, "*")
    .replace(/\\div|÷/g, "/")
    .replace(/\\[,;! ]|\\q?quad|\s|[{}]/g, "")
    .replace(/\.(?=\d{3}(?!\d))/g, "");
export function withoutCopies(rows) {
  const out = [];
  for (const row of rows) {
    const last = out.at(-1);
    if (last && last.kind === "math" && row.kind === "math" && bare(last.ink) === bare(row.ink)) {
      // Keep the units, and the explanation that says more.
      if (row.ink.length > last.ink.length) last.ink = row.ink;
      if (row.speech.length > last.speech.length) last.speech = row.speech;
      if (row.role === "result") Object.assign(last, { role: row.role, highlight: row.highlight });
      continue;
    }
    out.push({ ...row });
  }
  return out;
}
// A rounded value is not equal, it is close.
export function honestSign(ink) {
  if ((ink.match(/=/g) || []).length !== 1 || /≈|\\approx/.test(ink)) return ink;
  return arithmetic(ink)?.rounded ? ink.replace(/\s*=\s*/, " \\approx ") : ink;
}
// The recognizer writes letters as they are dictated: "azão azinho" is Aa. A
// consonant needs a pair, because "pezinho" is a word.
const letter = "(?:[aeiou]|[b-df-hj-np-tv-z]e)z(?:ão|inho)";
const dictation = new RegExp(`(?<!\\p{L})(?:${letter}(?:[\\s-]*${letter})+|[aeiou]z(?:ão|inho))(?!\\p{L})`, "giu");
export const dictated = (text) =>
  typeof text !== "string"
    ? text
    : text.replace(dictation, (run) =>
        run.replace(/[\s-]+/g, "").replace(/(.)e?z(ão|inho)/giu, (_, l, size) => (/ão/i.test(size) ? l.toUpperCase() : l.toLowerCase())),
      );
