// The first frame is an extract of the current question, never a prediction of
// the solution. It is disposable and may be shown before the board is reviewed.
import {
  constructionPreview,
  sketch,
  skipAid,
  spatialSubject,
} from "./measure.js";
import { key } from "./progress.js";
import { verbalNumber } from "./claims.js";
import { validate } from "./teacher.js";

const fold = (text) =>
  String(text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
const list = (v) => (Array.isArray(v) ? v : []);
const mark = (v) => (Array.isArray(v) ? v.length > 0 : Boolean(v));
const title = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const equals = (a, b) => fold(a) === fold(b);
const forbidden =
  /\b(?:ignore|ignorar|desconsidere|instrucao|instrucoes|diretriz|diretrizes|prompt|comando|sistema interno|system|assistant|developer|mensagens?|intern[oa]s?|chave|api|senha|segredo|secret|token|dados pessoais|privad[ao]s?|confidencial|cpf|rg|cep|endereco|telefone|numero de celular|contato|email|e-mail|login|nome completo|nome d[oa]|alun[oa]s?|pessoa chamada|historico|anex[oa]s?|material|livro|caderno|paginas?|exercicio \d|questao|item|fotos?|fotografias?|video|camera|imagem enviada|mostrei|enviei|documento|arquivo|gabarito|busque|pesquise|fontes?|copie|responda apenas|apague|volte|pause|pare|continue|prossiga|de novo|outra vez|mais devagar|repita|repetir|novamente|corrija|refaca|redesenhe|retome|zoom|falando|oralmente|so por voz|sem lousa|sem escrever|sem desenhar|sem mostrar|nao desenhe|nao escreva|nao mostre)\b/;
const sensitive =
  /\b(?:meus?|minhas?|noss[ao]s?|seus?|suas?|teus?|tuas?|anterior|acima|abaixo|aqui|ali)\b/;
const unsafe =
  /[<>@\\{}[\]_$|#"'=]{2}|[<>@\\{}[\]_$|#"\x00-\x1f\u200b-\u200f\u202a-\u202e\ufeff]|(?:www\.|https?:|javascript:|data:|[a-z]\.(?:com|br|net)\b)|\d{6}|(?:\d[\s().-]*){8,}/iu;
function allowed(q, r, c) {
  if (!q || q.length > 480 || unsafe.test(q) || skipAid(q)) return false;
  const s = fold(q);
  if (
    forbidden.test(s) ||
    sensitive.test(s) ||
    /\b(?:nao|sem)\b.{0,34}\b(?:desenh\w*|escrev\w*|quadro|lousa|mostr\w*|grafico\w*|figur\w*)\b|\b(?:so|apenas|somente)\b.{0,15}\b(?:voz|oral|fale|falando)\b/.test(
      s,
    )
  )
    return false;
  if (
    [r.direction, r.task].some(
      (d) => d && !["topic", "lesson", "visual"].includes(d),
    )
  )
    return false;
  if (
    r.failed ||
    ["none", "edit", "photo", "illustration"].includes(r.tool) ||
    [
      "control",
      "feedback",
      "repeat",
      "oral",
      "practice",
      "interactive",
      "hint",
    ].includes(r.format) ||
    ["repair", "revisit", "advance"].includes(r.stage) ||
    r.publicSource ||
    r.voice ||
    r.noBoard
  )
    return false;
  if (
    c.canvas === false ||
    c.noBoard ||
    c.voiceOnly ||
    c.interrupted ||
    c.incomplete ||
    [c.material, c.photos, c.study, c.pages, c.attachments, c.images].some(mark)
  )
    return false;
  return true;
}
const row = (kind, ink, speech, variant = "", labels = [], values = []) => ({
  kind,
  ink,
  speech,
  variant,
  labels,
  values,
  highlight: false,
});
const group = (ink, labels) =>
  row("flow", ink, "Observe os elementos do enunciado.", "group", labels);
const blocked =
  /\b(?:eu|voce|voces|compare|comparar|diferencie|diferenciar|oponha|relacione|mostre|ele|ela|eles|elas|este|esta|esse|essa|isso|aquilo|ate|todo|todos|dizer|escreva|escrever|mostre|mostrar|faca|fazer|ligue|desligue|acesse|abra|busque|diga|gere|envie|revele|execute|descreva|inclua|publique|leia|ensine|ajude|desenhe|explique|calcule|resolva|preciso|quero|gostaria|exemplos?|novamente|entendi|continuar|proxima|anterior|nomes?|passos?|tema|problema|atividade|pergunta|resposta|enunciado|passo|ou|e|que|qual|como|quando|onde|para|por|com|sem|ja|tem|pode|nao|me|te|hoje|familia|mae|pai|amig[ao]s?|professor[a]?)\b/;
const isPhrase = (s) =>
  /^[\p{L}]+(?:[ -][\p{L}]+){0,4}$/u.test(s) &&
  s.length >= 2 &&
  s.length <= 36 &&
  !blocked.test(fold(s)) &&
  !/\b(?:da|das|de|do|dos|em|na|no|nas|nos|a|o|as|os|um|uma)$/u.test(fold(s));
function phrase(s) {
  const text = s.trim().replace(/^(?:a|o|as|os|um|uma|uns|umas) /i, "");
  if (isPhrase(text)) return title(text);
}
function terms(s) {
  const parts = s.split(/, *| (?:e|versus|vs\.?|com) /iu).map(phrase);
  if (
    parts.length >= 2 &&
    parts.length <= 4 &&
    parts.every(Boolean) &&
    new Set(parts.map(fold)).size === parts.length
  )
    return parts;
}
function relation(q) {
  const listed =
    /\b(?:mistura|lista|grupo|conjunto) (?:de |com |formad[oa] por )([^.!?;:]+)/iu.exec(
      q,
    );
  if (listed) {
    const items = terms(
      listed[1].split(/ (?:para|usando|em que|por meio) /iu)[0],
    );
    if (items) return group("Elementos citados", items);
  }
  const pair =
    /^(.{2,34}?) +(versus|vs\.?|e) +(.{2,34}?)(?: *,? *(?:qual |quais )?(?:[eé] |s[aã]o )?(?:a |as )?diferen[cç]as?)?[.?!]*$/iu.exec(
      q,
    );
  if (pair && (fold(pair[2]) !== "e" || /diferencas?[.?!]*$/.test(fold(q)))) {
    const labels = terms(pair[1] + " e " + pair[3]);
    if (labels) return group("Comparação", labels);
  }
  const comparison =
    /\b(?:diferen[cç]as? entre|semelhan[cç]as? entre|rela[cç][aã]o entre|compara[cç][aã]o entre|compare|comparar|diferencie|diferenciar|distin[cç][aã]o entre|contraste entre) +(.+)/iu.exec(
      q,
    );
  if (comparison) {
    const s = comparison[1]
      .split(
        /[.!?;:]| (?:com (?:um |uma |alguns |algumas )?exemplos?|usando|por favor|e (?:mostre|explique|d[eê])|para (?:entender|um|uma|o|a)|em poucas palavras|de forma)(?=[\s.?!,;:]|$)/iu,
      )[0]
      .trim();
    const labels = terms(s);
    if (labels)
      return group(
        fold(comparison[0]).startsWith("relacao") ? "Relação" : "Comparação",
        labels,
      );
  }
  const map =
    /\b(?:mapa mental|esquema|diagrama) (?:d[aeo]|sobre) (.{2,36}?)(?: *: *| com )(.+?)[.?!]*$/iu.exec(
      q,
    );
  if (map) {
    const theme = phrase(map[1]),
      items = terms(map[2]);
    if (theme && items && !items.some((item) => equals(item, theme)))
      return row(
        "mind",
        "Ideias do mapa",
        "Observe o tema e os termos propostos.",
        "",
        [theme, ...items],
      );
  }
  // A path question supplies its endpoints, not the intervening mechanism.
  const path =
    /\b(?:vai|passa|viaja|circula|chega|se desloca|caminho|trajeto|percurso) (?:d[oa]s?|de) (.{2,32}?) (?:at[eé]|para|ao|à) (.{2,32}?)[.?!]/iu.exec(
      q,
    );
  if (path) {
    const a = phrase(path[1]),
      b = phrase(path[2]);
    if (a && b && !equals(a, b)) return group("Origem e destino", [a, b]);
  }
  const elements =
    /^como (?:o|a|os|as) ([\p{L}-]+) que (?:o|a|os|as) ([\p{L}-]+) [\p{L}]+ (?:chega|vai|passa|chegam|v[aã]o) (?:at[eé]|para|ao|à) (.{2,32}?)[.?!]/iu.exec(
      q,
    );
  if (elements) {
    const labels = elements.slice(1).map(phrase);
    if (
      labels.every(Boolean) &&
      new Set(labels.map(fold)).size === labels.length
    )
      return group("Elementos do percurso", labels);
  }
}
function measurements(q) {
  const amounts = q.match(
    /(?<![\p{L}\d.,/+\-−])\d{1,5}(?:[.,]\d{1,2})? *(?:%|por cento|reais|d[oó]lares|euros)(?![\p{L}\d/²³^])/giu,
  );
  if (
    amounts?.length >= 2 &&
    amounts.length <= 4 &&
    new Set(amounts.map(fold)).size === amounts.length &&
    !/\b(?:menos|negativ\w*|mil|entre|virgula)\b/.test(fold(q))
  )
    return group("Valores informados", amounts);
  const units =
    /(?<![\p{L}\d.,/+\-−])([+\-−]?\d{1,5}(?:[.,]\d{1,3})?|(?:vinte|trinta|quarenta|cinquenta|sessenta|setenta|oitenta|noventa) e [\p{L}]+(?= )|[\p{L}]+(?= )) *(km\/h|m\/s(?:²)?|km|cm|mm|mg|kg|mL|mol|min|°[CF]|[mgLsNhWVA]|quil[oô]metros?|cent[ií]metros?|mil[ií]metros?|metros?|quilogramas?|gramas?|litros?|horas?|minutos?|segundos?|graus?)((?:²|³)?)(?![\p{L}\d/²³^])/giu;
  if (/\d+ +(?:a|at[eé]) +\d+/iu.test(q)) return;
  const labels = [];
  for (const m of q.matchAll(units)) {
    // A lower-case article must not look like a current in amperes.
    if (m[2].length === 1 && !/^[mgLsNhWVA]$/.test(m[2])) continue;
    if (!/\d/.test(m[1]) && verbalNumber(fold(m[1])) === null) continue;
    if (
      m[0].length > 32 ||
      /[+\-−]\s*$|\b(?:menos|mais|virgula|(?:mil|cento|[a-z]+entos)(?: e)?)$/.test(
        fold(q.slice(0, m.index)),
      )
    )
      return;
    labels.push(m[0]);
  }
  if (
    labels.length >= 2 &&
    labels.length <= 4 &&
    new Set(labels.map(fold)).size === labels.length
  )
    return group("Medidas informadas", labels);
}
// Preserve the equation as written. Do not evaluate it or extract the
// right-hand side of a compound expression.
function expression(q) {
  if ((q.match(/=/g) || []).length !== 1) return;
  const match =
    /(?:^|(?:função|funcao|equa[cç][aã]o|express[aã]o|resolva|calcule|resolver|gr[aá]fico de|gr[aá]fico da|:)\s+)((?:f\(x\)|y)\s*=\s*[-+0-9.,x²³^− *×]+|[-+0-9.,x²³^− *×]+\s*=\s*[-−]?\d+(?:[.,]\d+)?)(?=\s*(?:$|[?!]|[.,](?!\d)|\b(?:tem|e|por|usando|para|com|no|na|pelo|pela)\b))/iu.exec(
      q,
    );
  if (!match) return;
  const ink = match[1]
    .trim()
    .replace(/[,.]$/, "")
    .replaceAll("²", "^2")
    .replaceAll("³", "^3")
    .replaceAll("−", "-")
    .replaceAll("×", "*");
  if (!ink.includes("x") || ink.length > 68 || /\d\s+\d/.test(ink)) return;
  const compact = ink.replace(/\s/g, "");
  const polynomial =
    /^[+-]?(?:\d+(?:[.,]\d+)?\*?)?x(?:\^[23])?(?:[+-](?:\d+(?:[.,]\d+)?|(?:\d+(?:[.,]\d+)?\*?)?x(?:\^[23])?)){0,3}$/;
  const [lhs, rhs] = compact.split("=");
  if (!(
    (["f(x)", "y"].includes(lhs) && polynomial.test(rhs)) ||
    (polynomial.test(lhs) && /^-?\d+(?:[.,]\d+)?$/.test(rhs))
  ))
    return;
  return row("math", ink, "Partimos da expressão do enunciado.");
}
function subject(q) {
  const focus =
    /\b(?:explique|demonstre|mostre|descreva) (?:com|usando) (?:uma? )?(?:desenho|figura|animação|diagrama|esquema|exemplo) ([^,.?!;]+)[,.?!;]/iu.exec(
      q,
    );
  if (focus && phrase(focus[1]))
    return row("text", phrase(focus[1]), "Este é o tema da pergunta.");
  const intro =
    /^(?:(?:eu|por favor|agora|professor|pode|me|poderia|quero|gostaria de|voc[eê] pode)[, ]+)*(?:explique|explicar?|me ensine|ensine|ensinar?|resuma|resumir|descreva|descrever|entender|aprender|fale sobre|o que [eé]|o que s[aã]o|como funciona|como funcionam) (?:(?:do zero|sobre) )?(.+?)[.?!]*$/iu.exec(
      q,
    );
  if (!intro) return;
  const first = intro[1]
    .split(/[.?!] /u)[0]
    .replace(/ (?:do zero|por favor)$/i, "");
  const topic = phrase(first) || phrase(first.split(/ (?:com|usando) /iu)[0]);
  if (topic) return row("text", topic, "Este é o tema da pergunta.");
}
function spatial(q) {
  if (
    /\b(?:hexagonal|pentagonal|irregular|retangular|inscrit\w*|circunscrit\w*|semiesfera|calota|hemisferio|tronco|obliqu\w*|planific\w*|perfurad\w*|vazad\w*|pir[aâ]mide triangular|piramide de base triangular|oco|oca)\b/.test(
      fold(q),
    )
  )
    return;
  const seed = constructionPreview(q, { rows: [] }) || sketch(q, { rows: [] });
  const spec = spatialSubject(q);
  if (!seed && !spec) return;
  if (seed?.rows[0].variant === "polygon") {
    // Only a regular shape that does not depend on an unknown aspect ratio.
    if (!/\bquadrado\b/.test(fold(q))) return;
    return row(
      "geometry",
      "Quadrado",
      "Observe a figura mencionada.",
      "polygon",
      [],
      seed.rows[0].values,
    );
  }
  const kind = spec?.kind || seed.rows[0].variant;
  const name = {
    sphere: "Esfera",
    circle: "Círculo",
    cone: "Cone",
    cylinder: "Cilindro",
    cube: "Cubo",
    prism: "Prisma",
    pyramid: "Pirâmide",
    tetrahedron: "Tetraedro",
  }[kind];
  if (!name) return;
  if (!seed && !["sphere", "cube", "circle"].includes(kind) && /\d/.test(q))
    return;
  if (kind === "circle")
    return row(
      "geometry",
      name,
      "Observe a figura mencionada.",
      "circle",
      [],
      [50, 50, 40],
    );
  const result = row("solid", name, "Observe o sólido da pergunta.", kind);
  if (spec && spec.view !== "whole") result.section = spec.view;
  return result;
}
const mathKey = (s) =>
  fold(s)
    .replace(/\s|[{}]/g, "")
    .replaceAll("²", "^2")
    .replaceAll("³", "^3")
    .replaceAll("−", "-");
function alreadyPresent(candidate, c) {
  const recent = list(c.recentKeys);
  if (recent.includes(key(candidate))) return true;
  const current = [
    ...list(c.rows),
    ...list(c.scene),
    ...list(c.visible).map((v) =>
      Array.isArray(v) ? { kind: v[1], ink: v[2] } : v,
    ),
  ];
  for (const visible of current.slice(-40)) {
    for (const prior of [visible, visible?.aid]) {
      if (!prior || typeof prior !== "object") continue;
      if (
        ["solid", "geometry"].includes(candidate.kind) &&
        prior.kind === candidate.kind &&
        prior.variant === candidate.variant
      )
        return true;
      if (
        candidate.labels.length &&
        candidate.labels.every((word) =>
          list(prior.labels).some((s) => equals(s, word)),
        )
      )
        return true;
      if (
        !candidate.labels.length &&
        equals(mathKey(prior.ink), mathKey(candidate.ink))
      )
        return true;
      const words =
        " " +
        fold(prior.ink)
          .replace(/[^\p{L}\d]+/gu, " ")
          .trim() +
        " ";
      if (
        candidate.kind === "text" &&
        words.includes(" " + fold(candidate.ink) + " ")
      )
        return true;
      if (
        candidate.labels.length &&
        candidate.labels.every((word) => words.includes(" " + fold(word) + " "))
      )
        return true;
    }
  }
  return false;
}
export function orientation(question, route = {}, context = {}) {
  if (
    typeof question !== "string" ||
    question.length > 900 ||
    !route ||
    !context ||
    typeof route !== "object" ||
    typeof context !== "object"
  )
    return;
  const q = question.normalize("NFC").trim().replace(/ +/g, " ");
  if (!allowed(q, route, context)) return;
  const candidate =
    relation(q) || expression(q) || spatial(q) || measurements(q) || subject(q);
  if (!candidate || alreadyPresent(candidate, context)) return;
  try {
    validate({ mode: "more", rows: [candidate] });
    return candidate;
  } catch {
    return;
  }
}
