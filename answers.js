// Is what the learner said the value that was asked for? This only speaks when
// both sides are plain quantities: a number, its unit and filler words. A
// request with a number in it, an operation, a comparison, a doubt or another
// unit is not for a comparison of numbers to decide, and gets null.
import { numeral } from "./claims.js";

const fold = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const filler = new Set(
  "acho que e eh sao foi da deu deve dar ser seria fica ficou vale valem igual a resposta o resultado final entao hum ah ta certo professor aproximadamente cerca de uns umas quase tipo x y t v resulta em total".split(" "),
);
const units = Object.entries({
  g: "g grama gramas", kg: "kg quilo quilos quilograma quilogramas", mg: "mg miligrama miligramas", t: "tonelada toneladas",
  m: "m metro metros", km: "km quilometro quilometros", cm: "cm centimetro centimetros", mm: "mm milimetro milimetros",
  s: "s segundo segundos", min: "min minuto minutos", h: "h hora horas", d: "dia dias", mes: "mes meses", ano: "ano anos",
  l: "l litro litros", ml: "ml mililitro mililitros", mol: "mol mols", brl: "r$ real reais", "%": "% porcento",
  w: "w watt watts", kw: "kw quilowatt quilowatts", v: "v volt volts", a: "a ampere amperes", ohm: "ω ohm ohms", j: "j joule joules", kj: "kj quilojoule quilojoules",
  n: "n newton newtons", pa: "pa pascal pascals", hz: "hz hertz", k: "k kelvin kelvins", grau: "° grau graus", celsius: "c celsius", cal: "cal caloria calorias",
}).flatMap(([name, words]) => words.split(" ").map((w) => [w, name]));
const unitOf = new Map(units);
const fraction = /^(?:mei[oa]|metade|dobro|triplo|(?:terc|quart|quint|sext|setim|oitav|non|decim|centesim|milesim)os?|avos)$/;

// { value, places, unit, rough, extra }: "extra" are the words that are
// neither filler nor unit. Null when it is not one plain quantity.
export function quantity(raw) {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 240) return null;
  const rough = /≈|\\approx|aproximad|cerca de/.test(raw);
  let s = raw
    .replace(/\{,\}/g, ",")
    .replace(/\\(?:text|mathrm)\{([^{}]*)\}/g, " $1 ")
    .replace(/\\[,;! ]/g, " ")
    .replace(/\\approx/g, "≈")
    .replace(/\\%/g, "%")
    .replace(/R\\?\$/g, " reais ")
    .replace(/Ω|\\Omega/g, " ohm ");
  if (/[=≈]/.test(s)) {
    // "t = 1,73 s" names the value. A calculation or two answers do not.
    const sides = s.split(/[=≈]/);
    if (sides.length > 2 || !/^\s*[\p{L}Δ](?:_?\{?\w{1,3}\}?)?\s*$|^\s*$/u.test(sides[0])) return null;
    s = sides[1];
  }
  s = fold(s)
    .replace(/\bpor cento\b/g, "%")
    .replace(/\bquadrad[oa]s?\b/g, "²")
    .replace(/\bcubic[oa]s?\b/g, "³")
    .replace(/\bpor (segundo|hora|minuto|litro|mol|metro|quilo)\b/g, "/ $1");
  if (/[?+*×÷·^√<>≤≥\\()|⁰¹⁴-⁹]|\d\s*[xyz](?![\p{L}])|\d\s*\/\s*\d|[²³]\s*[²³]|\bao\b/u.test(s)) return null;
  const tokens = s.match(/[-−]?\d+(?:\.\d{3}(?!\d))*(?:[.,]\d+)?|\p{L}+|[%°\/²³$]/gu) || [];
  if (tokens.some((t) => fraction.test(t))) return null;
  let found = null;
  const rest = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    let value, places = 0, end = i + 1;
    if (/\d/.test(t)) {
      const n = t.replace("−", "-").replace(/\.(?=\d{3}(?!\d))/g, "").replace(",", ".");
      value = Number(n);
      places = n.split(".")[1]?.length || 0;
    } else {
      const n = numeral(tokens, i);
      if (!n) {
        rest.push(t);
        continue;
      }
      end = n.end;
      let digits = "";
      if (tokens[end] === "virgula") {
        end++;
        while (tokens[end] === "zero") (digits += "0"), end++;
        const p = numeral(tokens, end);
        if (p) (digits += p.value), (end = p.end);
      }
      value = Number(n.value + (digits ? "." + digits : ""));
      places = digits.length;
    }
    // "Menos 5" and "menos cinco".
    if (/^(?:menos|negativo)$/.test(rest.at(-1) || "") && value > 0) {
      value = -value;
      rest.pop();
    }
    if (found) return null;
    found = { value, places };
    i = end - 1;
  }
  if (!found || !Number.isFinite(found.value)) return null;
  const extra = [],
    unit = [];
  for (const w of rest) {
    if (/^[²³\/%°]$/.test(w)) unit.push(w === "°" ? "grau" : w);
    else if (unitOf.has(w) && !(filler.has(w) && w.length === 1 && !/\d\s*a\b/.test(s))) unit.push(unitOf.get(w));
    else if (!filler.has(w)) extra.push(w);
  }
  return { ...found, rough, unit: unit.join(""), extra };
}
const round = (n, places) => Number((Math.round(Math.abs(n) * 10 ** places + 1e-9) / 10 ** places).toFixed(places)) * Math.sign(n || 1);
// Another way to write the same value: 2000 g and 2 kg, 120 min and 2 h.
const conversions = [60, 3600, 24, 3.6, 7, 12, 1440];
export function answers(said, wanted, question = "") {
  const a = quantity(said),
    b = quantity(wanted);
  if (!a || !b) return null;
  // Words of the question or of the answer itself are not a contradiction:
  // "quatro átomos de oxigênio em cada lado".
  const known = new Set(fold(wanted + " " + question).match(/\p{L}+/gu));
  if (a.extra.some((w) => !known.has(w))) return null;
  // "Dois graus" is how two degrees Celsius are said. It does not go the other
  // way: Celsius is not the degree of an angle.
  const short = a.unit === "grau" && b.unit === "graucelsius";
  if (a.unit && b.unit && a.unit !== b.unit && !short) return null;
  if (a.value === b.value) return true;
  if (b.rough) {
    if (a.places <= b.places && a.places > 0 && a.value === round(b.value, a.places)) return true;
    if (a.places > b.places && round(a.value, b.places) === b.value) return true;
  }
  // Not the same. It is a wrong answer only if nothing else explains it.
  if (!a.value || !b.value) return false;
  if (a.value === -b.value) return a.extra.length ? null : false;
  const ratio = Math.abs(a.value / b.value),
    big = ratio < 1 ? 1 / ratio : ratio;
  if (Number.isInteger(Math.round(Math.log10(big) * 1e6) / 1e6) || conversions.some((c) => Math.abs(big - c) < 1e-6)) return null;
  if (b.rough && Math.abs(ratio - 1) < 0.03) return null;
  return a.extra.length ? null : false;
}
// "Quatro graus" for −4 °C. The size is right and the side of zero is not: that
// is what is left to see, and saying only "não é isso" hides it.
export function onlySign(said, wanted) {
  const a = quantity(said),
    b = quantity(wanted);
  return !!a && !!b && !!b.value && a.value === -b.value && answers(said, wanted) === false;
}
// An answer in words that has everything the next line brings, and denies
// nothing it states, needs nobody to judge it. Less than that is not decided here.
// In the same order: "o volume diminui e a pressão aumenta" has all the words of
// its opposite.
const small = new Set("a o os as e de do da dos das em no na nos nas um uma ao aos que eh se por pra com para pelo pela".split(" "));
export const content = (t) => (fold(t).match(/\p{L}+/gu) || []).filter((w) => !small.has(w)).map((w) => (w.length > 3 ? w.replace(/s$/, "") : w));
const denials = (t) => (fold(t).match(/\b(?:nao|nem|nunca|sem|jamais|nenhum[a]?)\b/g) || []).length;
const figures = (t) => (String(t).match(/\d+(?:[.,]\d+)?/g) || []).sort().join(" ");
export function sameWords(said, wanted, heard = "") {
  if (!said || !wanted || /\?/.test(said) || /[\\=]/.test(wanted)) return false;
  const before = new Set(content(heard)),
    line = content(wanted),
    mine = content(said);
  let at = 0;
  for (const w of mine) if (w === line[at]) at++;
  // "Aumenta ou diminui" is not an answer, and much more than the line is another one.
  if (mine.length > line.length + 3 || (mine.includes("ou") && !line.includes("ou"))) return false;
  return line.filter((w) => !before.has(w)).length > 1 && at === line.length && denials(said) === denials(wanted) && figures(said) === figures(wanted);
}
// "Em volumes iguais, menor massa significa menor densidade", written twice with
// one word changed, needs nobody to compare it.
const numbers = (t) => (String(t).match(/\d+(?:[.,]\d+)?/g) || []).sort().join(" ");
export function sameLine(a, b) {
  const [x, y] = [a, b].map((t) => new Set(content(t))),
    [few, many] = x.size <= y.size ? [x, y] : [y, x];
  return few.size > 3 && numbers(a) === numbers(b) && [...few].filter((w) => many.has(w)).length >= many.size * 0.85;
}
