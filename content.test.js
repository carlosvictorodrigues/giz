import { test } from "node:test";
import assert from "node:assert/strict";
import { arithmetic } from "./evidence.js";
import { inspectSteps, presentFormulas } from "./claims.js";
import { counterexample, symbolicNotes } from "./symbolic.js";
import { decide, decisionBody } from "./routes.js";
import { record, objective } from "./progress.js";
import { coaching } from "./pedagogy.js";
import { teachTurn, evidencePlan, visualFacts } from "./review.js";

const one = (
  ink,
  role = "result",
  speech = "Confira a operação anterior.",
) => ({ kind: "math", ink, speech, role });
const report = (...rows) => inspectSteps({ rows });
const talk = (x) => ({
  output: [
    {
      type: "message",
      content: [{ type: "output_text", text: JSON.stringify(x) }],
    },
  ],
});
const choices = (values) => ({
  answers: Object.entries(values).map(([name, choice]) => ({
    name,
    choice,
    confidence: 0.72,
  })),
});
const ctx = {
  coordinated: true,
  blocks: true,
  withReview: true,
  settings: { grade: 4 },
};
const route = {
  tool: "math",
  effort: "low",
  stage: "start",
  direction: "lesson",
  format: "solve",
};
const ref = {
  state: "answer",
  ask: "",
  checks: ["9*2=18"],
  steps: [
    {
      role: "setup",
      line: "1,5 m por caixa, 12 caixas",
      speech: "Cada caixa usa um metro e meio de fita.",
    },
    {
      role: "method",
      line: "12 * 1.5",
      speech: "Multiplicamos a quantidade pela medida em cada caixa.",
    },
    {
      role: "result",
      line: "12 * 1.5 = 18 m",
      speech: "São dezoito metros de fita.",
    },
    {
      role: "verify",
      line: "18 / 12 = 1,5",
      speech: "Dividir pelo número de caixas recupera o comprimento original.",
    },
  ],
};
test("conferência local lida com unidades, sinal, desigualdade, grandezas pequenas, cadeias e arredondamentos", () => {
  for (const expr of [
    "2,5 km = 2500 m",
    "0,1 + 0,2 = 0,3",
    "1/3 = 0,33",
    "60 km/h ≈ 16,67 m/s",
    "5! = 120",
    "2+3 = 5 = 10/2",
    "-2^2 = -4",
    "3<4",
    "4 cm² = 400 mm²",
  ]) {
    assert.equal(arithmetic(expr)?.ok, true, expr);
  }
  for (const expr of [
    "3 km = 2 km",
    "2 m = 2 s",
    "1e-15 = 2e-15",
    "1/3 = 0,34",
    "2 + 3 = 5 = 4",
    "3<2",
    "-2^2 = 4",
    "4 cm² = 40 mm²",
  ]) {
    assert.equal(arithmetic(expr)?.ok, false, expr);
  }
  assert.equal(arithmetic("um texto sem cálculo"), null);
  assert.equal(arithmetic("process.exit()=2"), null);
});
test("a resposta final volta à equação original e números falados são cotejados com a linha", () => {
  const setup = one("2x + 7 = 19", "setup");
  assert.ok(report(setup, one("x=6")).some((v) => v.ok && v.substitution));
  assert.ok(report(setup, one("x=5")).some((v) => !v.ok && v.substitution));
  assert.ok(
    report(
      one("7 × 8 = 56", "result", "O total é de cinquenta e quatro peças."),
    ).some((v) => !v.ok && v.spoken),
  );
  assert.ok(
    !report(
      one("7 × 8 = 56", "result", "O total é de cinquenta e seis peças."),
    ).some((v) => !v.ok),
  );
  assert.ok(
    report({ kind: "drawing", actions: [{ text: "3²=8" }] }).some((v) => !v.ok),
  );
  assert.ok(
    report({ kind: "table", labels: ["4 km = 6 m"] }).some((v) => !v.ok),
  );
});
test("a alternativa recebe a mesma ordem didática e tipografia matemática do quadro", () => {
  const p = evidencePlan(ref, ctx, route);
  assert.ok(p);
  const rows = [p, ...p.sequence].map((s) => s.rows[0]);
  assert.deepEqual(
    rows.map((s) => s.role),
    ["setup", "method", "result", "verify"],
  );
  assert.equal(rows[2].kind, "math");
  assert.match(rows[2].ink, /\\times/);
  assert.match(rows[2].ink, /1\{,\}5/);
  assert.ok(
    rows.every((r) => !r.ink.includes("*") && r.ink.split("=").length <= 2),
  );
  // A missing verification is for the reviewer. A missing result is not a solution.
  assert.ok(evidencePlan({ ...ref, steps: ref.steps.slice(0, -1) }, ctx, route));
  assert.equal(
    evidencePlan({ ...ref, steps: ref.steps.slice(0, -2) }, ctx, route),
    undefined,
  );
  assert.ok(inspectSteps(p).some((v) => v.ok && v.step === 3));
});
test("a aplicação só aparece depois do exemplo, com gabarito separado e sem repetição", () => {
  const example = {
    state: "answer",
    steps: [
      {
        role: "concept",
        line: "Dobro",
        speech: "Um dobro reúne dois grupos iguais.",
      },
      {
        role: "example",
        line: "2 × 4 = 8",
        speech: "Dois grupos de quatro formam oito.",
      },
      {
        role: "variation",
        line: "2 × 3 = 6",
        speech: "Com três objetos por grupo, temos seis.",
      },
    ],
    check: "Qual o dobro de cinco?",
    answer: "10",
  };
  const lesson = { ...route, format: "explain" };
  const p = evidencePlan(example, ctx, lesson);
  assert.ok(p);
  assert.ok(!p.check && !p.sequence[0].check);
  const last = p.sequence.at(-1);
  assert.equal(last.expected, "10");
  assert.equal(last.check, example.check);
  assert.doesNotMatch(JSON.stringify(last.rows), /10/);
  const repeated = evidencePlan(
    example,
    { ...ctx, step: { check: example.check } },
    lesson,
  );
  assert.ok(
    !repeated.sequence.at(-1).expected && !repeated.sequence.at(-1).check,
  );
});
test("gabarito prevalece sobre confiança mediana, incluindo número por extenso, e rejeita erro objetivo", async () => {
  const context = {
    ...ctx,
    step: {
      check: "Quanto é nove dividido por três?",
      expected: "3",
      pending: false,
    },
  };
  const simulated = async () =>
    choices({
      ...route,
      format: "feedback",
      stage: "advance",
      participation: "other",
    });
  const body = decisionBody("três", context);
  assert.equal(JSON.parse(body.input).verificacao.respostaEsperada, "3");
  const good = await decide(simulated, "três", context);
  assert.equal(good.stage, "advance");
  assert.equal(good.assessment.result, "correct");
  const bad = await decide(simulated, "quatro", context);
  assert.equal(bad.direction, "difficulty");
  assert.equal(bad.assessment.result, "incorrect");
  const pending = await decide(simulated, "três", {
    ...context,
    step: { ...context.step, pending: true },
  });
  // Numa aula real a voz perguntou com outras palavras, e "oito metros", certo,
  // foi ignorado duas vezes. A resposta certa vale; a que não bate espera.
  assert.equal(pending.stage, "advance");
  const early = await decide(simulated, "cinco", { ...context, step: { ...context.step, pending: true } });
  assert.notEqual(early.assessment?.result, "incorrect");
});
test("duas revisões no máximo, inclusive em blocos. Avanço guiado não presume domínio, mudança de tema conserva o resumo", async () => {
  const board = { ...ctx };
  record(board, { stage: "start", task: "lesson" }, "Equações", true, true);
  board.step = { check: "Qual o valor?", expected: "3", pending: false };
  for (const move of ["hint", "reframe", "scaffold"]) {
    const r = await decide(
      async () =>
        choices({
          ...route,
          format: "feedback",
          stage: "revisit",
          participation: "mistake",
        }),
      "quatro",
      board,
    );
    assert.equal(r.move, move);
    const goal = objective(r, board);
    if (move === "scaffold") assert.equal(goal.stage, "guide");
    record(
      board,
      { ...goal, stage: "guide", assessment: r.assessment },
      "quatro",
      true,
      true,
    );
  }
  assert.equal(board.progress.reviews, 0);
  assert.equal(board.progress.lesson.mastery, "praticando");
  assert.equal(board.progress.learning.length, 3);
  assert.match(
    coaching({ ...route, format: "feedback" }, board),
    /objetos familiares/,
  );
  record(
    board,
    { stage: "start", task: "lesson" },
    "Agora História",
    true,
    true,
  );
  assert.equal(board.progress.lesson.mastery, "em andamento");
  assert.equal(board.progress.learning.at(-1).topic, "Equações");
  assert.equal(board.progress.goal, "Agora História");
});
test("um número de proposta divergente não pode receber o link do fato público", async () => {
  const actual = "Em 2024, a área indicada era de 840 km².";
  const names = [];
  const mock = async (_, body) => {
    const name = body.questions?.[0]?.name || body.text?.format.name;
    names.push(name);
    if (name === "tool")
      return choices({
        ...route,
        format: "brief",
        evidence: "public",
        tool: "text",
      });
    if (name === "board")
      return talk({
        mode: "more",
        rows: [
          {
            kind: "text",
            ink: "A área era de 730 km².",
            speech: "A área era de 730 km².",
          },
        ],
      });
    if (name === "school_topic") return talk({ topic: "Área IBGE 2024" });
    if (name === "review")
      return choices({
        review: "alternative",
        consistency: "consistent",
        coverage: "covered",
      });
    if (body.tools?.[0].type === "web_search")
      return {
        output: [
          { type: "web_search_call", status: "completed" },
          {
            type: "message",
            content: [
              {
                type: "output_text",
                text: actual,
                annotations: [
                  {
                    type: "url_citation",
                    url: "https://www.ibge.gov.br/territorio",
                  },
                ],
              },
            ],
          },
        ],
      };
    throw Error("unexpected " + name);
  };
  const { plan, review } = await teachTurn(
    mock,
    "Qual era a área em 2024?",
    ctx,
    { sources: 1 },
    new AbortController().signal,
  );
  assert.equal(review.status, "sourced");
  assert.equal(plan.rows[0].ink, actual);
  assert.equal(plan.rows[0].speech, actual);
  assert.ok(!names.includes("board"));
  assert.ok(Date.parse(plan.rows[0].sources[0].accessed));
  assert.doesNotMatch(JSON.stringify(plan), /730 km/);
});
test("questão e letra são revistas contra a foto original e podem vetar uma alternativa", async () => {
  const photos = ["data:image/png;base64,EXEMPLO"];
  const context = {
    ...ctx,
    material: [{ page: 7 }],
    study: { item: 23, part: "b", solve: true, indexed: true },
  };
  const seen = [];
  let approved = false;
  const mock = async (_, body) => {
    const name = body.questions?.[0]?.name || body.text?.format.name;
    if (name === "tool") return choices(route);
    if (name === "independent_solution") return talk(ref);
    if (name === "review")
      return choices({
        review: "alternative",
        consistency: "consistent",
        coverage: "covered",
      });
    if (name === "material_review") {
      seen.push(body.input[0].content);
      return talk({
        draft: false,
        alternative: approved,
        missing: !approved,
        ask: approved ? "" : "Pode enviar uma foto da letra b?",
      });
    }
    throw Error("proposta ausente");
  };
  const run = () =>
    teachTurn(
      mock,
      "Resolva a 23 b",
      context,
      { sources: 1 },
      new AbortController().signal,
      photos,
    );
  const rejected = await run();
  assert.equal(seen[0][1].image_url, photos[0]);
  assert.equal(JSON.parse(seen[0][0].text).study.part, "b");
  assert.equal(rejected.review.status, "missing");
  assert.equal(rejected.plan.rows.length, 0);
  assert.match(rejected.plan.say, /letra b/);
  approved = true;
  const accepted = await run();
  assert.equal(accepted.review.status, "alternative");
  assert.equal(accepted.review.material, true);
});

test("contraexemplos refutam uma identidade ou sua recíproca sem vetar hipóteses e atribuições isoladas", () => {
  for (const formula of [
    "(a+b)^2 = a^2 + b^2",
    "2(x+3)=2x+3",
    "\\sin^2x+\\cos^2x=2",
  ]) {
    assert.equal(counterexample(formula)?.claim, "identidade universal");
    const task = { rows: [one(formula, "setup")] };
    assert.deepEqual(symbolicNotes(task), []);
    assert.ok(!inspectSteps(task).some((v) => !v.ok));
  }
  assert.equal(
    counterexample("2x+1<5 \\Rightarrow x<3")?.claim,
    "somente a recíproca",
  );
  assert.equal(
    counterexample("2x+1<5 \\Rightarrow x<1")?.claim,
    "implicação direta",
  );
  for (const formula of [
    "(a+b)^2=a^2+2*a*b+b^2",
    "x=5",
    "2x-8=12 kg",
    "\\sin^2x+\\cos^2x=1",
  ]) {
    assert.equal(counterexample(formula), null, formula);
  }
});
test("uma aproximação é registrada com o símbolo devido antes de ser apresentada", () => {
  const plan = { rows: [one("1/3=0.33")] };
  presentFormulas(plan);
  assert.match(plan.rows[0].ink, /\\approx/);
  assert.equal(inspectSteps(plan)[0].ok, true);
});
test("após divergência da fala, a alternativa com dados compostos exige uma segunda aprovação independente", async () => {
  const alt = {
    ...ref,
    steps: ref.steps.map((s, i) =>
      i === 0 ? { ...s, line: "x = 1,5; n = 12" } : s,
    ),
  };
  const proposals = [],
    events = [];
  let veto = false;
  const mock = async (_, b) => {
    const name = b.questions?.[0]?.name || b.text?.format.name;
    if (name === "tool") return choices(route);
    if (name === "independent_solution") return talk(alt);
    if (name === "board")
      return {
        ...talk({
          mode: "more",
          target: -1,
          check: "",
          answer: "",
          rows: ref.steps.map(({ role, line, speech }) =>
            one(line, role, speech),
          ),
        }),
        usage: { input_tokens: 1, output_tokens: 1 },
      };
    if (name === "speech_review") return talk({ ok: false });
    if (name === "review") {
      const x = JSON.parse(b.input);
      proposals.push(x);
      return choices({
        review: x.proposta ? "draft" : "alternative",
        consistency: "consistent",
        coverage: veto ? "gap" : "covered",
      });
    }
    throw Error("unexpected " + name);
  };
  const run = () =>
    teachTurn(
      mock,
      "Quantos metros de fita são necessários?",
      ctx,
      {},
      new AbortController().signal,
      [],
      null,
      (...v) => events.push(v),
    );
  const recovered = await run();
  assert.equal(proposals.length, 2);
  assert.ok(proposals[0].proposta);
  assert.equal(proposals[1].proposta, null);
  // Os dados do enunciado são uma nota só, e o revisor os vê inteiros.
  assert.equal(proposals[1].controle.exibicao.length, 4);
  assert.match(JSON.stringify(proposals[1].controle.exibicao[0]), /1.{0,3},.{0,2}5.*n = 12/);
  assert.equal(recovered.review.status, "alternative");
  assert.equal(recovered.review.swap, "speech");
  assert.ok(events.some(([k]) => k === "review_dispute"));
  veto = true;
  const held = await run();
  assert.equal(held.review.status, "conflict");
  assert.equal(held.plan.rows.length, 0);
});

test("o revisor mede a distância dos círculos na mesma proporção da lousa", () => {
  const scene = (y) => [
    {
      rows: [
        {
          actions: [
            { id: "p", op: "circle", text: "P", p: [50, 25, 8] },
            { id: "q", op: "circle", text: "Q", p: [50, y, 8] },
          ],
        },
      ],
    },
  ];
  assert.equal(visualFacts(scene(45))[0][1], "sobreposição parcial");
  assert.equal(visualFacts(scene(50))[0][1], "tangentes externamente");
  assert.equal(visualFacts(scene(60))[0][1], "disjuntos");
});
