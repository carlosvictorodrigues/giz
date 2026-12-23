// What a sentence measures: each number with its unit, whatever way it is
// written. "Duzentos gramas", "200 g" and "R$ 200,00" are read as quantities,
// because the learner speaks and the statement of a photo is written.
import { numeral } from "./claims.js";

const fold = (s) => s.normalize("NFD").replace(/\p{M}/gu, "");
// Longer names first: "metros por segundo ao quadrado" before "metros".
const names = [
  ["m/s²", "metros? por segundos? (?:ao quadrado|por segundo|a cada segundo)|m/s(?:\\^\\{?2\\}?|2)|m/s²"],
  ["km/h", "quilometros? por hora|km/h"],
  ["m/s", "metros? por segundo|m/s"],
  ["g/cm³", "gramas? por centimetro cubico|g/cm(?:\\^\\{?3\\}?|3|³)"],
  ["g/l", "gramas? por litro|g/l"],
  ["km²", "quilometros? quadrados?|km(?:\\^\\{?2\\}?|2|²)"],
  ["cm²", "centimetros? quadrados?|cm(?:\\^\\{?2\\}?|2|²)"],
  ["cm³", "centimetros? cubicos?|cm(?:\\^\\{?3\\}?|3|³)"],
  ["m²", "metros? quadrados?|m(?:\\^\\{?2\\}?|2|²)"],
  ["m³", "metros? cubicos?|m(?:\\^\\{?3\\}?|3|³)"],
  ["kwh", "quilowatts?[- ]hora|kwh"],
  ["kw", "quilowatts?|kw"],
  ["km", "quilometros?|km"], ["cm", "centimetros?|cm"], ["mm", "milimetros?|mm"], ["m", "metros?|m"],
  ["kg", "quilogramas?|quilos?|kg"], ["mg", "miligramas?|mg"], ["g", "gramas?|g"], ["t", "toneladas?"],
  ["ml", "mililitros?|ml"], ["l", "litros?|l"],
  ["min", "minutos?|min"], ["h", "horas?|h"], ["s", "segundos?|s"],
  ["mol", "mols?|mol"], ["pa", "pascals?|pa"], ["hz", "hertz|hz"],
  ["w", "watts?|w"], ["v", "volts?|v"], ["a", "amperes?"], ["n", "newtons?|n"], ["j", "joules?|j"], ["cal", "calorias?|cal"],
  ["°c", "graus? celsius|graus? centigrados?|°\\s?c|ºc"], ["°", "graus?|°|º"],
  ["%", "por cento|%"], ["r$", "reais|real"],
  ["ano", "anos?"], ["mes", "mes(?:es)?"], ["dia", "dias?"], ["semana", "semanas?"],
].map(([unit, form]) => [unit, new RegExp("^(?:" + form + ")(?![\\p{L}\\d/²³^])", "u")]);
const unitAt = (s) => {
  for (const [unit, form] of names) {
    const m = s.match(form);
    if (m) return { unit, end: m[0].length };
  }
  return null;
};
export const known = new Set(names.map(([u]) => u));

// [{ value, unit, digits }]. A unit that is not a measure is the thing counted
// ("12 lápis"), by the beginning of its name.
export function quantities(text) {
  let s = " " + fold(String(text || "").replace(/\{,\}/g, ",").replace(/\\(?:text|mathrm)\{([^{}]*)\}(\^)?/g, (_, a, up) => " " + a + (up || " ")).replace(/\\[,;! ]/g, " ").replace(/\\%/g, "%").replace(/[−–]/g, "-").toLowerCase()) + " ";
  const out = [];
  let i = 0;
  const after = (at) => {
    const gap = s.slice(at).match(/^\s*/)[0].length;
    const u = unitAt(s.slice(at + gap));
    if (u) return { unit: u.unit, end: at + gap + u.end };
    const noun = s.slice(at).match(/^\s+(\p{L}{3,})/u);
    return { unit: noun && !/^(?:por|para|com|que|dos|das|dele|dela|cada|vezes|mais|menos)$/.test(noun[1]) ? "~" + noun[1].slice(0, 4) : "", end: at };
  };
  const push = (value, at, digits) => {
    // "14h30"
    const clock = s.slice(at).match(/^h(\d{2})(?!\d)/);
    if (clock) {
      out.push({ value, unit: "h", digits }, { value: Number(clock[1]), unit: "min", digits: true });
      return at + 3;
    }
    let { unit, end } = after(at);
    // "duas horas e meia"
    const half = s.slice(end).match(/^\s+e mei[oa]\b/);
    if (half && Number.isInteger(value)) {
      value += 0.5;
      end += half[0].length;
      if (!unit) unit = after(end).unit;
    }
    out.push({ value, unit, digits });
    return end;
  };
  while (i < s.length) {
    const rest = s.slice(i);
    // Digits that belong to a name or to a power are not data.
    const skip = rest.match(/^(?:\p{L}+_?\{?\d+\}?|\^\{?-?\d+\}?)/u);
    if (skip && !/^\d/.test(rest) && !/^\p{L}+$/u.test(skip[0])) {
      i += skip[0].length;
      continue;
    }
    const digits = rest.match(/^\d+(?:\.\d{3}(?!\d))*(?: \d{3}(?!\d))*(?:,\d+|\.\d+)?/);
    if (digits) {
      const value = Number(digits[0].replace(/ (?=\d{3})/g, "").replace(/\.(?=\d{3}(?!\d))/g, "").replace(",", "."));
      const money = /r\$\s*$/.test(s.slice(0, i));
      if (money) out.push({ value, unit: "r$", digits: true });
      i = money ? i + digits[0].length : push(value, i + digits[0].length, true);
      continue;
    }
    const word = rest.match(/^\p{L}+/u);
    if (word) {
      if (/^mei[oa]$/.test(word[0])) {
        const u = after(i + word[0].length);
        if (known.has(u.unit)) {
          out.push({ value: 0.5, unit: u.unit, digits: false });
          i = u.end;
          continue;
        }
      }
      const tokens = rest.match(/\p{L}+|\d+/gu).slice(0, 12),
        n = numeral(tokens);
      if (n && !(/^uma?$/.test(word[0]) && n.end === 1 && !known.has(after(i + word[0].length).unit))) {
        let end = i;
        for (let k = 0; k < n.end; k++) end = s.indexOf(tokens[k], end) + tokens[k].length;
        let value = n.value;
        const decimals = s.slice(end).match(/^ virgula ((?:zero )*)(\p{L}+(?: e \p{L}+)?)/u),
          tail = decimals && numeral(decimals[2].split(" "));
        if (tail) {
          value = Number(value + "." + "0".repeat(decimals[1].split("zero").length - 1) + tail.value);
          end += (" virgula " + decimals[1] + decimals[2].split(" ").slice(0, tail.end).join(" ")).length;
        }
        i = push(value, end, false);
        continue;
      }
      i += word[0].length;
      continue;
    }
    i++;
  }
  return out;
}
const close = (a, b) => Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
// Every number of the first text is a number of the second, of the same thing.
export function drawnFrom(text, source) {
  const given = quantities(source);
  return quantities(text).every((x) => {
    // "Duas palavras parecidas" is language, not data.
    if (!x.digits && !known.has(x.unit)) return true;
    const same = given.filter((g) => close(g.value, x.value));
    if (!same.length) return Number.isInteger(x.value) && x.value <= 1;
    const measured = same.filter((g) => g.unit);
    return !x.unit || !measured.length || measured.some((g) => g.unit === x.unit || (known.has(g.unit) !== known.has(x.unit) && same.length === 1));
  });
}

// The same expression typed, dictated to a keyboard or in LaTeX.
const functions = /^(?:sen|sin|cos|tan|tg|log|ln|raiz|sqrt)$/;
const powers = { "⁰": 0, "¹": 1, "²": 2, "³": 3, "⁴": 4, "⁵": 5, "⁶": 6, "⁷": 7, "⁸": 8, "⁹": 9, "⁻": "-" };
export function expressions(text) {
  let s = String(text || "")
    .replace(/\{,\}/g, ",")
    .replace(/\\(?:left|right|quad|qquad|displaystyle)/g, " ")
    .replace(/\\[,;! ]/g, " ")
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁻]+/g, (x) => "^" + [...x].map((c) => powers[c]).join(""))
    .replace(/[−–]/g, "-");
  for (let k = 0; k < 3; k++) s = s.replace(/\\[dt]?frac\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, (_, a, b) => [a, b].map((x) => (/[+-]/.test(x.trim().slice(1)) ? "(" + x + ")" : x)).join("/"));
  s = s
    .replace(/\\sqrt\s*\{([^{}]*)\}/g, "√($1)")
    .replace(/\\(?:cdot|times)|[×·*]/g, " * ")
    .replace(/\\div|÷/g, "/")
    .replace(/(\d)\s+de\s+(?=\d)/g, "$1 * ")
    .replace(/(?<=[\d)a-z])\s+(?:x|\.)\s+(?=[\d(a-z])/g, " * ")
    .replace(/\^\{([^{}]*)\}/g, "^$1")
    .replace(/[{}$\\]/g, "");
  const tokens = s.match(/\d+(?:[.,]\d+)*|\p{L}+|[-+*/^=()<>√≤≥]|[^\s]/gu) || [];
  const isSign = (t) => /^[-+*/^=(<>√≤≥]$/.test(t || "");
  const out = [[]];
  tokens.forEach((t, i) => {
    const word = /^\p{L}+$/u.test(t);
    const letters = word && (functions.test(t) || t.length === 1 || /^[b-df-hj-np-tv-z]{2,3}$/i.test(t));
    const article = /^[aeoAEO]$/.test(t) && !isSign(tokens[i + 1]) && !(isSign(tokens[i - 1]) && tokens[i - 1] !== "(");
    if ((/^\d/.test(t) || isSign(t) || t === ")" || letters) && !article) out.at(-1).push(t);
    else if (out.at(-1).length) out.push([]);
  });
  return out.map((x) => x.join("").replace(/(?<=[\d)a-z])\*(?=[a-z(])/gi, "")).filter((x) => /[-+*/^=√]/.test(x) && /[\d\p{L}]/u.test(x));
}
export const sameExpression = (a, source) => {
  const [mine, ...more] = expressions(a);
  return !!mine && !more.length && expressions(source).includes(mine);
};
