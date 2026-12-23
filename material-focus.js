import { itemNumber } from "./references.js";
export const plain = (s) =>
  String(s || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
const generic = new Set(
  "questao questoes atividade atividades problema exercicio exercicios material pergunta mostra explique explica resolve resolva resposta livro outra numero agora pagina aquele aquela esse desse essa dessa foto serie sobre favor anterior enunciado imagem tabela".split(
    " ",
  ),
);
function terms(text) {
  return [
    ...new Set(
      plain(text)
        .split(" ")
        .filter((x) => x.length >= 4 && !generic.has(x))
        .map((x) => x.slice(0, 6)),
    ),
  ];
}
// Only a unique strong match selects a block. General questions are passed
// to the semantic selector, which can explicitly decline a material.
export function matchBlock(q, pages, number = 0) {
  const keys = terms(q);
  if (!keys.length) return;
  const matches = [];
  pages.forEach((p, i) =>
    p.items.forEach((block, index) => {
      if (
        block.kind === "answer" ||
        !itemNumber(block.number) ||
        (number && itemNumber(block.number) !== number)
      )
        return;
      const title = terms(p.title),
        words = terms(block.text);
      const score = keys.reduce(
        (s, k) =>
          s + (words.includes(k) ? 2 : number && title.includes(k) ? 1 : 0),
        0,
      );
      if (score)
        matches.push({
          page: i + 1,
          index,
          score,
          item: itemNumber(block.number),
        });
    }),
  );
  matches.sort((a, b) => b.score - a.score);
  if (matches.length && matches[0].score !== (matches[1]?.score || 0))
    return matches[0];
}
export function isReply(q, step, priorPart) {
  const s = plain(q);
  if (!step?.check && !step?.expectAnswer && !priorPart) return false;
  // In an answer like "é o item D", the copula carries intent. Keep the
  // original accent so that "e o item D?" can still navigate.
  if (
    /^(?:é|acho que é|minha resposta é) (?:[oa] )?(?:item|letra|alternativa|número) [a-z0-9]+[.! ]*$/i.test(
      q.trim(),
    )
  )
    return true;
  if (
    /^(?:(?:eu )?nao entendi|por que|continue|continua|repita|de onde|nao compreendi|como assim|me perdi|explique melhor|nao sei como)/.test(
      s,
    )
  )
    return false;
  if (
    !step?.check &&
    !step?.expectAnswer &&
    !/^(?:(?:e|a|o|acho que e|e o|e a|eu acho|numero|letra|alternativa|item) )?[a-z0-9]+$/.test(
      s,
    )
  )
    return false;
  if (
    /\b(?:questao|exercicio|pagina|foto|resolva|faca|proxima questao|corrija|calcule|mude|pule|mostre|pista|explique)\b/.test(
      s,
    )
  )
    return false;
  if (
    /^(?:e |agora |vamos )?(?:a )?(?:letra|alternativa|item) /.test(s) &&
    /^(?:e |agora |vamos )/.test(s)
  )
    return false;
  return (
    s.split(" ").length <= 5 ||
    /^(?:acho|acredito|minha resposta|eu diria)/.test(s)
  );
}
export function related(block, item) {
  if (block.related?.includes(item)) return true;
  const m = plain(block.text).match(
    /\b(?:questoes|itens|exercicios|atividades) (\d+) (?:a|ate|ao) (\d+)\b/,
  );
  return !!m && item >= Number(m[1]) && item <= Number(m[2]);
}
export function spansPages(row) {
  return (
    row.continues === true ||
    /\b(?:pagina seguinte|proxima pagina|continua na|continuacao na)\b/.test(
      plain(row.text),
    )
  );
}
// "Agora a 8", "próxima", "faz a b": going somewhere in the material. After
// "entendido até aqui?" nothing was asked, so it cannot be an answer. After a
// question about the content, "8" alone is one, and "agora a 8" is not.
export function goesTo(q, { step, task, r }) {
  const s = plain(q);
  const asked = !!step?.check && !step.pause && step.check !== step.pause;
  const letter = task?.partes?.length ? s.match(/^(?:(?:e|agora|entao|vamos|bora|para|pra|pro|faz|faca|fazer|resolve|resolva|quero|pode|ser|ir|ver|passar|passa|na|da|a|o|letra|item|alternativa) )*([a-h])$/)?.[1] : "";
  const part = task?.partes?.includes(letter) && (letter !== "a" || /(?:letra|item|alternativa|a) a$/.test(s)) ? letter : "";
  if (!part && !r.item && !r.advance && !r.part && !r.pinned) return null;
  const strong = /\b(?:agora|vamos|bora|faz|faca|fazer|resolv\w*|proxim[ao]|anterior|seguinte|pul[ae]\w*|volt\w*|passa\w*|questao|exercicio|questoes|exercicios|atividade|problema|foto|pagina)\b/.test(s);
  return !asked || strong ? { part: part || r.part || "" } : null;
}
