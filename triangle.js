import { verbalNumber } from "./claims.js";
import { corner } from "./geometry.js";

const fold = (s) =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ");
const unit =
  "(?:quilometros?|centimetros?|milimetros?|decimetros?|metros?|km|cm|mm|dm|m)";
const number = String.raw`(?:\d+(?:[.,]\d+)?|(?:vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa)(?: e (?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove))?|[a-z]+)`;
const quantity = (key = "") =>
  "(?<n" +
  key +
  ">" +
  number +
  ")(?:\\s*(?<unit" +
  key +
  ">" +
  unit +
  "))?(?![a-z0-9]|[.,][0-9]|\\s*(?:[°²³%/^*×+]|vezes\\b|graus\\b|anos\\b|segundos\\b|horas\\b|quilos\\b|mil\\b|virgula\\b))";
const amount = quantity();
const link = String.raw`\s*(?:(?:mede|medindo|com comprimento de|de comprimento|com|de|tem|vale|igual a|=|:)\s*)?`;
const close = (a, b) => Math.abs(a - b) < 1e-7 * Math.max(a, b);
const conversion = (u) =>
  !u
    ? 1
    : /^(quilometro|km)/.test(u)
      ? 1000
      : /^(centimetro|cm)/.test(u)
        ? 0.01
        : /^(milimetro|mm)/.test(u)
          ? 0.001
          : /^(decimetro|dm)/.test(u)
            ? 0.1
            : 1;

// Use a vector for each *named* leg of the existing right triangle. The
// instructor may have reflected, rotated, or permuted the vertices.
function layout(row) {
  const v = row?.values;
  if (
    row?.kind !== "geometry" ||
    row.variant !== "polygon" ||
    !Array.isArray(v) ||
    v.length !== 6 ||
    v.some((x) => !Number.isFinite(x) || x < 0 || x > 100)
  )
    return;
  const origin = corner(v);
  if (origin < 0) return;
  const axes = [0, 1, 2]
    .filter((i) => i !== origin)
    .map((i) => {
      const x = v[2 * i] - v[2 * origin],
        y = v[2 * i + 1] - v[2 * origin + 1];
      return { i, x, y, length: Math.hypot(x, y) };
    });
  const map = new Map();
  if (
    Array.isArray(row.labels) &&
    row.labels.length === 3 &&
    row.labels.every((s) => /^[A-Za-z]$/.test(s)) &&
    new Set(row.labels.map(fold)).size === 3
  ) {
    const [a, b] = axes.map((q) => q.i);
    for (const [j, k, part] of [
      [origin, a, 0],
      [origin, b, 1],
      [a, b, 2],
    ]) {
      for (const [m, n] of [
        [j, k],
        [k, j],
      ])
        map.set(fold(row.labels[m] + row.labels[n]), part);
    }
  }
  const h = axes.findIndex((q) => Math.abs(q.y) < 1e-8);
  const vertical = axes.findIndex((q) => Math.abs(q.x) < 1e-8);
  return { origin, axes, map, h, vertical };
}

// Positions are inferred only from statements in the problem. A setup
// sentence may identify an object as a side but never supplies a number.
function lengths(text, context, { map, h, vertical }) {
  const seen = [];
  const add = (part, n, unit, needsUnit = false) => {
    if (part < 0 || (needsUnit && !unit) || (!unit && /^(um|uma)$/.test(n)))
      return;
    const size = /^\d/.test(n) ? Number(n.replace(",", ".")) : verbalNumber(n);
    if (size !== null) seen.push({ part, unit, size });
  };
  const scan = (part, pattern, needsUnit = false) => {
    if (part < 0) return;
    for (const m of text.matchAll(new RegExp(pattern, "g")))
      add(part, m.groups.n, m.groups.unit, needsUnit);
  };
  const ordered = new RegExp(
    "\\bcatetos (horizontal|vertical) e (horizontal|vertical) (?:medem|valem|sao)(?:,? respectivamente,?)? " +
      amount +
      " e " +
      quantity("2"),
    "g",
  );
  for (const match of text.matchAll(ordered)) {
    const { n, unit, n2, unit2 } = match.groups;
    if (match[1] === match[2]) return;
    add(match[1] === "horizontal" ? h : vertical, n, unit || unit2);
    add(match[2] === "horizontal" ? h : vertical, n2, unit2 || unit);
  }
  const direct = (part, name, needsUnit = false) =>
    scan(part, "\\b(?:" + name + ")\\b" + link + amount, needsUnit);
  direct(2, "hipotenusa|lado inclinado");
  direct(
    h,
    "cateto horizontal|base horizontal|distancia horizontal|horizontal|base",
  );
  direct(vertical, "cateto vertical|altura vertical|vertical|altura");
  for (const [name, part] of map) {
    // "de", "da" etc. can also be pairs of vertex names.
    if (!/^(de|da|do|na|no|um|em|ao|la|as|os|me|se|ou)$/.test(name))
      direct(part, name);
    const claim = new RegExp(
      "\\b(hipotenusa|cateto horizontal|cateto vertical|cateto) " +
        name +
        "\\b",
    ).exec(text)?.[1];
    if (
      claim &&
      (claim === "hipotenusa"
        ? part !== 2
        : claim === "cateto"
          ? part === 2
          : part !== (claim === "cateto horizontal" ? h : vertical))
    )
      return;
    direct(part, "(?:lado|segmento|cateto|hipotenusa) " + name);
  }
  scan(
    vertical,
    "\\b" + amount + " (?:de altura|na vertical|no cateto vertical)\\b",
    true,
  );
  scan(
    h,
    "\\b" + amount + " (?:na horizontal|de base|no cateto horizontal)\\b",
    true,
  );
  scan(
    2,
    "\\b" + amount + " (?:da hipotenusa|na hipotenusa|no lado inclinado)\\b",
    true,
  );
  const sloping = "(?:cabo|fio|corda|arame|tirante|escada|rampa|escora|barra)";
  const onGround = /\b(?:chao|solo|piso|terreno|parede|muro)\b/.test(text);
  const spans = /\b(?:topo|alto|extremidade superior)\b/.test(text) && onGround;
  for (const match of text.matchAll(new RegExp("\\b" + sloping + "\\b", "g"))) {
    const thing = match[0];
    const named = new RegExp(
      "\\b(?:" +
        thing +
        "(?: (?:inclinad[oa]|esticad[oa]))? (?:e|representa|forma|corresponde a) (?:a )?hipotenusa|hipotenusa (?:e|representa) (?:o |a )?" +
        thing +
        ")\\b",
    ).test(context);
    if (
      named ||
      spans ||
      (thing === "escada" && /\b(?:parede|muro)\b/.test(text))
    ) {
      direct(2, thing + "(?: (?:inclinad[oa]|esticad[oa]))?", true);
    }
  }
  if (onGround) {
    scan(
      h,
      "\\b(?:a |distante |fica a |distancia de )" +
        amount +
        " (?:da base|do pe|da parede|do muro|do poste)\\b",
      true,
    );
  }
  const explicit = seen.some((o) => o.unit);
  if (
    seen.some(
      (o) => !(o.size > 0 && Number.isFinite(o.size)) || (!o.unit && explicit),
    )
  )
    return;
  const parts = [];
  for (const { part, size, unit } of seen) {
    const length = size * conversion(unit);
    if (parts[part] !== undefined && !close(parts[part], length)) return;
    parts[part] = length;
  }
  let [a, b, c] = parts;
  if (!a && !b) return;
  if (a && b) {
    if (c && !close(Math.hypot(a, b), c)) return;
  } else {
    const leg = a || b;
    if (!(c > leg)) return;
    const other = Math.sqrt((c - leg) * (c + leg));
    if (!a) a = other;
    else b = other;
  }
  if (!Number.isFinite(a + b)) return;
  return [a, b];
}
const bounds = (p) =>
  [0, 1].map((k) => {
    const a = Math.min(...p.map((q) => q[k])),
      b = Math.max(...p.map((q) => q[k]));
    return { center: (a + b) / 2, span: b - a };
  });

export function metricTriangle(row, question, steps = []) {
  const shape = layout(row);
  if (
    !shape ||
    typeof question !== "string" ||
    !question.trim() ||
    !Array.isArray(steps)
  )
    return row;
  // Preserve the distinction between "é" and the conjunction "e".
  const text = fold(
    question.replace(/(?<!\p{L})é(?:\s+de)?(?!\p{L})/giu, "mede"),
  );
  if (
    /\b(?:sem escala|fora de escala|nao|dois triangulos|triangulos|segunda figura|outro triangulo|projecao sobre|relativa a hipotenusa|relativa ao lado|ao quadrado|raiz de|raiz quadrada|coordenada|vezes maior|ao cubo|quadrados|cubicos|mediana|bissetriz|isosceles|equilatero|retangulos|trapezio|paralelogramo|cilindro|piramide|prisma|cone|esfera|circulo|coordenadas|inclinado ao|(?:solo|terreno|poste|chao|muro) inclinado|parede inclinada|froux[oa]|curv[oa])\b/.test(
      text,
    )
  )
    return row;
  if (/\d\.\d{3}\b|\d\s*(?:m|cm|km)?\s+ou\s+\d/.test(text)) return row;
  if (
    new RegExp("\\b" + unit + " e (?:" + number + ") ?" + unit + "\\b").test(
      text,
    ) &&
    !text.includes("catetos")
  )
    return row;
  const context = fold(
    [
      question,
      row.ink,
      row.speech,
      ...steps
        .filter((s) => !s?.role || s.role === "setup")
        .map((s) => s?.speech),
    ].join(" "),
  );
  const sides = lengths(text, context, shape);
  if (!sides) return row;
  const { axes, origin } = shape;
  if (close(axes[0].length / axes[1].length, sides[0] / sides[1])) return row;
  const source = [0, 1, 2].map((i) => row.values.slice(2 * i, 2 * i + 2));
  const next = [];
  next[origin] = [0, 0];
  axes.forEach(({ i, x, y, length }, j) => {
    next[i] = [(x * sides[j]) / length, (y * sides[j]) / length];
  });
  const before = bounds(source),
    after = bounds(next);
  const scale = Math.min(...before.map((b, i) => b.span / after[i].span));
  if (!Number.isFinite(scale) || scale <= 0) return row;
  const values = next.flatMap((p) =>
    p.map((z, k) => before[k].center + scale * (z - after[k].center)),
  );
  if (
    values.some((n) => !Number.isFinite(n) || n < 0 || n > 100) ||
    corner(values) !== origin
  )
    return row;
  return { ...row, values };
}
