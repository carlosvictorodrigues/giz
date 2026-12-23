import test from "node:test";
import assert from "node:assert/strict";
import { teachTurn, visualFacts } from "./review.js";
import { arithmetic, sourceLink, publicEvidence } from "./evidence.js";
import { attachMedia } from "./planner.js";
const result = (x) => ({
  output: [
    {
      type: "message",
      content: [{ type: "output_text", text: JSON.stringify(x) }],
    },
  ],
  usage: { input_tokens: 1, output_tokens: 1 },
});
const answers = (x) => ({
  answers: Object.entries(x).map(([name, choice]) => ({ name, choice })),
});
function setup(opts = {}) {
  const calls = [],
    previews = [];
  const collect = async (path, body, _, delta, signal) => {
    const name = body.questions?.[0]?.name || body.text?.format?.name;
    calls.push({ name, body, signal });
    if (name === "tool")
      return answers({
        tool: "math",
        direction: "lesson",
        stage: "start",
        effort: "low",
        format: "solve",
        ...opts.route,
      });
    if (name === "review") {
      const payload = JSON.parse(body.input);
      if (opts.holds > 0 && opts.holds--) return answers({ review: "hold", coverage: "covered", consistency: "error" });
      return answers({
        review:
          opts.verdict ||
          (payload.controle?.state === "missing"
            ? "clarify"
            : payload.proposta
              ? "draft"
              : "alternative"),
        coverage: "covered",
        consistency: "consistent",
      });
    }
    if (name === "speech_review") return result({ ok: opts.speech !== false });
    if (opts.slow) return new Promise(() => {});
    if (name === "independent_solution")
      return result(
        opts.ref || {
          state: "answer",
          steps: [
            {
              line: "Resposta alternativa de 56 peças.",
              speech: "São cinquenta e seis peças no total.",
            },
          ],
          checks: ["7*8=56"],
          ask: "",
        },
      );
    if (name === "board") {
      if (opts.wrong) throw Error("unavailable");
      const rows = [
        ["setup", "7 grupos de 8", "São sete grupos com oito peças cada."],
        ["method", "7 × 8", "Devemos multiplicar grupos pelo número de peças."],
        [
          "result",
          opts.bad ? "7*8=54" : "7*8=56",
          "O total é de cinquenta e seis.",
        ],
        [
          "verify",
          "56/8=7",
          "Ao dividir por oito, recuperamos os sete grupos.",
        ],
      ];
      return result({
        mode: "more",
        target: -1,
        check: "",
        answer: "",
        rows: rows.map(([role, ink, speech]) => ({
          role,
          kind: role === "setup" ? "text" : "math",
          ink,
          speech,
        })),
      });
    }
    throw Error("unexpected " + name);
  };
  const run = (signal = new AbortController().signal) =>
    teachTurn(
      collect,
      opts.question || "Resolva 7 vezes 8",
      opts.context || {},
      { sources: 1 },
      signal,
      opts.photos || [],
      (p) => previews.push(p),
    );
  return { run, calls, previews };
}
test("as duas respostas não recebem a solução da outra e não há prévia antes do aval", async () => {
  const x = setup(),
    d = await x.run();
  assert.equal(d.review.status, "accepted");
  assert.equal(d.review.parallel, true);
  assert.equal(d.review.speechReview, true);
  assert.equal(x.calls.filter((c) => c.name === "tool").length, 1);
  for (const c of x.calls.filter((c) =>
    ["independent_solution", "board"].includes(c.name),
  ))
    assert.doesNotMatch(JSON.stringify(c.body.input), /56|alternativa/);
  assert.deepEqual(x.previews, []);
  assert.equal(d.plan.sequence.length, 3);
});
test("cálculo local veta igualdade falsa até se o juiz sugerir aceitar", async () => {
  const x = setup({ bad: true }),
    r = await x.run();
  assert.equal(r.review.status, "alternative");
  assert.equal(
    JSON.parse(x.calls.find((c) => c.name === "review").body.input).proposta,
    null,
  );
  assert.doesNotMatch(JSON.stringify(r.plan), /54/);
  assert.equal(
    (await setup({ bad: true, verdict: "draft" }).run()).review.status,
    "unavailable",
  );
});
test("ramos degradados, conflito e contingência auditada", async () => {
  for (const opts of [{ wrong: true }, { speech: false }]) {
    const r = await setup(opts).run();
    assert.equal(r.review.status, "alternative");
    assert.equal(r.plan.rows[0].role, "result");
  }
  const held = await setup({ verdict: "hold" }).run();
  assert.equal(held.review.status, "conflict");
  assert.deepEqual(held.plan.rows, []);
  assert.ok(held.plan.noBoard);
});
test("resposta recusada antes de ir ao ar é escrita de novo no servidor, com o motivo e os mesmos dados", async () => {
  const x = setup({ holds: 1 }), r = await x.run(), boards = x.calls.filter((c) => c.name === "board").map((c) => c.body);
  assert.equal(r.review.status, "accepted");
  assert.ok(!r.plan.retry && !r.plan.tentou);
  assert.equal(boards.length, 2);
  const [first, second] = boards.map((b) => JSON.parse(b.input));
  assert.ok(!first.route.recusado && second.route.recusado.motivo && /56/.test(second.route.recusado.versao));
  assert.equal(first.question, second.question);
  // A questão do aluno continua a mesma. Só exercício inventado pode mudar de caso.
  assert.match(boards[1].instructions, /com os mesmos dados/);
  assert.doesNotMatch(boards[1].instructions, /com outro caso/);
  // Recusada duas vezes, ela não vai ao ar, e a página sabe que já houve outra tentativa.
  const y = setup({ verdict: "hold" }), held = await y.run();
  assert.deepEqual([held.review.status, held.plan.retry, held.plan.tentou, y.calls.filter((c) => c.name === "board").length], ["conflict", true, true, 2]);
});
test("permite pedir dado indispensável e preserva apenas voz", async () => {
  const r = await setup({
    ref: {
      state: "missing",
      steps: [],
      checks: [],
      ask: "Qual é a segunda medida?",
    },
  }).run();
  assert.equal(r.review.status, "missing");
  assert.equal(r.plan.say, "Qual é a segunda medida?");
  const o = await setup({ route: { direction: "oral" } }).run();
  assert.equal(o.plan.rows.length, 0);
  assert.equal(o.plan.voiceSteps.length, 3);
  assert.ok(o.plan.voiceSteps.every((p) => p.say && !p.rows.length));
});
test("saudação não gera nenhuma resolução", async () => {
  const x = setup({
    question: "Bom dia",
    route: { tool: "none", direction: "casual", format: "brief" },
  });
  assert.equal((await x.run()).review.status, "control");
  assert.deepEqual(
    x.calls.map((c) => c.name),
    ["tool"],
  );
});
test("interrupção alcança imediatamente os dois trabalhos e impede julgamento tardio", async () => {
  const x = setup({ slow: true }),
    a = new AbortController(),
    run = x.run(a.signal);
  await new Promise((resolve) => setTimeout(resolve, 8));
  a.abort();
  await assert.rejects(run, { name: "AbortError" });
  assert.equal(x.calls.length, 3);
  assert.ok(x.calls.slice(1).every((c) => c.signal.aborted));
  assert.equal(x.previews.length, 0);
});
test("aritmética com gramática limitada, símbolos e entradas que não são números", () => {
  for (const e of [
    "2{,}5 × 4=10",
    "\\frac{18}{6}=3",
    "(-4)^2=16",
    "\\sqrt{25}=5",
  ])
    assert.equal(arithmetic(e)?.ok, true, e);
  for (const item of ["7×8=54", "3 km=2 km", "1=2=3"])
    assert.equal(arithmetic(item).ok, false, item);
  for (const e of ["eval(1)=1", "1/0=0", "4x=9", "5.200=5"])
    assert.equal(arithmetic(e), null, e);
});
test("sem pesquisa pública de material, URL não institucional ou assunto privado", async () => {
  assert.equal(sourceLink("https://www.ibge.gov.br/pt").label, "ibge.gov.br");
  for (const u of [
    "https://ibge.gov.br.example.org",
    "https://me@ibge.gov.br",
    "http://gov.br",
    "javascript:foo",
  ])
    assert.equal(sourceLink(u), undefined);
  let count = 0;
  assert.equal(
    await publicEvidence(
      () => count++,
      "Meu nome é Maria e meu telefone é 00000",
      { sources: 2 },
    ),
    null,
  );
  assert.equal(count, 0);
  const x = setup({
    route: { evidence: "public" },
    photos: ["data:image/jpeg;base64,YQ=="],
  });
  assert.equal((await x.run()).review.status, "source");
  assert.equal(
    x.calls.some((c) => c.name === "school_topic"),
    false,
  );
});
test("expõe ao revisor a posição relativa e os ciclos afirmados pelo desenho", () => {
  const actions = [
    { op: "circle", p: [30, 35, 22], text: "P", id: "p" },
    { op: "circle", p: [30, 35, 10], text: "Q", id: "q" },
    { op: "circle", p: [55, 35, 11], text: "R", id: "r" },
    { op: "ring", text: "um|dois|três" },
  ];
  assert.deepEqual(visualFacts([{ rows: [{ actions }] }]), [
    ["Q", "contido em", "P"],
    ["R", "sobreposição parcial", "P"],
    ["R", "disjuntos", "Q"],
    { cicloComRetorno: "um|dois|três" },
  ]);
});
test("o desenho aprovado admite cache e a recusa de segurança não gera imagem", async () => {
  const build = () => ({
    mode: "more",
    rows: [
      {
        kind: "photo",
        labels: ["pedra"],
        ink: "pedra",
        speech: "Veja a forma da pedra.",
      },
    ],
  });
  const ctx = { withReview: true, coordinated: true },
    signal = new AbortController().signal;
  const a = build(),
    b = build();
  const attach = (p, budget) =>
    attachMedia(
      p,
      { tool: "photo" },
      ctx,
      "Mostre uma pedra",
      budget,
      async () => ({ answers: [{ probability: 0 }] }),
      signal,
      () => assert.fail("prévia indevida"),
      () => {},
    );
  await attach(a, {
    cache: new Map([["photo-pedra", { kind: "photo", media: "cached" }]]),
  });
  assert.equal(a.rows[0].media, "cached");
  await attach(b, {});
  assert.equal(b.rows.length, 0);
});
