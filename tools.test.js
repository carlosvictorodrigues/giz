import test from "node:test";
import assert from "node:assert/strict";
import { planTurn } from "./planner.js";
import { pace, preparing } from "./pace.js";
import { highlights, sameElement } from "./attention.js";
import { director, createBoard } from "./director.js";
import { greeting, learner, preferences, profile, voice } from "./profiles.js";
const signal = new AbortController().signal;
test("há um professor só: uma voz, uma abertura e nenhuma personalidade para escolher", () => {
  assert.equal(voice, "bossa");
  assert.match(greeting(), /<say>O que você quer estudar hoje\?<\/say>/);
  assert.doesNotMatch(greeting() + profile({ grade: 11, teacher: "escaralhado" }), /personalidade|Estilo escolhido|escrachado|Use palavrões/i);
  // O que ficou guardado de antes não atrapalha.
  assert.deepEqual(preferences({ teacher: "culto", grade: 3, night: true }), { night: true });
  assert.deepEqual([learner({ grade: 3, sure: 0.7 }), learner({ grade: 3, sure: 9 }), learner({ grade: 20, sure: 1 }), learner({ grade: "7" }), learner()], [{ grade: 3, sure: 0.7 }, { grade: 3, sure: 0 }, { grade: 0, sure: 0 }, { grade: 0, sure: 0 }, { grade: 0, sure: 0 }]);
});
test("retoma só uma vez se houver promessa de espera e material disponível", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let count = 0;
  const g = pace(
    () => count++,
    () => {},
  );
  g.input();
  g.output("Estou preparando aqui...");
  t.mock.timers.tick(3000);
  assert.equal(count, 0);
  g.ready();
  t.mock.timers.tick(2500);
  g.ready();
  t.mock.timers.tick(3000);
  assert.equal(count, 1);
  for (const s of [
    "Estou preparando aqui. Qual é o próximo passo?",
    "O que você acha?",
    "Vamos imaginar um gato.",
    "Um instante depois aconteceu uma mudança de fase na substância que estava no copo.",
  ]) {
    assert.equal(preparing(s), false);
  }
  g.input();
  g.output("só um instante");
  g.ready();
  g.input();
  t.mock.timers.tick(3500);
  assert.equal(count, 1);
  g.output("vou desenhar aqui");
  g.ready();
  g.stop();
  t.mock.timers.tick(3000);
  assert.equal(count, 1);
});
test("sem limite de 30 linhas, sem apagar a cada novo conceito", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = createBoard();
  const d = director(
    b,
    () => {},
    () => {},
    async (q) => ({
      mode: "new",
      singleStep: true,
      rows: [{ ink: q, speech: "Observe", highlight: false, kind: "text" }],
    }),
    { scroll: true },
  );
  for (let i = 1; i <= 46; i++) {
    d.input({
      type: "session.input_transcript.delta",
      end_ms: i * 10,
      event_id: "in" + i,
      delta: "item " + i,
    });
    t.mock.timers.tick(1800);
    await Promise.resolve();
    d.input({
      type: "session.output_transcript.delta",
      start_ms: i * 10 + 1,
      end_ms: i * 10 + 3,
      event_id: "out" + i,
      delta: "Observe",
    });
    d.play();
  }
  assert.equal(b.rows.length, 46);
  assert.equal(b.rows[0].ink, "item 1");
  d.close();
});
test("identifica referências por significado e convenção", () => {
  const r = {
    kind: "geometry",
    variant: "polygon",
    labels: ["C", "B", "A"],
    values: [10, 20, 90, 20, 10, 80],
  };
  for (const [text, expected] of [
    ["o lado a", "e0"],
    ["hipotenusa", "e1"],
    ["segmento AC", "e2"],
    ["vértice B", "v1"],
  ])
    assert.equal(highlights(text, [r])[0].code, expected);
  assert.ok(sameElement(r, { ...r, ink: "Novo título" }));
  assert.equal(
    highlights("caule", [{ kind: "flow", labels: ["raiz", "caule"] }])[0].code,
    "word:caule",
  );
});
function mockMedia(tool, failure) {
  const history = [];
  async function call(path, body) {
    history.push(path);
    if (path === "decisions")
      return {
        answers:
          body.questions[0].name === "safe"
            ? [{ probability: 1 }]
            : [{ name: "tool", choice: tool }],
      };
    if (path === "images/generations") {
      if (failure) throw Error("image");
      return { data: [{ b64_json: "iVBORw0KGgo=" }] };
    }
    const row = {
      kind: "illustration",
      labels: ["Mitochondrion", "Membrana", "Matriz"],
      ink: "Mitocôndria",
      speech: "Observe a membrana",
      highlight: false,
    };
    return {
      usage: {},
      output: [
        {
          type: "message",
          content: [
            {
              type: "output_text",
              text: JSON.stringify({ mode: "new", rows: [row] }),
            },
          ],
        },
      ],
    };
  }
  return { call, history };
}
test("prévia visual antes da arte, cache, falha, orçamento e conflito", async () => {
  const budget = { images: 1 };
  const { call, history } = mockMedia("illustration");
  const run = () =>
    planTurn(call, "desenhe", {}, budget, signal, [], (p) => {
      assert.equal(history.includes("images/generations"), false);
      assert.equal(p.row.kind, "mind");
    });
  assert.ok((await run()).plan.rows[0].media);
  assert.ok((await run()).plan.rows[0].media);
  assert.equal(history.filter((x) => x === "images/generations").length, 1);
  for (const [route, images] of [
    ["illustration", 0],
    ["text", 1],
    ["illustration", 1],
  ]) {
    const fake = mockMedia(route, true);
    const result = await planTurn(fake.call, "desenhe", {}, { images }, signal);
    assert.equal(result.plan.rows[0].kind, "mind");
    assert.equal(
      fake.history.includes("images/generations"),
      route === "illustration" && images > 0,
    );
  }
});

import {sketch,dimensions} from "./measure.js"
test("medidas se aplicam conforme o objeto e na ordem da fala",()=>{
 assert.deepEqual(dimensions("o raio, o centro, a superfície e o diâmetro","sphere"),["radius","center","surface","diameter"])
 assert.deepEqual(dimensions("a geratriz, o raio da base e a altura","cone"),["slant","radius","base","altitude"])
 assert.deepEqual(dimensions("raio de luz","cube"),[])
 assert.equal(highlights("traçar a altura",[{kind:"geometry",variant:"polygon",labels:["A","B","C"],values:[1,1,12,1,6,8]}])[0].code,"measure:altitude")
})
test("figuras locais não capturam controles, assuntos distintos ou dados de problemas",()=>{
 const board=createBoard()
 for(const q of ["Mostre uma pirâmide alimentar","Explique a esfera pública","Fale de cinco ao cubo","Calcule a área de um círculo de 3 cm","Faça a integral da esfera","Explique a altura do triângulo retângulo","Sem desenhar, explique o volume da esfera","Compare um cone e um cilindro","Mostre a foto da pirâmide","Me explique o volume da esfera na página do livro"])assert.equal(sketch(q,board),undefined,q)
 assert.equal(sketch("Me explique como calcular o volume de uma esfera do zero.",board).rows[0].variant,"sphere")
})
test("pedido de redesenho distingue preparação de pergunta",()=>{
 for(const s of ["Vou refazer a lousa.","Estou redesenhando o quadro.","Deixa eu reorganizar a figura…"])assert.ok(preparing(s),s)
 assert.equal(preparing("Vou refazer a lousa?"),false)
})
