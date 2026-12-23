// A calculation is taught one operation at a time, in any subject. When a
// lesson goes from the numbers straight to the answer, open the steps between
// them. Everything here is exact arithmetic over what is already written: no
// value is estimated and nothing is added to a calculation that does not close.
import { arithmetic, decimal, num, op, q } from "./arithmetic.js";
import { typeset } from "./notation.js";

const fail = () => {
  throw Error("unsupported");
};
// --- reading -------------------------------------------------------------
const lexer =
  /\s*(?:\\(?:left|right|,|;|!| |q?quad)|(\d+(?:\.\d{3})+(?!\d)|\d+)((?:\{,\}|,|\.)\d+)?|\\[dt]?(frac)|\\(sqrt)|(\\cdot|\\times|×|·|\*)|(\\div|÷|\/|:)|([-−])|(\+)|(\^)|([²³])|([(){}])|(\\pi(?![a-zA-Z])|π)|([a-zA-Z](?:_(?:[a-zA-Z0-9]|\{[a-zA-Z0-9]+\}))?))/y;
function read(tex) {
  const out = [];
  // 40\,000 and 40 000 are forty thousand.
  tex = tex.replace(/(\d)(?:\\[, ]|[\u202f\u00a0 ])(?=\d{3}(?!\d))/g, "$1");
  lexer.lastIndex = 0;
  const end = tex.trimEnd().length;
  while (lexer.lastIndex < end) {
    const m = lexer.exec(tex);
    if (!m || out.length > 60) fail();
    const [, whole, part, frac, root, times, over, minus, plus, hat, tiny] = m,
      [br, pi, letter] = m.slice(11);
    if (whole)
      out.push({
        value: decimal(
          whole.replace(/\./g, "") +
            (part ? "." + part.replace(/\D/g, "") : ""),
        ),
      });
    else if (frac || root) out.push({ is: frac || root });
    else if (times || over) out.push({ is: times ? "*" : "/" });
    else if (minus || plus) out.push({ is: minus ? "-" : "+" });
    else if (hat) out.push({ is: "^" });
    else if (tiny) out.push({ is: "^" }, { value: q(tiny === "²" ? 2n : 3n) });
    else if (br) out.push({ is: br });
    else if (pi) out.push({ is: "pi" });
    else if (letter) out.push({ is: "letter", name: letter.replace(/[{}]/g, "") });
  }
  return out;
}
// "values" holds what the board already gave for each letter.
function parse(tex, values, used) {
  const t = read(tex);
  let i = 0;
  const eat = (c) => t[i]?.is === c && ++i;
  const need = (c) => eat(c) || fail();
  const braces = () => {
    need("{");
    const v = sum();
    need("}");
    return v;
  };
  function atom() {
    if (t[i]?.value) return { kind: "number", value: t[i++].value };
    if (eat("(")) {
      const v = sum();
      need(")");
      return v.kind === "number" ? v : { kind: "group", of: v };
    }
    if (eat("frac")) return { kind: "over", top: braces(), bottom: braces() };
    if (eat("sqrt")) return { kind: "root", of: braces() };
    if (eat("pi")) return { kind: "pi" };
    if (t[i]?.is === "letter") {
      const { name } = t[i++];
      if (values === "names") return { kind: "letter", name };
      if (!values?.has(name)) fail();
      used?.set(name, values.get(name));
      return { kind: "number", value: values.get(name) };
    }
    return fail();
  }
  function raised() {
    const base = atom();
    if (!eat("^")) return base;
    const exponent = t[i]?.is === "{" ? braces() : atom();
    if (exponent.kind !== "number" && values !== "names") fail();
    return { kind: "power", base, exponent };
  }
  function product() {
    const items = [{ by: "*", node: raised() }];
    for (;;) {
      if (eat("*")) items.push({ by: "*", node: raised() });
      else if (eat("/")) items.push({ by: "/", node: raised() });
      // 4(5) and 2\frac{..}{..} multiply without a sign.
      else if (["(", "frac", "sqrt", "pi", "letter"].includes(t[i]?.is))
        items.push({ by: "*", node: raised() });
      else break;
    }
    return items.length === 1 ? items[0].node : { kind: "product", items };
  }
  function sum() {
    const items = [{ minus: !!eat("-"), node: product() }];
    while (t[i]?.is === "+" || t[i]?.is === "-")
      items.push({ minus: t[i++].is === "-", node: product() });
    // "-3 · (-4)" starts with the number -3. A power does not: -2² is -(2²).
    const [first] = items;
    if (first.minus && first.node.kind === "product" && isNumber(first.node.items[0].node)) {
      const [lead, ...rest] = first.node.items;
      first.minus = false;
      first.node = {
        kind: "product",
        items: [{ ...lead, node: { kind: "number", value: op(q(-1n), "*", lead.node.value) } }, ...rest],
      };
    }
    if (items.length > 1) return { kind: "sum", items };
    const [{ minus, node }] = items;
    if (!minus) return node;
    return node.kind === "number"
      ? { kind: "number", value: op(q(-1n), "*", node.value) }
      : { kind: "sum", items };
  }
  const v = sum();
  if (i !== t.length) fail();
  return v;
}
// --- writing -------------------------------------------------------------
// Only numbers a student would write: up to four decimal places.
function digits(value) {
  if (typeof value === "number") return null;
  const scaled = op(value, "*", q(1000000n));
  if (scaled.d !== 1n || scaled.n > 10n ** 13n || scaled.n < -(10n ** 13n))
    return null;
  return String(num(value)).includes("e") ? null : String(num(value));
}
const isNumber = (n) => n.kind === "number";
const negative = (n) => isNumber(n) && num(n.value) < 0;
function write(node, inside = false) {
  switch (node.kind) {
    case "number": {
      const s = digits(node.value) ?? fail();
      const tex = s.replace(".", "{,}");
      return inside && negative(node) ? `(${tex})` : tex;
    }
    case "pi":
      return "\\pi";
    case "group":
      return isNumber(node.of) ? write(node.of, true) : `(${write(node.of)})`;
    case "over":
      return `\\frac{${write(node.top)}}{${write(node.bottom)}}`;
    case "root":
      return `\\sqrt{${write(node.of)}}`;
    case "power":
      return `${write(node.base, true)}^{${write(node.exponent)}}`;
    case "product":
      return node.items
        .map(
          ({ by, node: n }, i, all) =>
            (!i || (n.kind === "pi" && by === "*" && isNumber(all[i - 1].node))
              ? ""
              : by === "*"
                ? " \\cdot "
                : " \\div ") + write(n, i > 0),
        )
        .join("");
    default:
      return node.items
        .map(
          ({ minus, node: n }, i) =>
            (i ? (minus ? " - " : " + ") : minus ? "-" : "") + write(n, i > 0 || minus),
        )
        .join("");
  }
}
const say = (value) => {
  const s = digits(value) ?? fail();
  const [whole, part] = s.replace("-", "menos ").split(".");
  return whole.replace(/\d{5,}/, (n) => n.replace(/\B(?=(\d{3})+$)/g, ".")) + (part ? "," + part : "");
};
// --- one operation at a time --------------------------------------------
// "rough" is on only between two lines of which the last one is already an
// approximation: then 40 ÷ 9,8 is written as about 4,08 instead of skipped.
let rough = null;
const about = (value) => {
  const n = num(value);
  if (!rough || !Number.isFinite(n) || Math.abs(n) > 1e7) fail();
  rough.used = true;
  return decimal(String(Number(n.toFixed(Math.abs(n) >= 1 ? 2 : 4))));
};
const number = (value) => ({
  kind: "number",
  value: digits(value) === null ? about(value) : value,
});
const isFraction = (n) =>
  n.kind === "over" && isNumber(n.top) && isNumber(n.bottom);
function exactRoot(value) {
  const x = Math.sqrt(num(value));
  const r = decimal(String(Number(x.toFixed(4))));
  const back = op(r, "*", r);
  return back.n === value.n && back.d === value.d ? r : rough ? about(x) : fail();
}
// Replace the first pair whose result is a short number, left to right.
// The value as it is said, rounded in the same way as it is written.
const told = (value) =>
  digits(value) === null ? "aproximadamente " + say(about(value)) : say(value);
function pair(items) {
  for (let i = 0; i + 1 < items.length; i++) {
    const a = items[i],
      b = items[i + 1];
    try {
      if (isNumber(a.node) && isNumber(b.node)) {
        const divide = b.by === "/";
        if (a.by === "/" && i) continue;
        const value = op(a.node.value, divide ? "/" : "*", b.node.value);
        const done = number(value);
        return {
          items: [...items.slice(0, i), { by: a.by, node: done }, ...items.slice(i + 2)],
          words: `${say(a.node.value)} ${divide ? "dividido por" : "vezes"} ${say(b.node.value)} é ${told(value)}`,
        };
      }
      const [f, n] = isFraction(a.node) ? [a, b] : [b, a];
      if (isFraction(f.node) && isNumber(n.node) && a.by === "*" && b.by === "*") {
        const top = op(f.node.top.value, "*", n.node.value);
        const value = op(top, "/", f.node.bottom.value),
          done = number(value);
        const start =
          num(f.node.top.value) === 1
            ? say(n.node.value)
            : `${say(f.node.top.value)} vezes ${say(n.node.value)},`;
        return {
          items: [...items.slice(0, i), { by: "*", node: done }, ...items.slice(i + 2)],
          words: `${start} dividido por ${say(f.node.bottom.value)} é ${told(value)}`,
        };
      }
    } catch {
      // Not a short number. Another pair may be.
    }
  }
  return fail();
}
function reduce(node) {
  const words = [];
  const inner = (n) => {
    if (isNumber(n) || (node.kind === "product" && isFraction(n))) return n;
    const r = reduce(n);
    words.push(...r.words);
    return r.node;
  };
  const ready = (n) => isNumber(n) || (node.kind === "product" && isFraction(n));
  switch (node.kind) {
    case "group":
      if (isNumber(node.of)) return { node: node.of, words };
      return { node: unwrap({ kind: "group", of: inner(node.of) }), words };
    case "over":
      if (isFraction(node)) {
        const value = op(node.top.value, "/", node.bottom.value);
        return {
          node: number(value),
          words: [
            `${say(node.top.value)} dividido por ${say(node.bottom.value)} é ${told(value)}`,
          ],
        };
      }
      return {
        node: { kind: "over", top: inner(node.top), bottom: inner(node.bottom) },
        words,
      };
    case "root":
      if (isNumber(node.of)) {
        const value = exactRoot(node.of.value);
        return {
          node: number(value),
          words: [`a raiz quadrada de ${say(node.of.value)} é ${told(value)}`],
        };
      }
      return { node: { kind: "root", of: inner(node.of) }, words };
    case "power": {
      if (!isNumber(node.base))
        return { node: { ...node, base: inner(node.base) }, words };
      const n = num(node.exponent.value);
      const value = op(node.base.value, "^", node.exponent.value);
      const by =
        n === 2 ? "ao quadrado" : n === 3 ? "ao cubo" : `elevado a ${say(node.exponent.value)}`;
      return {
        node: number(value),
        words: [
          negative(node.base)
            ? `${say(node.base.value)}, ${by}, é ${told(value)}`
            : `${say(node.base.value)} ${by} é ${told(value)}`,
        ],
      };
    }
    case "product": {
      const last = node.items.filter((x) => x.node.kind === "pi" && x.by === "*");
      if (last.length) {
        const rest = node.items.filter((x) => !last.includes(x));
        if (rest[0]?.by !== "*" || (rest.length === 1 && isNumber(rest[0].node)))
          fail();
        const r = reduce(
          rest.length === 1 ? rest[0].node : { kind: "product", items: rest },
        );
        const items =
          r.node.kind === "product" ? r.node.items : [{ by: "*", node: r.node }];
        return {
          node: { kind: "product", items: [...items, ...last] },
          words: r.words,
        };
      }
      if (!node.items.every(({ node: n }) => ready(n)))
        return {
          node: {
            kind: "product",
            items: node.items.map((x) => ({ ...x, node: inner(x.node) })),
          },
          words,
        };
      const r = pair(node.items);
      return {
        node: r.items.length === 1 ? r.items[0].node : { kind: "product", items: r.items },
        words: [r.words],
      };
    }
    default: {
      if (!node.items.every(({ node: n }) => isNumber(n))) {
        const items = node.items.map((x) => ({ ...x, node: inner(x.node) }));
        // "-(2 + 3)" is now -5, there is nothing left to work out.
        const [{ minus, node: only }] = items;
        if (items.length === 1 && minus && isNumber(only) && num(only.value) >= 0)
          return { node: number(op(q(-1n), "*", only.value)), words };
        return { node: { kind: "sum", items }, words };
      }
      if (node.items.length === 1) {
        const [{ minus, node: only }] = node.items;
        const value = minus ? op(q(-1n), "*", only.value) : only.value;
        return { node: number(value), words: [`o oposto de ${say(only.value)} é ${told(value)}`] };
      }
      let value = q(0n);
      for (const { minus, node: n } of node.items)
        value = op(value, minus ? "-" : "+", n.value);
      return {
        node: number(value),
        words: [
          node.items
            .map(
              ({ minus, node: n }, i) =>
                (i ? (minus ? " menos " : " mais ") : minus ? "menos " : "") +
                say(n.value),
            )
            .join("") + ` é ${told(value)}`,
        ],
      };
    }
  }
}
const unwrap = (n) => (n.kind === "group" && isNumber(n.of) ? n.of : n);
// The lines between an expression and its value, without either of them.
export function between(tex, limit = 3, close = false) {
  const out = [];
  rough = close ? { used: false } : null;
  try {
    let node = typeof tex === "string" ? parse(tex) : tex;
    while (out.length < limit) {
      const r = reduce(node);
      if (isNumber(r.node)) break;
      const line = write(r.node);
      if (line === out.at(-1)?.tex) break;
      out.push({ tex: line, words: r.words, sign: rough?.used ? "\\approx" : "=" });
      node = r.node;
    }
  } catch {
    // Whatever was opened so far is exact. The rest stays as it was written.
  } finally {
    rough = null;
  }
  return out;
}
// Every operation of an expression down to its value, in words.
function toValue(node) {
  const words = [];
  for (let k = 0; !isNumber(node); k++) {
    if (k > 8) fail();
    const r = reduce(node);
    words.push(...r.words);
    node = r.node;
  }
  return { value: node.value, words };
}
export function worked(tex) {
  try {
    const { value, words } = toValue(parse(tex));
    return words.length ? { value: num(value), words: joined(words) } : null;
  } catch {
    return null;
  }
}
// "x = (5 ± 1)/2" is two calculations. Written in one line with both answers,
// it is the point where a learner gets lost. Each sign gets its own turn.
const both = /\\pm(?![a-zA-Z])|±/;
const named = /^\s*([a-zA-Z])(?:_\{?(\w+)\}?)?\s*=\s*(.+?)\s*$/;
export function openSigns(rows, limit) {
  const out = [];
  let extra = limit - rows.length;
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i],
      ink = row.kind === "math" ? typeset(row.ink) : "",
      head = both.test(ink) && ink.match(named);
    if (!head || (ink.match(/=/g) || []).length > 1) {
      out.push(row);
      continue;
    }
    try {
      // The answers may come in one line or in one line each.
      const answers = [];
      let used = 0;
      while (answers.length < 2 && rows[i + 1 + used]?.kind === "math") {
        const found = typeset(rows[i + 1 + used].ink)
          .split(/(?<!\\);(?:\\q?quad|\s)*|(?<!\\),(?![\d}])(?:\\[ ,;]|\\q?quad|\s)*|\\text\{\s*(?:ou|e)\s*\}|\s(?:ou|e)\s/)
          .map((s) => s.match(named));
        // "x_1 = (5 + 1)/2" is already worked out sign by sign. Leave it so.
        if (found.some((m) => !m || m[1] !== head[1] || !/^[-−]?\d(?:[\d.]|\{,\})*$/.test(m[3].trim()))) break;
        answers.push(...found.map((m) => ({ name: m[2], value: toValue(parse(m[3])).value })));
        used++;
      }
      if (answers.length !== 2 || (answers[0].name && answers[0].name === answers[1].name)) fail();
      const rest = rows.slice(i + 1, i + 1 + used),
        final = rest.at(-1);
      const branches = ["+", "-"].map((sign) => {
        const tex = head[3].replace(new RegExp(both, "g"), sign);
        return { tex, node: parse(tex), ...toValue(parse(tex)) };
      });
      const same = (a, b) => a.n === b.n && a.d === b.d;
      const order = [answers, answers.toReversed()].find((a) =>
        a.every((x, k) => same(x.value, branches[k].value)),
      );
      if (!order) {
        // A rounded answer stays as written. Another value is a wrong answer.
        const near = (x, b) => {
          const places = (String(num(x.value)).split(".")[1] || "").length;
          return Math.abs(num(x.value) - num(b.value)) <= 0.5 * 10 ** -places + 1e-9;
        };
        if ([answers, answers.toReversed()].some((a) => a.every((x, k) => near(x, branches[k])))) fail();
        throw Error("row");
      }
      const root = /\\sqrt/.test(head[3]) && both.test(head[3]);
      // With the root still open, say it once before splitting the signs.
      const plain = branches.map((b) => {
        let { node } = b;
        const said = [];
        if (root) {
          const open = (n) => {
            if (n.kind === "root") {
              const r = toValue(n);
              if (!said.length) said.push(...r.words);
              return { kind: "number", value: r.value };
            }
            if (n.kind === "sum" || n.kind === "product")
              return { ...n, items: n.items.map((x) => ({ ...x, node: open(x.node) })) };
            if (n.kind === "over") return { ...n, top: open(n.top), bottom: open(n.bottom) };
            if (n.kind === "group") return { ...n, of: open(n.of) };
            return n;
          };
          node = open(node);
        }
        return { node, said };
      });
      const adds = 1 + 4 - used - 1;
      if (extra < adds) fail();
      const cap = (s) => s[0].toUpperCase() + s.slice(1);
      const made = [];
      order.forEach((answer, k) => {
        const name = `${head[1]}_{${answer.name || k + 1}}`;
        const { node, said } = plain[k];
        const open = write(node);
        const first = said.length && k === 0 ? cap(said.join(" e ")) + ". " : "";
        const spoken = reading(open);
        if (!spoken) fail();
        made.push(
          {
            ...final,
            ink: `${name} = ${open}`,
            role: "method",
            highlight: false,
            speech: `${first}${k ? "Agora, com o sinal de menos" : (first ? "Com" : "Primeiro, com") + " o sinal de mais"}: ${spoken}.`,
          },
          {
            ...final,
            ink: `${name} = ${write({ kind: "number", value: answer.value })}`,
            role: k ? final.role : "method",
            highlight: k ? final.highlight : false,
            speech: cap(joined(toValue(node).words)) + ".",
            // When the line above already did the first operations.
            brief: "E " + toValue(node).words.at(-1) + ".",
          },
        );
      });
      if (made.some((r) => r.speech.length > 300 || r.ink.length > 200)) fail();
      extra -= adds;
      out.push(row, ...made);
      i += used;
    } catch (e) {
      if (e.message === "row") throw e;
      out.push(row);
    }
  }
  return out;
}
const joined = (words) =>
  words.length > 1 ? words.slice(0, -1).join(", ") + ", e " + words.at(-1) : words[0] || "";
// How a teacher says a formula out loud: "x é 5 mais 1, tudo dividido por 2".
const parts = "meio,um terço,um quarto,um quinto,um sexto,um sétimo,um oitavo,um nono,um décimo".split(",");
export function reading(tex) {
  // Listening has no brackets. A group is announced ("o resultado de ...") and
  // has to be the last thing said, or else the whole side starts with it and
  // goes on with "tudo". Anything that could be heard in two ways has no
  // reading, and the caller uses a neutral sentence.
  const loose = (n) => n.kind === "sum" || (n.kind === "group" && loose(n.of));
  const named = (n) => isFraction(n) && num(n.top.value) === 1 && !!parts[num(n.bottom.value) - 2];
  const chained = (n) =>
    loose(n) || n.kind === "product" || (n.kind === "over" && !named(n)) || (n.kind === "group" && chained(n.of));
  const core = (n) => (n.kind === "group" ? core(n.of) : n);
  // "after": something else is still going to be said on this side.
  const result = (n, after) => (after ? fail() : "o resultado de " + voice(core(n), false, true));
  function voice(n, after, whole = false) {
    switch (n.kind) {
      case "number":
        return say(n.value);
      case "letter":
        return n.name.replace("_", " ");
      case "pi":
        return "pi";
      case "group":
        return voice(n.of, after, whole);
      case "over": {
        if (named(n)) return parts[num(n.bottom.value) - 2];
        const top = loose(n.top)
          ? whole
            ? voice(core(n.top), false, true) + ", tudo"
            : fail()
          : voice(n.top, true);
        return (
          top + (chained(n.bottom) ? " dividido pelo resultado de " + (after ? fail() : voice(core(n.bottom), false, true)) : " dividido por " + voice(n.bottom, after))
        );
      }
      case "root":
        return chained(n.of)
          ? "a raiz quadrada do resultado de " + (after ? fail() : voice(core(n.of), false, true))
          : "a raiz quadrada de " + voice(n.of, after);
      case "power": {
        const e = n.exponent.kind === "number" ? num(n.exponent.value) : null;
        const name = e === 2 ? "ao quadrado" : e === 3 ? "ao cubo" : null;
        // (-5)² is not -5²: the sign belongs to the base.
        if (negative(n.base))
          return say(n.base.value) + " entre parênteses, " + (name || "elevado a " + voice(n.exponent, true)) + (after ? "," : "");
        if (chained(n.base) || n.base.kind === "power") {
          if (whole) return voice(core(n.base), false, true) + ", tudo " + (name || "elevado a " + voice(n.exponent, after));
          if (after) fail();
          if (!name)
            return `a potência de base ${voice(core(n.base), true, true)} e expoente ${voice(n.exponent, false)}`;
          return (e === 2 ? "o quadrado d" : "o cubo d") + result(n.base, false);
        }
        if (chained(n.exponent)) return voice(n.base, true) + " elevado ao resultado de " + (after ? fail() : voice(core(n.exponent), false, true));
        return voice(n.base, true) + " " + (name || "elevado a " + voice(n.exponent, after));
      }
      case "product":
        // "(n − 1) · r" in the middle of a side: "o produto de n menos 1 por r".
        if (!whole && !after && n.items.length === 2 && n.items[1].by === "*" && loose(n.items[0].node) && !chained(n.items[1].node))
          return `o produto de ${voice(core(n.items[0].node), true, true)} por ${voice(n.items[1].node, false)}`;
        return n.items
          .map(({ by, node }, i, all) => {
            const more = after || i < all.length - 1;
            if (!i) return loose(node) ? (whole ? voice(core(node), false, true) + ", tudo" : fail()) : voice(node, more);
            const word = by === "*" ? " vezes " : " dividido ";
            const apart = loose(node) || (by === "/" && chained(node));
            return word + (apart ? (by === "*" ? "" : "pel") + (more ? fail() : "o resultado de " + voice(core(node), false, true)) : (by === "*" ? "" : "por ") + voice(node, more));
          })
          .join("");
      default:
        return n.items
          .map(({ minus, node }, i, all) => {
            const more = after || i < all.length - 1;
            const sign = i ? (minus ? " menos " : " mais ") : minus ? "menos " : "";
            return sign + (loose(node) || (minus && !i && chained(node)) ? result(node, more) : voice(node, more));
          })
          .join("");
    }
  }
  try {
    return voice(parse(tex, "names"), false, true);
  } catch {
    return null;
  }
}
// ---------------------------------------------------------------------------
const single = (tex) =>
  /^\s*[-−]?\d[\d.]*(?:(?:\{,\}|,)\d+)?\s*(?:(?:\\[,;! ]|~|\s)*(?:\\(?:text|mathrm|operatorname)\{[^{}]*\}|[a-zA-Z°%/]+|\\%)(?:\^\{?-?\d\}?|[²³])?(?:\/[a-zA-Z]+(?:\^\{?\d\}?|[²³])?)?)*\s*$/.test(
    tex,
  );
const result = (tex) =>
  single(tex) || /^-?[\d.,{}]*\s*π$/.test(plainText(tex));
const sides = (row) => {
  if (row.kind !== "math") return null;
  const parts = row.ink.split(/(=|\\approx(?![a-zA-Z])|≈)/);
  // "A = 4π cm² ≈ 12,6 cm²" states one result in two ways.
  return parts.length === 3 || (parts.length === 5 && parts[1] === "=" && parts[3] !== "=")
    ? {
        left: parts[0].trim(),
        sign: parts[1],
        right: parts[2].trim(),
        more: parts.length > 3,
      }
    : null;
};
// What the board already says about each letter: "r = 3 cm", "A_b = 36".
function givens(rows) {
  const values = new Map();
  for (const row of rows)
    for (const [, name, whole, part] of row.ink.matchAll(
      /(?<![a-zA-Z\\{_])([a-zA-Z](?:_(?:[a-zA-Z0-9]|\{[a-zA-Z0-9]+\}))?)\s*=\s*([-−]?\d+(?:\.\d{3})*)((?:\{,\}|,|\.)\d+)?(?![\d]*\s*(?:[-−+^(*·×÷/]|\\(?:cdot|times|div|pi|frac|sqrt)))/g,
    ))
      values.set(
        name.replace(/[{}]/g, ""),
        op(
          q(/^[-−]/.test(whole) ? -1n : 1n),
          "*",
          decimal(
            whole.replace(/[-−.]/g, "") +
              (part ? "." + part.replace(/\D/g, "") : ""),
          ),
        ),
      );
  return values;
}
// From "V = πr²h" and the values on the board to "V = π · 3² · 10". Only when
// the lesson goes on to a result that this line really gives.
function substitution(before, now) {
  // The numbers are already in place. There is nothing to add.
  if (before.some((r) => sides(r)?.left === now.left && numeric(sides(r).right)))
    return null;
  const rule = before.findLast((r) => sides(r)?.left === now.left);
  if (!rule) return null;
  try {
    const used = new Map(),
      node = parse(sides(rule).right, givens(before), used);
    const tex = write(node);
    const value = plainText(now.right);
    if (used.size && arithmetic(`${tex} ${now.sign} ${value}`)?.ok)
      return { node, tex, used };
  } catch {
    // Some letter has no value yet, or the notation is not a plain formula.
  }
  return null;
}
const numeric = (s) => {
  try {
    parse(
      s
        .replace(/\\(?:text|mathrm)\{[^{}]*\}(?:\^\{?-?\d\}?|[²³])?/g, " ")
        .replace(
          /(\d)\s*(?:km|cm|mm|kg|mg|mL|min|[mshgLNJW])(?:\/[a-z]+)?(?:\^\{?\d\}?|[²³])?(?![a-zA-Z])/g,
          "$1 ",
        ),
    );
    return /\d/.test(s);
  } catch {
    return false;
  }
};
// The number of a result without its unit.
const plainText = (s) =>
  s
    .replace(/\\(?:[,;! ]|q?quad)/g, " ")
    .replace(/\\(?:text|mathrm)\{[^{}]*\}(?:\^\{?-?\d\}?|[²³])?/g, " ")
    .replace(/(\d|\\pi|π)\s*[a-zA-Z]+(?:\/[a-zA-Z]+)?(?:\^\{?-?\d\}?|[²³])?\s*$/, "$1")
    .replace(/\\pi/g, "π")
    .trim();
// "m" and "M" sound the same, so say which one when both are around.
const spokenName = (name, all) => {
  const other =
    name === name.toLowerCase() ? name.toUpperCase() : name.toLowerCase();
  return (
    name.replace("_", " ") +
    (other !== name && all.includes(other)
      ? name === name.toLowerCase()
        ? " minúsculo"
        : " maiúsculo"
      : "")
  );
};
const phrase = (words, first) =>
  (first ? "Primeiro, " : "Depois, ") +
  (words.length > 1
    ? words.slice(0, -1).join(", ") + " e " + words.at(-1)
    : words[0]) +
  ".";
// In a solved exercise the final check stays short: its calculation is the one
// that was just explained, read backwards.
export function workOut(rows, limit, kind) {
  const brief = kind === "solve" ? ["setup", "verify"] : ["setup"];
  const out = [];
  let room = limit - rows.length;
  for (const [i, row] of rows.entries()) {
    const now = sides(row),
      next = rows[i + 1] && sides(rows[i + 1]);
    let steps = [],
      head;
    if (room > 0 && !brief.includes(row.role) && now) {
      const missing = result(now.right) && substitution(out, now);
      if (missing && room > 0) {
        const names = [...missing.used].map(
          ([name, value]) =>
            `${spokenName(name, [...missing.used.keys()])} vale ${say(value)}`,
        );
        const speech =
          "Trocamos as letras pelos números: " +
          (names.length > 1
            ? names.slice(0, -1).join(", ") + " e " + names.at(-1)
            : names[0]) +
          ".";
        const add = [
          { ink: `${now.left} = ${missing.tex}`, speech },
          ...between(missing.node, Math.min(3, room - 1))
            .filter((s) => plainText(s.tex) !== plainText(now.right))
            .map((s, k) => ({
              ink: `${now.left} = ${s.tex}`,
              speech: phrase(s.words, k === 0),
            })),
        ];
        for (const { ink, speech } of add)
          out.push({
            ...row,
            ink,
            speech,
            role: row.role === "verify" ? "verify" : "method",
            highlight: false,
          });
        room -= add.length;
        out.push(row);
        continue;
      }
      if (!now.more && single(now.right) && arithmetic(row.ink)?.ok) {
        // 1/3 · 36 · 10 = 120
        steps = between(now.left, Math.min(3, room));
        head = null;
      } else if (
        // V = 1/3 · 36 · 10, and the next line is already V = 120
        next &&
        next.left === now.left &&
        result(next.right) &&
        arithmetic(now.right + next.sign + next.right)?.ok
      ) {
        steps = between(now.right, Math.min(3, room), next.sign !== "=" || !!arithmetic(now.right + next.sign + next.right)?.rounded);
        head = now.left;
      }
    }
    if (!steps.length) {
      out.push(row);
      continue;
    }
    // Every new line has to close on its own before it is shown.
    const from = head === null ? now.left : now.right;
    if (
      steps.some(
        (s, k) =>
          arithmetic((k ? steps[k - 1].tex : from) + ` ${s.sign || "="} ` + s.tex)?.ok !== true,
      ) ||
      steps.some((s, k) => phrase(s.words, !k).length > 300 || s.tex.length > 200)
    ) {
      out.push(row);
      continue;
    }
    room -= steps.length;
    const step = (ink, words, k) => ({
      ...row,
      ink,
      role: row.role === "verify" ? "verify" : "method",
      highlight: false,
      speech: phrase(words, k === 0),
    });
    if (head !== null) {
      out.push(row);
      steps.forEach((s, k) => out.push(step(`${head} ${s.sign || "="} ${s.tex}`, s.words, k)));
      if (rows[i + 1].brief) rows[i + 1].speech = rows[i + 1].brief;
      continue;
    }
    let left = now.left;
    steps.forEach((s, k) => {
      const line = step(`${left} = ${s.tex}`, s.words, k);
      if (k === 0 && row.role !== "result") line.role = row.role;
      out.push(line);
      left = s.tex;
    });
    out.push({
      ...row,
      ink: `${left} ${now.sign} ${now.right}`,
      role: ["result", "verify"].includes(row.role) ? row.role : "method",
    });
  }
  for (const row of out) delete row.brief;
  return out;
}
