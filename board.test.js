import { test } from "node:test";
import assert from "node:assert/strict";
import { edit, createBoard, director } from "./director.js";
import { decisionBody, tools } from "./routes.js";
import { planTurn } from "./planner.js";
import { intent } from "./commands.js";
import { validate } from "./teacher.js";
import { material } from "./media.js";
const ctx = {
  visible: [
    [1, "math", "2x+7=19"],
    [2, "math", "2x=12"],
    [3, "math", "x=5"],
  ],
  versions: ["Ciclo da água", "Fotossíntese"],
};
const signal = new AbortController().signal;
const row = (ink) => ({
  kind: "text",
  ink,
  speech: "Observe",
  labels: [],
  values: [],
  variant: "",
  highlight: false,
});
test("uma chamada com escolhas independentes de visual e esforço", () => {
  const body = decisionBody("Oi", ctx);
  assert.deepEqual(
    body.questions.map((q) => q.name),
    ["tool", "effort", "stage"],
  );
  assert.equal(body.questions[0].name, "tool");
  assert.equal(body.questions[0].choices.length, Object.keys(tools).length + 2);
});
test("histórico, correção, zoom, destaque e remoção seletiva", () => {
  const b = createBoard();
  b.rows = ctx.visible.map((x) => row(x[2]));
  for (const [q, mode, target] of [
    ["Amplie a segunda linha", "zoom", 2],
    ["Volte ao tamanho normal", "zoom", 0],
    ["Destaque a terceira linha", "point", 3],
    ["Apague só a primeira linha", "erase", 1],
  ]) {
    const a = intent(q, ctx);
    assert.deepEqual(a, { mode, target });
    edit(b, a);
    if (mode === "zoom") assert.equal(b.zoom, target - 1);
    if (mode === "point") assert.equal(b.focus, 2);
  }
  assert.deepEqual(
    b.rows.map((r) => r.ink),
    ["2x=12", "x=5"],
  );
  edit(b, { mode: "replace", target: 2, rows: [row("x=6")] });
  assert.equal(b.rows[1].ink, "x=6");
  edit(b, { mode: "back", target: 2 });
  assert.equal(b.rows.length, 3);
  assert.equal(intent("Recupere fotossíntese", ctx).target, 2);
  assert.equal(intent("Não apague tudo", ctx), null);
});
test("sem nova ferramenta não chama Responses", async () => {
  let n = 0;
  const result = await planTurn(
    async () => {
      n++;
      return { answers: [{ name: "tool", choice: "none" }] };
    },
    "oi",
    ctx,
    {},
    signal,
  );
  assert.equal(result.plan.rows.length, 0);
  assert.equal(n, 1);
});
test("falha de APIs preserva quadro e voz", async () => {
  const r = await planTurn(
    async () => {
      throw Error("unavailable");
    },
    "álgebra",
    ctx,
    {},
    signal,
  );
  assert.equal(r.plan.fallback, true);
});
test("mídia bloqueada não envia dados", async () => {
  for (const name of ["meu endereço", "cpf 123456789", "meu aluno"])
    await assert.rejects(
      material({ kind: "photo", labels: [name] }, null, signal),
      /unsafe/,
    );
  let images = 0;
  const r = await planTurn(
    async (name, d) => {
      if (name === "decisions")
        return {
          answers: [
            d.questions[0].name === "safe"
              ? { probability: 0.03 }
              : { name: "tool", choice: "illustration" },
          ],
        };
      if (name === "responses")
        return {
          output: [
            {
              type: "message",
              content: [
                {
                  type: "output_text",
                  text: JSON.stringify({
                    mode: "new",
                    rows: [
                      {
                        ...row("teste"),
                        kind: "illustration",
                        labels: ["teste"],
                      },
                    ],
                  }),
                },
              ],
            },
          ],
          usage: {},
        };
      images++;
    },
    "teste",
    ctx,
    { images: 2 },
    signal,
  );
  assert.equal(images, 0);
  assert.equal(r.plan.mode, "talk");
  assert.equal(r.plan.rows.length, 0);
});
test("interromper invalida resposta tardia sem comandar a fala", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = createBoard();
  let resolve;
  const d = director(
    b,
    () => {},
    () => assert.fail(),
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  function event(delta, n) {
    d.input({
      type: "session.input_transcript.delta",
      delta,
      event_id: n,
      end_ms: n * 100,
    });
  }
  event("gráfico", 1);
  t.mock.timers.tick(800);
  event("pare", 2);
  resolve({ mode: "new", rows: [row("tardio")] });
  await Promise.resolve();
  d.play();
  assert.equal(b.pending.length, 0);
});
test("cada tipo visual tem argumentos validados", () => {
  const data = {
    math: [],
    text: [],
    graph: ["points", ["0,1"]],
    geometry: ["circle", [], [50, 50, 20]],
    vector: ["path", [], [0, 0, 20, 20]],
    solid: ["cube"],
    simulation: ["wave", [], [1]],
    table: ["a|b", ["A", "B"]],
    illustration: ["", ["Célula"]],
    photo: ["", ["Terra"]],
  };
  for (const kind of Object.keys(tools)) {
    const [variant = "", labels = [], values = []] = data[kind] || [
      "",
      ["A", "B"],
      [5, 6],
    ];
    const r = { ...row("Exemplo"), kind, variant, labels, values };
    assert.equal(validate({ mode: "new", rows: [r] }).rows[0].kind, kind);
  }
});
test("esforço escolhido chega ao Luna e falhas usam low", async () => {
  for (const effort of [
    "none",
    "low",
    "medium",
    "high",
    "max",
    null,
    "offline",
  ]) {
    const requests = [];
    const result = await planTurn(
      async (endpoint, body) => {
        requests.push(endpoint);
        if (endpoint === "decisions") {
          if (effort === "offline") throw Error("unavailable");
          return {
            answers: [
              { name: "effort", choice: effort },
              { name: "stage", choice: "start" },
              { name: "tool", choice: "math" },
            ],
          };
        }
        assert.equal(body.model, "gpt-6-luna");
        assert.equal(
          body.reasoning.effort,
          ["max", null, "offline"].includes(effort) ? "low" : effort,
        );
        return {
          output: [
            {
              type: "message",
              content: [
                {
                  type: "output_text",
                  text: JSON.stringify({ mode: "new", rows: [row("Teste")] }),
                },
              ],
            },
          ],
          usage: {},
        };
      },
      "Resolva a questão",
      ctx,
      {},
      signal,
    );
    assert.equal(result.plan.mode, effort === "offline" ? "aside" : "new");
    assert.deepEqual(requests, ["decisions", "responses"]);
  }
});
