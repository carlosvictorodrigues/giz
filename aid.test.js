import test from "node:test";
import assert from "node:assert/strict";
import { illustrate, unspoiled } from "./aid.js";
import { compactSchema, guidedMode } from "./compact.js";
import { constructionPreview, spatialSubject } from "./measure.js";
import { highlights } from "./attention.js";
import { scene } from "./scene.js";
import { voiceContext } from "./turn-state.js";
import { describe, teachTurn } from "./review.js";

const blank = () => ({
  block: "explain",
  mode: "more",
  rows: [
    {
      kind: "text",
      ink: "Observe o corte transversal",
      speech: "O corte atravessa toda a peça.",
      role: "concept",
      labels: [],
      values: [],
    },
  ],
  sequence: [
    {
      rows: [
        {
          kind: "math",
          ink: "A=\\pi r^2",
          speech: "O raio determina a área da seção.",
          role: "method",
          labels: [],
          values: [],
        },
      ],
    },
  ],
});
test("esboço rápido sem resultado só com uma construção inequívoca", () => {
  const p = constructionPreview(
    "Explique o volume de um cilindro por integral",
    { rows: [] },
  );
  assert.equal(p.rows[0].variant, "cylinder");
  assert.equal(p.rows[0].section, "slice");
  for (const q of [
    "A pirâmide alimentar tem seções?",
    "Sem figura, explique o volume de um cone por integral",
    "Integração da esfera pública",
    "Na página 3 tem o volume do cubo por integral",
    "Compare o volume da esfera e do cone por integral",
    "Demonstre o volume de uma calota da esfera por integral",
  ])
    assert.equal(constructionPreview(q, { rows: [] }), undefined, q);
  assert.equal(
    spatialSubject("Explique o volume de uma esfera")?.kind,
    "sphere",
  );
});
test("cálculo definido tem espaço para montagem, primitiva, conclusão e conferência sem confundir outros sentidos", () => {
  const m = guidedMode("Mostre por integral a área sob a parábola", "explain");
  const schema = compactSchema("explain", m);
  assert.ok(
    [
      "integrand",
      "definiteIntegral",
      "antiderivative",
      "conclusion",
      "application",
    ].every((k) => schema.required.includes(k)),
  );
  assert.ok(
    !guidedMode("O que significa trabalho em tempo integral?", "explain")
      .guided,
  );
  assert.ok(
    !guidedMode("Como funciona a integração social?", "explain").guided,
  );
  assert.ok(
    !guidedMode("Uma integral indefinida tem limites de integração?", "explain")
      .guided,
  );
  assert.ok(!guidedMode("Área do círculo por integral", "hint").guided);
});
test("o foco segue o desenho da etapa e a voz não recebe dados de uma etapa futura", () => {
  const plan = illustrate(blank(), {
    kind: "cylinder",
    scope: "lesson",
    view: "slice",
  });
  const rows = [plan.rows[0], plan.sequence[0].rows[0]];
  rows[1].turn = "t2";
  assert.equal(highlights("o raio", rows.slice(1))[0].code, "measure:radius");
  const board = { rows, history: [], step: { id: "t2", expected: "ANSWER" } };
  assert.ok(scene(board)[1].parts.includes("measure:radius"));
  assert.match(voiceContext(board), /cylinder/);
  assert.doesNotMatch(voiceContext(board), /ANSWER/);
  assert.equal(describe(plan)[1].rows[0].aid.variant, "cylinder");
  assert.ok(!blank().rows[0].aid);
});
test("sem apoio imposto e sem rótulos, valores ou gráficos inválidos", () => {
  const chain = { kind: "chain", scope: "lesson", labels: ["Luz", "Reação"] };
  for (const outline of [
    { kind: "poly", values: [1, 0, 0], labels: ["2,7"] },
    { ...chain, labels: ["Sol", "<img>"] },
    { kind: "pie", labels: ["A", "B"], values: [100, -30] },
    { kind: "polygon", values: [2, 2, 3, 3, 4, 4], labels: ["A", "B", "C"] },
    { kind: "unknown" },
    { ...chain, labels: ["A", "A"] },
  ])
    assert.ok(!illustrate(blank(), outline).rows[0].aid);
  const p = illustrate(blank(), chain);
  assert.equal(p.sequence[0].rows[0].aid.variant, "chain");
  assert.ok(!illustrate(blank(), chain, "Só texto, por favor").rows[0].aid);
  assert.ok(!illustrate({ ...blank(), noBoard: true }, chain).rows[0].aid);
});
test("a alternativa de um cálculo traz sua própria figura validada mesmo se a rota for math", async () => {
  const item = (ink, speech) => ({ kind: "text", ink, speech });
  const lesson = {
    opening: item(
      "Cortes iguais",
      "Cada camada é circular e tem a mesma área.",
    ),
    relation: item(
      "A altura vai da base ao topo",
      "A distância total é a altura do cilindro.",
    ),
    reasoningSteps: [
      {
        ...item(
          "A=\\pi r^2",
          "A área constante é a de um círculo de raio erre.",
        ),
        kind: "math",
      },
    ],
    conclusion: {
      ...item(
        "V=\\pi r^2 h",
        "Multiplicamos a área da base pela altura do cilindro.",
      ),
      kind: "math",
    },
    application: item(
      "Um cilindro mais alto",
      "Dobrar a altura duplica o volume sem mudar a base.",
    ),
  };
  const reply = (obj) => ({
    output: [
      {
        type: "message",
        content: [{ type: "output_text", text: JSON.stringify(obj) }],
      },
    ],
    usage: { input_tokens: 1, output_tokens: 1 },
  });
  let seen;
  const call = async (path, body) => {
    if (path === "decisions")
      return {
        answers: Object.entries({
          tool: "math",
          direction: "lesson",
          stage: "start",
          effort: "low",
          format: "explain",
        }).map(([name, choice]) => ({ name, choice })),
      };
    if (body.text.format.name === "board") throw Error("timeout");
    if (body.text.format.name === "independent_solution")
      return reply({ state: "answer", lesson, checks: [], ask: "" });
    if (body.text.format.name === "review") {
      seen = JSON.parse(body.input).controle.exibicao;
      return reply({
        falas: Object.fromEntries(
          seen.map((_, i) => ["etapa" + (i + 1), "ok"]),
        ),
        review: "alternative",
        coverage: "covered",
        consistency: "consistent",
        falha: "none",
      });
    }
    throw Error("unexpected");
  };
  const { plan, review } = await teachTurn(
    call,
    "Explique o volume do cilindro em camadas.",
    { visible: [], history: [], canvas: true },
    {},
    new AbortController().signal,
  );
  assert.equal(review.status, "alternative");
  assert.ok(seen.every((p) => p.rows[0].aid.variant === "cylinder"));
  assert.equal(plan.rows[0].aid.section, "stack");
  assert.equal(plan.sequence.length, 4);
  assert.deepEqual(
    plan.sequence.slice(-2).map((t) => t.rows[0].role),
    ["result", "verify"],
  );
  assert.ok(!plan.visualMissing);
});
test("tabela mostra o dado já dado, e esconde só o que falta descobrir", () => {
  const spec = () => ({ kind: "table", labels: ["Quantidade", "Valor inicial", "Valor convertido"], values: [], variant: "Distância|180 km|180.000 m;Tempo|2,5 h|9.000 s" });
  const rows = [
    { kind: "text", role: "setup", ink: "distância = 180 km; tempo = 2,5 h", speech: "Vamos usar os dados." },
    { kind: "math", role: "method", ink: "180\\ \\text{km} \\times 1.000 = 180.000\\ \\text{m}", speech: "Cada quilômetro tem mil metros." },
    { kind: "math", role: "method", ink: "2{,}5\\ \\text{h} \\times 3.600 = 9.000\\ \\text{s}", speech: "O tempo em segundos." },
  ];
  const at = (i) => unspoiled(spec(), rows, i, "Qual a velocidade em metros por segundo?").spec.variant;
  assert.equal(at(0), "Distância|180 km|? m;Tempo|2,5 h|? s");
  assert.equal(at(1), "Distância|180 km|180.000 m;Tempo|2,5 h|? s");
  assert.equal(at(2), "Distância|180 km|180.000 m;Tempo|2,5 h|9.000 s");
});
