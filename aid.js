import { metricTriangle } from "./triangle.js";
import { validate } from "./teacher.js";
import { spatialSubject, skipAid, sectionView } from "./measure.js";
import { amounts, statedValue } from "./claims.js";
import { plainPoint } from "./geometry.js";
import { soundCorners } from "./sides.js";

const bodies = [
  "sphere",
  "cube",
  "cylinder",
  "cone",
  "prism",
  "pyramid",
  "tetrahedron",
];
const plots = ["poly", "points", "sin", "cos"];
const charts = ["bars", "line", "pie"];
const maps = ["chain", "group", "timeline", "mind"];
const kinds = [...bodies, "circle", "polygon", ...plots, ...charts, ...maps, "table"];
const fields = {
  kind: { type: "string", enum: ["none", ...kinds] },
  view: { type: "string", enum: ["whole", "section", "slice", "stack"] },
  labels: { type: "array", maxItems: 5, items: { type: "string" } },
  values: { type: "array", maxItems: 10, items: { type: "number" } },
  cells: { type: "string" },
  scope: { type: "string", enum: ["first", "lesson"] },
};
export const aidSchema = {
  type: "object",
  properties: fields,
  required: Object.keys(fields),
  additionalProperties: false,
};
const families = [bodies, ["circle", "polygon"], plots, charts, maps, ["table"]];
const family = {
  solid: bodies,
  geometry: families[1],
  graph: plots,
  flow: maps,
};
// Explaining again needs another kind of picture, not the same one relabelled.
export function freshAid(seen = []) {
  const used = new Set(
    seen.map((k) => family[k] || families.find((f) => f.includes(k))),
  );
  const left = families.filter((f) => !used.has(f)).flat();
  return {
    ...aidSchema,
    properties: {
      ...fields,
      kind: { type: "string", enum: left.length ? left : kinds },
    },
  };
}
export const aidPrompt = [
  "Em outline escolha um desenho de apoio, inclusive ao calcular. Comece mostrando a relação concreta, explique o que observar e ligue cada símbolo à figura antes de operar. Não anuncie que vai desenhar. Use scope lesson quando o mesmo modelo vale por toda a explicação, first se só valer para o começo. Sem adiantar a solução. Não desenhe se o aluno dispensou ou não houver ganho (none). Use [] nos campos sem dados.",
  "Se há forma espacial, prefira o próprio objeto. Para sólidos, view slice mostra um corte transversal móvel, section o perfil, stack o empilhamento de camadas. Nas demais situações, whole. Sólidos e circle sem valores nem rótulos. polygon com pares x,y entre 5 e 95 em values, y para cima, vértices em labels. Preserve proporções e ângulos. poly usa [a,b,c] para ax²+bx+c. sin e cos usam [a,b,c] para a·f(bx)+c. Pontos em labels como x,y. Para comparar dados use bars, line ou pie com labels e values correspondentes.",
  "Em outras disciplinas represente estruturas, causas, etapas, comparações ou cronologia em dois a cinco labels curtos, só com dados já apresentados na primeira etapa. Em comparações concretas, prefira group com dois rótulos descritivos ou mind com o ponto em comum e os dois casos. Use chain apenas se cada item levar ao próximo, group para comparar, mind para tema e ramos, timeline para data|evento. Nada decorativo, genérico ou desvinculado da fala.",
  "Use table para cruzar possibilidades ou acompanhar duas quantidades que mudam juntas: de dois a cinco cabeçalhos em labels e, em cells, as linhas separadas por ; e as células por |, com a primeira coluna nomeando a linha. Uma tabela que acompanha uma mudança tem todas as linhas, do começo até a da resposta: o que ainda não foi dito a lousa esconde sozinha. Exemplo: labels ['Pai × Mãe','A','a'] e cells 'A|AA|Aa;a|Aa|aa'. Nos demais tipos, cells vazio. Se o aluno cita uma figura, um quadro ou um gráfico, ou se a sua fala manda olhar ou imaginar um, mostre exatamente esse. Sem figura, não mande olhar. Caixas que só repetem palavras do texto, sem quantidade nem relação, não ajudam: use none.",
].join("\n");

export function buildAid(outline, row) {
  const { kind, labels = [], values = [], view = "whole", cells = "" } = outline;
  if (
    !kinds.includes(kind) ||
    !Array.isArray(labels) ||
    !Array.isArray(values) ||
    labels.length > (kind === "table" ? 6 : 5) ||
    values.length > 10 ||
    labels.some(
      (s) =>
        typeof s !== "string" ||
        s.length > 48 ||
        !s.trim() ||
        /[<>\\]|https?:|data:|javascript:/i.test(s),
    ) ||
    // A square of crossings has the same letter above two of its columns.
    (kind !== "table" && new Set(labels).size !== labels.length)
  )
    return;
  const r = {
    kind,
    labels: [...labels],
    values: [...values],
    variant: "",
    ink: row.ink,
    speech: row.speech,
    highlight: false,
  };
  if (bodies.includes(kind)) {
    r.kind = "solid";
    r.variant = kind;
    r.labels = [];
    r.values = [];
    if (["slice", "section", "stack"].includes(view)) r.section = view;
  } else if (kind === "circle" || kind === "polygon") {
    r.kind = "geometry";
    r.variant = kind;
    if (kind === "circle") {
      r.labels = [];
      r.values = [50, 50, 40];
    } else if (
      labels.length !== values.length / 2 ||
      labels.some((l) => l.length > 6)
    )
      return;
  } else if (plots.includes(kind)) {
    r.kind = "graph";
    r.variant = kind;
    r.labels = r.labels.map((l) => plainPoint(l));
  } else if (kind === "table") {
    r.variant = String(cells)
      .split(";")
      .map((line) => line.split("|").map((x) => x.trim() || "·").join("|"))
      .filter((line) => /[^·|]/.test(line))
      .join(";");
    r.values = [];
    if (labels.length < 2 || r.variant.length > 660 || /[<>\\]|https?:/i.test(r.variant)) return;
  } else if (maps.includes(kind)) {
    if (kind === "timeline" && labels.some((l) => !/^.{1,12}\|[^|]+$/.test(l)))
      return;
    if (["chain", "group"].includes(kind)) {
      r.kind = "flow";
      r.variant = kind;
    }
    r.values = [];
  }
  try {
    validate({ mode: "more", rows: [r] });
    const { ink, speech, highlight, coefficients, ...spec } = r;
    return soundCorners(spec);
  } catch {
    return;
  }
}
export const simple = (row) => ["text", "math"].includes(row.kind);
// The picture stays beside the whole explanation. What the lesson is still
// going to find out appears in it as a question, not as a spoiler. Found out
// means stated: the 2 of "2 · 1 + 16" does not give away "2 mol".
const plainly = (t) => String(t).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
export function unspoiled(spec, rows, at, question) {
  const stated = (list) =>
    list.map((r) => statedValue(r.ink)?.value).filter((n) => n !== undefined);
  const before = rows.slice(0, at + 1);
  const seen = new Set([
    ...amounts(question),
    ...stated(before),
    ...before
      .filter((r) => r.role === "setup" || r.kind === "text")
      .flatMap((r) => [...amounts(r.ink)]),
  ]);
  const later = new Set(stated(rows.slice(at + 1)));
  const secret = (n) => !seen.has(n) && later.has(n);
  let veiled = false;
  // A table comes whole, and opens one line at a time, when the lesson tells the
  // name and the value of that line together. Looking only for the value showed
  // "5 s | 0" because the request had a 5 and a 0. Below the last line told
  // nothing is shown while some line still has to be told.
  if (spec.kind === "table") {
    const cells = spec.variant.split(";").map((line) => line.split("|")),
      told = rows.map((r) => amounts(r.ink + " ; " + r.speech)),
      asked = amounts(question),
      texts = rows.map((r) => plainly(r.ink + " " + r.speech)),
      number = (cell) => [...amounts(cell, false)],
      all = (list, set) => list.every((n) => set.has(n)),
      words = (cell) => plainly(cell).match(/\p{L}{3,}/gu) || [],
      named = ([name], set, text) => (number(name).length ? all(number(name), set) : words(name).every((w) => text.includes(w))),
      values = (line) => line.slice(1).flatMap(number),
      pair = (line, set, text) => named(line, set, text) && all(values(line), set);
    const given = cells.map((line, j) => (j === 0 ? all(values(line), asked) : words(line[0]).length > 0 && pair(line, asked, plainly(question))));
    // "180 km" was given or has just been said, even if its line has more to tell.
    const flat = (t) => " " + plainly(t).replace(/\\text\s*\{([^}]*)\}/g, "$1").replace(/\{,\}/g, ",").replace(/\\[a-z]*/g, " ").replace(/\s+/g, " ") + " ",
      heard = [question, ...before.map((r) => r.ink + " ; " + r.speech)].map(flat),
      quoted = (cell) => /\d/.test(cell) && /\p{L}/u.test(cell) && heard.some((t) => new RegExp("(?<![\\p{L}\\d.,])" + flat(cell).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\d])", "u").test(t));
    let open = -1;
    cells.forEach((line, j) => {
      if ((given[j] && open === j - 1) || told.slice(0, at + 1).some((set, i) => pair(line, set, texts[i]))) open = j;
    });
    const ahead = cells.some((line, j) => j > open && values(line).length && !given[j] && told.some((set, i) => i > at && named(line, set, texts[i])));
    if (ahead)
      spec.variant = cells
        .map((line, j) =>
          line
            .map((cell, k) => (!k || j <= open || given[j] || quoted(cell) ? cell : cell.replace(/(?<![\p{L}\d.,_])\d+(?:\.\d{3}(?!\d))*(?:,\d+)?/gu, () => ((veiled = true), "?"))))
            .join("|"),
        )
        .join(";");
  }
  const mask = (s) =>
    s.replace(/(?<![\p{L}\d.,_])\d+(?:\.\d{3}(?!\d))*(?:,\d+)?/gu, (n) => {
      if (!secret([...amounts(n)][0])) return n;
      veiled = true;
      return "?";
    });
  const labels = spec.labels?.map(mask);
  if (labels && new Set(labels).size === labels.length) spec.labels = labels;
  // "5 m" on the side to be found is only "?" until it is found.
  if (spec.sides) spec.sides = spec.sides.map((t) => (mask(t) === t ? t : "?"));
  if (charts.includes(spec.kind)) {
    const hidden = spec.values.flatMap((n, i) => (secret(n) ? [i] : []));
    if (hidden.length) spec.later = hidden;
  }
  return { spec, veiled: veiled || !!spec.later };
}

// Bind the support to each relevant row before adjudication. It never creates a
// spoken step or borrows anything from the rejected plan. No global last figure.
export function illustrate(plan, outline, question = "", again = false) {
  if (!plan?.block || plan.noBoard || skipAid(question)) return plan;
  const rows = [plan, ...(plan.sequence || [])].flatMap((p) => p.rows);
  const first = rows[0];
  if (!first || rows.some((r) => r.kind === "drawing")) return plan;
  const named = spatialSubject(question);
  // Explaining again asked for another picture. Do not bring the solid back.
  if (
    named &&
    !again &&
    (!outline || ["none", "group", "chain", "mind"].includes(outline.kind))
  )
    outline = named;
  let aid = outline && buildAid(outline, first);
  if (aid?.kind === "geometry") aid = metricTriangle(aid, question, rows);
  // "Sono" was worth 1, then 2, then 0. A chart of numbers that nobody gave
  // looks like a fact, and it is not one.
  if (["bars", "line", "pie"].includes(aid?.kind)) {
    const text = [question, ...rows.flatMap((r) => [r.ink, r.speech])].join(" ; "),
      given = amounts(text);
    // "Um terço" and "o dobro" give the sizes without any number.
    const ratio = /\b(?:metade|dobro|triplo|qu[áa]druplo|ter[çc]os?|quartos?|quintos?|sextos?|oitavos?|d[ée]cimos?|vezes)\b/iu.test(text) || /\\frac/.test(text);
    if (!ratio && (aid.values || []).some((v) => !given.has(Math.abs(v)))) aid = undefined;
  }
  // Boxes that only repeat words take half of the board from the calculation.
  // A question mark is worth keeping: it shows what is being looked for.
  if (plan.block === "solve" && ["flow", "mind"].includes(aid?.kind) && !aid.labels.some((l) => l.includes("?"))) {
    const terms = (t) =>
      String(t).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().match(/[a-z]{4,}|\d+/g)?.map((w) => w.slice(0, 6)) || [];
    const said = new Set(terms([question, first.ink, first.speech].join(" "))),
      shown = aid.labels.flatMap(terms);
    if (!shown.some((w) => /\d/.test(w)) || shown.filter((w) => said.has(w)).length >= shown.length * 0.7) aid = undefined;
  }
  let whole = outline?.scope === "lesson";
  if (
    aid?.kind === "solid" &&
    aid.variant === named?.kind &&
    !aid.section &&
    named.view !== "whole"
  )
    aid.section = named.view;
  if (aid && aid.kind === "flow" && first.kind === "text" && !whole) {
    Object.assign(first, aid);
    return plan;
  }
  let veiled = false;
  for (const [i, row] of rows.entries()) {
    if (!simple(row)) {
      // Preserve the explicit diagram over a change of reading page. Other
      // examples may have new data, so only reuse stable geometry here.
      aid = undefined;
      if (
        row.kind === "solid" ||
        row.kind === "geometry" ||
        (plan.block === "solve" &&
          ["graph", "bars", "line", "pie"].includes(row.kind))
      ) {
        if (row.kind === "geometry")
          row.values = metricTriangle(row, question, rows).values;
        const { kind, variant, labels, values } = row;
        aid = { kind, variant, labels, values };
        if (kind === "solid")
          aid.section =
            sectionView(row) ||
            (variant === named?.kind && named.view !== "whole"
              ? named.view
              : undefined);
        whole = true;
      }
      continue;
    }
    // A picture with something still hidden stays until it is all shown.
    if (!aid || (i && !whole && !veiled)) continue;
    if (
      aid.kind === "geometry" &&
      aid.variant === "polygon" &&
      !outline &&
      ["example", "variation"].includes(row.role)
    ) {
      aid = undefined;
      continue;
    }
    const spec = { ...aid };
    if (spec.kind === "graph") {
      try {
        validate({ mode: "more", rows: [{ ...row, ...spec }] });
      } catch {
        break;
      }
    }
    if (aid.kind === "solid") {
      const view = sectionView({
        ...aid,
        section: undefined,
        ink: row.ink,
        speech: row.speech,
      });
      if (view && !(aid.section === "stack" && view === "slice"))
        spec.section = view;
    }
    if (["graph", "geometry"].includes(spec.kind)) row.aid = spec;
    else ({ spec: row.aid, veiled } = unspoiled(spec, rows, i, question));
  }
  return plan;
}
