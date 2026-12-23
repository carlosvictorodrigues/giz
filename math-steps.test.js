import { test } from "node:test";
import { maxNotes } from "./teacher.js";
import assert from "node:assert/strict";
import katex from "katex";
import { planTurn } from "./planner.js";
import { sequence } from "./teaching.js";
import { inspectSteps } from "./claims.js";

// Only the two math boards are retained for offline tests in distributions
// without the local audit files. No credentials or student material.
const boards = [
  {
    mode: "more",
    target: -1,
    rows: [
      {
        kind: "text",
        ink: "Em 50 s, os atletas percorrem 170 m e 130 m em sentidos opostos.",
        speech:
          "Como partem do mesmo lugar e correm em sentidos opostos, a distância entre eles aumenta com os dois percursos.",
        role: "setup",
      },
      {
        kind: "math",
        ink: "v_{afastamento}=\\frac{170\\,\\text{m}+130\\,\\text{m}}{50\\,\\text{s}}",
        speech:
          "Somamos as distâncias para obter o afastamento total e dividimos pelo tempo decorrido.",
        role: "method",
      },
      {
        kind: "math",
        ink: "v_{afastamento}=\\frac{300\\,\\text{m}}{50\\,\\text{s}}=6\\,\\text{m/s}",
        speech: "O afastamento cresce, em média, seis metros a cada segundo.",
        role: "result",
      },
      {
        kind: "math",
        ink: "6\\,\\text{m/s}\\cdot50\\,\\text{s}=300\\,\\text{m}=170\\,\\text{m}+130\\,\\text{m}",
        speech:
          "A conferência confirma que, em cinquenta segundos, a separação total é trezentos metros.",
        role: "verify",
      },
    ],
    check: "",
    answer: "",
  },
  {
    mode: "more",
    target: -1,
    rows: [
      {
        kind: "math",
        ink: "t=50\\,\\text{s},\\quad d_1=170\\,\\text{m},\\quad d_2=130\\,\\text{m}",
        speech:
          "Em 50 segundos, os atletas percorrem 170 e 130 metros em sentidos opostos; vamos calcular o afastamento total.",
        role: "setup",
      },
      {
        kind: "math",
        ink: "d_{\\text{afastamento}}=170+130=300\\,\\text{m}",
        speech:
          "Como correm em sentidos opostos, a distância entre eles aumenta pela soma dos percursos.",
        role: "method",
      },
      {
        kind: "math",
        ink: "v_{\\text{afastamento}}=\\frac{300\\,\\text{m}}{50\\,\\text{s}}=6\\,\\text{m/s}",
        speech:
          "A velocidade média de afastamento é a variação da distância entre eles dividida pelo tempo decorrido.",
        role: "result",
      },
      {
        kind: "math",
        ink: "6\\,\\text{m/s}\\times50\\,\\text{s}=300\\,\\text{m}",
        speech:
          "Conferindo, em 50 segundos o afastamento cresce 300 metros, exatamente a soma dos dois percursos.",
        role: "verify",
      },
    ],
    check: "",
    answer: "",
  },
];
const route = {
  tool: "math",
  direction: "lesson",
  format: "solve",
  task: "lesson",
  stage: "start",
  effort: "low",
};
test("os dois planos reais rejeitados passam na primeira tentativa, preservando fórmula, conferência e fala", async () => {
  for (const [n, board] of boards.entries()) {
    let calls = 0;
    const mock = async () => {
      calls++;
      return {
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: JSON.stringify(board) }],
          },
        ],
        usage: { input_tokens: 0, output_tokens: 0 },
      };
    };
    const { plan } = await planTurn(
      mock,
      "Calcule a velocidade de afastamento.",
      { coordinated: true, blocks: true, withReview: true },
      {},
      new AbortController().signal,
      [],
      null,
      () => {},
      route,
    );
    assert.equal(calls, 1);
    assert.equal(plan.fallback, undefined);
    const steps = [plan, ...plan.sequence];
    assert.ok(steps.every((s) => s.rows.length === 1 && !s.check));
    const rows = steps.map((s) => s.rows[0]);
    assert.ok(rows.length >= 6 && rows.length <= maxNotes);
    assert.equal(new Set(rows.map((r) => r.speech)).size, rows.length);
    for (const old of board.rows)
      assert.equal(
        rows.filter(
          (r) =>
            r.role === old.role &&
            r.speech ===
              old.speech +
                (n && old.role === "result"
                  ? " O resultado é 6 metros por segundo."
                  : ""),
        ).length,
        1,
      );
    for (const row of rows.filter((r) => r.kind === "math")) {
      if (row.role !== "setup") assert.equal(row.ink.split("=").length, 2);
      katex.renderToString(row.ink, { strict: "error", throwOnError: true });
    }
    const checked = inspectSteps(plan);
    assert.ok(checked.some((c) => c.ok && c.right === 6));
    assert.ok(checked.some((c) => c.ok && c.right === 300));
    assert.ok(checked.every((c) => c.ok));
    if (n)
      // What is given is one note, with one explanation.
      assert.match(rows[0].ink, /d_1=170.*d_2=130/);
  }
});
const math = (ink, role, speech) => ({
  kind: "math",
  ink,
  speech,
  role,
  highlight: role === "result",
});
const solve = (
  setup,
  result,
  speech = "A área totaliza seis metros quadrados.",
) =>
  sequence(
    {
      mode: "more",
      rows: [
        math(setup, "setup", "O retângulo tem as medidas indicadas."),
        math(
          "A=a\\cdot b",
          "method",
          "Multiplicamos as medidas dos dois lados.",
        ),
        math(result, "result", speech),
        math("6/4=1{,}5", "verify", "A divisão recupera o primeiro lado."),
      ],
    },
    "solve",
    route,
    {},
  );
test("separa atribuições e cadeias, inclusive com vírgula decimal e subscrito", () => {
  const p = solve("a=1{,}5,\\quad b=4", "A=1{,}5\\cdot4=6");
  const rows = [p, ...p.sequence].map((s) => s.rows[0]);
  assert.deepEqual(
    rows.map((r) => r.ink),
    [
      "a=1{,}5,\\quad b=4",
      "A=a\\cdot b",
      "A = 1{,}5\\cdot4",
      "1{,}5\\cdot4 = 6",
      "6/4=1{,}5",
    ],
  );
  assert.deepEqual(
    rows.map((r) => r.role),
    ["setup", "method", "result", "result", "verify"],
  );
  assert.equal(rows[2].highlight, false);
  assert.equal(rows[3].highlight, true);
  assert.ok(inspectSteps(p).every((t) => t.ok));
});
test("um erro intermediário continua verificável e não é encoberto pelo resultado", () => {
  const p = solve("a=1,5;b=4", "A=2+3=6");
  assert.ok(inspectSteps(p).some((t) => !t.ok));
});
test("recusa notação quebrada. Excesso, repetição e pergunta são ajustados sem perder a aula", () => {
  for (const invalid of [
    "A=3==6",
    "A=3=",
    "A=3<=6",
    "A=3=>6",
  ])
    assert.throws(() => solve("a=4", invalid), /row|unchanged|plan/, invalid);
  const steps = (plan) => [plan, ...plan.sequence].map((p) => p.rows[0]);
  for (const kept of ["A=3;A=3", "A=B=C=D=E=F=G=H", "x^2=9 ⇒ x=3"]) {
    const rows = steps(solve("a=4", kept));
    assert.ok(rows.length <= maxNotes, kept);
    assert.equal(new Set(rows.map((r) => r.ink)).size, rows.length, kept);
  }
  const asked = steps(
    solve("a=4", "A=2+4=6", "Quanto você acha que vale a área?"),
  );
  assert.ok(asked.every((r) => !r.speech.includes("?")));
});
