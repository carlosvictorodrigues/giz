import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { evidencePlan, teachTurn } from "./review.js";
import { inspectSteps } from "./claims.js";
const row = (role, line, speech) => ({ role, line, speech });
const exercise = {
  state: "answer",
  ask: "",
  check: "",
  answer: "",
  checks: ["14*6=84"],
  steps: [
    row(
      "setup",
      "14 caixas de 6 canecas",
      "Vamos contar as canecas em todas as caixas.",
    ),
    row(
      "method",
      "14 × 6",
      "Multiplicamos as caixas pelo conteúdo de cada uma.",
    ),
    row(
      "result",
      "14 × 6 = 84.",
      "A oficina recebeu oitenta e quatro canecas.",
    ),
    row(
      "verify",
      "14 × 6 = 84; 84 / 6 = 14.",
      "A divisão recupera o número de caixas.",
    ),
  ],
};
const proposal = (ref, format = "solve") => {
  const rejected = [],
    recovered = [];
  const plan = evidencePlan(
    ref,
    { withReview: true },
    { format, task: "lesson", stage: "start" },
    (e) => rejected.push(e),
    "",
    (e) => recovered.push(e),
  );
  const rows = plan ? [plan, ...plan.sequence].flatMap((s) => s.rows) : [];
  return { plan, rows, rejected, recovered };
};
test("preserva a verificação inversa sem duplicar o resultado adjacente (inclusive numa multiplicação gravada)", () => {
  const cases = [exercise];
  cases.push(JSON.parse(readFileSync(new URL("./fixtures/multiplication.json", import.meta.url), "utf8")));
  for (const ref of cases) {
    const before = structuredClone(ref);
    const { plan, rows, recovered, rejected } = proposal(ref);
    assert.deepEqual(recovered, ["layout"]);
    assert.deepEqual(rejected, []);
    assert.equal(rows.at(-1).role, "verify");
    assert.equal(rows.at(-1).speech, ref.steps.at(-1).speech);
    assert.equal(rows.at(-2).role, "result");
    assert.ok(inspectSteps(plan).every((c) => c.ok));
    assert.deepEqual(ref, before);
  }
});
test("um número trocado durante a verificação não é tratado como repetição", () => {
  const ref = structuredClone(exercise);
  ref.steps[3].line = "14 × 6 = 83; 84 / 6 = 14.";
  const { plan, rows, recovered } = proposal(ref);
  assert.equal(rows.length, 5);
  assert.deepEqual(recovered, []);
  assert.ok(inspectSteps(plan).some((v) => !v.ok && v.step === 4));
});
test("recupera KaTeX com legenda, sem aceitar URL, macro não permitida, corte no meio ou resultado ausente", () => {
  const ref = structuredClone(exercise);
  ref.steps[3].line = "Conferência: \\(\\frac{84}{6}=14\\)";
  const { plan, rows, recovered } = proposal(ref);
  assert.deepEqual(recovered, ["notation"]);
  assert.match(rows.at(-1).ink, /\\text\{Conferência\}.*\\frac\{84\}\{6\}=14/);
  assert.ok(inspectSteps(plan).some((c) => c.step === 4 && c.ok));
  for (const invalid of [
    "Teste: \\(\\href{a}{b}\\)",
    "Teste: \\(\\frac{2}{\\)",
    "https://example.invalid",
    "<img>",
  ]) {
    ref.steps[3].line = invalid;
    assert.ok(!proposal(ref).plan);
  }
  ref.steps.pop();
  assert.ok(proposal(ref).plan);
  ref.steps.pop();
  assert.deepEqual(proposal(ref).rejected, ["plan"]);
});
test("só transfere a pergunta final quando há enunciado idêntico, resposta e explicação anterior completa", () => {
  const ref = {
    state: "answer",
    check: "Que palavra modifica o substantivo em caminho longo?",
    answer: "longo",
    steps: [
      row(
        "concept",
        "Adjetivo",
        "O adjetivo expressa uma característica do substantivo.",
      ),
      row("example", "Céu azul", "Azul descreve a cor do céu."),
      row(
        "variation",
        "Bairro tranquilo",
        "Tranquilo caracteriza o bairro. Que palavra modifica o substantivo em caminho longo?",
      ),
    ],
  };
  const { plan, rows, recovered } = proposal(ref, "explain");
  assert.deepEqual(recovered, ["speech"]);
  assert.equal(plan.sequence.at(-1).check, ref.check);
  assert.equal(plan.sequence.at(-1).expected, ref.answer);
  assert.equal(rows.at(-1).speech, "Tranquilo caracteriza o bairro.");
  assert.ok(rows.every((r) => !r.speech.includes("?")));
  for (const override of [{ answer: "" }, { check: "Quer continuar?" }])
    assert.deepEqual(proposal({ ...ref, ...override }, "explain").rejected, [
      "question",
    ]);
  ref.steps[2].speech = ref.check;
  assert.ok(!proposal(ref, "explain").plan);
});
test("uma linha longa só se divide quando ambas as frases têm narração correspondente", () => {
  const a =
    "O crescimento da demanda por produtos agrícolas intensificou a ocupação de áreas antes destinadas a outras atividades.";
  const b =
    "A expansão das ferrovias conectou esses novos centros de produção às cidades portuárias e reduziu o tempo de transporte.";
  const ref = {
    state: "answer",
    steps: [
      row(
        "concept",
        a + " " + b,
        "Novas áreas de cultivo apareceram. O transporte mudou em seguida.",
      ),
    ],
  };
  const result = proposal(ref, "brief");
  assert.deepEqual(
    result.rows.map((r) => r.ink),
    [a, b],
  );
  assert.deepEqual(
    result.rows.map((r) => r.speech),
    ["Novas áreas de cultivo apareceram.", "O transporte mudou em seguida."],
  );
  ref.steps[0].speech = "Não existe uma segunda frase.";
  assert.ok(!proposal(ref, "brief").plan);
});
test("um plano recuperado não ignora o julgamento de conteúdo nem esconde contradição na fala", async () => {
  const ref = structuredClone(exercise);
  let seen = 0;
  const mock = async (_, b) => {
    const key = b.questions?.[0]?.name || b.text?.format?.name;
    if (key === "tool")
      return {
        answers: Object.entries({
          tool: "math",
          effort: "low",
          format: "solve",
          direction: "lesson",
          stage: "start",
        }).map(([name, choice]) => ({ name, choice })),
      };
    if (key === "independent_solution")
      return {
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: JSON.stringify(ref) }],
          },
        ],
      };
    if (key === "review") {
      seen++;
      assert.ok(
        JSON.parse(b.input).controle.exibicao.some(
          (s) => s.rows[0].role === "verify",
        ),
      );
      return { answers: [{ name: "review", choice: "hold" }] };
    }
    throw Error("sem proposta");
  };
  const run = () =>
    teachTurn(
      mock,
      "Quantas canecas há em quatorze caixas de seis?",
      {},
      {},
      new AbortController().signal,
    );
  // Recusado, é escrito outra vez, lido outra vez, e recusado outra vez.
  const blocked = await run();
  assert.equal(seen, 2);
  assert.equal(blocked.review.status, "conflict");
  assert.equal(blocked.plan.rows.length, 0);
  ref.steps[2].speech = "83.";
  const { plan } = proposal(ref);
  assert.ok(inspectSteps(plan).some((c) => !c.ok && c.spoken));
  const wrong = await run();
  assert.equal(seen, 2, "a conta falsa nem chega a quem julga");
  assert.equal(wrong.review.status, "conflict");
  assert.equal(wrong.plan.rows.length, 0);
});

test("a apresentação não esconde contas falsas em texto com delimitadores", () => {
  for (const line of [
    "$12+4=19$",
    "Soma: \\(12+4=19\\)",
    "Soma: \\(\\frac{12}{3}=19\\)",
  ]) {
    const { plan } = proposal(
      {
        state: "answer",
        steps: [
          row("concept", line, "Vamos conferir cada parcela da operação."),
        ],
      },
      "brief",
    );
    assert.ok(plan, line);
    assert.ok(
      inspectSteps(plan).some((c) => !c.ok),
      line,
    );
  }
});
