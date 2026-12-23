import { test } from "node:test";
import assert from "node:assert/strict";
import { director, createBoard } from "./director.js";
import { delivery } from "./delivery.js";
import { planTurn, guardQuestion } from "./planner.js";
const line = (ink, speech, role, kind = "text") => ({
  ink,
  speech,
  role,
  kind,
  labels: [],
  values: [],
  variant: "",
  highlight: false,
});
const example = [
  line(
    "O adjetivo caracteriza um substantivo",
    "Um adjetivo atribui uma característica a algo que nomeamos.",
    "concept",
  ),
  line(
    "casa azul",
    "Azul descreve a cor da casa e por isso é um adjetivo.",
    "example",
  ),
  line(
    "menino curioso",
    "Curioso agora expressa uma qualidade do menino, também um adjetivo.",
    "variation",
  ),
];
const solution = [
  line(
    "4x-3=13",
    "O objetivo é deixar quatro vezes x sozinho.",
    "setup",
    "math",
  ),
  line(
    "4x=16",
    "Somar três dos dois lados desfaz a subtração sem alterar a igualdade.",
    "method",
    "math",
  ),
  line(
    "x=4",
    "Dividimos os dois lados por quatro e chegamos a quatro.",
    "result",
    "math",
  ),
  line(
    "4(4)-3=13",
    "Conferindo na conta original obtemos treze, como queríamos.",
    "verify",
    "math",
  ),
];
const initial = {
  mode: "more",
  target: -1,
  rows: example,
  check: "Na expressão rua estreita, qual é o adjetivo?",
  say: "",
  answer: "estreita",
  application: "",
  part: "",
};
function fake(format, raw, stage = "start", direction = "lesson") {
  return async (name) => {
    if (name === "decisions")
      return {
        answers: [
          { name: "stage", choice: stage, confidence: 0.97 },
          { name: "tool", choice: "text" },
          { name: "direction", choice: direction },
          { name: "format", choice: format },
        ],
      };
    if (name === "responses")
      return {
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: JSON.stringify(raw) }],
          },
        ],
        usage: { input_tokens: 19, output_tokens: 40 },
      };
    throw Error("unexpected");
  };
}
const run = async (format, raw, props = {}) =>
  planTurn(
    fake(format, raw, props.stage, props.dir),
    props.q || "Explique adjetivos com exemplos.",
    { coordinated: true, blocks: true, ...props.c },
    {},
    new AbortController().signal,
  );
test("explicação planejada conserva o conceito e dois exemplos antes da prática", async () => {
  const { plan } = await run("explain", initial);
  assert.equal(plan.sequence?.length, 2);
  assert.equal(plan.rows[0].ink, example[0].ink);
  assert.equal(plan.check, "");
  assert.equal(plan.sequence[0].check, "");
  assert.equal(plan.sequence[1].check, initial.check);
});
test("resolução solicitada inclui o resultado e a conferência sem cobrar uma resposta intermediária", async () => {
  const { plan } = await run(
    "solve",
    { ...initial, rows: solution, check: "Quanto vale x?", answer: "quatro" },
    {
      q: "Faça a questão quatro do livro até o fim.",
      stage: "revisit",
      dir: "difficulty",
      c: { material: "4x-3=13", visible: [[1, "text", "Exercício"]] },
    },
  );
  assert.equal(plan.sequence?.length, 3);
  assert.deepEqual(
    [plan, ...plan.sequence].map((x) => x.rows[0].ink),
    ["4x-3=13", "4x=16", "x=4", "4(4)-3=13"],
  );
  assert.ok([plan, ...plan.sequence].every((p) => !p.check));
});
test("uma solução truncada não passa, e uma pergunta dentro da explicação não descarta a aula", async () => {
  const cut = await run("solve", { ...initial, rows: solution.slice(0, 2) });
  assert.equal(cut.plan.fallback, true);
  const { plan } = await run("solve", {
    ...initial,
    rows: [
      solution[0],
      { ...solution[1], speech: "Qual operação você faria?" },
      ...solution.slice(2),
    ],
  });
  const steps = [plan, ...plan.sequence];
  assert.equal(steps.length, solution.length);
  // The turn is never handed over in the middle of the demonstration.
  assert.ok(steps.every((p) => !p.rows[0].speech.includes("?")));
});
test("uma resposta errada recorrente pede demonstração diferente, sem exigir a questão inicial indefinidamente", async () => {
  const { plan } = await run("feedback", initial, {
    stage: "revisit",
    dir: "difficulty",
    c: {
      progress: { reviews: 3, goal: "Aprender adjetivos" },
      step: { stage: "revisit", check: "teste?", originalCheck: "antiga?" },
      visible: [[1, "text", "Artigo e substantivo"]],
    },
  });
  assert.equal(plan.sequence?.length, 2);
  assert.equal(plan.mode, "more");
});
test("pergunta dispensável com resposta exposta é removida quando não há aplicação adequada", () => {
  const p = {
    ...initial,
    rows: [example[0]],
    answer: "adjetivo",
    check: "Que nome tem essa palavra?",
  };
  guardQuestion(p, { blocks: true });
  assert.equal(p.check, "");
});
test("prática ativa e pedido de pista não liberam resposta pronta", async () => {
  for (const format of ["practice", "hint"]) {
    const { plan } = await run(format, initial);
    assert.equal(plan.sequence, undefined);
    assert.equal(plan.rows.length, 1);
  }
});
const settle = async () => {
  for (let i = 0; i < 15; i++) await Promise.resolve();
};
function setup(t) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = createBoard(),
    said = [],
    errors = [];
  const voice = delivery(
    b,
    (x) => said.push(x),
    () => {},
    (x) => errors.push(x),
  );
  const part = (row, i) => ({
    mode: "more",
    singleStep: true,
    requiresChange: true,
    rows: [row],
    task: "lesson",
    stage: "start",
    check: i === 2 ? initial.check : "",
    block: "explain",
  });
  let d = director(
    b,
    () => {},
    () => {},
    async (q) =>
      q === "dúvida lateral"
        ? {
            ...part(
              line("Termo", "Um termo é uma parte da frase.", "concept"),
              0,
            ),
            task: "difficulty",
            stage: "guide",
          }
        : q === "outra aula"
          ? part(line("Diversidade", "Espécies de um ambiente.", "concept"), 0)
          : {
              ...part(example[0], 0),
              sequence: [part(example[1], 1), part(example[2], 2)],
            },
    {
      adaptive: true,
      coordinated: true,
      scroll: true,
      visible: async () => true,
      deliver: (s, step, done) => voice.cue(s, step, false, done),
    },
  );
  let n = 0;
  async function input(delta) {
    n++;
    if (
      d.input({
        type: "session.input_transcript.delta",
        start_ms: n * 9000,
        end_ms: n * 9000 + 600,
        event_id: String(n),
        delta,
      })
    )
      voice.cancel();
    t.mock.timers.tick(1200);
    await settle();
  }
  async function delivered(text = said.at(-1)) {
    voice.output(text);
    voice.audio();
    t.mock.timers.tick(1300);
    await settle();
  }
  return { b, d, said, errors, voice, input, delivered };
}
test("o quadro acompanha trechos realmente narrados, sem despejar tudo ou esperar o aluno entre eles", async (t) => {
  const { input, b, said, delivered } = setup(t);
  await input("Me ensine");
  assert.equal(b.rows.length, 1);
  assert.ok(!said[0].includes("?"));
  await delivered();
  assert.equal(b.rows.length, 2);
  assert.equal(said.length, 2);
  await delivered();
  assert.equal(b.rows.length, 3);
  assert.ok(said[2].endsWith("?"));
  await delivered();
  t.mock.timers.tick(30000);
  await settle();
  assert.equal(b.phase, "waiting");
  assert.equal(said.length, 3);
  assert.equal(b.step.originalCheck, undefined);
});
test("tempo sozinho e mera confirmação não autorizam a próxima linha", async (t) => {
  const { input, delivered, b, said } = setup(t);
  await input("Me ensine");
  await delivered("Pode deixar.");
  assert.equal(b.rows.length, 1);
  await delivered(example[0].speech);
  assert.equal(b.rows.length, 2);
  assert.equal(said.length, 3);
});
test("pausa e retomada preservam as linhas, outro tema invalida o resto do bloco", async (t) => {
  const { input, delivered, b, said } = setup(t);
  await input("Me ensine");
  await delivered();
  await input("pare");
  t.mock.timers.tick(6000);
  assert.equal(b.rows.length, 2);
  await input("continue");
  assert.equal(b.rows.length, 2);
  await delivered();
  assert.equal(b.rows.length, 3);
  assert.equal(said.at(-1).includes("Curioso"), true);
  await input("outra aula");
  assert.equal(b.rows.at(-1).ink, "Diversidade");
});
test("interrupção cancela o restante mesmo com conclusão atrasada", async (t) => {
  const { input, b, delivered, said } = setup(t);
  await input("Me ensine");
  await input("outra aula");
  await delivered();
  t.mock.timers.tick(30000);
  assert.deepEqual(
    b.rows.map((r) => r.ink),
    [example[0].ink, "Diversidade"],
  );
  assert.equal(said.length, 2);
});

test("um título no lugar dos dados não descarta uma resolução completa", async () => {
  const rows = [
    line("Equação linear", "Vamos isolar o termo da esquerda.", "setup"),
    ...solution.slice(1),
  ];
  const { plan } = await run("solve", { ...initial, rows });
  assert.equal(plan.sequence.length, rows.length - 1);
});
test("exercício já proposto pode ser resolvido sem repetir o enunciado", async () => {
  const { plan } = await run(
    "solve",
    { ...initial, rows: solution },
    { c: { visible: [[1, "math", solution[0].ink]] } },
  );
  assert.deepEqual(
    [plan, ...plan.sequence].map((p) => p.rows[0].ink),
    ["4x=16", "x=4", "4(4)-3=13"],
  );
});
test("pode pedir os dados faltantes sem inventar exercício", async () => {
  const { plan } = await run("solve", {
    mode: "talk",
    rows: [],
    check: "Qual é o enunciado da questão?",
  });
  assert.equal(plan.rows.length, 0);
  assert.ok(plan.check.includes("enunciado"));
  assert.ok(!plan.fallback);
});
test("perguntas de confirmação genéricas e respostas visíveis antes da última linha ficam fora da prática", async () => {
  for (const [check, answer] of [
    ["Pode explicar com suas próprias palavras?", ""],
    ["Qual cor tinha a casa?", "azul"],
  ]) {
    const { plan } = await run("explain", { ...initial, check, answer });
    assert.equal(plan.sequence.at(-1).check, "");
  }
});
test("um erro durante a prática requer explicação mas a primeira pista não resolve sozinha", async () => {
  const { plan } = await run(
    "feedback",
    { ...initial, rows: [example[0]] },
    {
      stage: "revisit",
      dir: "difficulty",
      c: {
        progress: { reviews: 0, goal: "Adjetivos" },
        step: { stage: "start", check: "Qual palavra caracteriza?" },
        visible: [[1, "text", "A bola branca"]],
      },
    },
  );
  assert.equal(plan.mode, "aside");
  assert.equal(plan.sequence, undefined);
});

test("uma troca de disciplina zera a revisão anterior mesmo se a verificação ficou pendente", async () => {
  const { plan, route } = await run("explain", initial, {
    q: "Agora quero aprender gramática",
    dir: "topic",
    stage: "revisit",
    c: {
      step: { stage: "revisit", check: "Que operação desfaz a adição?" },
      progress: { goal: "Resolver uma equação", reviews: 2 },
    },
  });
  assert.equal(route.stage, "start");
  assert.equal(plan.stage, "start");
  assert.equal(plan.sequence.length, 2);
});
test("um gráfico inválido permite uma única reconstrução com recursos simples", async () => {
  const bad = {
    ...initial,
    rows: [{ ...example[0], kind: "geometry" }, ...example.slice(1)],
  };
  let requests = 0,
    allowed;
  const call = (name, body) => {
    if (name === "responses") {
      requests++;
      allowed =
        body.text.format.schema.properties.rows.items.properties.kind.enum;
    }
    return fake("explain", requests > 1 ? initial : bad)(name);
  };
  const { plan } = await planTurn(
    call,
    "Ensine adjetivos",
    { coordinated: true, blocks: true },
    {},
    new AbortController().signal,
  );
  assert.equal(requests, 2);
  assert.ok(!allowed.includes("geometry"));
  assert.equal(plan.sequence.length, 2);
});

test("a intenção de prosseguir não apaga um erro objetivo nem confunde assentimento com pedido de aula", async () => {
  for (const [evidence, dir, expected, block] of [
    ["mistake", "next", "revisit", false],
    ["continue", "lesson", "guide", true],
    ["ack", "lesson", "revisit", false],
  ]) {
    const call = async (name, payload) => {
      const result = await fake("explain", initial, "revisit", dir)(name);
      if (name === "decisions")
        result.answers.push({ name: "participation", choice: evidence });
      return result;
    };
    const { plan, route } = await planTurn(
      call,
      "Resposta do aluno",
      {
        coordinated: true,
        blocks: true,
        step: { check: "Onde está o adjetivo?" },
      },
      {},
      new AbortController().signal,
    );
    assert.equal(route.stage, expected);
    assert.equal(!!plan.sequence, block);
  }
});
test("uma frase identificada por engano como fórmula mantém seus espaços", async () => {
  const rows = [{ ...example[0], kind: "math" }, ...example.slice(1)];
  const { plan } = await run("explain", { ...initial, rows });
  assert.equal(plan.rows[0].kind, "text");
  assert.equal(plan.rows[0].ink, example[0].ink);
});
test("uma explicação lateral preserva o ponto interrompido até pedido explícito", async (t) => {
  const { input, delivered, b, said } = setup(t);
  await input("Me ensine");
  await delivered();
  await input("dúvida lateral");
  await delivered();
  assert.equal(b.rows.length, 3);
  await input("continue");
  assert.equal(b.rows.length, 3);
  assert.equal(said.at(-1), example[1].speech);
  await delivered();
  assert.equal(b.rows.length, 4);
  assert.equal(b.rows.at(-1).ink, example[2].ink);
});

test("um conjunto de fatores não implica que cada fator produza o seguinte", async () => {
  for (const [variant, expected] of [
    ["", "group"],
    ["group", "group"],
    ["chain", "chain"],
  ]) {
    const row = {
      ...example[0],
      kind: "flow",
      labels: ["Fator inicial", "Fator intermediário", "Consequência"],
      variant,
    };
    const { plan } = await run("explain", {
      ...initial,
      rows: [row, ...example.slice(1)],
    });
    assert.equal(plan.rows[0].variant, expected);
  }
});
