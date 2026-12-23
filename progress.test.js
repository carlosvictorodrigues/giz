import test from "node:test";
import assert from "node:assert/strict";
import { planTurn } from "./planner.js";
import { delivery } from "./delivery.js";
import { director, createBoard } from "./director.js";
const line = (ink, kind = "text") => ({
  kind,
  ink,
  speech: "A água muda de estado quando recebe energia.",
  variant: "",
  values: [],
  labels: [],
  highlight: false,
});
const original = line("Mudanças de estado");
const newLine = line("Líquido → vapor");
const ctx = () => ({
  coordinated: true,
  visible: [[1, "text", original.ink]],
  history: ["Explique como a água vira vapor."],
  step: {
    pending: true,
    check: "O que é calor?",
    speech: "Aqui está o líquido.",
  },
  progress: { goal: "Entender a vaporização", unchanged: 0, reviews: 0 },
});
const talk = {
  mode: "talk",
  say: "Certo.",
  rows: [],
  check: "",
  target: -1,
  answer: "",
  part: "",
};
const draw = (row) => ({
  ...talk,
  mode: "more",
  say: "",
  rows: [row],
  check: "Como a água mudou?",
});
function service(direction, plans, stage = "revisit", tool = "none") {
  let n = 0;
  return async (name, payload) => {
    if (name === "decisions")
      return {
        answers: [
          { name: "tool", choice: tool },
          { name: "stage", choice: stage, confidence: 0.98 },
          { name: "direction", choice: direction, confidence: 0.96 },
        ],
      };
    if (name !== "responses") throw Error("unexpected");
    const p = plans[n++] || talk;
    return {
      output: [
        {
          type: "message",
          content: [{ type: "output_text", text: JSON.stringify(p) }],
        },
      ],
      usage: { input_tokens: 10, output_tokens: 10 },
    };
  };
}
const run = async (q, dir, plans, c = ctx(), stage, tool, mark) =>
  planTurn(
    service(dir, plans, stage, tool),
    q,
    c,
    {},
    new AbortController().signal,
    [],
    undefined,
    mark,
  );
test("um pedido de condução depois de uma pergunta pendente produz um passo guiado sem atribuir acerto", async () => {
  const { plan } = await run(
    "Já acompanhei até aqui, me leve à próxima parte.",
    "next",
    [talk, draw(newLine)],
    ctx(),
    "control",
  );
  assert.equal(plan.rows[0]?.ink, "Líquido → vapor");
  assert.equal(plan.stage, "guide");
});
test("uma falha visual não se resolve com apontamento, reconhecimento ou cópia", async () => {
  for (const bad of [talk, { ...talk, mode: "point" }, draw(original)]) {
    const { plan } = await run(
      "Continuo vendo o título, e o esquema que você descreveu?",
      "repair",
      [bad, draw(newLine)],
      ctx(),
      "control",
      "edit",
    );
    assert.equal(plan.rows[0]?.ink, "Líquido → vapor");
    assert.equal(plan.stage, "repair");
  }
});
test("uma sequência oral sem evolução pedagógica exige mudar a representação", async () => {
  const c = ctx();
  c.progress.unchanged = 2;
  const { plan } = await run(
    "Mas de onde vem a energia?",
    "lesson",
    [talk, draw(newLine)],
    c,
  );
  assert.equal(plan.rows[0]?.ink, newLine.ink);
  assert.equal(plan.stage, "revisit");
});
test("erro objetivo vence o pedido de avançar, revisão muda a pista", async () => {
  const c = ctx();
  c.step.pending = false;
  const { plan } = await run(
    "O vapor vira gelo ao aquecer, pode ir adiante.",
    "difficulty",
    [draw(newLine)],
    c,
    "advance",
    "math",
  );
  assert.equal(plan.stage, "revisit");
  assert.equal(plan.mode, "aside");
});
test("conversa, pedido só oral, repetição e comandos explícitos não ganham conteúdo à força", async () => {
  for (const dir of ["oral", "repeat", "casual", "control"]) {
    const c = ctx();
    c.progress.unchanged = 3;
    const { plan } = await run(
      "Quero ouvir o trecho outra vez.",
      dir,
      [talk, draw(newLine)],
      c,
      "control",
    );
    assert.equal(plan.rows.length, 0);
  }
});
test("um plano sem linha é reparado uma vez e nunca aceito como atualização", async () => {
  const bad = draw(newLine);
  bad.rows = [];
  const marks = [];
  const { plan } = await run(
    "Descreva a ebulição",
    "lesson",
    [bad, draw(newLine)],
    ctx(),
    "start",
    "text",
    (m) => marks.push(m),
  );
  assert.equal(plan.rows[0]?.ink, newLine.ink);
  const second = await run("Falta representar a ebulição", "repair", [
    bad,
    bad,
    draw(newLine),
  ]);
  assert.equal(second.plan.fallback, true);
  assert.equal(second.plan.visualMissing, true);
});
test("dois reconhecimentos sem explicação disparam só uma recuperação e a tarefa aparece por escrito", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = {},
    sent = [],
    warnings = [],
    step = {
      speech: "O calor permite que a água passe de líquido a vapor.",
      check: "Qual é o estado final?",
      pending: true,
    };
  const speaker = delivery(
    b,
    (msg) => sent.push(msg),
    () => {},
    (x) => warnings.push(x),
  );
  speaker.cue(step.speech + " " + step.check, step);
  for (const x of ["Combinado.", "Você tem razão, desculpe."]) {
    speaker.output(x);
    speaker.audio();
    t.mock.timers.tick(1700);
  }
  for (let i = 0; i < 60; i++) t.mock.timers.tick(500);
  assert.equal(sent.length, 2);
  assert.match(sent[1], /água/);
  // The explanation and its question are written, and the learner may answer.
  assert.equal(b.phase, "waiting");
  assert.match(b.caption, /água/);
  assert.ok(b.caption.includes(step.check));
  assert.deepEqual(warnings.filter(Boolean), []);
  speaker.close();
});
test("uma explicação parafraseada e a pergunta entregue entram em espera sem repetir", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = {},
    sent = [],
    s = delivery(
      b,
      (x) => sent.push(x),
      () => {},
      () => {},
    );
  const step = {
    speech: "Os romanos usavam o latim.",
    check: "Em qual idioma escreviam?",
    pending: true,
  };
  s.cue(step.speech + " " + step.check, step);
  s.output("Na Roma antiga, a língua era o latim. Que língua era essa?");
  s.audio();
  t.mock.timers.tick(30000);
  assert.equal(sent.length, 1);
  assert.equal(step.pending, false);
  assert.equal(b.phase, "waiting");
  s.close();
});
const wait = async () => {
  for (let i = 0; i < 18; i++) await Promise.resolve();
};
test("um objeto anterior visível não comprova mudança. A confirmação só vale para conteúdo novo", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = createBoard();
  b.rows = [{ ...original, turn: "velha" }];
  const spoken = [],
    failures = [];
  let result = draw(original);
  const d = director(
    b,
    () => {},
    () => {},
    async () => ({
      ...result,
      singleStep: true,
      task: "repair",
      requiresChange: true,
      stage: "repair",
    }),
    {
      adaptive: true,
      coordinated: true,
      scroll: true,
      visible: async () => true,
      deliver: (x) => spoken.push(x),
      onQuiet: (x) => failures.push(x),
    },
  );
  const utter = async (n) => {
    d.input({
      type: "session.input_transcript.delta",
      delta: "Mostre a transformação",
      start_ms: n * 3000,
      end_ms: n * 3000 + 800,
      event_id: String(n),
    });
    t.mock.timers.tick(1400);
    await wait();
  };
  await utter(1);
  assert.equal(spoken.length, 0);
  assert.equal(failures[0]?.reason, "unchanged");
  assert.equal(b.rows.length, 1);
  result = draw(newLine);
  await utter(2);
  assert.equal(spoken.length, 1);
  assert.equal(b.rows.length, 2);
  assert.equal(b.progress.unchanged, 0);
  d.close();
});

test("uma tarefa interrompida cancela a tentativa de completar a explicação", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = {},
    sent = [],
    s = delivery(
      b,
      (x) => sent.push(x),
      () => {},
      () => {},
    );
  const step = {
    speech: "A energia cinética depende da velocidade.",
    check: "O que muda?",
    pending: true,
  };
  s.cue(step.speech + " " + step.check, step);
  s.output("Claro.");
  s.audio();
  s.cancel();
  t.mock.timers.tick(10000);
  assert.equal(sent.length, 1);
  s.close();
});
test("o navegador repassa o objetivo anterior e conta usos consecutivos da mesma representação", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = createBoard(),
    contexts = [];
  const d = director(
    b,
    () => {},
    () => {},
    async (q, c) => {
      contexts.push(JSON.parse(c));
      return {
        ...(contexts.length === 1
          ? draw(original)
          : { ...talk, say: "O vapor é invisível." }),
        singleStep: true,
        task: "lesson",
        stage: contexts.length === 1 ? "start" : "revisit",
      };
    },
    {
      adaptive: true,
      scroll: true,
      coordinated: true,
      visible: async () => true,
      deliver: () => {},
    },
  );
  for (let n = 1; n <= 4; n++) {
    d.input({
      type: "session.input_transcript.delta",
      delta: n === 1 ? "Como ocorre a ebulição?" : "Outra dúvida",
      start_ms: n * 3000,
      end_ms: n * 3000 + 700,
      event_id: String(n),
    });
    t.mock.timers.tick(1300);
    await wait();
  }
  assert.equal(contexts[3].progress?.goal, "Como ocorre a ebulição?");
  assert.equal(contexts[3].progress?.unchanged, 2);
  d.close();
});

test("uma mudança de título ou palavra de um esquema não resolve uma omissão", async () => {
  const c = ctx();
  c.visible = [[1, "flow", "Como se forma a chuva"]];
  c.scene = [
    { kind: "flow", labels: ["vapor de água", "gotas de água", "nuvem"] },
  ];
  const again = {
    ...line("Etapas da chuva", "flow"),
    labels: ["vapor de água", "gotas de água", "nuvem formada"],
  };
  const alt = {
    ...line("A água se condensa", "table"),
    labels: ["Antes", "Depois"],
    variant: "Vapor|Gotículas",
  };
  const { plan } = await run(
    "Ficou igual ao que eu já via.",
    "repair",
    [draw(again), draw(alt)],
    c,
    "control",
  );
  assert.equal(plan.rows[0]?.kind, "table");
});
test("verificação antiga ou que revela a resposta dá lugar à aplicação proposta", async () => {
  const c = ctx();
  const alternative = "Onde você espera ver gotículas ao esfriar a superfície?";
  for (const check of ["O que é calor?", "Que substância muda de estado?"]) {
    const raw = {
      ...draw(newLine),
      check,
      answer: check.startsWith("Que") ? "água" : "",
      application: alternative,
    };
    const { plan } = await run("Como eu aplico isso agora?", "next", [raw], c);
    assert.equal(plan.check, alternative);
    assert.equal("application" in plan, false);
  }
});
test("o pedido de correção num cálculo permite matemática nova e não repete a etapa antiga", async () => {
  const c = ctx();
  c.visible = [[1, "math", "a+b=9"]];
  c.scene = [{ kind: "math" }];
  const { plan } = await run(
    "Faltou isolar a variável.",
    "repair",
    [draw(line("a + b = 9", "math")), draw(line("a=9-b", "math"))],
    c,
    "control",
    "math",
  );
  assert.equal(plan.rows[0]?.ink, "a=9-b");
});

test("sequência de legendas pede outro formato ao reparar a explicação", async () => {
  const c = ctx();
  c.visible.push([2, "text", "Moléculas em movimento"]);
  const alt = {
    ...line("Estado da matéria", "table"),
    labels: ["Estado", "Movimento"],
    variant: "Sólido|Vibração;Líquido|Deslizamento",
  };
  const { plan } = await run(
    "Não consigo visualizar o que está acontecendo.",
    "repair",
    [draw(line("As moléculas se movem.")), draw(alt)],
    c,
  );
  assert.equal(plan.rows[0]?.kind, "table");
});
test("uma verificação planejada que ficou sem voz não bloqueia a aula em silêncio", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = {},
    sent = [],
    s = delivery(
      b,
      (x) => sent.push(x),
      () => {},
      () => {},
    );
  const step = {
    speech: "No inverno o hemisfério recebe menos luz.",
    check: "Qual estação tem dias mais longos?",
    pending: true,
    task: "lesson",
  };
  s.cue(step.speech + " " + step.check, step);
  s.output(step.speech);
  s.audio();
  t.mock.timers.tick(1600);
  assert.equal(sent.length, 2);
  assert.ok(sent[1].includes("Qual estação"));
  assert.ok(!sent[1].includes("hemisfério"));
  s.output("Qual estação tem dias mais longos?");
  s.audio();
  t.mock.timers.tick(25000);
  assert.equal(sent.length, 2);
  assert.equal(b.phase, "waiting");
  assert.equal(step.pending, false);
  s.close();
});
test("reconhece a verificação falada sem pontuação final", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = {},
    sent = [],
    s = delivery(
      b,
      (x) => sent.push(x),
      () => {},
      () => {},
    );
  const step = {
    speech: "A célula pode se dividir.",
    check: "Quantas células surgem depois da divisão?",
    pending: true,
  };
  s.cue(step.speech + " " + step.check, step);
  s.output(
    "A célula pode se dividir. Quantas células surgem depois da divisão",
  );
  s.audio();
  t.mock.timers.tick(15000);
  assert.equal(sent.length, 1);
  assert.equal(b.phase, "waiting");
  assert.equal(step.pending, false);
  s.close();
});

test("um juízo incerto após uma analogia consulta a pergunta principal sem reaproveitar números da pista", async () => {
  const c = ctx();
  c.step = {
    stage: "revisit",
    originalCheck: "Qual grandeza é representada por v?",
    check: "E pela letra t?",
    pending: false,
  };
  const call = async (name, payload) => {
    if (payload.questions[0].name === "confirmation") {
      const data = JSON.parse(payload.input);
      assert.equal(data.question, "Qual grandeza é representada por v?");
      assert.equal(data.answer, "Velocidade.");
      assert.ok(!payload.input.includes("letra t"));
      return {
        answers: [
          { name: "confirmation", choice: "correct", confidence: 0.94 },
        ],
      };
    }
    return {
      answers: [
        { name: "tool", choice: "text" },
        { name: "stage", choice: "advance", confidence: 0.86 },
        { name: "mastery", choice: "solved", confidence: 0.79 },
        { name: "direction", choice: "lesson" },
      ],
    };
  };
  const r = await planTurn(
    async (name, payload, ...args) =>
      name === "decisions"
        ? call(name, payload)
        : service("lesson", [draw(line("Velocidade média"))])(
            name,
            payload,
            ...args,
          ),
    "Velocidade.",
    c,
    {},
    new AbortController().signal,
  );
  assert.equal(r.plan.stage, "advance");
});
test("sem confirmação segura o professor mantém a revisão. Erros e perguntas não feitas dispensam reconferência", async () => {
  const { decide } = await import("./routes.js");
  for (const [pending, direction, choice, confidence, expected] of [
    [true, "lesson", "correct", 0.98, 0],
    [false, "difficulty", "correct", 0.99, 0],
    [false, "lesson", "incorrect", 0.98, 1],
    [false, "lesson", "correct", 0.62, 1],
    [false, "lesson", "offline", 0, 1],
  ]) {
    const c = ctx();
    c.step = {
      stage: "revisit",
      originalCheck: "Qual o ponto de fusão do gelo?",
      check: "Que dia é hoje?",
      pending,
    };
    let n = 0;
    const result = await decide(
      async (name, p) => {
        if (p.questions[0].name === "confirmation") {
          n++;
          if (choice === "offline") throw Error("offline");
          return { answers: [{ name: "confirmation", choice, confidence }] };
        }
        return {
          answers: [
            { name: "tool", choice: "text" },
            { name: "direction", choice: direction },
            { name: "stage", choice: "advance", confidence: 0.9 },
            { name: "mastery", choice: "solved", confidence: 0.78 },
          ],
        };
      },
      "Quarenta graus.",
      c,
    );
    assert.equal(result.stage, "revisit");
    assert.equal(n, expected);
  }
});
