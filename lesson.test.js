import { test } from "node:test";
import assert from "node:assert/strict";
import { stageOf, pedagogy } from "./pedagogy.js";
import { instructions, prompt } from "./teacher.js";
import { reference, checkedPage, imageOK, locate } from "./pages.js";
import { splitSteps } from "./director.js";
import { planTurn } from "./planner.js";
const pages = [
  { printed: "14", items: [{ number: "2" }] },
  { printed: "25", items: [{ number: "4" }] },
];
test("material recuperável por ordem, página impressa, número e comparação", () => {
  assert.equal(reference("Volta na primeira foto", pages, 2).n, 1);
  assert.equal(reference("Abra a página 25", pages, 1).n, 2);
  assert.equal(reference("Resolva o exercício quatro", pages, 1).n, 2);
  const pick = reference("Amplie a questão dois da primeira foto", pages, 2);
  assert.deepEqual([pick.n, pick.item, pick.zoom], [1, 2, true]);
  const both = reference("Compare as fotos dois e um", pages, 1);
  assert.deepEqual([both.n, both.second], [2, 1]);
  assert.equal(reference("a página anterior", pages, 2).n, 1);
  assert.equal(reference("o ciclo da água", pages, 2).explicit, false);
});
test("limites das regiões, arquivo rejeitado e busca sem correspondência", async () => {
  const p = checkedPage({
    legible: true,
    items: [
      { number: "3", text: "Conta", box: [0, 0, 90, 1001] },
      { text: "Outra", box: [10, 20, 200, 300] },
    ],
  });
  assert.equal(p.items[0].box, null);
  assert.deepEqual(p.items[1].box, [10, 20, 200, 300]);
  assert.equal(imageOK("https://example.com/externa.jpg"), false);
  assert.equal(imageOK("data:image/svg+xml;base64,PHN2Zw=="), false);
  assert.equal(
    await locate(
      async () => ({ answers: [{ name: "page", choice: "999" }] }),
      "olá",
      pages,
      1,
    ),
    0,
  );
});
test("voz e escrita usam a mesma regra para todas as disciplinas", () => {
  assert.ok(instructions().includes(pedagogy) && prompt.includes(pedagogy));
  for (const text of [
    "Continue",
    "Não entendi.",
    "Pode prosseguir",
    "Me perdi",
    "Não sei",
    "Talvez",
  ])
    assert.equal(stageOf(text, {}, "advance"), "revisit");
  assert.equal(stageOf("Entendi!", {}, "advance"), "advance");
  assert.equal(stageOf("Uma dúvida", { visible: [1] }, undefined), "revisit");
});
test("uma única unidade visível mesmo em expressões encadeadas", () => {
  for (const [text, first] of [
    [String.raw`x^2-5x+6=0\Rightarrow a=1,b=-5,c=6`, "x^2-5x+6=0"],
    [
      String.raw`V=\int_{-R}^R \pi(R^2-x^2)dx=2\pi R^3-\frac{2\pi R^3}{3}`,
      String.raw`V=\int_{-R}^R \pi(R^2-x^2)dx`,
    ],
    [String.raw`\frac{a+b}{c}=2`, String.raw`\frac{a+b}{c}=2`],
    [String.raw`x=1{,}5`, String.raw`x=1{,}5`],
  ])
    assert.equal(splitSteps([{ kind: "math", ink: text }])[0].ink, first);
});
test("uma etapa mesmo que o modelo envie linhas demais, sem avançar após erro", async () => {
  const row = {
    kind: "text",
    ink: "Pista",
    speech: "Observe",
    highlight: false,
  };
  const call = async (endpoint, body) => {
    if (endpoint === "decisions")
      return {
        answers: [
          { name: "tool", choice: "text" },
          { name: "stage", choice: "advance" },
        ],
      };
    assert.equal(body.text.format.schema.properties.rows.maxItems, 1);
    return {
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify({ mode: "more", rows: [row, row] }),
            },
          ],
        },
      ],
      usage: {},
    };
  };
  const r = await planTurn(
    call,
    "Não entendi",
    { visible: [[1, "text", "Ideia inicial"]] },
    {},
    new AbortController().signal,
  );
  assert.equal(r.plan.mode, "aside");
  assert.equal(r.plan.rows.length, 1);
  assert.equal(r.plan.singleStep, true);
});

import { profile } from "./profiles.js";
import { peek, consume, readSSE } from "./stream.js";
test("o nível percebido na conversa muda como o professor explica", () => {
  assert.match(profile({ grade: 3 }), /3º ano do fundamental.*Anos iniciais/);
  assert.match(profile({ grade: 9 }), /Anos finais/);
  assert.match(instructions({ grade: 12 }), /3ª série do médio.*Ensino médio/);
  for (const p of [undefined, {}, { grade: 0 }, { grade: 13 }]) assert.match(profile(p), /Descubra o nível pela conversa/);
});
test("transmissão de palavras e fórmulas com estrutura válida", () => {
  const start = '{"mode":"new","target":0,"rows":[{"kind":"text","ink":"';
  assert.equal(peek(start + "Água em ebuli").row.ink, "Água em");
  assert.equal(peek(start + "Água em ebulição" + '"', "revisit").mode, "aside");
  const math = start.replace("text", "math");
  assert.equal(peek(math + "x=2"), null);
  assert.equal(peek(math + 'x=2=3"').row.ink, "x=2");
  assert.equal(peek(math + '\\\\href{bad}"'), null);
  assert.equal(peek(start + '<script>"'), null);
  assert.equal(peek(start.replace("new", "erase") + 'apague"'), null);
});
test("SSE em bytes fragmentados, texto unicode e cancelamento", async () => {
  const pieces = (s) =>
    new ReadableStream({
      start(c) {
        for (const byte of new TextEncoder().encode(s))
          c.enqueue(Uint8Array.of(byte));
        c.close();
      },
    });
  const s =
    'data: {"type":"response.output_text.delta","delta":"Lição"}\n\ndata: {"type":"response.completed","response":{"ok":1}}\n\n';
  let part;
  assert.equal((await readSSE(pieces(s), (t) => (part = t))).ok, 1);
  assert.equal(part, "Lição");
  await assert.rejects(readSSE(pieces("data: {}\n"), () => {}));
  const body =
    '{"stream":[\n{"mode":"new","row":{"ink":"Lição"}},\nnull],"plan":{"mode":"new"}}';
  const run = (signal) =>
    consume(
      new Response(pieces(body), { headers: { "X-Aula-Stream": "1" } }),
      (p) => {
        part = p.row.ink;
      },
      signal,
    );
  part = "";
  assert.equal((await run(new AbortController().signal)).mode, "new");
  assert.equal(part, "Lição");
  await assert.rejects(run(AbortSignal.abort()));
});
