import { arithmetic, unitConversion } from "./arithmetic.js";
import { renders, schoolFormula } from "./school-notation.js";
import { typeset } from "./notation.js";
import { aloud, pronounceable, spoken } from "./aloud.js";
import { honestSign } from "./convert.js";
import { quantity } from "./answers.js";

// Words are only folded in tightly delimited answer comparisons. Never erase
// signs, change an equation's operators or turn prose into executable syntax.
const names = Object.fromEntries(
  "zero um dois três quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove"
    .split(" ")
    .map((x, i) => [x, i]),
);
Object.assign(names, {
  uma: 1,
  duas: 2,
  tres: 3,
  catorze: 14,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  sessenta: 60,
  setenta: 70,
  oitenta: 80,
  noventa: 90,
  cem: 100,
  cento: 100,
  duzentos: 200,
  trezentos: 300,
  quatrocentos: 400,
  quinhentos: 500,
  seiscentos: 600,
  setecentos: 700,
  oitocentos: 800,
  novecentos: 900,
});
const scales = { mil: 1e3, milhao: 1e6, milhoes: 1e6, bilhao: 1e9, bilhoes: 1e9 };
const plainWord = (w) => w.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
const single = (w) => {
  if (w === undefined) return null;
  if (Object.hasOwn(names, w)) return names[w];
  const p = plainWord(w).replace(/entas$/, "entos");
  return Object.hasOwn(names, p) ? names[p] : null;
};
// Reads the longest numeral that starts at tokens[i]: "cinco mil e quinhentos",
// "duas mil duzentas e vinte", "5 mil". Two numbers that only stand side by
// side ("três e cinco") stay two numbers.
export function numeral(tokens, i = 0) {
  let total = 0,
    top = Infinity,
    at = i,
    found = false;
  const start = tokens[i];
  // Hundreds, tens and units, each smaller than what came before.
  const block = (j) => {
    if (/^\d{1,3}$/.test(tokens[j] || "")) return { value: +tokens[j], end: j + 1, digits: true };
    let value = 0,
      room = 1000,
      end = j;
    // Inside a numeral the parts are always joined by "e", and "cem" is whole:
    // "vinte três vezes" and "cem duas" are two numbers side by side.
    for (;;) {
      const joined = value && tokens[end] === "e",
        n = single(tokens[end + (joined ? 1 : 0)]);
      if (n === null || n >= room || (value && (!n || !joined))) break;
      if (!value && tokens[end] === "cem") return { value: 100, end: end + 1 };
      if (value && tokens[end + 1] === "cento") break;
      value += n;
      end += joined ? 2 : 1;
      room = n >= 100 && n % 100 === 0 ? 100 : n >= 20 && n % 10 === 0 ? 10 : 0;
      if (!room) break;
    }
    return end > j ? { value, end } : null;
  };
  for (;;) {
    const joined = found && tokens[at] === "e";
    const j = at + (joined ? 1 : 0);
    const part = block(j);
    const k = part ? part.end : j;
    const scale = Object.hasOwn(scales, plainWord(tokens[k] || "")) ? scales[plainWord(tokens[k])] : 1;
    // Digits alone are already a number. Only "mil" and the like join them.
    if (!part && (scale === 1 || (found && scale > 1))) break;
    if (part?.digits && scale === 1 && !(found && top > 1)) break;
    const value = (part ? part.value : 1) * scale;
    if (scale >= top || (found && value >= top)) break;
    total += value;
    top = scale;
    at = k + (scale > 1 ? 1 : 0);
    found = true;
    if (scale === 1) break;
  }
  return found && start !== undefined ? { value: total, end: at } : null;
}
export function verbalNumber(phrase) {
  const words = phrase.toLowerCase().trim().split(/\s+/);
  const n = numeral(words);
  return n && n.end === words.length && !/^\d/.test(words[0]) ? n.value : null;
}
const part =
  /^(?:mei[oa]|metade|dobro|triplo|(?:terc|quart|quint|sext|setim|oitav|non|decim|centesim|milesim)os?|avos)$/;
// The one value an answer states, in digits or in words: "acho que é um vírgula
// setenta e três segundos", "R$ 180,00", "t = √3 ≈ 1,73 s". Two different
// values, or none, are not for a comparison of numbers to decide.
export function statedValue(raw) {
  if (typeof raw !== "string" || raw.length > 240) return null;
  // "x = 2 e x = 3" states two answers.
  if (raw.split(/;|,(?!\d)|\s(?:e|ou)\s/).filter((s) => /[=≈]/.test(s)).length > 1) return null;
  const last = raw
    .replace(/\{,\}/g, ",")
    .replace(/\\approx/g, "≈")
    .replace(/\\(?:text|mathrm)\{([^{}]*)\}/g, " $1 ")
    .replace(/\\[,;! ]/g, " ")
    .split(/[=≈]/)
    .at(-1)
    // The digits of a unit or of a substance are not the value.
    .replace(/(?<=[\p{L}])[²³]|(?<=\p{L})_?\{?\d+\}?|\^\s*\{?\d+\}?/gu, " ")
    .toLowerCase()
    .replace(/\bpor cento\b/g, "%");
  if (/[\/÷×*+^√]\s*\d|\\[a-z]/.test(last)) return null;
  const tokens =
    last.match(/[-−]?\d+(?:\.\d{3}(?!\d))*(?:[.,]\d+)?|\p{L}+|[\/%]/gu) || [];
  // "um quarto", "cinco e meio", "o dobro de dois"
  if (tokens.some((t) => part.test(plainWord(t)))) return null;
  const found = [];
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (/\d/.test(t)) {
      const n = t.replace("−", "-").replace(/\.(?=\d{3}(?!\d))/g, "").replace(",", ".");
      found.push({ value: Number(n), places: n.split(".")[1]?.length || 0, unit: tokens.slice(i + 1).join(" ") });
      continue;
    }
    const n = numeral(tokens, i);
    // "um" and "uma" alone are usually articles.
    if (!n || (/^uma?$/.test(t) && n.end === i + 1 && !/^v[ií]rgula$/.test(tokens[n.end] || "") && tokens.length > 2)) continue;
    let end = n.end,
      digits = "";
    if (/^v[ií]rgula$/.test(tokens[end] || "")) {
      end++;
      while (tokens[end] === "zero") (digits += "0"), end++;
      const part = numeral(tokens, end);
      if (part) (digits += part.value), (end = part.end);
    }
    const negative = /^(?:menos|negativo)$/.test(tokens[i - 1] || "");
    found.push({
      value: Number((negative ? "-" : "") + n.value + (digits ? "." + digits : "")),
      places: digits.length,
      unit: tokens.slice(end).join(" "),
    });
    i = end - 1;
  }
  const values = [...new Set(found.map((f) => f.value))];
  return values.length === 1 && Number.isFinite(values[0])
    ? found.reduce((a, b) => (b.places > a.places ? b : a))
    : null;
}
// Every number a text mentions, in digits or in words.
export function amounts(text, spelled = true) {
  const s = String(text || "")
    .replace(/\{,\}/g, ",")
    // The digits of CO2, x_1 and m² are part of a name or of a unit.
    .replace(/(?<=\p{L})_?\{?\d+\}?|\^\{?-?\d+\}?|[²³]/gu, " ")
    .toLowerCase();
  const found = new Set(
    (s.match(/\d+(?:\.\d{3}(?!\d))*(?:[.,]\d+)?/g) || []).map((n) =>
      Number(n.replace(/\.(?=\d{3}(?!\d))/g, "").replace(",", ".")),
    ),
  );
  // "os dois lados" and "duas grandezas" are language, not data. Whoever needs
  // to be sure asks for the digits only.
  const words = spelled ? s.match(/\p{L}+|\d+/gu) || [] : [];
  for (let i = 0; i < words.length; i++) {
    const n = numeral(words, i);
    // "uma bola" does not mention the number one.
    if (!n || (/^uma?$/.test(words[i]) && n.end === i + 1)) continue;
    found.add(n.value);
    i = n.end - 1;
  }
  return found;
}
export function normalizedAnswer(raw) {
  if (typeof raw !== "string" || raw.length > 160) return "";
  const s = raw
    .trim()
    .toLowerCase()
    .replace(/[.?!]+$/, "")
    .replace(/\s+/g, " ")
    .replace(/−/g, "-")
    .replace(/(\d),(?=\d)/g, "$1.");
  return String(verbalNumber(s) ?? s);
}
function finalMismatch(row, expressions) {
  const text = row.speech?.toLowerCase().replace(/[.!]\s*$/, "");
  if (!text || !["result", "verify"].includes(row.role)) return false;
  // Compare just an unambiguous single stated result. Broader statements
  // (rounding, multiple results, fractions, approximations) go to the judge.
  const result = text.match(
    /(?:^| )(?:o total (?:é|foi)(?: de)?|(?:o )?resultado (?:é|foi)|obtemos|chegamos a|são|restam|ao todo,?)\s+(-?\d+(?:[.,]\d+)?|[\p{L}]+(?: e [\p{L}]+){0,2})(?: [\p{L}]+)?$/u,
  );
  if (
    !result ||
    /(?:aproximad|vírgula|\b(?:mil|milh\p{L}+|meios?|terços?|quartos?|quintos?|sextos?|sétimos?|oitavos?|nonos?|décimos?|avos?)\b)/u.test(
      text,
    )
  )
    return false;
  const spoken = Number(normalizedAnswer(result[1]));
  if (!Number.isFinite(spoken)) return false;
  const conclusions = expressions
    .map(
      (x) =>
        x
          .replace(/\{,\}/g, ",")
          .match(/=\s*(-?\d+(?:[.,]\d+)?)\s*(?:[\p{L}]+)?\.?$/u)?.[1],
    )
    .filter(Boolean);
  return (
    conclusions.length === 1 &&
    Number(normalizedAnswer(conclusions[0])) !== spoken
  );
}
function stripText(s) {
  // Only remove an annotation prefix and a noun after a numeric result.
  return s
    .replace(/\\(?:text|mathrm)\{([^{}]+)\}/g, " $1 ")
    .trim()
    .replace(/^[^:=\d]{1,55}:\s*/u, "")
    .replace(/(?<=\d)\s+(?:[\p{L}]{3,})(?: de [\p{L}]+)?[.!]?$/u, (w) =>
      /^\s+(?:min|kWh|km|mL)\b/.test(w) ? w : "",
    )
    .replace(/[.!]+$/, "")
    .trim();
}
function statements(s) {
  if (!s || s.length > 480) return [];
  return s
    .split(/;|\n|[.]\s+|[|]/)
    .map(stripText)
    .filter((v) => v);
}
function substitute(setup, solutions) {
  const checks = [];
  for (const formula of setup) {
    const eq = formula
      .trim()
      .replace(/\\(?:cdot|times)/g, "*")
      .replace(/([0-9])([a-z])\b/g, "$1*$2");
    // Bare linear and polynomial equalities. Restrict implicit variables to
    // avoid turning a word, a unit or a TeX command into a solution.
    if (!/^[\d\s()^,.+\-*/a-z]+=[\d\s()^,.+\-*/a-z]+$/.test(eq)) continue;
    // "v = 5" states a value. The same letter may take another one later.
    if (/^[a-z]\s*=\s*[-+]?\d+(?:[.,]\d+)?$/.test(eq)) continue;
    const letters = [...new Set(eq.match(/[a-z]/g))];
    if (!letters.length || !letters.every((k) => solutions.has(k))) continue;
    const v = arithmetic(
      eq.replace(/[a-z]/g, (k) => "(" + solutions.get(k) + ")"),
    );
    if (v) checks.push({ ...v, substitution: true });
  }
  return checks;
}
function prepareConversion(row) {
  if (!["math", "text"].includes(row.kind)) return;
  // Only change typography with a clear cue that this is a conversion.
  // Scaling an actual physical quantity must keep its literal meaning.
  if (
    !row.ink?.includes("\\xrightarrow") &&
    !/(?:\bconvert|\bconvers(?:[ãa]o|[õo]es)\b|\bequival|mud\w* (?:a |de |as )?unidade|troca\w* (?:a |de |as )?unidade)/iu.test(
      row.speech || "",
    )
  )
    return;
  const result = unitConversion(row.ink);
  if (result?.ink) {
    row.ink = result.ink;
    row.kind = "math";
  }
  return result?.check;
}
// "Depois de 1 s: 25 - 5 = 19 m/s". The words around a calculation are not a
// reason to let it go by. Only plain numbers: what has letters is for others.
const sum = /(?<![\p{L}\d.,²³%])(?<![)/×÷·*+=−-]\s*)(\(?[-−]?\d[\d.,\s()+−*×÷·/%-]*[+−*×÷·/-]\s*[\d(][\d.,\s()]*)=\s*([-−]?\d[\d.,]*(?:\s*\/\s*\d+)?)(?![\d%\p{L}²³]|\s*[+−*×÷·/^-]\s*\d)/u;
export function embedded(text) {
  text = String(text).replace(/\\(?:times|cdot)(?![a-z])/g, "×").replace(/\\div(?![a-z])/g, "÷");
  // With any other command, the piece in plain numbers may be half of it.
  if (/\\/.test(text) || !/\p{L}{2,}/u.test(text)) return null;
  const m = text.match(sum);
  if (!m) return null;
  const clean = (s) => s.trim().replace(/[.,]$/, "");
  return arithmetic(clean(m[1]) + " = " + clean(m[2]));
}
export function inspectSteps(plan) {
  const checks = [],
    setup = [],
    solutions = new Map();
  if (!plan) return [];
  for (const [i, step] of [plan, ...(plan.sequence || [])].entries()) {
    const local = [];
    for (const row of step.rows) {
      const conversion = prepareConversion(row);
      if (conversion) local.push(conversion);
      const displayed = [
        row.ink,
        ...(row.labels || []),
        ...(row.actions || []).map((a) => a.text),
        ...(row.kind === "table" ? [row.variant] : []),
      ];
      const expressions = displayed.flatMap(statements);
      for (const expr of [...expressions, ...statements(row.speech)]) {
        const value = arithmetic(expr);
        if (value) local.push(value);
      }
      for (const expr of expressions) {
        // The words around may change what it means: "o dobro de 3 + 1 = 7". It is
        // a warning for the reviewer, never a verdict.
        const value = !arithmetic(expr) && embedded(expr);
        if (value && !value.ok) local.push({ ok: true, conferir: String(expr).slice(0, 90) });
      }
      if (row.role === "setup") setup.push(...expressions);
      if (row.role === "result") {
        for (const expr of expressions) {
          const assign = expr.match(
            /^([a-z])\s*=\s*([-+]?\d+(?:[.,]\d+)?(?:\/\d+)?)$/,
          );
          if (assign) solutions.set(assign[1], assign[2]);
        }
        local.push(...substitute(setup, solutions));
        if (finalMismatch(row, expressions))
          local.push({ ok: false, spoken: true });
      }
    }
    const value = arithmetic(step.say);
    if (value) local.push(value);
    if (local.length) step.evidence = "calculo";
    checks.push(...local.map((x) => ({ ...x, step: i + 1 })));
  }
  return checks;
}

// Format fallback notes with the same arithmetic that was reviewed. Only
// numbers and a small vocabulary of mathematical symbols may become TeX.
// "10.125" is a decimal when only that reading closes its own equation.
const decimalPoint = (s) =>
  /\d\.\d{3}\b/.test(s) &&
  arithmetic(s, true)?.ok === true &&
  arithmetic(s.replace(/(\d)\.(?=\d{3}\b)/g, "$1"), true)?.ok !== true;
export function typography(s, decimal = decimalPoint(s)) {
  return s
    .replace(/\s*\*\s*/g, " × ")
    // "50.000" is fifty thousand. Only a whole part of zero is a decimal.
    .replace(/(\d+)\.(?=\d+\b)/g, (m, x, offset, raw) =>
      !decimal &&
      /^\d{3}\b/.test(raw.slice(offset + m.length)) &&
      x !== "0"
        ? m
        : x + ",",
    )
    .replace(/!=/g, "≠")
    .replace(/<=(?!>)/g, "≤")
    .replace(/>=/g, "≥")
    .trim();
}
export function typed(text) {
  const cleaned = typography(text);
  // "v_f = v_i + at" has no number and is not a sentence: one symbol on the left,
  // an operation between symbols on the right. "I = eu" and "go = ir" are words.
  const names = cleaned.replace(/_\{?\w{1,3}\}?|[₀-₉]/g, "");
  // "dia-a-dia = uso" and "s/n = sem": a word on one side, and on the other
  // letters glued by a hyphen or a bar.
  const spelled = names.split("=").some((x) => /^\s*(?=[a-z]*[aeiou])[a-z]{3,}\s*[.]?\s*$/i.test(x)) && /[a-zA-Z][-−/][a-zA-Z]/.test(names);
  if (!spelled && /^[a-zA-ZΑ-ω()\s×·÷/^*²³+−-]{1,40}=[a-zA-ZΑ-ω()\s×·÷/^*²³+−-]{1,60}\.?\s*$/u.test(names) && /[-−+×·÷/^*²³]/.test(names) && !/[a-zA-Z]{4,}/.test(names) && names.split("=").some((x) => /^\s*[a-zA-ZΑ-ω]\s*(?:\(\s*[a-z]\s*\))?\s*[.]?\s*$/u.test(x) || /[a-z]\s*[-−×·÷/^*]/.test(x)))
    return { kind: "math", ink: typeset(cleaned.replace(/[.]\s*$/, "").replace(/_(?:\{([a-zA-Z]{2,3})\}|([a-zA-Z]{2,3})(?![a-zA-Z]))/g, (_, a, b) => "_{\\text{" + (a || b) + "}}")).replace(/×/g, "\\times ").replace(/÷/g, "\\div ").replace(/−/g, "-") };
  const hasQuantity = /\d/.test(cleaned);
  if (/\d+h\d+/.test(cleaned)) return { kind: "text", ink: cleaned };
  // Keep full prose (including several quantities) in the text renderer.
  // The bar of "m/s" and the sign of "20%" belong to a quantity, not to a sum.
  const sums = cleaned.replace(/(?<![\p{L}])(?:km|cm|mm|m|kg|mg|g|mL|L|mol|J|N|W|R\$)\/(?:cm|km|m|h|s|min|kg|mL|L|mol)(?:[²³]|\^\d)?(?![\p{L}])/gu, " ").replace(/(\d)\s?%/g, "$1");
  if (
    !/[=+≈×÷^%/]/u.test(sums) &&
    (cleaned.match(/[\p{L}]{3,}/gu) || []).length >= 3
  )
    return { kind: "text", ink: cleaned };
  const eligible =
    hasQuantity &&
    !/[\\{}<>]|https?:/i.test(cleaned) &&
    (/[=+≈×÷^%/]/u.test(cleaned) ||
      /\d\s*(?:[kcm]?W(?:h)?|[kcm]?m|[mk]?g|m?L|s|h|min)\b/u.test(cleaned));
  if (!eligible) return { kind: "text", ink: cleaned };
  const normalized = cleaned.replace(/[.]\s*$/, "");
  // The same writing rules as the board: units and words upright, letters
  // that multiply each other in italics.
  const ink = typeset(normalized)
    .replace(/×/g, "\\times ")
    .replace(/÷/g, "\\div ")
    .replace(/≈/g, "\\approx ")
    .replace(/≠/g, "\\ne ")
    .replace(/−/g, "-");
  if (ink.length > 200 || /[#~&_*]/.test(ink))
    return { kind: "text", ink: cleaned };
  return { kind: "math", ink };
}
// "18 km/h = 18 ÷ 3,6 = 5 m/s" is right as a whole, but its first half alone
// is not. Only split a chain into statements that are true by themselves.
export const standsAlone = (whole, pairs) =>
  !pairs.some((p) => arithmetic(p)?.ok === false) ||
  arithmetic(whole)?.ok === false;
// "h = 20 m; g = 9,8 m/s²" lists what is given. It is one note, not one per datum.
const given = (line) =>
  line.length <= 72 &&
  line
    .split(/(?<!\\);|(?<!\\),(?!\d)/)
    .every((s) => /^\s*[\p{L}][\p{L}\d_{}₀-₉ ]*\s*=\s*[-−]?(?:R\\?\$\s*)?\d[^=<>]*$/u.test(s));
export function fallbackRows(steps, kind, split = true) {
  const rows = [];
  for (const [i, step] of steps.entries()) {
    const { line, speech } = step;
    if (
      !line.trim() ||
      !speech.trim() ||
      /[<>]/.test(speech) ||
      /<\/?[a-z]+[^>]*>|https?:/i.test(line + speech)
    )
      throw Error("unsafe");
    const last = i === steps.length - 1;
    const role =
      step.role ||
      (kind === "solve"
        ? last && steps.length < 4
          ? "result"
          : ["setup", "method", "result", "verify"][i]
        : i === 0
          ? "concept"
          : i === 1
            ? "example"
            : "variation");
    // Recognize indexed notation before splitting a chain. An index
    // such as i=1 is part of a summation, not a separate equation.
    const formula = schoolFormula(line);
    const chunks =
      formula || !split || given(line) || /=[^=]*?(?:\s|\{\s*)(?:ou|e)(?:\s|\s*\})[^=]*=/.test(line)
      ? [line]
      : line
          .split(/\s*(?:;|,(?=\s*[a-zA-Z]+\s*=))\s*(?=[^;]*=)/)
          .flatMap((s) => {
            const a = s.split(/\s*(?<![<>!])=\s*/);
            if (a.length < 3) return [s];
            const pairs = a.slice(1).map((v, j) => a[j] + " = " + v);
            return standsAlone(s, pairs) ? pairs : [s];
          });
    for (const [j, text] of chunks.entries()) {
      const final = j === chunks.length - 1;
      const tex = !formula && text.includes("\\") && !schoolFormula(text) ? typeset(text) : null;
      const math = formula || schoolFormula(text) || (tex && renders(tex) && tex);
      if (!math && text.includes("\\")) throw Error("row");
      const item = math ? { kind: "math", ink: math } : typed(text);
      rows.push({
        ...item,
        speech: final
          ? typography(speech, decimalPoint(line)).replace(/\?(?=[”»"])/gu, "")
          : aloud(item.ink) || "Observe com calma esta passagem no quadro.",
        role:
          (!final && role === "result") || (j > 0 && role === "setup")
            ? "method"
            : role,
        highlight: role === "result" && final,
      });
    }
  }
  return rows;
}

// Final notation is what is checked and then delivered. Restrict changes to
// plain arithmetic, leaving prose, diagram coordinates and CSS untouched.
// The board is read while someone talks. A line that says the whole speech is
// not read at all. Keep the first complete statement: the voice says the rest.
export function boardLine(ink) {
  if (ink.length <= 92 || /[\\$]/.test(ink)) return ink;
  const cuts = [...ink.matchAll(/[.;](?=\s)|:(?=\s)/g)].map((m) => m.index).filter((i) => i >= 22 && i <= 92);
  if (!cuts.length) return ink;
  return ink.slice(0, cuts.findLast((i) => i <= 70) ?? cuts[0]).trim();
}
export function presentFormulas(plan) {
  if (!plan) return;
  for (const step of [plan, ...(plan.sequence || [])]) {
    for (const row of step.rows) {
      if (row.speech) row.speech = pronounceable(row);
      if (prepareConversion(row)) continue;
      if (row.kind === "drawing") {
        for (const a of row.actions || []) {
          if (a.op !== "math") continue;
          const formula = schoolFormula(a.text);
          if (formula && formula.length <= 130) a.text = formula;
        }
      }
      if (!["text", "math"].includes(row.kind)) continue;
      if (row.kind === "math") row.ink = honestSign(row.ink);
      const formula = schoolFormula(row.ink);
      if (formula) {
        row.kind = "math";
        row.ink = formula;
      }
      if (row.kind !== "math") continue;
      let s = row.ink;
      if (/^[\d,. \t()+*/^=−%-]+$/u.test(s)) {
        s = typography(s)
          .replace(/×/g, "\\times ")
          .replace(/(\d),(?=\d)/g, "$1{,}")
          .replace(/%/g, "\\%");
      }
      if (
        s.split("=").length === 2 &&
        !/≈|\\approx/.test(s) &&
        arithmetic(s)?.rounded
      )
        s = s.replace("=", "\\approx ");
      if (s.length <= 220) row.ink = s;
    }
  }
}

// Only complete an unambiguous, already written quantity. Never overwrite
// a different number: it must remain visible to the consistency check.
// The sentence already states a value: "o tempo é 5", "chega a menos 4 graus",
// "percorre 60". Right or wrong, nothing is added to it: a wrong one is for the
// reviewer to see.
const states = /(?:^|\s)(?:é|são|vale|valem|dá|dão|igual a|ficam?(?: em| com)?|chegam?(?: a)?|para em|param em|sobram?|restam?|temos|obtemos|encontramos|resultam? em|percorrem?|andam?|tem|têm|leva|custa|mede|pesa|cabem|resultado de)\s+(?:\p{L}+\s+){0,2}?(?:R\$\s*)?[-−]?\d/iu;
export function voiceResult(row, before) {
  if (
    row.kind !== "math" ||
    row.role !== "result" ||
    !row.speech ||
    /\?/.test(row.speech)
  )
    return;
  // The answer is said out loud, even if the sentence has other numbers.
  const stated = statedValue(row.ink);
  const operands = [...row.ink.split(/=|≈|\\approx/).slice(0, -1), before?.kind === "math" ? before.ink : ""].join(" ; ");
  // "Dividimos menos 25 por menos 5" has a 5 in it, and does not say that the
  // answer is 5.
  if (stated) {
    const told = amounts(row.speech), value = Math.abs(stated.value);
    if (states.test(row.speech) || (told.has(value) && !amounts(operands).has(value))) return;
  }
  const last = row.ink.split(/=|≈|\\approx/).at(-1);
  const plain = /^[-−\s]*\d{1,7}(?:(?:\{,\}|,)\d+)?(?:\\[,; ]|\s)*(?:\\(?:text|mathrm)\{)?\s*(?:m\/s|km\/h|m|cm|km|s|h|kg|\\?%)?\}?\s*$/;
  if (
    !stated ||
    !plain.test(last) ||
    /\d/.test(row.speech) ||
    row.speech.match(/\p{L}+/gu)?.some((w) => verbalNumber(w) !== null)
  ) {
    // Only next to the numbers of its own calculation. Any other number may be
    // a different answer, and that is for the reviewer to see.
    const sides = row.ink.split(/=|≈|\\approx/),
      right = stated && sides.at(-1),
      used = amounts(operands);
    if (![...amounts(row.speech)].every((n) => used.has(n))) return;
    // "y = 2x" is a form, not a value.
    if (!right || quantity(right)?.extra.length !== 0) return;
    const said = spoken(right.trim());
    if (said && said.length < 40 && row.speech.length + said.length < 270)
      row.speech = row.speech.trim().replace(/[.!]+$/u, "") + ". O resultado é " + said + ".";
    return;
  }
  const units = {
    "m/s": ["metro por segundo", "metros por segundo"],
    "km/h": ["quilômetro por hora", "quilômetros por hora"],
    m: ["metro", "metros"],
    cm: ["centímetro", "centímetros"],
    km: ["quilômetro", "quilômetros"],
    s: ["segundo", "segundos"],
    h: ["hora", "horas"],
    kg: ["quilograma", "quilogramas"],
    "%": ["por cento", "por cento"],
  };
  const right = row.ink.split("=");
  if (right.length !== 2) return;
  const v = right[1]
    .replace(/\\(?:text|mathrm)\{([^{}]+)\}/g, "$1")
    .replace(/\\[,; ]/g, " ")
    .replace(/\\%/g, "%")
    .replace(/\{,\}/g, ",")
    .trim()
    .match(/^([-−]?\d{1,7}(?:,\d+)?)\s*([a-z%/]+)?$/);
  if (!v || (v[2] && !Object.hasOwn(units, v[2]))) return;
  const n = v[1].replace(/^[-−]/, "menos ");
  const unit = v[2]
    ? " " +
      units[v[2]][
        Math.abs(Number(v[1].replace("−", "-").replace(",", "."))) === 1 ? 0 : 1
      ]
    : "";
  const text =
    row.speech.trim().replace(/[.!]+$/u, "") +
    ". O resultado é " +
    n +
    unit +
    ".";
  if (text.length <= 260) row.speech = text;
}
