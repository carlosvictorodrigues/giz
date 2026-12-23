import { thisStep } from "./path.js";
const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
export const solids = {
  esfera: "sphere",
  circulo: "circle",
  circunferencia: "circle",
  cilindro: "cylinder",
  cone: "cone",
  cubo: "cube",
  piramide: "pyramid",
  prisma: "prism",
  tetraedro: "tetrahedron",
  retangulo: "rectangle",
  quadrado: "square",
  triangulo: "triangle",
};
const circular = new Set(["sphere", "cylinder", "cone"]);
const triangular = new Set(["prism", "tetrahedron"]);
const taper = new Set(["cone", "pyramid", "tetrahedron"]);
const sectionable = new Set([...circular, ...triangular, "cube", "pyramid"]);
const views = ["slice", "section", "stack"];
export function sectionKind(r) {
  if (r?.kind !== "solid") return;
  if (views.includes(r.variant)) return "sphere";
  if (sectionable.has(r.variant)) return r.variant;
}
export function sectionView(r) {
  // "whole" was chosen for this line. The words of the line do not cut it.
  if (!sectionKind(r) || r.section === "whole") return;
  if (views.includes(r.section)) return r.section;
  if (views.includes(r.variant)) return r.variant;
  const s = fold([r.ink, r.speech].filter(Boolean).join(" "));
  if (
    /\b(?:sem|nao|evite)\b.{0,30}\b(?:cortes?|fatia\w*|secc?oes|secc?ao|discos?|integra\w*)\b/.test(
      s,
    )
  )
    return;
  if (
    /\b(?:empilh\w*|pilha|camadas|somamos as fatias|soma d[ae]s? fatias)\b/.test(
      s,
    )
  )
    return "stack";
  if (
    /\b(?:pitagoras|triangulo retangulo|vista lateral|perfil|corte longitudinal)\b/.test(
      s,
    )
  )
    return "section";
  if (
    /\b(?:cortes?|fatia\w*|secc?oes|secc?ao|discos?|integral|integrais|integrando|integrar|integracao)\b/.test(
      s,
    )
  )
    return "slice";
}
// Distance is signed from the centre of a unit sphere, or expressed as a
// fraction of the height measured from the base for other solids. Sections
// are parallel to the base. The reference prism has a triangular base.
export function sectionGeometry(kind, u) {
  if (!sectionable.has(kind) || !Number.isFinite(u)) throw Error("section");
  const sphere = kind === "sphere";
  const position = Math.min(1, Math.max(sphere ? -1 : 0, u));
  const size = sphere
    ? Math.sqrt(Math.max(0, 1 - position * position))
    : taper.has(kind)
      ? 1 - position
      : 1;
  return {
    position,
    size,
    areaRatio: size * size,
    shape: circular.has(kind)
      ? "disk"
      : triangular.has(kind)
        ? "triangle"
        : "square",
  };
}
export function kindOf(r) {
  if (r.kind === "solid") return sectionKind(r) ?? r.variant;
  if (r.kind === "geometry") return r.variant;
  return "";
}
export const features = {
  sphere: ["center", "surface", "radius", "diameter", "volume", "section"],
  circle: ["center", "surface", "radius", "diameter", "base"],
  cylinder: ["base", "center", "radius", "diameter", "altitude", "volume"],
  cone: [
    "base",
    "center",
    "radius",
    "diameter",
    "altitude",
    "slant",
    "volume",
    "vertex",
  ],
  cube: ["base", "edge", "face", "altitude", "diagonal", "vertex", "volume"],
  prism: ["base", "edge", "face", "altitude", "vertex", "volume"],
  pyramid: ["base", "edge", "face", "altitude", "vertex", "volume"],
  tetrahedron: ["base", "edge", "face", "altitude", "vertex", "volume"],
  polygon: ["base", "altitude", "diagonal", "vertex", "edge"],
};
for (const kind of sectionable) {
  if (!features[kind].includes("section")) features[kind].push("section");
  features[kind].push(
    "offset",
    circular.has(kind) ? "sliceRadius" : "sliceEdge",
  );
}
const terms = [
  ["diameter", /\bdiametros?\b/g],
  [
    "radius",
    /\braios?\b|\b(?:centro|meio) (?:ate|a) (?:a )?(?:borda|superficie)/g,
  ],
  ["center", /\b(?:centro|ponto central|ponto do meio)\b/g],
  ["altitude", /\b(?:altura|alturas|perpendicular a base)\b/g],
  ["section", /\b(?:cortes?|fatias?|secc?ao|secc?oes|discos?|camadas?)\b/g],

  ["surface", /\b(?:superficie|borda|casca|contorno|circunferencia)\b/g],
  ["edge", /\b(?:aresta|arestas)\b/g],
  ["base", /\b(?:base|bases|area da base)\b/g],
  ["face", /\bfaces?\b/g],
  ["volume", /\b(?:volume|espaco ocupado|interior)\b/g],
  ["slant", /\bgeratriz\b/g],
  ["diagonal", /\bdiagonais\b|\bdiagonal\b/g],
  ["vertex", /\b(?:vertice|ponta|apice)\b/g],
];
export function dimensions(s, kind) {
  const t = fold(s),
    found = [];
  for (const [part, re] of terms) {
    if (!features[kind]?.includes(part)) continue;
    for (const m of t.matchAll(re)) found.push({ part, pos: m.index });
  }
  for (const m of t.matchAll(
    /\b(?:distancia (?:ate |a |do |ao )(?:o )?centro|altura (?:do corte|da fatia|da secc?ao|do disco))\b/g,
  )) {
    if (!features[kind]?.includes("offset")) continue;
    found.push({ part: "offset", pos: m.index });
    for (let i = found.length - 1; i >= 0; i--)
      if (
        found[i].part !== "offset" &&
        found[i].pos >= m.index &&
        found[i].pos < m.index + m[0].length
      )
        found.splice(i, 1);
  }
  for (const m of t.matchAll(
    /\b(raio|aresta|lado) (d[ao]|dessa|desse) (?:fatia|disco|secc?ao|corte)\b/g,
  )) {
    const part = m[1] === "raio" ? "sliceRadius" : "sliceEdge";
    if (features[kind]?.includes(part)) {
      for (let i = found.length - 1; i >= 0; i--)
        if (found[i].pos >= m.index && found[i].pos < m.index + m[0].length)
          found.splice(i, 1);
      found.push({ part, pos: m.index });
    }
  }
  return found.sort((a, b) => a.pos - b.pos).map((x) => x.part);
}
// Atalho apenas para uma figura elementar sem dados numéricos, sem substituir problemas ou comparações.
export function sketch(question, board) {
  const text = fold(question);
  if (
    /\b(?:egito|egipci[oa]s?|alimentar|etaria|financeira|demografica|politica|publica|social|poder|federal|cores|luz|refracao|optica|musical|bermudas|rubik|ao cubo|cubo de|ao quadrado|raiz quadrada|retangulo aureo|convers[ao]|filme|juros|literatura|historia|geografia|biologia|vulcanico|cadeia|plano cartesiano|coordenadas|algoritmo|em ingles|fotossintese|questao|pagina|caderno|livro|refaca|redesenhe|volte|substitua|pitagoras)\b/.test(
      text,
    )
  )
    return;
  if (
    !/\b(?:volumes?|geometria|areas?|perimetros?|raio|diametro|altura|arestas?|faces?|vertices?|angulos?|circunferencia|desenh\w*|mostr\w*)\b/.test(
      text,
    )
  )
    return;
  if (/triangulo retangulo/.test(text)) return;
  if (
    /\d|\b(?:sem|nao|so|apenas|foto|fotografia|imagem real|ilustracao|integral|integracao|grafic[oa]|exercicio|exemplo|prova|demonstre|compare|apague|corrija|troque|zoom|pontos?|reto|equilatero|isosceles|escaleno|lados|maior|menor|metros?|centimetros?)\b/.test(
      text,
    )
  )
    return;
  if (
    !/volum|geometr|como|expl[ií]|explica|aprend|ensina|desenh|mostr|o que|entender|area|perimetro/.test(
      text,
    )
  )
    return;
  const matches = [
    ...text.matchAll(
      /\b(esfera|circulo|circunferencia|cilindro|cone|cubo|piramide|prisma|tetraedro|retangulo|quadrado|triangulo)\b/g,
    ),
  ];
  if (matches.length !== 1) return;
  const key = matches[0][1],
    variant = solids[key];
  if (variant === "square" && /ao quadrado|quadrado de|segundo grau/.test(text))
    return;
  const ink = question.slice(matches[0].index, matches[0].index + key.length);
  const row = {
    kind: "solid",
    variant,
    labels: [],
    values: [],
    ink: ink[0].toUpperCase() + ink.slice(1),
    speech: ink,
    highlight: false,
  };
  if (variant === "circle")
    Object.assign(row, { kind: "geometry", values: [50, 50, 40] });
  if (["rectangle", "square", "triangle"].includes(variant))
    Object.assign(row, {
      kind: "geometry",
      variant: "polygon",
      labels: variant === "triangle" ? ["A", "B", "C"] : ["A", "B", "C", "D"],
      values:
        variant === "triangle"
          ? [10, 15, 90, 15, 40, 85]
          : variant === "square"
            ? [15, 15, 85, 15, 85, 85, 15, 85]
            : [6, 22, 94, 22, 94, 78, 6, 78],
    });
  if (board.rows.at(-1)?.variant === row.variant) return;
  return { mode: "more", singleStep: true, rows: [row] };
}

export function skipAid(question) {
  return /\b(?:sem|dispenso|nao (?:quero|use|mostre|faca|precisa de)) (?:nenhum[a]? |um[a]? )?(?:desenh\w*|figuras?|imagens?|imagem|graficos?|esquemas?|diagramas?|ilustrac\w*|quadro|apoio visual)\b|\b(?:so|apenas|somente) (?:a |o |as |os )?(?:formula\w*|contas?|texto|resultado|resposta|calcul\w*)\b/.test(
    fold(question),
  );
}
// This is only a fallback for an unambiguous, named object with a geometric
// relation. No guessed scale, dimensions, graph or hidden information.
export function spatialSubject(question) {
  // The destination of a bigger request is not the subject of this step.
  const s = fold(thisStep(question));
  if (
    skipAid(s) ||
    !/\b(?:volumes?|areas?|geometr\w*|raios?|diametros?|perimetro|secc?ao|arestas?|vertices?|fatias?|geratriz|apotema|circunferencia)\b/.test(
      s,
    ) ||
    /\b(?:ao cubo|piramide (?:financeira|etaria|alimentar)|esfera (?:politica|publica|social)|inscrit\w*|circunscrit\w*|tronco|oco|oca|hemisferio|semicirculo|semiesfera|calota|obliqu\w*|planific\w*|cubo de rubik)\b/.test(
      s,
    )
  )
    return;
  const names = new Set(
    s.replace(/\b(?:ao quadrado|quadrado (?:de|do|da) (?:raio|altura|lado|base|medida|distancia|comprimento|diametro))\b/g, "")
      .match(/[a-z]+/g)
      ?.flatMap((word) => (Object.hasOwn(solids, word) ? [solids[word]] : [])),
  );
  if (names.size !== 1) return;
  const [kind] = names;
  if (!(sectionable.has(kind) || kind === "circle")) return;
  return {
    kind,
    view: sectionView({ kind: "solid", variant: kind, speech: s }) || "whole",
    scope: "lesson",
  };
}

// An exact, non-numeric preview of the requested object. No model output,
// exercise-specific data or answer enters the preview. Dropped on barge-in.
export function constructionPreview(question, board) {
  const text = fold(question);
  if (
    /\d|\b(?:material|caderno|questao|item|livro|foto|pagina|mostrei|enviei|controle|volte|pare|apague|corrija|troque|plano cartesiano|zoom|apenas|nao|sem|grafico|compare|exercicio|so|oralmente|falando)\b/.test(
      text,
    )
  )
    return;
  const subject = spatialSubject(question);
  if (!subject || subject.view === "whole" || subject.kind === "circle") return;
  const previous = board.rows.at(-1);
  if ((previous?.aid || previous)?.variant === subject.kind) return;
  const label = text
    .match(/[a-z]+/g)
    .find((w) => Object.hasOwn(solids, w) && solids[w] === subject.kind);
  const name = question.slice(
    text.indexOf(label),
    text.indexOf(label) + label.length,
  );
  const row = {
    kind: "solid",
    variant: subject.kind,
    section: subject.view,
    labels: [],
    values: [],
    ink: name[0].toUpperCase() + name.slice(1),
    speech: name,
    highlight: false,
  };
  return { mode: "more", singleStep: true, rows: [row] };
}
