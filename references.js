// Only read a number in a reference position. Quantities in the exercise
// itself, negatives and ranges are not page numbers.
const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
const words = new Map();
function add(start, step, list) {
  list
    .split(" ")
    .forEach((alternatives, i) =>
      alternatives.split("|").forEach((w) => words.set(w, start + step * i)),
    );
}
add(
  1,
  1,
  "um|uma dois|duas tres quatro cinco seis sete oito nove dez onze doze treze catorze|quatorze quinze dezesseis|dezasseis dezessete|dezassete dezoito dezenove|dezanove",
);
add(20, 10, "vinte trinta quarenta cinquenta sessenta setenta oitenta noventa");
add(
  100,
  100,
  "cem|cento duzentos|duzentas trezentos|trezentas quatrocentos|quatrocentas quinhentos|quinhentas seiscentos|seiscentas setecentos|setecentas oitocentos|oitocentas novecentos|novecentas",
);
for (const suffix of ["a", "o"]) {
  const ord = (n, step, roots) =>
    add(
      n,
      step,
      roots
        .split(" ")
        .map((s) => s + suffix)
        .join(" "),
    );
  ord(800, 1, "oitocentesim");
  ord(1, 1, "primeir segund terceir quart quint sext setim oitav non");
  ord(
    10,
    10,
    "decim vigesim trigesim quadragesim quinquagesim sexagesim septuagesim octogesim nonagesim",
  );
  ord(
    100,
    100,
    "centesim ducentesim trecentesim quadringentesim quingentesim sexcentesim septingentesim octingentesim nongentesim",
  );
}
export function numberAt(tokens, i) {
  const digits = tokens[i]?.match(/^(?:ordinal)?0*(\d{1,6})(?:[a-z])?$/);
  if (digits) return { value: Number(digits[1]), end: i + 1 };
  let total = 0,
    group = 0,
    place = 1000;
  while (i < tokens.length) {
    const join = tokens[i] === "e" && (group || total) ? 1 : 0;
    const w = tokens[i + join];
    if (w === "mil" && !total) {
      total = (group || 1) * 1000;
      group = 0;
      place = 1000;
      i += join + 1;
      continue;
    }
    const v = words.get(w);
    if (!v || v >= place) break;
    group += v;
    i += join + 1;
    place = v >= 100 ? 100 : v >= 20 || w?.startsWith("decim") ? 10 : 1;
    if (w === "cem") place = 1;
  }
  return { value: total + group, end: i };
}
export function itemNumber(value) {
  const s = fold(String(value ?? ""))
    .replace(/^\([^)]{1,28}\)\s*/, "")
    .replace(
      /^(?:n[º°.o]|desafio|tarefa|exercicio resolvido|[rpt](?=\.?\s*\d))\.?\s*/,
      "",
    )
    .replace(
      /^(?:questao|exercicio|problema|item|atividade|pagina|pag|q|ex)\.?\s*(?:n(?:umero|[oº°.]?)\s*)?/,
      "",
    );
  if (/^\d+\.\d/.test(s)) return 0;
  return Number(s.match(/^\s*#?(\d{1,6})(?!\d)/)?.[1] || 0);
}
const pageWords = /^(foto|pagina|imagem|folha|pag)$/;
const exerciseWords =
  /^(questao|exercicio|atividade|problema|item|pergunta|tarefa|desafio)$/;
function target(tokens, kind) {
  for (let i = 0; i < tokens.length; i++) {
    if (!kind.test(tokens[i])) continue;
    let j = i + 1;
    if (tokens[j] === "de") j++;
    if (["numero", "num", "n"].includes(tokens[j])) j++;
    const after = numberAt(tokens, j);
    if (after.value) return { ...after, word: tokens[i], at: j };
    for (let k = Math.max(0, i - 5); k < i; k++) {
      if (["uma", "um"].includes(tokens[k]) || tokens[k - 1] === "e") continue;
      const before = numberAt(tokens, k);
      // "A terceira questão" is one of them. "Três questões" is how many.
      if (before.value && before.end === i && !/^ordinal|(?:eir|und|rceir|art|int|ext|etim|itav|non|ecim|esim)[oa]$/.test(tokens[i - 1])) continue;
      if (before.value && before.end === i)
        return { ...before, word: tokens[i], at: k };
    }
  }
  return { value: 0 };
}
export function reference(q, pages, active = 0) {
  const text = fold(q)
    .replace(/\bquestoes\b/g, "questao")
    .replace(/\bexercicios\b/g, "exercicio")
    .replace(/\b(?:por favor|pra mim|para mim)\b/g, " ")
    .replace(/\b(?:n[º°.]|nro)\s*/g, "numero ")
    .replace(/\b(\d{1,4})[ªº°]/g, "ordinal$1")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
  const tokens = text.split(" ");
  // Repair a short dictation error only when a known exercise number
  // immediately follows it. Never reinterpret nouns in longer questions.
  if (active && tokens.length <= 5) {
    const i = tokens[0] === "a" ? 1 : 0;
    const word = tokens[i] || "";
    const num = numberAt(tokens, i + 1);
    if (
      num.value &&
      num.end === tokens.length &&
      pages.some((p) => p.items.some((x) => itemNumber(x.number) === num.value))
    ) {
      const sounds = (w) =>
        w
          .replace(/^qu|^k|^c(?=e)|^s/, "s")
          .replace(/ss|sc|c(?=i)/g, "s")
          .replace(/stao$/, "sao");
      const match = ["questao", "exercicio"].find(
        (x) => sounds(x) === sounds(word),
      );
      if (match) tokens[i] = match;
    }
  }
  const page = target(tokens, pageWords),
    task = target(tokens, exerciseWords);
  // Parse an optional determiner, number and subpart together. Stop as
  // soon as the next word describes a quantity rather than a reference.
  let request = task;
  if (!task.value) {
    const prefix =
      /^(?:(?:agora|e|entao|eu|me|pode|ser|quero|queria|vamos|ver|pra|para|faca|faz|fazer|resolva|resolve|resolver|explique|explica|mostre|mostra|a|o|da|do|de|numero) )*$/;
    for (let i = 0; i < tokens.length; i++) {
      const num = numberAt(tokens, i);
      if (!num.value) continue;
      const head = tokens.slice(0, i).join(" ");
      const tail = tokens.slice(num.end).join(" ");
      if (!(
        prefix.test(head ? head + " " : "") ||
        /^(?:letra|alternativa|item) [a-z] d[ao]$/.test(head)
      ))
        continue;
      if (
        tail &&
        !/^(?:letra|alternativa|item|da|do|na|no|em|faz|faca|ela continua|e a|ao|[a-z]$)\b/.test(
          tail,
        )
      )
        continue;
      if (
        !head &&
        (!active ||
          !pages[active - 1]?.items?.some(
            (x) => itemNumber(x.number) === num.value,
          ))
      )
        continue;
      request = { ...num, at: i };
      break;
    }
  }
  let item = request.value;
  const romans = [
    "",
    "i",
    "ii",
    "iii",
    "iv",
    "v",
    "vi",
    "vii",
    "viii",
    "ix",
    "x",
  ];
  const romanIndex = tokens.findIndex(
    (w) => w === "romano" || w === "afirmacao",
  );
  let part =
    text.match(
      /\b(?:letra|alternativa|alinea|subitem|item) ([a-z]|[ivx]{1,6})\b/,
    )?.[1] ||
    (item && /^[a-z]$/.test(tokens[request.end]) && !tokens[request.end + 1]
      ? tokens[request.end]
      : "") ||
    (item && tokens[request.at]?.match(/^\d+([a-z])$/)?.[1]) ||
    (item && text.match(/\bso a ([a-z])$/)?.[1]) ||
    "";
  if (romanIndex > 0)
    part = romans[numberAt(tokens, romanIndex - 1).value] || part;
  if (
    task.word === "item" &&
    active &&
    pages[active - 1]?.items?.some((x) => /\bII[.)]/.test(x.text))
  ) {
    part = romans[item] || part;
    if (part) item = 0;
  }
  const scope = tokens.findIndex((w) =>
    ["dessa", "desta", "nessa", "nesta", "da"].includes(w),
  );
  if (
    scope > 0 &&
    pageWords.test(tokens[scope + 1]) &&
    active &&
    /\b(?:primeir[ao]|ultim[ao])\b/.test(text)
  ) {
    const indexed = pages[active - 1]?.items
      ?.map((x) => itemNumber(x.number))
      .filter(Boolean);
    item = indexed?.at(/ultim/.test(text) ? -1 : 0) || item;
  }
  const items = item ? [item] : [];
  if (item && request.end) {
    let start = request.end;
    while (items.length < 8 && ["e", "ao", "ate"].includes(tokens[start])) {
      const next = numberAt(
        tokens,
        start + (["a", "o"].includes(tokens[start + 1]) ? 2 : 1),
      );
      if (!next.value) break;
      if (
        tokens[start] !== "e" &&
        next.value > items.at(-1) &&
        next.value - items.at(-1) <= 7
      ) {
        for (let n = items.at(-1) + 1; n < next.value; n++) items.push(n);
      }
      items.push(next.value);
      start = next.end;
    }
  }
  const printed = ["pagina", "pag"].includes(page.word) ? page.value : 0;
  const matchingPages = printed
    ? pages.flatMap((p, i) =>
        itemNumber(p.printed) === printed ? [i + 1] : [],
      )
    : [];
  const candidates = item
    ? pages.flatMap((p, i) =>
        p.items.some((r) => itemNumber(r.number) === item) ? [i + 1] : [],
      )
    : [];
  const exact = matchingPages.filter((n) => candidates.includes(n));
  const matches = exact.length ? exact : matchingPages;
  let n = printed
    ? matches.includes(active)
      ? active
      : matches[0] || 0
    : page.value;
  if (/\bultima (foto|imagem|pagina|folha)\b/.test(text)) n = pages.length;
  if (/\b(foto|pagina|imagem|folha) anterior\b/.test(text))
    n = Math.max(1, active - 1);
  if (/\bproxima (foto|pagina|imagem|folha)\b/.test(text)) n = active + 1;
  const compare = /compar|conferir|confira|corrij/.test(text);
  let second = 0;
  // Also accept “da foto dois ... na foto três”, including a continuation.
  if (page.value && !printed) {
    const other = target(tokens.slice(page.end), pageWords);
    if (other.value && !["pagina", "pag"].includes(other.word))
      second = other.value;
  }
  const pair = tokens.findIndex((w) =>
    /^(fotos|paginas|imagens|folhas)$/.test(w),
  );
  let missingPair = false;
  if (pair >= 0) {
    const a = numberAt(tokens, pair + 1),
      b = numberAt(tokens, a.end + 1);
    if (a.value && b.value && ["e", "com"].includes(tokens[a.end])) {
      const lookup = (x) =>
        tokens[pair] === "paginas"
          ? pages.findIndex((p) => itemNumber(p.printed) === x) + 1
          : x;
      n = lookup(a.value);
      second = lookup(b.value);
      missingPair = !n || !second;
    }
  }
  if (
    item &&
    !n &&
    candidates.length > 1 &&
    /\boutra (?:foto|pagina|folha)\b/.test(text)
  ) {
    const rest = candidates.filter((i) => i !== active);
    if (rest.length === 1) n = rest[0];
  }
  if (
    printed &&
    !n &&
    page.at > 0 &&
    /(?:eira|unda|ceira|arta|inta|esima)$/.test(tokens[page.at]) &&
    pages[printed - 1] &&
    !pages[printed - 1].printed
  )
    n = printed;
  const pinned = !!(page.value || n || missingPair);
  if (!pinned && item)
    n = candidates.includes(active) ? active : candidates[0] || 0;
  const ambiguous =
    !!(printed && matches.length > 1 && !matches.includes(active)) ||
    (!pinned && candidates.length > 1 && !candidates.includes(active));
  const advance =
    (!item &&
      !pinned &&
      /^(?:(?:agora|pula|pra|a|o|e|de) )*(?:cima|baixo|depois|seguinte)$/.test(
        text,
      )) ||
    (!item &&
      !pinned &&
      /\b(proxim[ao]|anterior|seguinte)\b/.test(text) &&
      (tokens.some((w) => exerciseWords.test(w)) ||
        /^(?:agora |vamos )?(?:a |o )?(?:proxim[ao]|anterior|seguinte)$/.test(
          text,
        )));
  const fresh =
    /\b(?:crie|elabore|invente|proponha|monte|me de|me passe|formule) (?:para mim |pra mim )?(?:um|uma|outr[ao]|nov[ao]) (?:nov[ao] )?(?:questao|exercicio|atividade|problema|pergunta)\b/.test(
      text,
    ) ||
    /\b(?:tenho|posso fazer|quero fazer) uma pergunta\b/.test(text) ||
    /\b(?:exemplos? de|um novo|uma nova) (?:problemas?|exercicios?|atividades?|questoes|questao)\b/.test(
      text,
    );
  const explicit = !!(
    pinned ||
    item ||
    part ||
    advance ||
    (!fresh &&
      tokens.some((w) => pageWords.test(w) || exerciseWords.test(w))) ||
    /\b(caderno|livro|enunciado|material (?:enviado|que (?:eu )?enviei)|que (?:eu )?(?:enviei|mandei|fotografei)|escrito (?:ai|aqui)|nessa aqui|nesta aqui)\b/.test(
      text,
    )
  );
  const follow =
    !!part ||
    /\b(?:essa|esta|isso|mesma questao)(?: aqui| questao)?$/.test(text) ||
    /^(?:e |mas |agora )?(?:por que$|como assim$|nao entendi$|continue$|continua$|prossiga$|retome$|explique melhor$|repita$|de onde (?:veio|saiu))\b/.test(
      text,
    ) ||
    /\b(?:[nd]?ess[ae]|[nd]?est[ae]|iss[oa]|ist[oa]) (?:aqui|grafico|texto|trecho|frase|poema|redacao|calculo|tabela|desenho|resposta|conta|parte|material|figura|mapa|esquema|diagrama|paragrafo|imagem|atividade)\b/.test(
      text,
    ) ||
    /^(?:faca|faz|resolva|resolve|explique|explica|leia|le|calcule|corrija|resuma)(?: pra mim| para mim)?(?: (?:iss[oa]|ist[oa]|ess[ae]|est[ae]|ai|aqui|tudo|agora|por favor|comigo))*$/.test(
      text,
    );
  const solve =
    (/\b(?:resolv\w*|resolucao|faca|faz|fazer|calcule|calcula|responda|solucione)\b/.test(
      text,
    ) ||
      ((advance || part) &&
        /^(?:(?:e|a|o|agora|entao|vamos|para|pra) )*(?:(?:letra|item|alternativa) [a-z]|(?:proxim[ao]|seguinte|anterior)(?: questao| exercicio)?)$/.test(
          text,
        ))) &&
    !/\b(?:nao|sem|dica|pista|so a resposta|apenas a resposta|tente|sozinho|sozinha|faz sentido)\b/.test(
      text,
    );
  return {
    n,
    item,
    items,
    part,
    printed,
    pinned,
    ambiguous,
    missingPair,
    compare,
    fresh,
    second,
    explicit,
    follow,
    solve,
    advance: advance ? (/anterior|cima/.test(text) ? -1 : 1) : 0,
    zoom: /ampli|zoom|aproxim|recort/.test(text),
    annotate: /marqu|destac|circul|sublinh|aponte/.test(text),
  };
}
