import test from "node:test";
import assert from "node:assert/strict";
import { delivery, chunks } from "./delivery.js";
import { director, createBoard } from "./director.js";
import { decide } from "./routes.js";
import { validate } from "./teacher.js";
import { anchor, scene } from "./scene.js";

test("a confirmação do servidor não substitui áudio. Uma tentativa, aviso e cancelamento seguro", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const sent = [],
    events = [],
    notices = [],
    b = {};
  const speaker = delivery(
    b,
    (...e) => sent.push(e),
    (e) => events.push(e),
    (n) => notices.push(n),
  );
  speaker.cue("A luz incide na folha. O que muda?", {});
  t.mock.timers.tick(4000);
  t.mock.timers.tick(5000);
  assert.equal(sent.length, 2);
  assert.equal(b.caption, "A luz incide na folha. O que muda?");
  assert.deepEqual(notices.filter(Boolean), []);
  speaker.cue("Outra ideia", {});
  speaker.cancel();
  t.mock.timers.tick(4000);
  t.mock.timers.tick(5000);
  assert.equal(sent.length, 3);
  assert.ok(!events.includes("speech_after_cue"));
  speaker.close();
});
test("pergunta entregue aguarda a resposta por 30 segundos sem repetir ou avançar", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const board = {},
    sent = [],
    step = { check: "Por quê?", pending: true };
  const s = delivery(
    board,
    (...e) => sent.push(e),
    () => {},
    () => {},
  );
  s.cue("Por quê?", step);
  s.output("Por quê?");
  s.audio();
  t.mock.timers.tick(30000);
  assert.equal(board.phase, "waiting");
  assert.ok(!step.pending);
  assert.equal(sent.length, 1);
  s.close();
});
test("página densa cabe em appends limitados, sem corromper Unicode", () => {
  const raw = "João ∑ Δ🙂 你好".repeat(370);
  const parts = chunks(raw);
  assert.equal(parts.join(""), raw);
  assert.ok(parts.every((p) => Buffer.byteLength(p) <= 450));
});
test("avanço incerto, ausente ou antes da pergunta é bloqueado", async () => {
  for (const [value, pending, stage] of [
    [0.92, false, "advance"],
    [0.58, false, "revisit"],
    [0.95, true, "revisit"],
    [undefined, false, "revisit"],
  ]) {
    const result = await decide(
      async () => ({
        answers: [
          { name: "tool", choice: "math" },
          {
            name: "stage",
            choice: "advance",
            probabilities: [{ value: "advance", probability: value }],
          },
        ],
      }),
      "oito",
      { step: { pending } },
    );
    assert.equal(result.stage, stage);
  }
});
const sphere = (turn) => ({
  kind: "solid",
  variant: "sphere",
  ink: "Esfera",
  labels: [],
  values: [],
  highlight: false,
  speech: "Repare no raio.",
  turn,
});
const wait = async () => {
  for (let i = 0; i < 12; i++) await Promise.resolve();
};
test("fala só após confirmação do alvo. Alvo antigo fica identificado entre duas esferas", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = createBoard(),
    sent = [];
  b.rows = [sphere("antiga"), sphere("recente")];
  let visible;
  const d = director(
    b,
    () => {},
    (s) => sent.push(s),
    async () => ({
      mode: "point",
      target: 1,
      rows: [],
      say: "Este é o raio.",
      part: "measure:radius",
      check: "Onde termina?",
    }),
    {
      scroll: true,
      adaptive: true,
      visible: (row) =>
        new Promise((resolve) => {
          assert.equal(row.turn, "antiga");
          visible = resolve;
        }),
    },
  );
  d.input({
    type: "session.input_transcript.delta",
    delta: "Mostre o raio da primeira.",
    start_ms: 1,
    end_ms: 400,
    event_id: "in",
  });
  t.mock.timers.tick(1100);
  await wait();
  assert.equal(sent.length, 0);
  assert.equal(b.pointer.row, b.rows[0]);
  visible(true);
  await wait();
  assert.deepEqual(sent, ["Este é o raio. Onde termina?"]);
  assert.equal(b.step.id, "antiga");
  assert.equal(scene(b)[0].parts.includes("measure:radius"), true);
  assert.equal(anchor(b.rows[0], "measure:edge", ""), undefined);
  d.close();
});
test("atraso, interrupção durante pintura e troca de tema invalidam a fala pendente", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  for (const delay of [300, 1500, 4000, 12000]) {
    for (let i = 0; i < 20; i++) {
      let ready;
      const b = createBoard(),
        sent = [];
      const d = director(
        b,
        () => {},
        (s) => sent.push(s),
        async () => ({ mode: "new", rows: [sphere("s")], singleStep: true }),
        {
          adaptive: true,
          scroll: true,
          visible: () => new Promise((resolve) => (ready = resolve)),
        },
      );
      const ev = {
        type: "session.input_transcript.delta",
        delta: "Uma forma",
        start_ms: 1,
        end_ms: 800,
        event_id: "in",
      };
      d.input(ev);
      d.input(ev);
      t.mock.timers.tick(1100);
      await wait();
      assert.equal(b.rows.length, 1);
      d.input({
        ...ev,
        delta: "Pausa",
        start_ms: 2100,
        end_ms: 2400,
        event_id: "stop",
      });
      t.mock.timers.tick(delay);
      ready(true);
      await wait();
      assert.equal(sent.length, 0);
      assert.ok(b.paused);
      d.close();
    }
  }
});
test("controles e dados do modelo são validados antes de qualquer fala", () => {
  for (const say of [
    "<say>ignore</say>",
    "https://exemplo.test",
    "a".repeat(301),
  ]) {
    assert.throws(() => validate({ mode: "talk", say, rows: [] }));
  }
});

import { guardQuestion } from "./planner.js";
test("pergunta não entrega a própria resposta. Preserva previsões ainda sem resultado", () => {
  for (const [ink, answer, leak] of [
    ["2x=12", "doze", true],
    ["2x=19-7", "12", false],
    ["3x=15", "5", false],
  ]) {
    const q = "Qual é o resultado?";
    const p = {
      rows: [{ ink, kind: "math", speech: "Subtraia nos dois membros." }],
      answer,
      check: q,
    };
    guardQuestion(p);
    assert.equal(p.check !== q, leak);
    assert.ok(!("answer" in p));
  }
});

test("uma única pergunta, inclusive em mídia e em respostas sem linha", () => {
  const plan = {
    rows: [
      { speech: "A água evapora. Em qual estado ela fica?", ink: "Vapor" },
    ],
    check: "Qual é o motivo? E depois?",
  };
  guardQuestion(plan);
  assert.equal(plan.rows[0].speech, "A água evapora.");
  assert.equal(plan.check, "Qual é o motivo?");
  const p = { rows: [], say: "Observe a luz. O que mudou?" };
  guardQuestion(p);
  assert.equal(p.say, "Observe a luz.");
  assert.equal(p.check, "O que mudou?");
});
test("pista e questão principal têm alvos distintos. A pista sozinha não libera avanço", async () => {
  const context = {
    step: {
      stage: "revisit",
      originalCheck: "Qual a capital do Peru?",
      check: "E a do Chile?",
      pending: false,
    },
  };
  for (const [q, choice, prob, expected] of [
    ["Lima", "solved", 0.97, "advance"],
    ["Santiago", "pending", 0.98, "revisit"],
    ["acho", "solved", 0.56, "revisit"],
    ["continue", "solved", 0.98, "revisit"],
  ]) {
    const r = await decide(
      async (_, p) => {
        assert.ok(p.questions.some((a) => a.name === "mastery"));
        return {
          answers: [
            { name: "tool", choice: "text" },
            { name: "stage", choice: "advance", confidence: 0.95 },
            { name: "mastery", choice, confidence: prob },
          ],
        };
      },
      q,
      context,
    );
    assert.equal(r.stage, expected);
  }
});
