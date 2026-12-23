import { outerEqualities, sentences, typeset } from "./notation.js";
import { maxNotes } from "./teacher.js";
import { aloud, spoken as voice } from "./aloud.js";
import { worked } from "./work-out.js";
import { amounts, standsAlone, statedValue } from "./claims.js";
// Split only complete top-level equalities. A comma inside a decimal,
// formula argument or a group never separates independent assignments.
// An empty side, a loose sign or an open bracket is broken notation. Anything
// else that cannot be split is only a matter of layout.
function broken(ink) {
  const count = (c) => ink.split(c).length - 1;
  if (count("{") !== count("}")) return true;
  // Half-open intervals such as [0, 3) are written like this on purpose.
  if (!/[[\]]/.test(ink) && count("(") !== count(")")) return true;
  const sides = ink
    .replace(/\\(?:[,;! ]|q?quad\b)/g, " ")
    .replace(/^\s*(?:⇒|⇔|→|\\(?:Rightarrow|implies)\b)/, "")
    .split(
      /[=≈⇒⇔→;]|\\(?:approx|Rightarrow|Leftrightarrow|implies)(?![a-zA-Z])/,
    )
    .map((x) => x.trim());
  if (!sides.at(-1) && /;\s*$/.test(ink)) sides.pop();
  return sides.some((x) => !x || /^[<>!]|[<>!]$/.test(x));
}
function relations(ink) {
  const pieces = [];
  const brackets = [];
  let terms = [];
  let start = 0;
  const finish = (end) => {
    // The bar of "\\ " belongs to the space, not to what comes before it.
    const term = ink.slice(start, end).replace(/(?:\\[,;! ]|\s)+$/, "").trim();
    if (
      !term ||
      /[<>!≠⇒⇔→≤≥]|\\(?:Rightarrow|Leftrightarrow|implies|begin|end)\b|\\\\/.test(
        term,
      )
    )
      throw Error("row");
    terms.push(term);
  };
  const commit = (end) => {
    finish(end);
    // Only the final value may also be given as an approximation.
    if (
      terms.length < 2 ||
      terms.slice(0, -1).some((x) => /≈|\\approx(?![a-zA-Z])/.test(x))
    )
      throw Error("row");
    for (let i = 1; i < terms.length; i++)
      pieces.push({
        left: terms[i - 1],
        right: terms[i],
        single: terms.length === 2,
      });
    terms = [];
  };
  for (let i = 0; i < ink.length; i++) {
    const c = ink[i];
    if (c === "\\" && /[,;! ]/.test(ink[i + 1])) {
      i++;
      continue;
    }
    if ("({[".includes(c)) {
      brackets.push(c);
      continue;
    }
    if (")}]".includes(c)) {
      if (brackets.pop() !== "({["[")}]".indexOf(c)]) throw Error("row");
      continue;
    }
    if (brackets.length) {
      if (c === "=") throw Error("row");
      continue;
    }
    if (c === "=") {
      finish(i);
      start = i + 1;
      continue;
    }
    const punct =
      c === ";" ||
      (c === "," && !(/\d/.test(ink[i - 1]) && /\d/.test(ink[i + 1])));
    const sep = ink
      .slice(i)
      .match(/^(?:[,;]\s*)?(?:\\q?quad\b\s*|(?:\\q?quad\s*|\\ |\s)*\\text\{\s*(?:e|ou)\s*\}(?:\\q?quad\b|\\ |\s)*|(?:\\ |\s)+(?:e|ou)(?:\\ |\s)+(?=[^=]*=))/);
    if (!punct && !sep) continue;
    commit(i);
    i += (sep?.[0].length || 1) - 1;
    start = i + 1;
  }
  if (brackets.length) throw Error("row");
  commit(ink.length);
  return pieces;
}

// When a setup has too many givens for the seven-step board, preserve
// two short, distinct assignments as a single ordered-pair equality.
function pair(parts) {
  for (let i = parts.length - 2; i >= 0; i--) {
    const a = parts[i],
      b = parts[i + 1];
    if (
      ![a, b].every(
        (p) =>
          p.single &&
          /^[A-Za-z](?:_(?:[0-9]|\{\d+\}))?$/.test(p.left) &&
          p.right.length <= 28 &&
          !/[=;()]/.test(p.right),
      )
    )
      continue;
    if (a.left === b.left) continue;
    parts.splice(i, 2, {
      left: "(" + a.left + "; " + b.left + ")",
      right: "(" + a.right + "; " + b.right + ")",
    });
    return true;
  }
  return false;
}
function say(s) {
  return s
    .replace(/\\(?:text|mathrm)\{([^{}]*)\}/g, (_, label) => {
      const units = { "m/s": "metros por segundo", m: "metros", s: "segundos" };
      const term = label.trim();
      return " " + (Object.hasOwn(units, term) ? units[term] : term) + " ";
    })
    .replace(/\\[,; ]/g, " ")
    .replace(/\{,\}/g, ",")
    .replace(/_\{?([a-zA-Z\d]+)\}?/g, " $1")
    .replace(/\\div|÷|\//g, " dividido por ")
    .replace(/\^\{?2\}?|²/g, " ao quadrado ")
    .replace(/\^\{?3\}?|³/g, " ao cubo ")
    .replace(/\\(?:cdot|times)|×|·/g, " vezes ")
    .replace(/\\pi(?![a-zA-Z])|π/g, " pi ")
    .replace(/\+/g, " mais ")
    .replace(/[-−]/g, " menos ")
    .replace(/\s+/g, " ")
    .trim();
}
function passage({ left, right }, role) {
  const frac = right.match(
    /^\\(?:d|t)?frac\{((?:[^{}]|\{[^{}]*\})+)\}\{((?:[^{}]|\{[^{}]*\})+)\}$/,
  );
  const spoken = frac
    ? "Dividimos " + say(frac[1]) + " por " + say(frac[2])
    : role === "setup" || /^[-−]?\d[^+*/=()\\×·÷−-]*(?:\\(?:text|mathrm)\{[^{}]*\})?$/.test(right.trim())
      ? "O valor de " + say(left) + " é " + say(right)
      : role === "verify"
        ? "Na conferência, obtemos " + say(right)
        : "Agora a conta é " + say(right);
  if (spoken.length <= 115 && !/[^\p{L}\d ,.-]/u.test(spoken))
    return spoken + ".";
  const value = voice(typeset(right)),
    name = voice(typeset(left));
  if (value && (name + value).length <= 220) {
    const said =
      name && name.length <= 24 ? name + " é " + value : "Isso dá " + value;
    return said[0].toUpperCase() + said.slice(1) + ".";
  }
  // The words of a formula too long to read aloud. Each one is said once.
  return /\d/.test(right)
    ? "Escrevemos a conta com os números."
    : "Esta é a relação que vamos usar.";
}
// "x = (5 ± 1)/2; x₁ = 3, x₂ = 2" is a calculation and its answers, two notes.
// Data given together stay together.
const datum = /^[^=]*[\p{L}](?:_\{?\w+\}?|[₀-₉]+)?\s*=\s*[-−]?(?:R?\\?\$\s*)?\d[\d.,{}]*\s*(?:\\[,; %]|[\p{L}°%/²³]|\\(?:text|mathrm)\{[^{}]*\}|\^\{?\d\}?|\s)*$/u;
const joint = /(?:\\q?quad|\\ |\s)*(?:\\text\{\s*(?:e|ou)\s*\}|(?<=\s|\\ )(?:e|ou)(?=\s|\\ ))(?:\\q?quad(?![a-zA-Z])|\\ |\s)*/;
const statements = (ink, by = /(?<!\\);|(?<!\\),(?![\d}])/) =>
  ink
    .split(by)
    .map((s) => s.replace(/^(?:\s|\\q?quad(?![a-zA-Z])|\\[,;! ])+/, "").trim())
    .filter(Boolean);
export function apart(row) {
  if (row.kind !== "math" || (row.ink.match(/=/g) || []).length < 2) return [row];
  const pieces = statements(row.ink);
  if (pieces.length < 2 || pieces.some((s) => !s.includes("=")) || pieces.every((s) => datum.test(s)))
    return [row];
  const groups = [];
  for (const piece of pieces) {
    const last = groups.at(-1);
    if (last && datum.test(piece) && datum.test(last.at(-1))) last.push(piece);
    else groups.push([piece]);
  }
  const inks = groups.map((g) => g.join(", "));
  const said = inks.slice(1).map((s) => aloud(typeset(s)));
  if (said.some((s) => !s)) return [row];
  return inks.map((ink, i) => ({
    ...row,
    ink,
    speech: i ? said[i - 1] : row.speech,
    highlight: i === inks.length - 1 && row.highlight,
  }));
}
export function expandEqualities(rows) {
  // Splitting a chain is only a clearer layout. A chain that cannot be split,
  // or that would make the lesson too long, stays on one line.
  const parted = (ink) => {
    try {
      const parts = relations(ink);
      const said = parts.map((p) => p.left + " = " + p.right);
      return standsAlone(ink, said) ? parts : null;
    } catch {
      if (broken(ink)) throw Error("row");
      return null;
    }
  };
  // "R = 4 cm, H = 8 cm" lists what is given. It is one note, not a chain.
  // "x = 3 ou x = -3" is one answer with two values, not a chain to cut.
  const list = (row) => statements(row.ink, /(?<!\\);|(?<!\\),(?![\d}])|\\q?quad(?![a-zA-Z])/)
    .flatMap((x) => x.split(joint))
    .every((x) => datum.test(x));
  const groups = rows.map((row) => ({
    row,
    parts:
      row.kind === "math" && !list(row) && outerEqualities(row.ink) > 1
        ? parted(row.ink)
        : null,
  }));
  // Two chains that share a passage would lose one of them to repetition.
  const seen = new Set();
  const plain = (s) => s.replace(/\s+/g, "");
  for (const g of groups) {
    const inks = (g.parts?.map((p) => p.left + "=" + p.right) || [g.row.ink]).map(
      plain,
    );
    if (g.parts && inks.some((x) => seen.has(x))) g.parts = null;
    else for (const x of inks) seen.add(x);
  }
  let count = groups.reduce((n, g) => n + (g.parts?.length || 1), 0);
  for (const { row, parts } of groups) {
    if (parts && row.role === "setup")
      while (count > maxNotes && pair(parts)) count--;
  }
  for (const g of groups.toReversed()) {
    if (count <= maxNotes) break;
    if (!g.parts) continue;
    count -= g.parts.length - 1;
    g.parts = null;
  }
  if (count > maxNotes) throw Error("row");
  const out = [];
  for (const { row, parts } of groups) {
    if (!parts) {
      out.push(row);
      continue;
    }
    // "Δ = 25 − 24 = 1": the author explains where 25 and 24 came from, and
    // that belongs to the first line. The last one says its own operation.
    const end = parts.at(-1),
      made = parts.length > 1 && !/≈|\\approx/.test(end.right) ? worked(end.left) : null;
    const early = made && !amounts(row.speech).has(made.value);
    // "Aos três segundos são nove metros. Tirando quatro, sobram cinco." The
    // first sentence brings the numbers in, so it goes with the line they are in.
    const value = parts.length > 1 ? statedValue(end.right)?.value : undefined;
    const said = sentences(row.speech);
    const turn = value === undefined ? -1 : said.findIndex((x) => amounts(x).has(value));
    const [intro, outcome] = !early && turn > 0 ? [said.slice(0, turn).join(" "), said.slice(turn).join(" ")] : [];
    // "Isso!" introduces nothing. The first line needs a number of its own.
    const brings = intro && [...amounts(intro)].some((n) => amounts(parts[0].left + " ; " + parts[0].right).has(n));
    for (const [i, part] of parts.entries()) {
      const last = i === parts.length - 1;
      out.push({
        ...row,
        ink:
          part.left.replace(/^(?:\\[,;! ]|\\q?quad|\s)+/, "") +
          " = " +
          part.right,
        speech: early
          ? last
            ? made.words[0].toUpperCase() + made.words.slice(1, made.words.lastIndexOf(" é ")) + " é " + (voice(typeset(part.right)) || made.words.slice(made.words.lastIndexOf(" é ") + 3)) + "."
            : i
              ? passage(part, row.role)
              : row.speech
          : last
            ? (brings && outcome) || row.speech
            : !i && brings
              ? intro
              : passage(part, row.role),
        highlight: last && row.highlight,
      });
    }
  }
  return out;
}
