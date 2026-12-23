// A small closed expression grammar for the board. No expansion, identifiers,
// dynamic functions or user code. Unknown syntax deliberately yields no verdict.
// Preserve exact decimal and rational arithmetic until a real function is used.
const unknown = () => {
  throw Error("unsupported");
};
const invalid = () => {
  throw Error("domain");
};
export function q(n, d = 1n) {
  if (!d || n.toString().length > 280 || d.toString().length > 280) unknown();
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  let a = n < 0n ? -n : n,
    b = d;
  while (b) {
    const r = a % b;
    a = b;
    b = r;
  }
  return { n: n / a, d: d / a };
}
export const num = (x) => (typeof x === "number" ? x : Number(x.n) / Number(x.d));
export function decimal(s) {
  const [mantissa, power = "0"] = s.toLowerCase().split("e");
  const places = (mantissa.split(".")[1]?.length || 0) - Number(power);
  if (Math.abs(places) > 120) unknown();
  const n = BigInt(mantissa.replace(".", ""));
  return places > 0
    ? q(n, 10n ** BigInt(places))
    : q(n * 10n ** BigInt(-places));
}
export function op(a, s, b) {
  const x = num(a),
    y = num(b);
  if (s === "/" && !y) unknown();
  if (s === "^" && Math.abs(y) > 120) unknown();
  if (typeof a !== "number" && typeof b !== "number") {
    if (s === "+") return q(a.n * b.d + a.d * b.n, a.d * b.d);
    if (s === "-") return q(a.n * b.d - a.d * b.n, a.d * b.d);
    if (s === "*") return q(a.n * b.n, a.d * b.d);
    if (s === "/") return q(a.n * b.d, a.d * b.n);
    if (s === "^" && b.d === 1n) {
      const p = BigInt(Math.abs(y));
      if (
        Math.max(a.n.toString().length, a.d.toString().length) * Number(p) >
        300
      )
        unknown();
      return y < 0 ? q(a.d ** p, a.n ** p) : q(a.n ** p, a.d ** p);
    }
  }
  const z =
    s === "+"
      ? x + y
      : s === "-"
        ? x - y
        : s === "*"
          ? x * y
          : s === "/"
            ? x / y
            : x ** y;
  if (!Number.isFinite(z)) unknown();
  return z;
}
// Quantities carry their dimension, so m ÷ s is a speed and cm × cm an area.
// A plain object per base unit: { m: 1, s: -1 }. "null" means a bare number.
const base = {
  km: [{ m: 1 }, "1000"],
  dm: [{ m: 1 }, "1/10"],
  cm: [{ m: 1 }, "1/100"],
  mm: [{ m: 1 }, "1/1000"],
  m: [{ m: 1 }, "1"],
  h: [{ s: 1 }, "3600"],
  min: [{ s: 1 }, "60"],
  s: [{ s: 1 }, "1"],
  kg: [{ g: 1 }, "1000"],
  mg: [{ g: 1 }, "1/1000"],
  g: [{ g: 1 }, "1"],
  // A litre is a volume. It has to agree with cubic lengths.
  mL: [{ m: 3 }, "1/1000000"],
  L: [{ m: 3 }, "1/1000"],
  // In grams, metres and seconds.
  kWh: [{ g: 1, m: 2, s: -2 }, "3600000000"],
  Wh: [{ g: 1, m: 2, s: -2 }, "3600000"],
  kW: [{ g: 1, m: 2, s: -3 }, "1000000"],
  J: [{ g: 1, m: 2, s: -2 }, "1000"],
  W: [{ g: 1, m: 2, s: -3 }, "1000"],
};
const symbol = "(?:kWh|Wh|kW|km|kg|cm|mm|min|mL|mg|dm|m|h|s|g|L|J|W)";
const exponent = "(?:\\^(?:-?\\d|\\(-?\\d\\)))?";
const unitToken = `${symbol}${exponent}(?:/${symbol}${exponent})*(?![a-zA-Z])`;
const token = new RegExp(
  `(\\s*)(?:(\\d+(?:\\.\\d+)?(?:e[+-]?\\d+(?![a-zA-Z]))?)|(${unitToken})|(pi|sqrt|abs)|([()+*^!/%-]))`,
  "y",
);
const ratio = (s) => {
  const [n, d = "1"] = s.split("/");
  return q(BigInt(n), BigInt(d));
};
const same = (a, b) =>
  [...new Set([...Object.keys(a), ...Object.keys(b)])].every(
    (k) => (a[k] || 0) === (b[k] || 0),
  );
const merge = (a, b, sign) => {
  const out = { ...a };
  for (const k in b) out[k] = (out[k] || 0) + sign * b[k];
  return out;
};
function readUnit(text) {
  let dim = {},
    factor = q(1n);
  for (const [i, part] of text.split("/").entries()) {
    const [name, exp = "1"] = part.split("^");
    const n = Number(exp.replace(/[()]/g, ""));
    const [d, f] = base[name];
    for (let k = 0; k < Math.abs(n); k++) {
      const sign = (i ? -1 : 1) * Math.sign(n);
      dim = merge(dim, d, sign);
      factor = op(factor, sign > 0 ? "*" : "/", ratio(f));
    }
  }
  return { dim, factor };
}
// "convert" gives the physical value. Without it the numbers are taken as
// written, for a line that leaves out the unit on one of its sides.
function evaluate(s, convert = true) {
  const terms = [];
  token.lastIndex = 0;
  while (token.lastIndex < s.trimEnd().length) {
    const m = token.exec(s);
    if (!m || terms.length > 100) unknown();
    const [, space, number, unit, name, sign] = m;
    terms.push({ text: number || unit || name || sign, number, unit, space });
  }
  if (!terms.length) unknown();
  let i = 0,
    marks = { units: 0, letters: 0, mixed: new Set(), loose: false },
    factors = [];
  const is = (c) => terms[i]?.text === c && !terms[i].unit;
  const eat = (c) => is(c) && ++i;
  const bare = (x) => ({ x, dim: null });
  function atom() {
    const t = terms[i];
    if (!t) unknown();
    let v;
    if (eat("(")) {
      v = sum();
      if (!eat(")")) unknown();
    } else if (eat("pi")) v = bare(Math.PI);
    else if (eat("sqrt") || eat("abs")) {
      const fn = t.text;
      if (!is("(")) unknown();
      const inner = atom(),
        n = num(inner.x);
      if (fn === "sqrt" && n < 0) invalid();
      if (fn === "abs") v = { x: Math.abs(n), dim: inner.dim };
      else {
        const dim = inner.dim && { ...inner.dim };
        for (const k in dim) {
          if (dim[k] % 2) unknown();
          dim[k] /= 2;
        }
        v = { x: Math.sqrt(n), dim };
      }
    } else if (t.number) {
      i++;
      v = bare(decimal(t.text));
    } else unknown();
    if (eat("!")) {
      const n = num(v.x);
      if (v.dim || !Number.isInteger(n) || n > 100 || n < 0) unknown();
      let fac = 1n;
      for (let k = 2n; k <= n; k++) fac *= k;
      v = bare(q(fac));
    }
    while (eat("%")) v = { ...v, x: op(v.x, "/", q(100n)) };
    return v;
  }
  function raised(alone = false) {
    if (eat("-")) {
      const v = raised(alone);
      return { ...v, x: op(q(-1n), "*", v.x) };
    }
    if (eat("+")) return raised(alone);
    let v = atom();
    if (eat("^")) {
      const e = raised(true);
      if (e.dim) unknown();
      const n = num(e.x);
      const dim = v.dim && { ...v.dim };
      for (const k in dim) {
        dim[k] *= n;
        if (!Number.isInteger(dim[k])) unknown();
      }
      v = { x: op(v.x, "^", e.x), dim };
    }
    // In "10^8 m/s" the unit belongs to the power, not to its exponent.
    return alone ? v : measured(v);
  }
  // A unit binds to its number before any other operation. "3 h 20 min" is
  // a single duration.
  function measured(v) {
    if (!terms[i]?.unit) return v;
    if (v.dim) unknown();
    const t = terms[i++];
    const { dim, factor } = readUnit(t.text);
    marks.units++;
    // "2h = 10" may well be an equation in h.
    if (!t.space && /^[a-zA-Z]$/.test(t.text)) marks.letters++;
    marks.mixed.add(t.text);
    let out = { x: convert ? op(v.x, "*", factor) : v.x, dim };
    if (/^(?:h|min)$/.test(t.text) && terms[i]?.number && terms[i + 1]?.unit) {
      if (!same(readUnit(terms[i + 1].text).dim, { s: 1 })) unknown();
      const next = measured(bare(decimal(terms[i++].text)));
      out = { x: op(out.x, "+", next.x), dim };
      marks.loose = true;
    }
    return out;
  }
  function product() {
    let v = raised();
    while (is("*") || is("/")) {
      const s = terms[i++].text;
      // "1/2 h" is half an hour, not the inverse of two hours.
      if (s === "/" && !v.dim && terms[i]?.number && terms[i + 1]?.unit) {
        const w = raised(true);
        v = measured({ x: op(v.x, "/", w.x), dim: null });
        continue;
      }
      const w = raised();
      // A bare factor beside a quantity can be an instruction to convert.
      if (!v.dim !== !w.dim) factors.push(v.dim ? [s, w.x] : ["*", v.x]);
      v = {
        x: op(v.x, s, w.x),
        dim:
          v.dim || w.dim
            ? merge(v.dim || {}, w.dim || {}, s === "*" ? 1 : -1)
            : null,
      };
    }
    return v;
  }
  function sum() {
    let v = product();
    while (is("+") || is("-")) {
      const s = terms[i++].text,
        w = product();
      if (v.dim && w.dim && !same(v.dim, w.dim)) {
        if (marks.letters === marks.units) unknown();
        throw Error("units");
      }
      // "2 m + 3 = 5 m" leaves a unit out.
      if (!v.dim !== !w.dim) marks.loose = true;
      v = { x: op(v.x, s, w.x), dim: v.dim || w.dim };
    }
    return v;
  }
  const v = sum();
  if (i !== terms.length || !Number.isFinite(num(v.x))) unknown();
  return { ...v, ...marks, factors };
}
// Drop binary noise, or sin 30° would differ from 0.5.
const real = (x) => String(Number(x.toFixed(14)));
function normalize(raw, plain) {
  let s = raw
    .trim()
    .replace(/−/g, "-")
    .replace(/×|·|\\(?:times|cdot)\s*/g, "*")
    .replace(/÷|\\div/g, "/")
    .replace(/\\approx/g, "≈")
    .replace(/\\(?:leq?|geq?)\b/g, (m) => (m.startsWith("\\l") ? "≤" : "≥"))
    .replace(/>=/g, "≥")
    .replace(/<=/g, "≤")
    .replace(/\\(?:left|right|,|;|!|quad\b| )/g, " ")
    .replace(/\\(?:text|mathrm)\{([^{}]*)\}/g, " $1 ")
    .replace(/R\\?\$/g, "")
    .replace(/\\%/g, "%")
    .replace(/%\s+de\s+/gi, "%*")
    .replace(/(\d)\s+:\s+(?=\d)/g, "$1/")
    .replace(/\{,\}/g, ",")
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/(?<=\d)[ \u00a0](?=\d{3}(?:\D|$))/g, "");
  if (!plain && /\b[1-9]\d{0,2}(?:\.\d{3})+\b/.test(s)) {
    // One isolated dot could be a decimal or a grouping mark.
    if (!/,/.test(s) && (s.match(/\.\d{3}\b/g) || []).length === 1) return null;
    s = s.replace(/(?<=\d)\.(?=\d{3}(?:\D|$))/g, "");
  }
  s = s
    .replace(/(?<=\d),(?=\d)/g, ".")
    .replace(/(\d)\s*\\(?=[dt]?frac\b)/g, "$1+\\");
  for (let i = 0; i < 6; i++) {
    const next = s
      .replace(/\\[dt]?frac\{([^{}]+)\}\{([^{}]+)\}/g, "(($1)/($2))")
      .replace(/\\sqrt\{([^{}]+)\}/g, "sqrt($1)")
      .replace(/\^\{([^{}]+)\}/g, "^($1)");
    if (next === s) break;
    s = next;
  }
  // "\text{cm}^3" is the unit cm³, not a number raised to 3.
  s = s.replace(/\s+\^/g, "^");
  s = s
    .replace(/\\sqrt\[(\d+)\]\{(\d+(?:\.\d+)?)\}/g, "($2^(1/$1))")
    .replace(/\\binom\{(\d+)\}\{(\d+)\}/g, "($1!/(($1-$2)!*$2!))")
    .replace(/\\log_\{(\d+)\}\s*(\d+)/g, (m, base, n) =>
      Number(base) > 1 && Number(n) > 0
        ? real(Math.log(+n) / Math.log(+base))
        : m,
    )
    .replace(/\\(sin|cos|tan)\s*(-?\d+)\^\\circ/g, (m, fn, x) =>
      Math.abs(+x) <= 3600 ? real(Math[fn]((+x * Math.PI) / 180)) : m,
    );
  return s
    .replace(/\\pi(?![a-zA-Z])|π/g, "pi")
    .replace(/(\d|\)|pi)\s*(?=\(|pi|sqrt|abs)/g, "$1*");
}
const close = (a, b) =>
  typeof a !== "number" && typeof b !== "number"
    ? a.n === b.n && a.d === b.d
    : Math.abs(num(a) - num(b)) <=
      Number.EPSILON * 16 * Math.max(Math.abs(num(a)), Math.abs(num(b)));
// One rounding place of the number as displayed, in its own unit.
function rounding(right, relation, convert) {
  const m = right
    .trim()
    .match(new RegExp(`^-?\\d+(?:\\.(\\d+))?\\s*(%|${unitToken})?$`));
  if (!m || !(m[1] || relation === "≈")) return 0;
  const size = !m[2]
    ? 1
    : m[2] === "%"
      ? 0.01
      : convert
        ? num(readUnit(m[2]).factor)
        : 1;
  return size * (0.5 + Number.EPSILON * 8) * 10 ** -(m[1]?.length || 0);
}
// Is b a higher power of the only quantity in a, as m² is of m?
const power = (a, b) => {
  const [k, ...rest] = Object.keys(a).filter((k) => a[k]);
  return !!k && !rest.length && b[k] > a[k] && same({ [k]: b[k] }, b);
};
function verdict(a, b, relation, margin) {
  const x = num(a),
    y = num(b),
    equal = close(a, b),
    rounded = !equal && margin > 0 && Math.abs(x - y) <= margin;
  const ok = {
    "<": x < y,
    ">": x > y,
    "≤": x < y || equal,
    "≥": x > y || equal,
  }[relation];
  return {
    left: x,
    right: y,
    ok: ok ?? (equal || rounded),
    ...(ok === undefined && rounded ? { rounded: true } : {}),
  };
}
// Written maths often leaves a unit out, or uses a letter that is also a
// unit. A refusal needs a single possible reading. Otherwise there is no
// verdict and the reviewer, who reads the whole step, decides.
function compare(left, right, relation) {
  const percent = /[*]\s*100$/.test(left.trim()) && /%\s*$/.test(right);
  if (percent) right = right.replace("%", "");
  const a = evaluate(left),
    b = evaluate(right);
  const units = a.units + b.units;
  const literal = () =>
    verdict(a.x, b.x, relation, rounding(right, relation, true));
  let result;
  if (!units) result = literal();
  else if (a.units && b.units && !a.loose && !b.loose) {
    const dims = same(a.dim || {}, b.dim || {});
    result = dims ? literal() : { ok: false, units: true };
    const written = () =>
      close(evaluate(left, false).x, evaluate(right, false).x);
    // "2 m × 3 = 6 m²" leaves out the unit of the second side.
    if (!dims && a.factors.length && power(a.dim, b.dim) && written())
      unknown();
    // "5 m/s × 3,6 = 18 km/h" tells how to convert. The factor is exactly
    // what separates the two units, so it is not a statement about 18 m/s.
    if (
      !result.ok &&
      dims &&
      written() &&
      a.factors.some(([s, k]) => close(op(a.x, s === "*" ? "/" : "*", k), b.x))
    )
      unknown();
  } else {
    // A unit is missing somewhere, or it is a compound duration.
    const dims = !a.dim || !b.dim || same(a.dim, b.dim);
    if (!dims) result = { ok: false, units: true };
    else {
      if (a.dim && b.dim) result = literal();
      else if ([a, b].some((v) => v.dim && same(v.dim, {}))) result = literal();
      if (!result?.ok) {
        const written = verdict(
          evaluate(left, false).x,
          evaluate(right, false).x,
          relation,
          rounding(right, relation, false),
        );
        // Numbers in different units cannot be compared as written.
        const scale = [a, b].every((v) => v.mixed.size <= 1);
        if (written.ok && scale) result = written;
        else if (!result) {
          if (!scale) unknown();
          result = written;
        }
      }
    }
  }
  if (result.ok) return result;
  // Every "unit" is one letter glued to a number: they may be variables.
  if (units && a.letters + b.letters === units) unknown();
  if (!result.units && "=≈".includes(relation)) {
    const { left: x, right: y } = result,
      gap = Math.abs(x - y),
      place = 2 * rounding(right, "≈", a.units && b.units);
    // "2/3 = 0,666" cuts the decimals instead of rounding them.
    if (/\.\d/.test(right) && gap < place && Math.abs(y) < Math.abs(x))
      unknown();
    // "12345 ≈ 12000" rounds to the thousands.
    const zeros = right.match(/^\s*\d*[1-9](0+)(?![\d.])/)?.[1].length || 0;
    if (
      relation === "≈" &&
      (gap <= 0.005 * Math.max(Math.abs(x), Math.abs(y)) ||
        gap <= (place / 2) * 10 ** zeros)
    )
      unknown();
  }
  // Statements often fix their own value for pi.
  if (/pi/.test(left + right))
    for (const value of ["3.14", "3.1", "3", "22/7"]) {
      const [l, r] = [left, right].map((s) => s.replace(/pi/g, `(${value})`));
      if (compare(l, r, relation).ok) unknown();
    }
  return result;
}
function agrees(left, right) {
  try {
    return compare(left, right, "=").ok;
  } catch {
    return false;
  }
}
// "5.500" alone may be read in two ways. A calculation that closes in one of
// them is right. It is only wrong if it closes in neither.
const lonely = /(?<![\d.,])([1-9]\d{0,2})\.(\d{3})(?![\d.])/g;
export function arithmetic(raw, plain = false) {
  if (!plain && typeof raw === "string" && raw.length <= 360 && !/\d\{?,\}?\d/.test(raw) && (raw.match(lonely) || []).length === 1) {
    const grouped = arithmetic(raw.replace(lonely, "$1$2"), true),
      decimal = arithmetic(raw.replace(lonely, "$1,$2"), true);
    if (grouped?.ok || decimal?.ok) return grouped?.ok ? grouped : decimal;
    return /[-+*/^÷×·−]|\\(?:times|cdot|div|[dt]?frac|sqrt)/.test(raw) &&
      grouped?.ok === false &&
      decimal?.ok === false
      ? grouped
      : null;
  }
  if (
    typeof raw !== "string" ||
    raw.length > 360 ||
    !/[=<>≈≤≥]|\\(?:approx|ge|le)/.test(raw)
  )
    return null;
  const s = normalize(raw, plain);
  if (!s) return null;
  const terms = s.split(/([=<>≤≥≈])/);
  let checked = null;
  for (let i = 1; i < terms.length; i += 2) {
    try {
      const c = compare(terms[i - 1], terms[i + 1], terms[i]);
      if (!c.ok) {
        // "18 km/h = 18 ÷ 3,6 = 5 m/s" is right from end to end. A middle
        // term without its unit is a way of writing, if it also agrees with
        // its other neighbour.
        const plain = (t) => !/[a-zA-Z]/.test(t.replace(/pi|sqrt|abs/g, ""));
        const next = terms[i + 3],
          previous = terms[i - 3];
        if (
          ((next && plain(terms[i + 1]) && agrees(terms[i + 1], next)) ||
            (previous &&
              plain(terms[i - 1]) &&
              agrees(previous, terms[i - 1]))) &&
          agrees(terms[0], terms.at(-1))
        )
          continue;
        return c;
      }
      checked = c;
    } catch (e) {
      if (e.message === "domain") return { ok: false, domain: true };
      if (e.message === "units") return { ok: false, units: true };
    }
  }
  return checked;
}

// "value U × factor = value V" is a common way of instructing a change
// of unit, but read literally the units are counted twice. Only convert it
// into a labelled arrow when both quantities and the factor agree exactly.
export function unitConversion(raw) {
  if (
    typeof raw !== "string" ||
    raw.length > 220 ||
    !/[×·÷*/]|\\(?:times|div|cdot|xrightarrow)/u.test(raw)
  )
    return;
  const normalized = normalize(raw, false);
  if (!normalized || /\d\s+\d/.test(normalized)) return;
  const line = normalized.replace(/\s+/g, "").replace(/\^\(([23])\)/g, "^$1");
  const arrow = line.includes("\\xrightarrow");
  const form = arrow
    ? line.replace(/\\xrightarrow\{([*/]\d+(?:\.\d+)?)\}/, "$1=")
    : line;
  const parts = form.match(
    /^([-+]?\d+(?:\.\d+)?)([A-Za-z]+(?:\/[A-Za-z]+)?(?:\^[23])?)([*/])(\d+(?:\.\d+)?)=([-+]?\d+(?:\.\d+)?)([A-Za-z]+(?:\/[A-Za-z]+)?(?:\^[23])?)$/,
  );
  if (!parts) return;
  const [, a, from, op, factor, b, to] = parts;
  const whole = new RegExp(`^${unitToken}$`);
  if (from === to || ![from, to].every((u) => whole.test(u))) return;
  const value = arithmetic(a + op + factor + "=" + b, true);
  const physical = arithmetic(a + " " + from + "=" + b + " " + to, true);
  const scale = arithmetic(
    op === "*"
      ? "1 " + from + "=" + factor + " " + to
      : factor + " " + from + "=1 " + to,
    true,
  );
  const ok = [value, physical, scale].every((x) => x?.ok && !x.rounded);
  if (!ok)
    return arrow || (value?.ok && physical?.ok && !scale?.ok)
      ? { check: { ok: false, units: true } }
      : undefined;
  const decimal = (s) => s.replace(".", "{,}");
  const unit = (s) => {
    const [name] = s.split("^");
    return "\\,\\mathrm{" + name + "}" + s.slice(name.length);
  };
  const ink =
    decimal(a) +
    unit(from) +
    "\\xrightarrow{" +
    (op === "*" ? "\\times " : "\\div ") +
    decimal(factor) +
    "}" +
    decimal(b) +
    unit(to);
  return {
    ink,
    check: { ...physical, conversion: true, factor: Number(factor) },
  };
}
