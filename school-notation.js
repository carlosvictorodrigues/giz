import katex from "katex";
import { outerEqualities } from "./notation.js";

// No free-form text interpretation. Accept a bounded school expression,
// preserve its variables, and leave ambiguous prose to the text renderer.
const aliases = {
  pi: "pi",
  π: "pi",
  α: "alpha",
  β: "beta",
  γ: "gamma",
  δ: "delta",
  θ: "theta",
  λ: "lambda",
  μ: "mu",
  ρ: "rho",
  σ: "sigma",
  φ: "phi",
  ω: "omega",
  Δ: "Delta",
  Ω: "Omega",
  sen: "sin",
  sin: "sin",
  cos: "cos",
  tg: "tan",
  tan: "tan",
  ln: "ln",
  log: "log",
  lim: "lim",
};
const symbols = {
  "−": "-",
  "·": "\\cdot ",
  "×": "\\times ",
  "÷": "\\div ",
  "±": "\\pm ",
  "∞": "\\infty ",
  "→": "\\to ",
  "≈": "\\approx ",
  "≠": "\\ne ",
  "≤": "\\le ",
  "≥": "\\ge ",
  "∫": "\\int ",
  "∑": "\\sum ",
  "∏": "\\prod ",
  "*": "\\times ",
  "%": "\\%",
};
const commands = new Set(
  "frac dfrac tfrac sqrt sin cos tan log ln lim to rightarrow infty sum prod int iint iiint left right big Big bigg Bigg bigl bigr Bigl Bigr cdot times div pm mp approx neq ne le leq ge geq partial nabla vec hat bar overline binom circ dots ldots cdots quad qquad displaystyle limits nolimits alpha beta gamma delta theta varepsilon epsilon eta zeta lambda mu nu xi pi rho sigma tau phi varphi chi psi omega Gamma Delta Theta Lambda Xi Pi Sigma Phi Psi Omega".split(
    " ",
  ),
);
const bound = String.raw`[-+]?(?:\\?(?:pi|infty)|[π∞α-ωΑ-Ωa-zA-Z]|\d+(?:[.,]\d+)?)(?:/\d+)?`;
const range = "(" + bound + ")\\s+(?:at[eé]|a)\\s+(" + bound + ")";
const leading = new RegExp("^(?:de\\s+)?" + range + "\\s*:\\s*", "iu");
const trailing = new RegExp("\\s+de\\s+" + range + "$", "iu");
const inside = new RegExp("^(?:de\\s+)?" + range + "(?:\\s+de)?\\s+", "iu");
const indexed = new RegExp(
  "^([a-z])\\s*=\\s*" + range + "(?:\\s+de)?\\s+",
  "iu",
);
const compact = new RegExp(
  "^\\[\\s*(" + bound + ")\\s*[,;]\\s*(" + bound + ")\\s*\\]\\s*",
  "iu",
);
const arrow = new RegExp(
  "^([a-z])\\s*(?:→|->|tende a)\\s*(" + bound + ")(?:\\s+de)?\\s+",
  "iu",
);
const eqPrefix =
  /^(?:[A-Za-zα-ωΑ-Ω](?:_(?:\w+|\{\\mathrm\{[a-zA-Z]+\}\}))?(?:\([a-zA-Z]\))?\s*=\s*)?/u;
const lowerLetters = "ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼᵣᵤᵥ";
const upperLetters = "ᴬᴮᴰᴱᴳᴴᴵᴶᴷᴸᴹᴺᴼᴾᴿᵀᵁⱽᵂᵃᵇᶜᵈᵉᶠᵍʰⁱʲᵏˡᵐⁿᵒᵖʳˢᵗᵘᵛʷˣʸᶻ";
// A lowered sign followed by two explicit single-letter endpoints
// occurs when the lower variable has no Unicode subscript glyph.
// Never infer a second endpoint from a single letter or sign.
const doubleBound = new RegExp(
  "([∫∑∏]|\\]|\\\\int)" +
    "([₊₋])([a-zA-Z" +
    upperLetters +
    "])([" +
    upperLetters +
    "])(?![" +
    upperLetters +
    "⁰¹²³⁴⁵⁶⁷⁸⁹])",
  "gu",
);
const lowerLabel = new RegExp(
  "^([a-zA-Z])([" +
    lowerLetters +
    "]{2,}(?:[a-z][" +
    lowerLetters +
    "]{2,})?)(?=\\s*=)",
  "u",
);
const individualLower = new RegExp("[₊₋]?[" + lowerLetters + "]", "gu");
const individualUpper = new RegExp("[⁺⁻]?[" + upperLetters + "]", "gu");
const scriptChars = new RegExp("[" + lowerLetters + upperLetters + "]", "u");
function unicodeIndices(raw) {
  let s = raw.replace(
    doubleBound,
    (_, base, sign, lower, upper) =>
      base +
      "_{" +
      (sign === "₋" ? "-" : "+") +
      lower.normalize("NFKC") +
      "}^{" +
      upper.normalize("NFKC") +
      "}",
  );
  s = s.replace(
    lowerLabel,
    (_, v, sub) => v + "_{\\mathrm{" + sub.normalize("NFKC") + "}}",
  );
  if (/[₋₊](?![₀₁₂₃₄₅₆₇₈₉])/u.test(s.replace(individualLower, ""))) return null;
  return s
    .replace(
      individualLower,
      (x) => "_{" + x.normalize("NFKC").replace("−", "-") + "}",
    )
    .replace(
      individualUpper,
      (x) => "^{" + x.normalize("NFKC").replace("−", "-") + "}",
    );
}

function operator(s) {
  const prefix = s.match(leading);
  if (prefix) s = s.slice(prefix[0].length);
  const lhs = s.match(eqPrefix)[0];
  const tail = s.slice(lhs.length);
  const head = tail.match(
    /^(integral\b|∫|\\int(?![a-zA-Z])|somat[oó]rio\b|produt[oó]rio\b|limite\b|lim\b)(?:\s+de\b)?\s*/iu,
  );
  if (!head) return prefix ? null : s;
  const kind = head[1].toLowerCase();
  let rest = tail.slice(head[0].length);
  if (!rest) return null;
  if (kind.startsWith("lim")) {
    const towards = rest.match(arrow);
    if (!towards)
      return kind === "lim" && rest.startsWith("_")
        ? lhs + "\\lim" + rest
        : null;
    return (
      lhs +
      "\\lim_{" +
      towards[1] +
      "\\to " +
      towards[2] +
      "} " +
      rest.slice(towards[0].length)
    );
  }
  if (/^(somat|produt)/.test(kind)) {
    const index = rest.match(indexed);
    if (!index) return null;
    return (
      lhs +
      (kind.startsWith("somat") ? "\\sum" : "\\prod") +
      "_{" +
      index[1] +
      "=" +
      index[2] +
      "}^{" +
      index[3] +
      "} " +
      rest.slice(index[0].length)
    );
  }
  let limits = "";
  const start = rest.match(compact) || rest.match(inside);
  const end = rest.match(trailing);
  const match = prefix || start || end;
  if (kind === "\\int" && !match) return s;
  if (match) {
    if ([prefix, start, end].filter(Boolean).length > 1 || rest.startsWith("_"))
      return null;
    limits = "_{" + match[1] + "}^{" + match[2] + "}";
    if (start) rest = rest.slice(start[0].length);
    if (end) rest = rest.slice(0, -end[0].length);
  }
  // Avoid inventing a variable of integration from the function's name.
  const differential = rest.match(
    /(?:\\[,;]\s*|\s*)?(?:\\mathrm\{d\}|d)\s*([a-zA-Zα-ωΑ-Ω]|\\(?:theta|phi|tau|omega))$/u,
  );
  if (differential) {
    const body = rest.slice(0, -differential[0].length).trim();
    if (!body && !limits) return null;
    rest = body + "\\,\\mathrm{d}" + differential[1];
  } else if (kind === "integral") return null;
  return lhs + "\\int" + limits + " " + rest;
}
const supers = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻";
const subs = "₀₁₂₃₄₅₆₇₈₉₊₋";
const scripts = (s, digits, token) =>
  token +
  "{" +
  [...s].map((ch) => "0123456789+-"[digits.indexOf(ch)]).join("") +
  "}";
function encode(s) {
  s = s
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/gu, (x) => scripts(x, supers, "^"))
    .replace(/[₀₁₂₃₄₅₆₇₈₉₊₋]+/gu, (x) => scripts(x, subs, "_"))
    .replace(/([_^])(-\d+|−\d+|\d{2,}|[-−][A-Za-z])/g, "$1{$2}")
    .replace(
      /(?:\b(?:sqrt|raiz(?: quadrada)?(?: de)?)|√)\s*\(([^()]+)\)/giu,
      "\\sqrt{$1}",
    )
    .replace(/√\s*(\d+|[a-zA-Z])/g, "\\sqrt{$1}")
    .replace(/(\d),(?=\d)/g, "$1{,}");
  let valid = true;
  const tex = s.replace(
    /\\(?:text|mathrm|operatorname)\{[\p{L}\d .,/+-]{1,50}\}|\\(?:[a-zA-Z]+|[,;!% ])|[a-zA-Z]+|[^\d\s(){}[\]^_=,.:;+\-\/|!']/gu,
    (token) => {
      if (token.startsWith("\\")) {
        if (
          !token.includes("{") &&
          token.length > 2 &&
          !commands.has(token.slice(1))
        )
          valid = false;
        return token;
      }
      if (Object.hasOwn(symbols, token)) return symbols[token];
      if (Object.hasOwn(aliases, token)) return "\\" + aliases[token] + " ";
      if (!/^[a-zA-Z]{1,2}$/.test(token)) valid = false;
      return token;
    },
  );
  return valid ? tex.trim().replace(/\\(int|prod|sum)\s+_/g, "\\$1_") : null;
}
export function schoolFormula(line) {
  if (
    typeof line !== "string" ||
    !line ||
    line.length > 220 ||
    /[<>$#&~]|https?:/i.test(line)
  )
    return null;
  let s = line.trim().replace(/[.]$/, "").replace(/−/g, "-");
  // Some existing controls already escaped pseudo-notation as text spans.
  if (/\\text\{[^{}]*(?:integral|até|somatório)/iu.test(s))
    s = s
      .replace(/\\text\{([^{}]*)\}/gu, " $1 ")
      .replace(/\s+/g, " ")
      .trim();
  if (
    !scriptChars.test(s) &&
    !/[\\∑∏∫√∞πθαβδγλΩΔ→⁰¹²³⁴⁵⁶⁷⁸⁹₀₁₂₃₄₅₆₇₈₉]|\b(?:pi|lim|limite|integral|somat[oó]rio|produt[oó]rio|sen|sin|cos|tg|tan|sqrt|raiz)\b/iu.test(
      s,
    )
  )
    return null;
  s = s.replace(
    /^\\text\{((?:Para|Quando|Se|Com) [a-zA-Z]=[+-]?\d+(?:[.,]\d+)?(?: [a-zA-Z]{1,4})?[:,] )\}/iu,
    "$1",
  );
  const given = s.match(
    /^(Para|Quando|Se|Com)\s+([a-zA-Z])\s*=\s*([+-]?\d+(?:[,.]\d+)?)(?:\s+([a-zA-Z]{1,4}))?\s*([:,])\s*(.+)$/iu,
  );
  let caption = "";
  if (given) {
    const [, intro, variable, value, unit, delimiter, expression] = given;
    if (!expression.includes("=")) return null;
    caption =
      "\\text{" +
      intro +
      " " +
      variable +
      "=" +
      value.replace(".", ",") +
      (unit ? " " + unit : "") +
      delimiter +
      " }";
    s = expression;
  }
  s = unicodeIndices(s);
  if (!s) return null;
  s = operator(s.replace(/^([+-])\s+([a-zA-Z])\b/, "$1$2"));
  if (!s) return null;
  const formula = encode(s);
  if (!formula) return null;
  const tex = caption + formula;
  if (
    !tex ||
    tex.length > 220 ||
    outerEqualities(tex) > 1 ||
    !/[=^_]|\\(?:int|sqrt|lim|sum|prod|frac|sin|cos|tan|pi)\b/u.test(tex)
  )
    return null;
  try {
    katex.renderToString(tex, {
      strict: "error",
      trust: false,
      maxSize: 5,
      maxExpand: 60,
      throwOnError: true,
      output: "html",
    });
    return tex;
  } catch {
    return null;
  }
}
// The reader above knows only part of the notation. What the board itself can
// draw, without a single warning, is good notation too.
export function renders(tex) {
  if (typeof tex !== "string" || tex.length > 220 || /\\(?:html|href|url|include|def|newcommand|input|require)/i.test(tex))
    return false;
  try {
    katex.renderToString(tex, { throwOnError: true, strict: "ignore", trust: false });
    return true;
  } catch {
    return false;
  }
}
