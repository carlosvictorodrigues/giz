import test from "node:test";
import assert from "node:assert/strict";
import { catalog, consultPages } from "./study.js";
import { locate, checkedPage } from "./pages.js";
const question = (n, text = "Determine o menor valor") => ({
  number: String(n),
  text,
  legible: true,
  kind: "question",
});
const sheet = (n, items, legible = true) => ({
  order: n,
  printed: String(30 + n),
  legible,
  scanned: true,
  image: "arquivo" + n,
  title: "Lista",
  items,
});
const ask = (q, pages, context = {}) =>
  consultPages({
    q,
    pages,
    selected: [1],
    active: 1,
    signal: new AbortController().signal,
    request: async () => ({ page: 0 }),
    select() {},
    waiting() {},
    ...context,
  });
test("Mantém todos os itens de listas e intervalos, inclusive na seleção enviada ao modelo", async () => {
  const pages = [
    sheet(
      1,
      Array.from({ length: 25 }, (_, i) => question(i + 1)),
    ),
  ];
  for (const [q, nums] of [
    ["a 3 e a 4", [3, 4]],
    ["as questões 3 e 4", [3, 4]],
    ["exercícios 11 ao 13", [11, 12, 13]],
    ["faz os exercícios 19 e 20", [19, 20]],
    ["questões 14 e 22", [14, 22]],
  ]) {
    const x = await ask(q, pages);
    assert.deepEqual(x.study?.numbers, nums, q);
    assert.deepEqual(
      JSON.parse(x.material).material[0].items.map((y) => Number(y.number)),
      nums,
    );
  }
});
test("Variações independentes de numeração, livro e posição em 150 consultas", async () => {
  let k = 0;
  for (const subject of [
    "Literatura",
    "Química",
    "Geografia",
    "Artes",
    "Estatística",
  ]) {
    for (let i = 1; i <= 30; i++) {
      const pos = (i % 3) + 1;
      const pages = [1, 2, 3].map((n) =>
        sheet(n, [question(i + (n === pos ? 0 : 50 * n), subject)]),
      );
      const result = await ask(
        [
          "Resolva o exercício ",
          "Quero estudar a questão ",
          "Faça a atividade ",
        ][i % 3] + i,
        pages,
      );
      assert.deepEqual(result.photos, ["arquivo" + pos], subject + " " + i);
      assert.equal(result.study.item, i);
      k++;
    }
  }
  assert.equal(k, 150);
});
test("Esclarecimento consome o pedido preservado e escolhe a foto indicada", async () => {
  const pages = [sheet(1, [question(4)]), sheet(2, [question(4)])];
  const request = await ask("Resolva a questão 4", pages, {
    active: 0,
    selected: [],
  });
  assert.ok(request.clarification);
  const final = await ask("foto dois", pages, {
    active: 0,
    selected: [],
    clarification: request.clarification,
  });
  assert.equal(final.study.item, 4);
  assert.match(final.resolvedQuestion, /questão 4/);
  assert.deepEqual(final.photos, ["arquivo2"]);
});
test("Legibilidade é por trecho e o bloco de gabarito não vira enunciado", async () => {
  const items = [
    question(8),
    { ...question(9), legible: false },
    { ...question(8, "RESPOSTA PRIVADA"), kind: "answer" },
  ];
  const p = sheet(1, items, false);
  const clean = await ask("Resolva a questão 8", [p]);
  assert.deepEqual(clean.photos, ["arquivo1"]);
  assert.doesNotMatch(clean.material, /PRIVADA/);
  assert.doesNotMatch(JSON.stringify(catalog([p])), /PRIVADA/);
  assert.ok((await ask("Resolva a questão 9", [p])).message);
  assert.equal(checkedPage(p).items.length, 3);
});
test("Uma tentativa não navega na página e um novo exemplo não usa o livro", async () => {
  const pages = [sheet(1, [question(1), question(2)])];
  for (const q of [
    "é o item D",
    "menos dois",
    "a primeira",
    "acho que é um",
    "letra b",
  ]) {
    const a = await ask(q, pages, { step: { check: "Quanto deu?" }, item: 1 });
    assert.equal(a.keepFocus, true, q);
    assert.equal(a.photos, undefined);
  }
  const a = await ask("Me dá um exemplo de problema de frações", pages, {
    item: 1,
  });
  assert.deepEqual(a, {});
  assert.equal(
    (
      await ask("Resolva a questão dois", pages, {
        step: { check: "Quanto deu?" },
      })
    ).study.item,
    2,
  );
});
test("A localização semântica recebe foco mínimo. Desacordo entre página e bloco exige esclarecimento.", async () => {
  const c = catalog([sheet(1, [question(5)]), sheet(2, [question(6)])]);
  const reply = async (endpoint, body) => {
    assert.equal(endpoint, "decisions");
    assert.ok(!JSON.stringify(body).includes("PRIVADO"));
    return {
      answers: [
        { name: "page", choice: "1" },
        { name: "block", choice: "2_1" },
      ],
    };
  };
  assert.deepEqual(
    await locate(reply, "Qual é o dado da tabela?", c, 2, {
      item: 6,
      expected: "PRIVADO",
    }),
    { intent: "clarify" },
  );
});
test("Um texto-base em outra foto e uma continuação sem número acompanham a questão", async () => {
  const p = sheet(2, [question(23)]),
    base = sheet(1, [{ ...question(""), kind: "passage", related: [23] }]);
  assert.deepEqual((await ask("Explique a questão 23", [base, p])).photos, [
    "arquivo2",
    "arquivo1",
  ]);
  const first = sheet(1, [{ ...question(20), continues: true }]);
  assert.ok((await ask("Resolva a questão 20", [first])).message);
  assert.deepEqual(
    (
      await ask("Resolva a questão 20", [
        first,
        sheet(2, [{ ...question(""), kind: "continuation" }]),
      ])
    ).photos,
    ["arquivo1", "arquivo2"],
  );
});
