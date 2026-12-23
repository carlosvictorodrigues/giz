import test from "node:test";
import assert from "node:assert/strict";
import { reference, itemNumber } from "./references.js";
import { consultPages, lessonContext } from "./study.js";
import { readingQueue } from "./reading.js";
import { checkedPage } from "./pages.js";
import { planTurn } from "./planner.js";
const page = (order, printed, ...numbers) => ({
  order,
  printed: String(printed),
  image: "foto" + order,
  title: "Coleção " + order,
  scanned: true,
  legible: true,
  items: numbers.map((number) => ({
    number: String(number),
    text: "Foto " + order + " · questão " + number,
  })),
});
const books = () => [
  page(1, 199, 18, 19, 20),
  page(2, 82, "Q.37", "Ex.38"),
  page(3, 199, 19, 22),
];
function query(q, more = {}) {
  return consultPages({
    q,
    pages: books(),
    selected: [1],
    active: 1,
    signal: new AbortController().signal,
    request: async () => ({ page: 0 }),
    select() {},
    waiting() {},
    ...more,
  });
}
test("Referências, ordinais, impresso e números por extenso", () => {
  for (const [q, n] of [
    ["exercício de número dezessete", 17],
    ["questão 19b", 19],
    ["a décima nona questão", 19],
    ["Faça a dezenove", 19],
    ["Resolva a dezenove da segunda foto", 19],
    ["exercício nº cento e vinte e um", 121],
    ["atividade trinta e duas", 32],
    ["oitocentésima septuagésima quarta questão", 874],
    ["problema dois mil e sete", 2007],
    ["desafio duzentos e cinquenta e quatro", 254],
    ["Resolva a 47ª questão", 47],
    ["pergunta 000381", 381],
  ]) {
    assert.equal(reference(q, books()).item, n, q);
  }
  assert.equal(itemNumber("Questão nº 23a"), 23);
  assert.equal(itemNumber("Pág. 199"), 199);
  assert.equal(reference("Resolva a questão 19b", books()).part, "b");
  assert.equal(reference("Questão 19, letra e", books()).part, "e");
  assert.equal(
    reference("Resolva a questão 19, página cento e noventa e nove", books(), 3)
      .n,
    3,
  );
  for (const q of [
    "a queda de 15%",
    "em 3 horas a 17 metros",
    "o que são dois terços?",
    "quantos são 12 em 76?",
    "em 1850 duas pessoas",
  ]) {
    const r = reference(q, books());
    assert.ok(!r.explicit && !r.item && !r.n, q);
  }
});
test("Três formatos de catálogo em cada uma de doze disciplinas, com variações de ordem e enunciado", async () => {
  const areas = [
    "Matemática",
    "Português",
    "História",
    "Geografia",
    "Inglês",
    "Química",
    "Física",
    "Biologia",
    "Artes",
    "Filosofia",
    "Sociologia",
    "Educação Física",
  ];
  let count = 0;
  for (const [i, area] of areas.entries()) {
    const target = 17 + i * 13;
    for (const shift of [0, 1, 2]) {
      const pages = [0, 1, 2].map((j) => {
        const k = (j + shift) % 3;
        const p = page(
          j + 1,
          193 + k * 40 + i,
          ...[target - 1, target, target + 1].map(
            (num) => ["Questão " + num, "Ex. " + num, "Q" + num + "b"][k],
          ),
        );
        p.title = area + " coleção " + k;
        return p;
      });
      for (const p of pages)
        for (const q of [
          "Faça a questão " + target + " da foto " + p.order,
          "Resolva o exercício " + target + " da página " + p.printed,
          "Na imagem " + p.order + ", calcule o item " + target,
          "Página " +
            p.printed +
            ", atividade " +
            target +
            ", letra b. Responda.",
        ]) {
          const x = await query(q, { pages, active: (p.order % 3) + 1 });
          assert.deepEqual(x.photos, [p.image], q);
          assert.ok(
            x.study.indexed && x.study.solve && x.study.item === target,
            q,
          );
          assert.equal(JSON.parse(x.material).material[0].items.length, 1);
          count++;
        }
    }
  }
  assert.equal(count, 432);
});
test("Ambiguidade, duplicação, página implícita, página ausente e enunciado sem número", async () => {
  for (const q of ["Faça a questão 19", "Abra a página 199"]) {
    const x = await query(q, { active: 2 });
    assert.match(x.message, /mais de uma/);
    assert.ok(!x.photos);
  }
  assert.deepEqual((await query("Questão 22 da página 199")).photos, ["foto3"]);
  assert.deepEqual((await query("Compare as fotos um e dois")).photos, [
    "foto1",
    "foto2",
  ]);
  assert.deepEqual((await query("Compare as páginas 82 e 199")).photos, [
    "foto2",
    "foto1",
  ]);
  for (const q of [
    "Abra a foto 7",
    "Resolva a atividade 92",
    "Compare as fotos 3 e 12",
    "Veja a página 754",
  ]) {
    const x = await query(q);
    assert.ok(x.handled && x.message && !x.photos, q);
  }
  const p = checkedPage({
    legible: true,
    items: [{ text: "x < 3 ou x > 12" }, { number: "4", text: "um item" }],
  });
  assert.equal(p.items[0].number, "");
  assert.equal(p.items[0].text, "x ＜ 3 ou x ＞ 12");
  const x = await query("Explique esse trecho", {
    pages: [{ ...page(1, 33), ...p }],
  });
  assert.match(x.material, /x ＜ 3/);
  assert.equal(x.study.item, 0);
  const fallback = await query("Faça a 75 da foto 2");
  assert.equal(fallback.study.indexed, false);
  assert.deepEqual(fallback.photos, ["foto2"]);
});
test("Continuação, mudança de letra, próxima, dica, referência por tema e assunto novo", async () => {
  const previous = { item: 19, part: "b", zoom: true };
  const x = await query("E a letra c?", previous);
  assert.equal(x.study.part, "c");
  assert.ok(x.study.solve);
  assert.equal(x.study.item, 19);
  assert.equal((await query("Não entendi", previous)).study.part, "b");
  assert.equal(
    (await query("Agora a próxima questão", previous)).study.item,
    20,
  );
  assert.ok(
    !(await query("Dê só uma dica da questão 19 sem resolver", previous)).study
      .solve,
  );
  assert.ok(!(await query("Por que a Terra gira?", previous)).photos);
  assert.ok(!(await query("Crie um exercício de história", previous)).photos);
  assert.ok(!(await query("Posso fazer uma pergunta?", previous)).photos);
  const lookup = await query("Em qual estação a chuva aumentou?", {
    request: async () => ({ page: 3 }),
  });
  assert.deepEqual(lookup.photos, ["foto3"]);
  assert.equal(lookup.study.item, 0);
});
const tick = () => new Promise((r) => setImmediate(r));
test("A fila reutiliza a leitura na retomada e ignora um cancelamento só do turno", async () => {
  const pages = books(),
    session = new AbortController(),
    first = new AbortController();
  const pending = pages[0];
  pending.scanned = false;
  let resolve,
    calls = 0,
    selected = 0;
  const read = readingQueue(async (p) => {
    calls++;
    await new Promise((r) => (resolve = r));
    p.scanned = true;
  }, session.signal);
  const options = { pages, read, select: () => selected++ };
  const initial = read(pending);
  const old = query("Resolva a questão 19", {
    ...options,
    signal: first.signal,
  });
  const next = query("Resolva a questão 18", options);
  await tick();
  assert.equal(calls, 1);
  assert.equal(selected, 0);
  first.abort();
  await assert.rejects(old, { name: "AbortError" });
  resolve();
  await initial;
  assert.equal((await next).study.item, 18);
  assert.equal(selected, 1);
  assert.equal(calls, 1);
});
test("Prioridade e limite de duas leituras simultâneas, encerramento sem processar fila antiga", async () => {
  const session = new AbortController(),
    busy = [],
    seen = [];
  const read = readingQueue(async (p) => {
    seen.push(p.order);
    await new Promise((resolve) => busy.push(resolve));
  }, session.signal);
  const pages = Array.from({ length: 6 }, (_, i) => ({ order: i + 1 }));
  const all = pages.map((p) => read(p));
  read(pages[5], true);
  await tick();
  assert.deepEqual(seen, [1, 2]);
  busy[0]();
  await tick();
  assert.deepEqual(seen, [1, 2, 6]);
  session.abort();
  await Promise.all(all);
  for (const end of busy) end();
  await tick();
  assert.deepEqual(seen, [1, 2, 6]);
});
test("Se a foto ativa está em leitura, a página mais rápida de outro livro não toma seu lugar", async () => {
  const pages = books();
  pages[2].scanned = false;
  pages[2].items = [];
  const x = await query("Resolva a questão dezenove", {
    active: 3,
    pages,
    read: async (p) => Object.assign(p, page(3, 199, 19)),
  });
  assert.deepEqual(x.photos, ["foto3"]);
  for (const failure of [
    { legible: false, scanned: true },
    { scanned: false },
  ]) {
    Object.assign(pages[2], failure);
    const y = await query("Resolva a questão 19 da foto 3", {
      pages,
      read: async () => false,
    });
    assert.ok(y.message && !y.photos);
  }
});
test("O limite de contexto não corta um documento JSON ao meio", async () => {
  const selection = await query("Compare as fotos 1 e 2");
  const context = lessonContext(
    JSON.stringify({
      dynamic: true,
      canvas: true,
      history: ["a".repeat(24000)],
      picture: ["a".repeat(9000)],
    }),
    selection,
  );
  assert.ok(context.length <= 14000);
  assert.equal(JSON.parse(JSON.parse(context).material).material.length, 2);
});

test("Consulta sem número aguarda o catálogo quando necessário e respeita mudança de tema", async () => {
  const pages = books();
  pages[2].scanned = false;
  let calls = 0,
    scans = 0;
  const read = async (p) => {
    scans++;
    p.scanned = true;
  };
  const request = async (_, data) => {
    calls++;
    return { page: data.catalog[2].reading ? "pending" : 3 };
  };
  assert.deepEqual(
    (await query("Qual foi o aumento da chuva?", { pages, request, read }))
      .photos,
    ["foto3"],
  );
  assert.equal(calls, 2);
  assert.equal(scans, 1);
  pages[2].scanned = false;
  assert.ok(!(await query("Por que o Sol emite luz?", { pages, read })).photos);
  assert.equal(scans, 1);
  assert.deepEqual(
    (await query("Resolva a questão 19 da foto um que continua na foto três"))
      .photos,
    ["foto1", "foto3"],
  );
});
test("Plano de material inválido não fala uma abertura sem solução. Uma só nova tentativa conserva foto e letra.", async () => {
  const raw = {
    mode: "more",
    target: -1,
    check: "",
    answer: "",
    rows: [
      ["setup", "Começamos com a equação apresentada na folha.", "3x=15"],
      ["method", "Dividimos cada lado da igualdade por três.", "x=15/3"],
      ["result", "Temos então cinco como valor da incógnita.", "x=5"],
      ["verify", "Conferimos multiplicando o resultado por três.", "3(5)=15"],
    ].map(([role, speech, ink]) => ({
      kind: "math",
      ink,
      speech,
      role,
      highlight: false,
      variant: "",
      values: [],
      labels: [],
    })),
  };
  const x = await query("Resolva a questão 19, letra c");
  const context = {
    coordinated: true,
    blocks: true,
    dynamic: true,
    canvas: true,
    study: x.study,
    material: x.material,
  };
  for (const tool of ["motion", "none"]) {
    const previews = [],
      calls = [],
      budget = {};
    const fake = async (name, body, ms, preview) => {
      if (name === "decisions")
        return {
          answers: [
            { name: "tool", choice: tool },
            { name: "direction", choice: "casual" },
            { name: "format", choice: "brief" },
          ],
        };
      calls.push(body);
      const bad = tool === "motion" && calls.length === 1;
      const value = bad ? { rows: [] } : raw;
      if (bad) preview?.(JSON.stringify(value));
      return {
        usage: { input_tokens: 0, output_tokens: 0 },
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: JSON.stringify(value) }],
          },
        ],
      };
    };
    const result = await planTurn(
      fake,
      "Resolva a questão 19, letra c",
      context,
      budget,
      new AbortController().signal,
      x.photos,
      (p) => previews.push(p),
    );
    assert.equal(result.plan.block, "solve");
    assert.deepEqual(
      result.plan.sequence.map((p) => p.rows[0].role),
      ["method", "result", "verify"],
    );
    assert.equal(calls.length, tool === "motion" ? 2 : 1);
    assert.equal(previews.length, 0);
    const last = calls.at(-1);
    assert.equal(
      JSON.parse(last.input[0].content[0].text).context.study.part,
      "c",
    );
    assert.equal(last.input[0].content[1].image_url, "foto1");
    assert.ok(last.text.format.schema.properties.rows.items.properties.kind);
  }
});
