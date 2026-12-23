import {
  plain,
  matchBlock,
  isReply,
  goesTo,
  related,
  spansPages,
} from "./material-focus.js";
import { reference, itemNumber } from "./references.js";
import { until } from "./reading.js";
import { scoped } from "./task.js";

export function catalog(pages) {
  return pages.map((p, i) => ({
    foto: i + 1,
    title: p.title,
    printed: p.printed,
    items: p.items.map((r) => {
      if (r.kind === "answer") return "[gabarito omitido]";
      const text =
        r.text.length > 92
          ? r.text.slice(0, 45) + "…" + r.text.slice(-46)
          : r.text;
      return [r.number, r.kind, text].filter(Boolean).join(" ");
    }),
    summary: p.summary?.slice(0, 90),
    reading: !p.scanned,
  }));
}

const missing = (message) => ({ handled: true, message });
const pageError = (n) =>
  missing(
    "Não consegui ler a foto " +
      n +
      ". Em Materiais, tente ler de novo ou envie uma foto mais nítida.",
  );
const ambiguity = () =>
  missing(
    "Encontrei mais de uma página possível. Qual é o número da foto que você quer usar?",
  );
function describe(p, numbers, continuation = false, preferred) {
  const items = p.items.filter(
    (x, i) =>
      x.kind !== "answer" &&
      (!numbers.length ||
        numbers.some((n) => related(x, n)) ||
        (continuation && !itemNumber(x.number)) ||
        (numbers.includes(itemNumber(x.number)) &&
          (preferred == null ||
            preferred === i ||
            !["question", "other", undefined].includes(x.kind)))),
  );
  const limit = Math.floor(1370 / Math.max(1, items.length));
  return {
    foto: p.order,
    title: p.title,
    printed: p.printed,
    summary: p.summary?.slice(0, 260),
    legible: p.legible,
    items: items.map((x) => ({
      number: x.number,
      kind: x.kind,
      legible: x.legible,
      text: x.text.slice(0, limit),
    })),
  };
}

// Bind one stable set of pages to the utterance. Later uploads can be consulted
// by the next turn but do not silently retarget the request being processed.
export async function consultPages({
  q,
  step,
  clarification,
  pages,
  active,
  selected,
  item: previous,
  zoom,
  part: priorPart,
  task = null,
  chosen: picked = null,
  last = null,
  request,
  read,
  select,
  signal,
  waiting,
}) {
  if (!pages.length) return {};
  const answer = plain(q);
  if (picked && pages[picked.n - 1]?.items?.[picked.index]) {
    // Picked on the screen: a place, not a number to be looked for.
    const page = pages[picked.n - 1],
      number = itemNumber(page.items[picked.index].number);
    select(picked.n, number, 0, false, picked.part, picked.index);
    const only = describe(
      { ...page, items: page.items.filter((x, i) => i === picked.index || (x.kind !== "answer" && number && !itemNumber(x.number) && related(x, number))) },
      [],
    );
    return {
      material: JSON.stringify({ item: number, part: picked.part, numbers: number ? [number] : [], material: [only], indexed: true }),
      photos: [page.image],
      study: { item: number, numbers: number ? [number] : [], part: picked.part, indexed: true, foto: picked.n, index: picked.index, solve: true, follow: false },
    };
  }
  if (
    clarification?.q &&
    /^(?:na |a |foto |imagem |pagina |da |e a )*(?:[0-9]+|[a-z]+)(?: foto| imagem)?$/.test(
      answer,
    )
  ) {
    const candidate = reference(
      /foto|pagina|imagem/.test(answer)
        ? q
        : "foto " + answer.replace(/^(?:na |a |da |e a )+/, ""),
      pages,
      active,
    );
    if (candidate.n && pages[candidate.n - 1])
      q = clarification.q + " na foto " + candidate.n;
  }
  const going = goesTo(q, { step, task, r: reference(q, pages, active) });
  // Only a question about the content has an answer. "Entendido até aqui?" does
  // not, and neither does being in a letter of the exercise.
  if (!going && isReply(q, step?.pause ? null : step, "")) return { keepFocus: true };
  const txt = q
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
  const contextual =
    /^(?:a|o|aquela|aquele) d[ao] |\b(?:questao|exercicio|atividade|problema) d[aoe] /.test(
      plain(q),
    );
  const clarificationNeeded = () => ({
    ...ambiguity(),
    clarification: { q: q.slice(0, 950) },
  });
  const resolve = () => {
    const r = reference(q, pages, active);
    if (
      !r.pinned &&
      !r.item &&
      active &&
      /^(?:a|o|essa|esse|aquela|aquele) (?:atividade|questao|exercicio|problema) de /.test(
        plain(q),
      )
    )
      r.explicit = true;
    const continuing = plain(q).includes("continua");
    if (
      r.item &&
      continuing &&
      r.n &&
      !r.second &&
      !pages[r.n - 1]?.items?.some((x) => itemNumber(x.number) === r.item)
    ) {
      const first = pages.findIndex((p) =>
        p.items.some((x) => itemNumber(x.number) === r.item),
      );
      if (first >= 0) {
        r.second = r.n;
        r.n = first + 1;
      }
    }
    if (!r.pinned && (contextual || r.item)) {
      const block = matchBlock(q, pages, r.item);
      if (block)
        Object.assign(r, {
          n: block.page,
          item: block.item,
          preferred: block.index,
          ambiguous: false,
          explicit: true,
        });
    }
    return r;
  };
  let r = resolve();
  if (going?.part && !r.item && !r.advance && !r.pinned) Object.assign(r, { part: going.part, explicit: true, solve: true });
  // "Volta para a questão", with no number: the one that was left.
  if (!task && last && !r.item && !r.pinned && /\b(?:volt\w*|continu\w*|retom\w*)\b.*\b(?:questao|exercicio|problema|atividade)\b/.test(answer)) {
    const n = pages.findIndex((p) => last.id.startsWith(p.id + ":")) + 1;
    if (n) Object.assign(r, { n, item: last.numero, preferred: last.index, part: last.parte, explicit: true, pinned: true });
  }
  if (
    !r.explicit &&
    /^(?:sim|entendi|ok|certo|correto|obrigad[ao])[.?! ]*$/.test(txt)
  )
    return task ? { keepFocus: true } : {};
  if (
    r.fresh &&
    !r.pinned &&
    !r.item &&
    !/\b(?:caderno|foto|livro|material)\b/.test(answer)
  )
    return task ? { keepFocus: true } : {};
  const awaited = new Set();
  async function ensure(p) {
    if (!p || p.scanned || awaited.has(p)) return;
    awaited.add(p);
    waiting(p.order);
    await until(read(p, true), signal);
    signal.throwIfAborted();
  }
  const refresh = () => (r = resolve());
  // A later photo may contain the same exercise number as an already read book.
  // Prefer the active page after it is indexed, never the fastest scan.
  if ((r.item && !r.pinned) || (r.printed && !r.n) || r.missingPair) {
    await ensure(pages[active - 1]);
    refresh();
    if (!r.n || r.missingPair) {
      const pending = pages.filter((p) => !p.scanned && !awaited.has(p));
      if (pending.length) {
        waiting();
        await Promise.all(pending.map(ensure));
        refresh();
      }
    }
  }
  if (r.ambiguous) return clarificationNeeded();
  if (r.item && !r.pinned && !r.n && pages.length > 1)
    return {
      ...missing(
        "Não encontrei o número dessa questão no índice. Em qual foto ela aparece?",
      ),
      clarification: { q },
    };
  if (
    r.missingPair ||
    (r.pinned && (!pages[r.n - 1] || (r.second && !pages[r.second - 1])))
  )
    return missing(
      "Não encontrei essa página no material enviado. Confira o número da foto ou envie a página.",
    );
  let n = r.n;
  const follow =
    !r.pinned &&
    !r.item &&
    (r.part ||
      r.advance ||
      r.zoom ||
      r.annotate ||
      (r.follow && selected.includes(active)));
  if (!n && active && follow) n = active;
  if (!n && pages.length === 1 && r.item) n = 1;
  let intent;

  if (!n) {
    // A semantic question can arrive before any usable text has been indexed.
    // Only retry when the selector explicitly needs missing evidence.
    const lookup = async () => {
      try {
        const data = await request(
          "locate",
          {
            question: q,
            catalog: catalog(pages),
            active,
            focus: {
              item: previous,
              part: priorPart,
              ...(task ? { atual: task.rotulo + ": " + task.enunciado.slice(0, 380) } : {}),
              pending:
                typeof step?.check === "string"
                  ? step.check.slice(0, 160)
                  : undefined,
            },
          },
          signal,
        );
        const ref = data.page;
        if (ref && typeof ref === "object") {
          intent = ref.intent;
          if (ref.index != null) {
            const row = pages[ref.page - 1]?.items[ref.index];
            if (!row || row.kind === "answer") {
              intent = "clarify";
              return 0;
            }
            r.item = itemNumber(row.number);
            r.preferred = ref.index;
          }
          return ref.page || 0;
        }
        return ref;
      } catch {
        signal.throwIfAborted();
        // Not knowing is not a reason to leave the question.
        intent = task ? "same" : undefined;
        return 0;
      }
    };
    n = await lookup();
    signal.throwIfAborted();
    if (n === "pending") {
      await Promise.all(pages.map(ensure));
      signal.throwIfAborted();
      n = await lookup();
      if (!n || n === "pending")
        return missing(
          "Não identifiquei o trecho com segurança. Em qual foto devo procurar?",
        );
    }
    signal.throwIfAborted();
    if (["reply", "same"].includes(intent)) return { keepFocus: true };
    if (intent === "clarify") return clarificationNeeded();
    if (!n && contextual && r.explicit) return clarificationNeeded();
    if (
      !n &&
      r.explicit &&
      /\b(?:foto|dessa pagina|essa pagina|meu caderno|nessa folha|livro que enviei|nessa questao|aqui)\b/.test(
        plain(q),
      )
    )
      n = active || 1;
  }
  // Only here is it known that the learner went to something else.
  if (!n) return { left: true };
  const page = pages[n - 1];
  if (!page) return missing("Não encontrei essa foto no material da aula.");
  let second = r.second || (follow && selected[0] === n ? selected[1] : 0);
  const chosen = [page];
  if (second && second !== n && pages[second - 1])
    chosen.push(pages[second - 1]);
  await Promise.all(chosen.map(ensure));
  signal.throwIfAborted();

  let item =
    r.item ||
    // The number of the other photo is not a number of this one.
    (n === active && (!task || task.foto === n) && (follow || (!r.pinned && !r.explicit)) ? previous : 0) ||
    0;
  if (r.advance) {
    const numbers = [
      ...new Set(page.items.map((x) => itemNumber(x.number)).filter(Boolean)),
    ];
    const pos = numbers.indexOf(previous);
    item = numbers[pos + r.advance];
    if (!item || pos < 0)
      return missing("Qual é o número da questão que você quer ver agora?");
  }
  // Another photo, and nobody said which question. With only one there is
  // nothing to ask. With several, guessing is how they got mixed.
  if (!item && !r.items?.length && !r.zoom && (!task || task.foto !== n) && (r.follow || r.solve || r.explicit)) {
    const inside = page.items.flatMap((x, i) => (x.kind === "question" || (["other", undefined].includes(x.kind) && itemNumber(x.number)) ? [i] : []));
    const text = plain(q);
    // "Explique esse trecho" is about the page, not about an exercise.
    const about = (r.solve || /\b(?:questao|exercicio|atividade|problema|ess[ae]|est[ae]|iss[oa]|aqui)\b/.test(text)) && !/\b(?:trecho|texto|parte|frase|paragrafo|figura|grafico|tabela|mapa|esquema|poema|pagina|resumo|resum\w*|tod[ao]s|inteir[ao]|lista)\b/.test(text);
    const looks = !about || /^(?:volta|volte|mostr\w*|ampli\w*|abr\w*|aponte)\b/.test(txt);
    if (inside.length === 1 && !looks) {
      r.preferred = inside[0];
      item = itemNumber(page.items[inside[0]].number);
    } else if (inside.length > 1 && !looks)
      return { ...missing("Essa foto tem mais de uma questão. Qual delas?"), clarification: { q: q.slice(0, 950) }, choose: n };
  }
  const part =
    r.part ||
    (!r.item && !r.advance && item && item === previous && n === active
      ? priorPart
      : "") ||
    "";
  const numbers = r.items?.length ? r.items : item ? [item] : [];
  const primary = page.items.filter(
    (x) =>
      item &&
      itemNumber(x.number) === item &&
      [undefined, "question", "other"].includes(x.kind),
  );
  if (primary.length > 1 && r.preferred == null) {
    const hit = matchBlock(q, [page], item);
    if (!hit)
      return missing(
        "Há mais de um exercício com esse número na foto. Qual é a seção ou o início do enunciado?",
      );
    r.preferred = hit.index;
  }
  const extension =
    primary.some(spansPages) || /\bcontinua (?:na|em)\b/.test(plain(q));
  if (!second && item) {
    if (extension) {
      const next = pages.find(
        (p) =>
          p !== page &&
          itemNumber(page.printed) &&
          itemNumber(p.printed) === itemNumber(page.printed) + 1,
      );
      if (next) second = next.order;
      else if (!itemNumber(page.printed) && pages[n]) second = n + 1;
      else
        return missing(
          "O enunciado continua em outra página. Pode enviar a continuação ou indicar a foto?",
        );
    } else {
      const linked = pages.filter(
        (p) =>
          p !== page &&
          p.items.some((x) => !itemNumber(x.number) && related(x, item)) &&
          itemNumber(p.printed) &&
          itemNumber(p.printed) + 1 === itemNumber(page.printed),
      );
      if (linked.length === 1) second = linked[0].order;
    }
    if (second && second !== n) {
      const extra = pages[second - 1];
      await ensure(extra);
      chosen.push(extra);
    }
  }
  signal.throwIfAborted();
  const material = chosen.map((p, i) =>
    describe(p, numbers, extension && i > 0, i === 0 ? r.preferred : undefined),
  );
  const bad = chosen.find(
    (p, i) =>
      !p.scanned ||
      (p.legible === false &&
        (!numbers.length ||
          !material[i].items.length ||
          material[i].items.some((x) => x.legible !== true))) ||
      material[i].items.some(
        (x) => x.legible === false && numbers.includes(itemNumber(x.number)),
      ),
  );
  if (bad) return pageError(bad.order);
  const indexed =
    !item ||
    numbers.every((v) =>
      material.some((a) => a.items.some((x) => itemNumber(x.number) === v)),
    );
  if (numbers.length > 1 && !indexed)
    return missing(
      "Não localizei todos os itens pedidos na mesma página. Quais fotos devo usar?",
    );
  // Two photos may have a question 3. What is chosen is a place on a page.
  const chosenIndex = () => {
    if (r.preferred != null) return r.preferred;
    if (!item || numbers.length > 1) return null;
    const i = page.items.findIndex((x) => itemNumber(x.number) === item && [undefined, "question", "other"].includes(x.kind));
    return i >= 0 ? i : null;
  };
  const summary = JSON.stringify({
    item,
    part,
    numbers,
    material,
    indexed,
    ...(clarification?.q ? { pedido: q.slice(0, 950) } : {}),
  });
  select(
    n,
    item,
    second,
    r.zoom || (follow && zoom && item === previous),
    part,
    chosenIndex(),
  );
  if (
    // Going back to a question is asking the teacher to go back to it. Showing
    // a page is only looking.
    !(item && /^(?:volta|volte|voltar|vamos voltar)\b/.test(txt)) &&
    /^(?:volta|volte|mostre|amplie|destaque|circule|abra|recupere|aponte)\b/.test(
      txt,
    ) &&
    !/(resolv|expli|calcul|compar|soluc|respost|resolu|faca|como|por que)/.test(
      txt,
    )
  )
    return indexed
      ? { handled: true }
      : missing(
          "Não consegui localizar esse trecho. Confirme a página ou aproxime a foto.",
        );
  // Send the original even when the index omits an exercise. The planning
  // model must confirm the requested number against the image before solving.
  return {
    material: summary,
    ...(clarification?.q && q.startsWith(clarification.q)
      ? { resolvedQuestion: q.slice(0, 1200) }
      : {}),
    photos: chosen.map((p) => p.image),
    study: {
      item,
      numbers,
      part,
      indexed,
      paginas: [n, ...(second && second !== n ? [second] : [])],
      indices: numbers.length > 1 ? numbers.map((v) => page.items.findIndex((x) => itemNumber(x.number) === v && x.kind !== "answer")) : null,
      foto: n,
      index: chosenIndex(),
      solve: r.solve,
      follow: !!follow,
    },
  };
}

// Prune stale board history before losing evidence from the selected pages.
// Material is itself structured JSON, so never truncate a serialized string.
export function lessonContext(context, selection) {
  const c = scoped(JSON.parse(context), selection);
  if (!selection.material && JSON.stringify(c).length <= 14000) return JSON.stringify(c);
  if (selection.material)
    Object.assign(c, { material: selection.material, study: selection.study });
  const encode = () => JSON.stringify(c);
  for (const field of [
    "picture",
    "scene",
    "recentKeys",
    "aside",
    "versions",
    "porVir",
    "progress",
    "history",
    "visible",
    "step",
  ]) {
    if (encode().length <= 14000) break;
    delete c[field];
  }
  if (encode().length > 14000)
    return JSON.stringify({
      material: c.material,
      study: c.study,
      tarefa: c.tarefa,
      outras: c.outras,
      coordinated: c.coordinated,
      blocks: c.blocks,
      canvas: c.canvas,
      dynamic: c.dynamic,
    });
  return encode();
}
