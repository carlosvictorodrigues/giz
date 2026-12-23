// A sentence sent as math loses spaces in KaTeX and cannot wrap. Respect
// genuine TeX, operators and numeric notation, including localized decimals.
export function proseCaption(ink) {
  return (
    typeof ink === "string" &&
    // Digits, "×" and "/" also appear in sentences: "1 de 4 resultados é aa".
    (/^[\p{L}\d\s.,:;?!·“”‘’"()…–—×÷\/%-]+$/u.test(ink) ||
      // "a cada mês, o saldo é multiplicado por 1 + a taxa"
      (/^[\p{L}\d\s.,:;?!·“”‘’"()…–—×÷\/%+−$º°-]+$/u.test(ink) &&
        (ink.match(/\p{L}{3,}/gu)?.length ?? 0) >= 4)) &&
    ((ink.match(/\p{L}{2,}/gu)?.length ?? 0) >= 2 ||
      (ink.match(/\p{L}+/gu)?.length ?? 0) >= 3) &&
    /\p{L}{4,}/u.test(ink)
  );
}

// A summation index is a condition on the operator, not another step.
// Ignore only a simple index assignment in a braced lower limit.
export function outerEqualities(ink) {
  const plain = ink.replace(
    /(?:\\(?:sum|prod)(?![a-zA-Z])|[∑∏])\s*_\s*\{\s*[a-zA-Z]\s*=\s*[^={}]+\}/gu,
    "",
  );
  // A single numeric given in a caption is context, never a chain.
  // Do not hide expressions or conditions involving computed values.
  return (
    plain
      .replace(
        /^\\text\{(?:Para|Com|Se|Quando) [a-zA-Z]=[+-]?\d+(?:[.,]\d+)?(?: [a-zA-Z]{1,4})?[:,] \}/iu,
        "",
      )
      .split("=").length - 1
  );
}

// ---------------------------------------------------------------------------
// How a formula is written on the board. The models mix LaTeX with the way
// people type: ∛((164,8)²) ≈ 30,04 UA. This only changes the typography. It
// never touches a number, a sign or the order of the terms.
const small = "⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻ⁿ",
  low = "₀₁₂₃₄₅₆₇₈₉₊₋ₙ";
const raise = (run, marks) =>
  [...run].map((c) => "0123456789+-n"[marks.indexOf(c)]).join("");
const functions = new Set(
  "sen sin cos tan tg log ln lim max min det exp mod mdc mmc".split(" "),
);
const measures = new Set(
  "km hm dam dm cm mm kg hg dag dg cg mg kL mL cL dL kN kJ kW MW kV mV mA Hz kHz MHz Pa kPa atm mol min ano mês dia rad ua UA cal kcal kWh Wh rpm bpm hab".split(
    " ",
  ),
);
// The end of the bracket that opens at i, or -1.
function closing(s, i) {
  const pairs = { "(": ")", "{": "}", "[": "]" };
  let depth = 0;
  for (let k = i; k < s.length; k++) {
    if (s[k] === "\\") {
      k++;
      continue;
    }
    if (s[k] === s[i]) depth++;
    else if (s[k] === pairs[s[i]] && !--depth) return k;
  }
  return -1;
}
// What a typed root covers: a bracket, a number or a single letter, together
// with its exponent.
function radicand(s, i) {
  let end;
  if (s[i] === "(" || s[i] === "{") {
    end = closing(s, i);
    if (end < 0) return null;
    end++;
  } else {
    const m = s
      .slice(i)
      .match(
        /^(?:\d+(?:[.,]\d+)*|\\[a-zA-Z]+(?:\[[^\]]*\])?(?:\{[^{}]*\})*|[a-zA-ZΑ-ω])/u,
      );
    if (!m) return null;
    end = i + m[0].length;
  }
  const plain = s.slice(i, end);
  const power = s.slice(end).match(/^(?:\^\{[^{}]*\}|\^\w|[⁰¹²³⁴⁵⁶⁷⁸⁹]+)/u);
  if (power) return { text: plain + power[0], end: end + power[0].length };
  return { text: /^[({]/.test(plain) ? plain.slice(1, -1) : plain, end };
}
function roots(s) {
  // From the inside out: the last sign is never outside another one.
  for (let i = s.length - 1; i >= 0; i--) {
    const index = { "√": "", "∛": "[3]", "∜": "[4]" }[s[i]];
    if (index === undefined) continue;
    const from = i + 1 + s.slice(i + 1).match(/^\s*/)[0].length;
    const r = radicand(s, from);
    if (r)
      s = s.slice(0, i) + "\\sqrt" + index + "{" + r.text + "}" + s.slice(r.end);
  }
  return s;
}
// Words and units are upright text with their space. Letters that multiply
// each other, as in mgh or 4ac, stay as variables.
function wording(s, keep) {
  s = s
    // 5 m/s and 90 s, but not 2 m v, where m multiplies.
    .replace(
      /(\d)\s+((?:kWh|km|cm|mm|kg|mg|mL|kW|min|mol|hab|[mshgLNJWVK])(?:\/(?:km|cm|mm|kg|mL|min|mol|[mshgLNJWVK]))?)(?![a-zA-ZÀ-ú\\]|\s*[a-zA-Z(])/gu,
      (_, digit, unit) => digit + "\\ " + keep("\\text{" + unit + "}"),
    )
    .replace(
      /\s(e|ou|de|do|da|se|com|por|para|em)\s/g,
      (_, word) => "\\ " + keep("\\text{" + word + "}") + "\\ ",
    );
  // A lone A or C may be an area or a constant. Next to other units, or as the
  // whole side of an equality, it is what the number measures.
  const measured = s.includes("\uE000") && /\d\\ \uE000/.test(s);
  s = s.replace(
    measured ? /(\d)\s+([ACTF])(?![a-zA-ZÀ-ú\\(])/gu : /(=\s*[-−]?\d(?:[\d.]|\{,\})*)\s+([ACTF])(?=\s*$)/gu,
    (_, before, unit) => before + "\\ " + keep("\\text{" + unit + "}"),
  );
  return s.replace(
    /(\d|\\pi|π|[)}])?(\s|\\[,;! ])*(?<![\\a-zA-ZÀ-ú])([a-zA-ZÀ-ú]{2,}(?:\s+(?:de|do|da|dos|das|por|e|em|ao|a|o)\s+[a-zA-ZÀ-ú]{2,}|\s+[a-zA-ZÀ-ú]{4,})*)(?![a-zA-ZÀ-ú])/gu,
    (all, before = "", _, run, at, whole) => {
      const gap = all.slice(before.length, all.length - run.length);
      if (/^d[a-zθ]$/.test(run)) return before + (before ? "\\," : gap) + run;
      if (functions.has(run) && !(before && run === "min"))
        return before + gap + "\\operatorname{" + run + "}";
      const long = run.length >= 4 && /[aeiouáéíóúâêôãõ]/iu.test(run);
      // "mL" after a number or a bar is a unit. In Q = mL it is m times L.
      const unit = measures.has(run) && (!!before || whole[at - 1] === "/");
      const after = !!before && !!gap && run.length >= 2;
      if (!(long || unit || after || /[À-ú\s]/u.test(run))) return all;
      return (
        before +
        (before ? "\\ " : gap ? " " : "") +
        "\\text{" +
        run +
        "}" +
        // Room only before another term, never before a sign or a bracket.
        (/^\s*[\p{L}\d(]/u.test(whole.slice(at + all.length)) ? "\\ " : "")
      );
    },
  );
}
// "5 s é o tempo para o trem parar" and "com d em metros e t em segundos" are
// sentences with letters in them. The words that touch each other are one piece
// of text, the little ones included, and a space that was typed beside a word is
// a space on the board.
const little = /^(?:a|o|e|é|à|as|os|em|de|do|da|dos|das|no|na|nos|nas|ao|aos|às|um|uma|se|ou|por|que|com|para|foi|são|ser|sem)$/iu;
const sign = /^(?:[=+\-−*/^<>≈≤≥≠·×÷|]|$)/;
function prose(s, keep) {
  const tokens = s.split(/(\s+)/),
    solid = tokens.map((t, i) => (i % 2 ? null : t));
  const plain = (t) => t.replace(/[.,;:]+$/, "");
  const word = (i) => {
    const w = plain(solid[i] ?? "");
    if (!/^\p{L}{3,}$/u.test(w) || !/[aeiouáéíóúâêôãõà]/iu.test(w) || functions.has(w)) return false;
    // "ao mês", "por dia": a measure of time in a sentence is a word of it.
    return !measures.has(w) || /^(?:ao|por|de|a|cada|o|um)$/i.test(solid[i - 2] ?? "");
  };
  const small = (i) => {
    const w = plain(solid[i] ?? "");
    if (!little.test(w)) return false;
    if (!/^[aeo]$/i.test(w)) return true;
    // a, e and o are also letters of a formula. What comes next tells: a sign, a
    // comma or the end belong to a letter, and so does "e b" after it.
    const next = solid[i + 2] ?? "", prior = solid[i - 2] ?? "";
    if (/[.,;:]$/.test(solid[i]) || sign.test(next) || (sign.test(prior) && prior)) return false;
    if (/^a$/i.test(w) && /\d$/.test(prior)) return /^\d/.test(next);
    return !(/^e$/i.test(next) && /^\p{L}$/u.test(plain(solid[i + 4] ?? "")));
  };
  const out = [];
  for (let i = 0; i < tokens.length; i++) {
    if (i % 2 || !(word(i) || small(i))) {
      out.push(tokens[i]);
      continue;
    }
    let end = i;
    while (end + 2 < tokens.length && (word(end + 2) || small(end + 2)) && !/[,;:]$/.test(solid[end])) end += 2;
    const run = solid.slice(i, end + 1).filter((t) => t !== null);
    // A letter alone is a letter. "Se", "de" and "ao" are never one.
    if (run.length === 1 && !word(i) && /^[aeo]$/i.test(plain(run[0])) && !(/\d$/.test(solid[i - 2] ?? "") && /^\d/.test(solid[i + 2] ?? ""))) out.push(tokens[i]);
    else {
      const [, text, stop] = run.join(" ").match(/^(.*?)([.,;:]*)$/su);
      out.push(keep("\\text{" + text + "}") + stop);
    }
    i = end;
  }
  return out.join("");
}
// Words of the board never touch what is beside them if there was a space.
const apart = (s) =>
  s
    // "\text{ ou }" already brings its own room.
    .replace(/(\\text\{[^{}]*[^{}\s]\}[,.;:]?)\s+(?=\\text\{|[\p{L}\d])/gu, "$1\\ ")
    .replace(/(\\[a-zA-Z]+)?(?<=[\p{L}\d})\],;%])\s+(?=\\text\{\S)/gu, (all, command) => (command ? all : "\\ "));
// What the model writes goes through JSON, and one bar too few turns "\frac"
// into a form feed and "rac". Other control characters mean nothing. The page
// showed the whole line in red, as code, because of one of them.
const swallowed = { "\f": /^(?:rac|orall)/, "\t": /^(?:ext|imes|frac|heta|riangle|an(?![a-z])|au(?![a-z])|o(?![a-z]))/, "\b": /^(?:eta|egin|ar\{|inom|oxed|ullet|ig[glr]*[([|])/, "\r": /^(?:ight|ho(?![a-z]))/ };
const letterOf = { "\f": "f", "\t": "t", "\b": "b", "\r": "r" };
// "*A Gare*" is how a title is written by who thinks of a web page. On the board
// it had its two stars. In 2*3*4 they are part of a calculation.
const starred = /(?<![\p{L}\d*)\]}])(\*{1,2})(?=\p{L}|\d{4})([^*\n]{1,90}?)(?<=[\p{L}\d.!?)])\1(?![\p{L}\d*(])/gu;
export const tidy = (s) =>
  s.replace(starred, "$2").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, (c, at) => (swallowed[c]?.test(s.slice(at + 1)) ? "\\" + letterOf[c] : c === "\t" ? " " : "")).replace(/\n(?=(?:eq|abla|otin)(?![a-z]))/g, "\\n").replace(/(?<![\\\p{L}])(?=(?:[dt]?frac|sqrt|text|mathrm|overline|vec|hat)\{)/gu, "\\");
// Notation inside a line that was called text is shown as code. If all it has is
// the comma of a decimal, it is a comma. Anything else is a formula.
// "Tampa|Diâmetro|Contorno", one line under the other, is a table written by who
// could only write text. The learner was told to look at it, and saw bars.
function asTable(row) {
  if (row.kind !== "text" || !row.ink.includes("|")) return;
  // Only one line under the other. "|−3| = 3" and P(A|B) have the bar of their own.
  const grid = row.ink.split(/\n+/).map((l) => l.replace(/^\s*\||\|\s*$/g, "").split("|").map((c) => c.trim().replace(/;/g, ","))).filter((l) => l.join(""));
  const [head, ...body] = grid.filter((l) => !l.every((c) => /^:?-+:?$/.test(c)));
  if (!body.length || head.length < 2 || head.length > 6 || body.length > 10 || body.some((l) => l.length !== head.length) || !head.every(Boolean)) return;
  const whole = (c) => !/^[=≈<>]/.test(c) && (c.match(/\(/g) || []).length === (c.match(/\)/g) || []).length;
  if (![head, ...body].flat().every(whole) || body.map((l) => l.join("|")).join(";").length > 600 || [...head].some((c) => c.length > 60)) return;
  Object.assign(row, { kind: "table", labels: head, values: [], variant: body.map((l) => l.join("|")).join(";"), ink: (head[0] + ": " + head.slice(1).join(", ").replace(/, ([^,]*)$/, " e $1")).slice(0, 85) });
}
export function honestKind(row) {
  asTable(row);
  if (row.kind !== "text" || !/\{,\}|\\[a-zA-Z]{2,}|[_^]\{/.test(row.ink)) return row;
  let plain = row.ink.replace(/\{,\}/g, ",");
  // A sentence stays a sentence: a formula does not go to the next line, and is
  // made smaller until nobody reads it. H2O, Ca2+ and 10³ have letters for that.
  if ((plain.replace(/\\[a-zA-Z]+|\\text\{[^{}]*\}/g, " ").match(/\p{L}{3,}/gu) || []).length >= 2)
    plain = plain
      .replace(/_\{?(\d+)\}?/g, (_, d) => [...d].map((x) => "₀₁₂₃₄₅₆₇₈₉"[x]).join(""))
      .replace(/\^(?:\{([\d+−-]+)\}|(\d))/g, (_, a, b) => [...(a || b)].map((x) => ({ "+": "⁺", "-": "⁻", "−": "⁻" })[x] || "⁰¹²³⁴⁵⁶⁷⁸⁹"[x]).join(""));
  if (/\\[a-zA-Z]{2,}|[_^]/.test(plain)) row.kind = "math";
  else row.ink = plain;
  return row;
}
export function typeset(ink) {
  if (typeof ink !== "string") return "";
  const kept = [];
  // Commands and text already marked by the author stay exactly as they are.
  const keep = (s) => {
    kept.push(s);
    return "\uE000" + String.fromCharCode(0xe100 + kept.length - 1);
  };
  let s = ink
    .replace(/(?<!\\)([%$#&])/g, "\\$1")
    .replace(
      /\\(?:text|mathrm|operatorname|mathbf|textbf|begin|end)\*?\s*\{[^{}]*\}/g,
      keep,
    );
  s = s.replace(/(?<=\d)\s?[ºª°]/g, (run, at, all) => {
    const c = run.trim();
    // "1º mês" is an ordinal. "180º" and "25 ºC" are degrees.
    return c === "ª" || (c === "º" && /^\s*[\p{L}]{2,}/u.test(all.slice(at + run.length)))
      ? keep("^{\\text{" + (c === "º" ? "o" : "a") + "}}")
      : "^{\\circ}";
  });
  s = s.replace(/(?<![a-zA-Z\\])R\\\$\s*(?=\d)/g, () => keep("\\text{R\\$}") + "\\ ");
  s = roots(s)
    .replace(new RegExp("[" + small + "]+", "gu"), (x) => "^{" + raise(x, small) + "}")
    .replace(new RegExp("[₊₋]?[₀-₉ₙ]+", "gu"), (x) => "_{" + raise(x, low) + "}")
    .replace(/(\d),(?=\d)/g, "$1{,}")
    .replace(/(?<=[a-zA-Z0-9)}])\s*\*\s*(?=[a-zA-Z0-9({\\])/g, " \\cdot ")
    .replace(/;\s*/g, ";\\quad ");
  s = wording(
    prose(s.replace(/\\[a-zA-Z]+/g, (x) => (x === "\\pi" ? x : keep(x))), keep),
    keep,
  );
  return apart(s.replace(/\uE000([\uE100-\uE8FF])/g, (_, c) => kept[c.charCodeAt(0) - 0xe100]));
}
// "h = 12 m; g = 10 m/s²" may break between data, never inside one of them.
export function listed(tex) {
  if (/\\(?:begin|left|right|\\)/.test(tex) || !/[;,]/.test(tex)) return tex;
  const items = [""];
  let depth = 0;
  for (const c of tex) {
    if (c === "{") depth++;
    if (c === "}") depth--;
    items[items.length - 1] += c;
    if ((c === ";" || c === ",") && !depth && !/\\[;,]$/.test(items.at(-1))) items.push("");
  }
  const clean = items.map((x) => x.replace(/^(?:\s|\\q?quad(?![a-zA-Z]))+/, "").trim()).filter(Boolean);
  return clean.length < 2 || clean.some((x) => !x.includes("=")) ? tex : clean.map((x) => "{" + x + "}").join("\\quad\\allowbreak ");
}
// "4π²D³/[G(M + m)]" is read as a fraction by whoever wrote it. On the board it
// is drawn as one. Units stay in line, because they are already text.
// 08/05 is a date, 2023/2024 a period, 7/9/1822 a day.
export const dated = (s) =>
  /(?<!\d)0\d\/\d|\d\/0\d(?!\d)|(?<!\d)(?:1[89]|20)\d\d\/(?:1[89]|20)?\d\d(?!\d)|\d\/\d{1,2}\/\d/.test(s);
export function stacked(original) {
  // "÷" and "/" are the same operation, with the same line on the board.
  const tex = original.replace(/\s*(?:÷|\\div(?![a-zA-Z]))\s*/g, "/");
  if (!tex.includes("/") || /\\(?:begin|xrightarrow)/.test(tex)) return original;
  if (dated(tex)) return original;
  const parts = [];
  for (let i = 0; i < tex.length; ) {
    const open = tex[i];
    if ("([{".includes(open)) {
      const end = closing(tex, i);
      if (end < 0) return original;
      // Inside a bracket the line is drawn too: (0 + 24)/2, (a/b)².
      // P(A/B) is "A given B", not a division.
      const given = open === "(" && parts.findLast((p) => p.trim()) === "P";
      parts.push(open + (open === "{" || given ? tex.slice(i + 1, end) : stacked(tex.slice(i + 1, end))) + tex[end]);
      i = end + 1;
      continue;
    }
    const word = tex.slice(i).match(/^\\[a-zA-Z]+|^\\.|^\d+(?:\{,\}\d+|\.\d{3})*|^\s+|^./su)[0];
    // A command takes its arguments along: \\sqrt{..}, \\text{..}
    let piece = word;
    i += word.length;
    while (/^\\(?:[dt]?frac|sqrt|text|mathrm|operatorname)/.test(word) && "{[".includes(tex[i] || " ")) {
      const end = closing(tex, i);
      if (end < 0) return original;
      piece += /sqrt|frac/.test(word) && tex[i] === "{" ? "{" + stacked(tex.slice(i + 1, end)) + "}" : tex.slice(i, end + 1);
      i = end + 1;
    }
    parts.push(piece);
  }
  const blank = (s) => /^(?:\s+|\\[,;! ])$/.test(s);
  const stop = (s) => /^(?:[=+,;:<>≈−-]|\\(?:approx|pm|le|ge|leq|geq|ne|neq|to|quad|qquad|Rightarrow|rightarrow|times|cdot|div))$/.test(s);
  const bare = (s) => {
    const t = s.trim();
    return /^[([]/.test(t) && closing(t, 0) === t.length - 1 ? t.slice(1, -1) : t;
  };
  for (let at; (at = parts.indexOf("/")) >= 0; ) {
    let from = at,
      to = at + 1;
    // The numerator goes back to the last sign. A word is not part of it, and a
    // unit only when it touches the bar: 180 km/2,5 h.
    const label = (s) => /^\\(?:text|mathrm)\{/.test(s);
    let near = from;
    while (near > 0 && blank(parts[near - 1])) near--;
    const measured = near > 1 && label(parts[near - 1]) && !/\{\s*[^{}]*\p{L}{4,}/u.test(parts[near - 1]);
    if (measured) from = near - 1;
    while (from > 0 && !stop(parts[from - 1]) && !label(parts[from - 1]) && !/[À-ÿ]/.test(parts[from - 1])) from--;
    // The space after a word is not part of the numerator.
    while (from > 0 && from < at && blank(parts[from])) from++;
    // "3 1/2" is three and a half.
    const whole = parts.slice(from, at).join("").replace(/\\[,;! ]/g, " ").match(/^(\s*\d+)\s+(\d+)\s*$/);
    if (whole) {
      if (!/^\d+$/.test(parts[at + 1] || "")) return original;
      from = parts.lastIndexOf(whole[2], at);
      while (from > 0 && blank(parts[from - 1])) parts.splice(--from, 1), at--, to--;
    } else if (/\d\s+\d/.test(parts.slice(from, at).join("").replace(/\\[a-zA-Z]+/g, ""))) return original;
    while (to < parts.length && blank(parts[to])) to++;
    if (to >= parts.length || stop(parts[to]) || parts[to] === "/") return original;
    to++;
    while (parts[to] === "^" || parts[to] === "_") to += 2;
    // "a/bc" can be read in two ways. Leave it as it was written.
    let next = to;
    while (next < parts.length && blank(parts[next])) next++;
    // 180 km/2,5 h has a unit on each side. In 3/4 kg the unit is of the whole
    // fraction, and stays beside it.
    if (measured && /^\d/.test(parts[to - 1]) && label(parts[next] || "")) {
      to = next + 1;
      next = to;
      while (next < parts.length && blank(parts[next])) next++;
    }
    if (next < parts.length && !stop(parts[next]) && !label(parts[next]) && !/^[)\]}]$/.test(parts[next])) return original;
    const top = parts.slice(from, at).join("").trim(),
      under = parts.slice(at + 1, to).join("").trim();
    if (!top || !under || /^\\text/.test(under)) return original;
    const lead = parts.slice(from, at).join("").match(/^\s*/)[0];
    parts.splice(from, to - from, `${lead}\\frac{${bare(top)}}{${bare(under)}}`);
  }
  return parts.join("");
}
// A sentence may carry a calculation: "a velocidade média é (0 + 24) ÷ 2 = 12".
// The words stay text and the calculation is drawn like any other. Only when
// there is a division, which is what a single line makes hard to read.
export function mixed(text) {
  const tokens = String(text).split(/(\s+)/);
  const unit = /^(?:km|cm|mm|kg|mg|mL|mol|min|m|g|s|h|L|N|J|W|V|A|K|Pa|Hz)(?:[²³]|\/(?:km|kg|m|s|h|L|mol|min)[²³]?)?$/;
  const kind = (t, before) => {
    const w = t.replace(/[.,;:]+$/, "");
    if (/^[=≈+−×÷·/-]$/.test(w)) return "sign";
    if (/^\(?(?:R\$)?[-−]?[\d(√π]/.test(w) && !/\p{L}{3,}/u.test(w)) return "term";
    if (unit.test(w) && /\d\)?$/.test(before || "")) return "unit";
    if (/^[\p{L}Δ](?:[₀-₉²³⁴₁₂]|_\w)*(?:[/÷×·+−()\d\p{L}²³₀-₉]*[/÷×·²³₀-₉)][\p{L}\d²³)]*)?$/u.test(w) && !/^[aeoàéAEO]$/.test(w) && !/\p{L}{3,}/u.test(w)) return "term";
    return "word";
  };
  const out = [];
  let run = [], last = "";
  // Words that may follow a finished calculation. After any other, the number
  // belongs to the sentence: "15 a 20 = 5 dias".
  const joins = /^(?:e|ou|então|logo|pois|porque|portanto|mas|que|como|onde|quando|se|assim)$/iu;
  const flush = (following = "") => {
    if (!run.length) return;
    let tail = "";
    while (/^\s+$/.test(run.at(-1) || "")) tail = run.pop() + tail;
    let body = run.join("");
    const end = body.match(/[.,;:]+$/)?.[0] || "";
    body = end ? body.slice(0, -end.length) : body;
    const divides =
      /[÷/]/.test(body) &&
      /[^\s=≈]\s*[=≈]\s*[^\s=≈]/.test(body) &&
      !/[=≈+−×÷·/-]\s*$/.test(body) &&
      (!!end || !following || joins.test(following.replace(/[.,;:]+$/, "")));
    if (divides && stacked(typeset(body)) !== typeset(body)) out.push({ math: stacked(typeset(body)) }, { text: end + tail });
    else out.push({ text: body + end + tail });
    run = [];
  };
  for (const t of tokens) {
    if (/^\s*$/.test(t)) {
      if (run.length) run.push(t);
      else out.push({ text: t });
      continue;
    }
    const k = kind(t, last);
    last = t.replace(/[.,;:]+$/, "");
    if (k === "word") {
      flush(t);
      out.push({ text: t });
    } else {
      run.push(t);
      if (/[.,;:]$/.test(t)) flush();
    }
  }
  flush();
  // Neighbouring words are one piece again.
  return out.reduce((a, p) => {
    if (p.text != null && a.at(-1)?.text != null) a.at(-1).text += p.text;
    else if (p.math || p.text) a.push({ ...p });
    return a;
  }, []);
}
// Sentences of a speech. "2.500 reais", "E.U.A." and "Sr. Silva" are not two of
// them, and what is cut can always be put back together.
const short = /(?:^|[\s(])(?:\p{L}\.)*(?:\p{L}|sra?|dra?|profa?|etc|ex|p[aá]g|art|s[eé]c|n|vs|cia|ltda|a\.c|d\.c)\.$/iu;
export function sentences(text) {
  const out = [];
  for (const piece of String(text || "").trim().split(/(?<=[.!?…])\s+(?=["“(]?[A-ZÀ-Ú0-9])/u)) {
    if (out.length && short.test(out.at(-1))) out[out.length - 1] += " " + piece;
    else out.push(piece);
  }
  return out.filter(Boolean);
}
