// How a formula is said. Used wherever the code, and not the author of the
// lesson, has to give a line its words. Never returns markup: a formula it
// cannot say in full gets no words at all, and the caller picks a sentence.
import { reading } from "./work-out.js";
import { dated, stacked, typeset } from "./notation.js";

const greek = {
  alpha: "alfa", beta: "beta", gamma: "gama", delta: "delta", epsilon: "épsilon",
  varepsilon: "épsilon", theta: "teta", lambda: "lambda", mu: "mi", nu: "ni",
  pi: "pi", rho: "rô", sigma: "sigma", tau: "tau", phi: "fi", varphi: "fi",
  omega: "ômega", infty: "infinito",
};
const signs = {
  times: " vezes ", cdot: " vezes ", div: " dividido por ", pm: " mais ou menos ",
  approx: " é aproximadamente ", le: " é menor ou igual a ", leq: " é menor ou igual a ",
  ge: " é maior ou igual a ", geq: " é maior ou igual a ", ne: " é diferente de ",
  neq: " é diferente de ", to: " tende a ", rightarrow: " produz ", Rightarrow: ", então ",
  quad: ", ", qquad: ", ", left: "", right: "", displaystyle: "", sin: "seno de ",
  sen: "seno de ", cos: "cosseno de ", tan: "tangente de ", tg: "tangente de ", log: "logaritmo de ", ln: "logaritmo natural de ",
};
const superscripts = { "²": "2", "³": "3", "⁴": "4" };
const raised = (e) =>
  e === "2" ? " ao quadrado" : e === "3" ? " ao cubo" : " elevado a " + e;

// The group that starts at s[i], with its braces.
function group(s, i) {
  if (s[i] !== "{") return null;
  for (let j = i, depth = 0; j < s.length; j++) {
    if (s[j] === "{") depth++;
    if (s[j] === "}" && !--depth) return { body: s.slice(i + 1, j), end: j + 1 };
  }
  return null;
}
// "3 quartos de kg", but never "3 quartos de de 20" or "meio de da pizza".
const measureUnit = /^\s*(?:\\[,; ])?\s*\\(?:text|mathrm)\{\s*(?:[kcdmµ]?(?:m|g|L|l|J|N|W|V|A|s|Pa|Hz|mol)|min|h|t|kWh|cal|kcal)[²³]?(?:\/[a-zA-Z]+[²³]?)?\s*\}/;
const long = (s) => /\s(?:mais|menos|vezes|dividido)\s/.test(s);
// Where the bracket that opens at s[i] ends.
function bracket(s, i) {
  const close = s[i] === "(" ? ")" : "]";
  for (let j = i, depth = 0; j < s.length; j++) {
    if (s[j] === s[i]) depth++;
    if (s[j] === close && !--depth) return j;
  }
  return -1;
}
// Something was already said that the next group multiplies: π ∫, G(M+m).
const factor = (out) => /[A-Za-zÀ-ú\d]\s*$/.test(out) && !/(?:^| )(?:mais|menos|vezes|por|de|a|com|é|ou)\s*$/.test(out);
// _{a}^{b} after an integral, a sum or a bracket.
function bounds(s, i) {
  const out = {};
  for (let k = 0; k < 2; k++) {
    const m = s.slice(i).match(/^\s*([_^])\s*/);
    if (!m) break;
    const at = i + m[0].length,
      g = group(s, at) || (s[at] ? { body: s[at], end: at + 1 } : null);
    const said = g && linear(g.body);
    if (!said) return null;
    out[m[1] === "_" ? "low" : "high"] = said;
    i = g.end;
  }
  return { ...out, end: i };
}
function linear(tex) {
  let out = "";
  const s = tex.replace(/\{,\}/g, ",");
  const argument = (i) => {
    while (s[i] === " ") i++;
    return group(s, i) || (s[i] ? { body: s[i], end: i + 1 } : null);
  };
  for (let i = 0; i < s.length; ) {
    const c = s[i];
    if (c === "\\") {
      const name = s.slice(i + 1).match(/^[a-zA-Z]+/)?.[0];
      if (!name) {
        // Escaped spaces and signs: "\," "\%" "\$"
        const mark = s[i + 1];
        if (!/[,;:! %$]/.test(mark || "")) return null;
        out += mark === "%" ? " por cento" : mark === "$" ? "$" : mark === "!" ? "" : " ";
        i += 2;
        continue;
      }
      i += name.length + 1;
      if (/^[dt]?frac$/.test(name)) {
        const a = argument(i),
          b = a && argument(a.end);
        if (!b) return null;
        // Three quarters, two and a half: how anyone says a small fraction.
        const [n, d] = [Number(a.body), Number(b.body)];
        if (Number.isInteger(n) && Number.isInteger(d) && n > 0 && n < d && d <= 10 && a.body.trim() && b.body.trim()) {
          const name = n === 1 ? ["", "", "meio", "um terço", "um quarto", "um quinto", "um sexto", "um sétimo", "um oitavo", "um nono", "um décimo"][d] : n + " " + ["", "", "meios", "terços", "quartos", "quintos", "sextos", "sétimos", "oitavos", "nonos", "décimos"][d];
          const unit = measureUnit.test(s.slice(b.end));
          out += (/\d\s*$/.test(out) ? " e " : " ") + name + (unit && !/\d\s*$/.test(out) ? " de " : " ");
          i = b.end;
          continue;
        }
        const top = linear(a.body),
          under = linear(b.body);
        if (!top || !under) return null;
        // "Tudo dividido por" is only clear when the fraction is the whole
        // side. Anywhere else, say what is above and what is below.
        out +=
          long(under) || (long(top) && (out.trim() || s.slice(b.end).trim()))
            ? ` a fração com ${top} em cima e ${under} embaixo `
            : ` ${top}${long(top) ? ", tudo dividido por " : " dividido por "}${under} `;
        i = b.end;
      } else if (name === "lim") {
        const b = bounds(s, i),
          to = b?.low?.match(/^(.+?) tende a (.+)$/);
        if (!to) return null;
        out += `${factor(out) ? " vezes" : ""} o limite, com ${to[1]} tendendo a ${to[2]}, de `;
        i = b.end;
      } else if (name === "int" || name === "sum") {
        const b = bounds(s, i);
        if (!b) return null;
        const start = b.low?.match(/^(\w+)\s*=\s*(.+)$/);
        out += factor(out) ? " vezes" : "";
        out +=
          name === "int"
            ? b.low && b.high ? ` a integral, de ${b.low} até ${b.high}, de ` : " a integral de "
            : start && b.high ? ` a soma, com ${start[1]} de ${start[2]} até ${b.high}, de ` : " a soma de ";
        i = b.end;
      } else if (name === "sqrt") {
        const index = s.slice(i).match(/^\s*\[\s*(\w+)\s*\]/);
        if (index) i += index[0].length;
        const a = argument(i),
          of = a && linear(a.body);
        if (!of || long(of)) return null;
        const order = index?.[1];
        out +=
          !order || order === "2" ? " a raiz quadrada de "
          : order === "3" ? " a raiz cúbica de "
          : " a raiz de índice " + order + " de ";
        out += of + " ";
        i = a.end;
      } else if (["text", "mathrm", "operatorname", "mathbf", "textbf"].includes(name)) {
        const a = argument(i);
        if (!a) return null;
        // Upright letters after a number are its unit. Keep them together.
        if (name === "operatorname" && Object.hasOwn(signs, a.body)) {
          if (/^\s*[\^_]/.test(s.slice(a.end))) return null;
          out += signs[a.body];
          i = a.end;
          continue;
        }
        const inner = /[\\_^{]/.test(a.body) ? linear(a.body) : a.body;
        if (inner == null) return null;
        out += (/[\d,]\s*$/.test(out) ? " " : "") + inner;
        i = a.end;
        const e = s.slice(i).match(/^\s*\^\s*\{?([23])\}?/);
        if (e) {
          out += e[1] === "2" ? "²" : "³";
          i += e[0].length;
        }
      } else if (name === "log") {
        // "log na base 2 de 8" and only with a simple argument.
        const base = s.slice(i).match(/^\s*_\s*(?:\{(\w+)\}|(\w))/);
        if (base) i += base[0].length;
        const rest = linear(s.slice(i).trim().replace(/^\((.*)\)$/, "$1"));
        if (!rest || long(rest)) return null;
        out += " logaritmo de " + rest + (base ? " na base " + (base[1] || base[2]) : "");
        i = s.length;
      } else if (/^(?:sin|sen|cos|tan|ln)$/.test(name) && /^\s*[\^_]/.test(s.slice(i))) return null;
      else if (name === "Omega" && /\d\s*$/.test(out)) out += " ohms ";
      else if (Object.hasOwn(signs, name)) out += signs[name];
      else if (Object.hasOwn(greek, name.toLowerCase())) out += " " + greek[name.toLowerCase()] + " ";
      else return null;
    } else if (c === "^") {
      const a = argument(i + 1);
      if (/^\\?circ$|^°$/.test(a?.body.trim() || "") || (a?.body === "\\" && s.startsWith("circ", a.end))) {
        out += " graus ";
        i = a.end + (a.body === "\\" ? 4 : 0);
        const scale = s.slice(i).match(/^\s*(?:\\text\{\s*C\s*\}|C)(?![a-zA-Z])/);
        if (scale) {
          out += "Celsius ";
          i += scale[0].length;
        }
        continue;
      }
      const ordinal = a?.body.match(/^\\text\{([oa])\}$/)?.[1];
      if (ordinal) {
        out += ordinal === "o" ? "º" : "ª";
        i = a.end;
        continue;
      }
      const e = a && linear(a.body);
      // H^{+} is an ion, not a power.
      if (!e || long(e) || /(?:[+−-]|mais|menos)\s*$/.test(e) || /\)\s*$/.test(s.slice(0, i))) return null;
      // m/s^{2} is a unit, not a letter squared.
      out += /\/[a-zA-Z]+$/.test(out) && /^[23]$/.test(e) ? (e === "2" ? "²" : "³") : raised(e) + " ";
      i = a.end;
    } else if (c === "_") {
      const a = argument(i + 1),
        low = a && linear(a.body);
      if (!low) return null;
      // H_{2}O and V_1 are names. v_0 is the value of v at zero.
      const joined = /[A-Z][a-z]?$/.test(out) && /^\d+$/.test(low);
      out += (joined ? "" : " ") + low;
      i = a.end;
    } else if (c === "{") {
      const a = group(s, i),
        inside = a && linear(a.body);
      if (inside == null) return null;
      out += inside;
      i = a.end;
    } else if ("}&#]|!".includes(c)) return null;
    else if (c === "'") {
      out += " linha ";
      i++;
    }
    else if (c === "°") {
      out += " graus";
      i++;
    }
    else if (c === "(" || c === "[") {
      // M(H_2O), f(2), P(A): "of".
      const end = bracket(s, i),
        inside = end > 0 ? linear(s.slice(i + 1, end)) : null;
      const name = /(?:^|[^A-Za-z])[a-zA-Z](?: \w{1,3}| linha)?\s*$/.test(out);
      if (!inside) return null;
      // [A] in chemistry is how much of A there is.
      if (c === "[" && /^(?:\\(?:text|mathrm)\{)?[A-Z][A-Za-z0-9_{}^+\\ -]*$/.test(s.slice(i + 1, end)) && !long(inside)) {
        out += (/(?:concentração de \S+(?: \S+)?|[A-Za-z\d])\s*$/.test(out) && factor(out) ? " vezes" : "") + " concentração de " + inside + " ";
        i = end + 1;
        continue;
      }
      if (long(inside) || c === "[") {
        // A bracket cannot be heard. Say that it is the result of something.
        // s(t+h) is a function of time. 2(x+1) and G(M+m) are products.
        const called =
          c === "(" &&
          (/(?:^|[^A-Za-z])[fghFP](?: linha)?\s*$/.test(out) ||
            (/(?:^|[^A-Za-z])[svxyapqVT](?: linha)?\s*$/.test(out) && /t/.test(s.slice(i + 1, end).replace(/\\[a-z]+/g, ""))));
        out += called ? " calculada em " + inside : (factor(out) ? " vezes" : "") + " o resultado de " + inside;
        const b = bounds(s, end + 1);
        if (!b) return null;
        if (b.low && b.high) out += `, calculado de ${b.low} até ${b.high},`;
        else if (b.high) out += ", tudo" + raised(b.high) + ",";
        else if (b.low) return null;
        else if (s.slice(end + 1).trim()) out += ",";
        out += /^\s*(?:[a-zA-Z\d([]|\\(?:pi|d?frac|sqrt|Delta|text)(?![a-z]))/.test(s.slice(b.end)) ? " vezes " : " ";
        i = b.end;
        continue;
      }
      out += name ? " de " + inside : /\d\s*$/.test(out) ? " vezes " + inside : /^\s*$/.test(out) || /\s$/.test(out) ? inside : null;
      if (/null$/.test(out)) return null;
      i = end + 1;
    }
    else {
      // r²x is a product. After "ao quadrado" the x would be a name.
      if (/[a-zA-Z]/.test(c) && /(?:ao quadrado|ao cubo|elevado a \w+)\s*$/.test(out)) out += "vezes ";
      out +=
        c === "×" || c === "·" || c === "*" ? " vezes "
        : c === "÷" ? " dividido por "
        : c === "+" ? (/[A-Za-z\d)]\s*$/.test(out) ? " mais " : "+")
        : c === "-" || c === "−" ? " menos "
        : c === "±" ? " mais ou menos "
        : c === "π" ? " pi "
        : c === "%" ? " por cento"
        : c === "/" && /\d\)?\s*$/.test(out) && /^\s*\(?\d/.test(s.slice(i + 1)) ? " dividido por "
        : c === "Ω" ? " ohms "
        : c === ")" ? ""
        : superscripts[c] ? (/\/[a-zA-Z]+$|\d\s*[a-zµ]{1,2}$/.test(out) ? c : raised(superscripts[c]) + " ")
        : c;
      i++;
    }
  }
  return out.replace(/\s+/g, " ").replace(/\s+([,;.])/g, "$1").trim();
}
// To an algebra reader "180 g" is 180 times g and H_2O is H 2 times O.
const quantity =
  /^\s*[-−]?\d[\d.,{}]*\s*(?:\\[,; ]\s*)?(?:[kcdmµnMG]?(?:m|g|s|N|J|W|V|A|Pa|L|l|mol|Hz|K|C)|min|h|u|cal|kcal|atm)(?:\^\{?\d\}?|[²³])?(?:\/[a-zA-Z]+(?:\^\{?\d\}?|[²³])?)?\s*$/;
// f(2), P(A) and v(t) are read "of". x(x - 2) is a product, and f(x + 1) or a
// name in more than one letter (Fe, pH) is not a product of its letters.
const applied = /(?:^|[^a-zA-Z\\{])[a-zA-Z](?:_\{?\w+\}?)?\((?![^()]*[+−-])[^()]*\)|(?:^|[^a-zA-Z\\])[fghPV]\(/;
// Elements, pH and genotypes. Any other pair (Ri, Fd, mL) is a product.
const symbolName =
  /(?<![a-zA-Z\\{_])(?:pH|CO|NO|OH|HCl|He|Li|Be|Ne|Na|Mg|Al|Si|Cl|Ar|Ca|Cr|Mn|Fe|Co|Ni|Cu|Zn|Br|Kr|Ag|Sn|Au|Hg|Pb|Ba|([A-Z])(?=[a-z])(?![b-z]?$)(?:(?<=A)a|(?<=B)b|(?<=C)c|(?<=D)d)|(?:AA|BB|aa|bb)(?=\b))(?![a-zA-Z])/;
const substance = /[A-Z][a-z]?_\{?\d+\}?(?:[A-Z(]|\)|$)|\\(?:mathrm|text)\{[^{}]*[A-Z][a-z]?_/;
// One side of an equality, in the words of a teacher.
export function spoken(tex) {
  const said =
    // Two signs in a row are part of what is taught. The reader would drop them.
    (/[-−]\s*\(\s*[-−]/.test(tex) || /(?<![a-zA-Z\\\d])[svxyapqVT]'?\([^()]*(?<![a-zA-Z\\])t(?![a-zA-Z])[^()]*\)/.test(tex) || quantity.test(tex) || substance.test(tex) || applied.test(tex) || symbolName.test(tex)
      ? null
      : reading(tex)) ?? linear(tex);
  return said && !/[\\{}^_&#[\]]/.test(said) ? said : null;
}
const relation = /(?![^{]*\})(=|\\approx(?![a-zA-Z])|≈|\\leq?(?![a-zA-Z])|≤|\\geq?(?![a-zA-Z])|≥|\\neq?(?![a-zA-Z])|≠|(?<!\\)<|(?<!\\)>)/;
const verbs = [
  [/approx|≈/, "é aproximadamente"],
  [/le|≤/, "é menor ou igual a"],
  [/ge|≥/, "é maior ou igual a"],
  [/ne|≠/, "é diferente de"],
  [/</, "é menor que"],
  [/>/, "é maior que"],
];
const symbol = /^[a-zA-Z](?: \w{1,3})?$/;
function sentence(tex) {
  const parts = tex.split(relation).map((s) => s.trim());
  const said = parts.map((s, i) => (i % 2 ? s : s ? spoken(s) : null));
  if (said.some((s) => !s)) return null;
  let out = said[0];
  for (let i = 1; i < said.length; i += 2) {
    const right = said[i + 1];
    const verb =
      parts[i] !== "="
        ? verbs.find(([re]) => re.test(parts[i]))[1]
        : i > 1
          ? "que é igual a"
          : symbol.test(said[0]) && /^(?:menos )?[\d.,]+(?: \D*)?$/.test(right) && !long(right)
            ? "vale"
            : /\d/.test(said[0]) || said[0].length > 24
              ? "é igual a"
              : "é";
    out += (i > 1 ? ", " : " ") + verb + " " + right;
    // "é igual a a raiz" is said "é igual à raiz".
    out = out.replace(/ a a (raiz|potência|soma|integral|fração)/g, " à $1").replace(/ a o (limite|resultado)/g, " ao $1").replace(/ de ([oa]) (limite|resultado|raiz|integral|fração|soma)/g, " d$1 $2").replace(/ por o resultado/g, " pelo resultado").replace(/,\s*$/, "").replace(/,\s*,/g, ",");
  }
  return out;
}
// The whole line. A list of data is one sentence: "h vale 20 m, e g vale 10 m/s²".
export function aloud(written) {
  if (dated(written)) return null;
  // Read what is drawn: 2h/g is "2h dividido por g", never "2h barra g".
  // The dx only closes the integral.
  const tex = stacked(typeset(written)).replace(/(\\int(?![a-z])[^=]*?)(?:\\[,;! ]|\s)*(?:\\mathrm\{d\}|(?<![a-zA-Z\\])d)([a-z])(?![a-zA-Z])/g, "$1 ");
  const items = tex
    .split(/(?<!\\);|(?<!\\),(?=\s*(?:\\q?quad\s*)?[a-zA-Z](?:_\{?\w+\}?)?\s*=)/)
    .map((s) => s.replace(/^(?:\s|\\q?quad(?![a-zA-Z])|\\[,;! ])+/, "").trim())
    .filter(Boolean)
    .map(sentence);
  if (!items.length || items.some((s) => !s)) return null;
  const text =
    items.length > 1 ? items.slice(0, -1).join(", ") + " e " + items.at(-1) : items[0];
  // A capital would turn the letter m into the letter M.
  return /^[a-zA-Z](?![\p{L}])|^[a-z][A-Z]/u.test(text)
    ? "Aqui, " + text + "."
    : text[0].toUpperCase() + text.slice(1) + ".";
}
// Markup is never read to a learner, whoever wrote it.
export const markup = /\\[a-zA-Z(\[]|[{}]|[\^_]\s*[\d{(a-z]|\$\s*\\/;
export function pronounceable(row) {
  if (!markup.test(row.speech)) return row.speech;
  const words = row.speech
    .split(/((?:\$[^$]+\$)|(?:\\\([^)]*\\\)))/)
    .map((s) => (/^\$|^\\\(/.test(s) ? spoken(s.replace(/^\$|\$$|^\\\(|\\\)$/g, "")) : s))
    .join("");
  if (!markup.test(words) && !/null/.test(words)) return words;
  return (row.kind === "math" && aloud(row.ink)) || "Observe com calma esta passagem no quadro.";
}
