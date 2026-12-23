import { timing } from "./turn-state.js";
// Uma preparação que falha é repetida pelo próprio sistema, uma vez por
// pedido. O aluno não precisa pedir de novo diante de um quadro vazio.
import test from "node:test";
import assert from "node:assert/strict";
const { sessao, passo } = await import("./test-rig.mjs");

const held = (say = "A conferência não terminou a tempo.") => ({
  mode: "talk",
  rows: [],
  noBoard: true,
  singleStep: true,
  control: true,
  retry: true,
  say,
});
const lesson = () =>
  passo("Primeira ideia", "Vamos começar pela ideia mais simples do assunto.");
const cues = (r) => r.falas().map((e) => e.content.replace(/<\/?say>/g, ""));
const waits = (r) =>
  r.instrucoes().filter((e) => /mais um instante/.test(e.content)).length;
const never = () => new Promise(() => {});
async function ask(r, question) {
  await r.aluno(question);
  r.delegar();
  await r.clock.advance(600);
}
const requests = [
  "Me explica do zero como calcular o volume de um sólido e de onde sai a fórmula.",
  "Não sei nada da escravidão no Brasil, como começou e o que ficou até hoje?",
  "Quero aprender a escrever uma redação desde o começo.",
  "Como o corpo transforma comida em energia?",
  "Resolva 3x - 5 = 16.",
];
const failures = {
  "conferência sem resposta": held,
  "divergência na conferência": () => held("Encontrei uma divergência."),
  "erro do serviço": () => ({ status: 503 }),
  "resposta inválida": () => ({ mode: "inexistente", rows: [] }),
  "prazo do navegador": never,
};
for (const [i, [name, fail]] of Object.entries(failures).entries())
  test("recomeça sozinho após " + name, async (t) => {
    let n = 0;
    const r = await sessao(t, { plan: () => (++n === 1 ? fail() : lesson()) });
    await ask(r, requests[i]);
    await r.clock.advance(timing.plan + 2500);
    assert.deepEqual(
      r.state.plans.map((p) => p.question),
      [requests[i], requests[i]],
    );
    assert.deepEqual(r.state.plans[1].context.history, []);
    assert.equal(waits(r), 1);
    assert.equal(cues(r).length, 1);
    assert.match(cues(r)[0], /ideia mais simples/);
    assert.equal(r.board.rows.length, 1);
    assert.deepEqual(r.board.history, [requests[i]]);
    assert.ok(
      r.board.timeline.every((x) => !x.unexpected),
      JSON.stringify(r.board.timeline),
    );
  });
test("se o servidor já tentou duas vezes, a página não pede uma terceira nem anuncia espera", async (t) => {
  const r = await sessao(t, { plan: () => ({ ...held(), tentou: true }) });
  await ask(r, requests[3]);
  await r.clock.advance(5000);
  assert.equal(r.state.plans.length, 1);
  assert.equal(waits(r), 0);
  assert.match(cues(r)[0], /Por qual parte você quer que eu comece\?/);
});
test("duas falhas seguidas não viram laço e terminam com uma saída clara", async (t) => {
  const r = await sessao(t, { plan: () => held() });
  await ask(r, requests[3]);
  await r.clock.advance(5000);
  assert.equal(r.state.plans.length, 2);
  assert.equal(waits(r), 1);
  assert.equal(cues(r).length, 1);
  assert.match(cues(r)[0], /Por qual parte você quer que eu comece\?/);
  await r.professor(cues(r)[0]);
  await r.clock.advance(20000);
  assert.equal(r.state.plans.length, 2);
  // Another request has its own attempt.
  await ask(r, "Pela digestão.");
  await r.clock.advance(3000);
  assert.equal(r.state.plans.length, 4);
});
test("a fala do aluno durante a nova tentativa assume o turno", async (t) => {
  let n = 0;
  const r = await sessao(t, {
    plan: () => (++n === 1 ? held() : n === 2 ? never() : lesson()),
  });
  await ask(r, requests[1]);
  await r.clock.advance(4000);
  assert.equal(r.state.plans.length, 2);
  await ask(r, "Na verdade, me fale do Império Romano.");
  await r.clock.advance(20000);
  assert.equal(r.state.plans.length, 3);
  assert.ok(r.state.plans[1].aborted);
  assert.equal(r.state.plans[2].question, "Na verdade, me fale do Império Romano.");
  assert.equal(r.board.rows.length, 1);
});
test("limite, sessão expirada e dado que só o aluno tem não são repetidos", async (t) => {
  for (const reply of [
    { status: 429 },
    { status: 403 },
    { status: 413 },
    { ...held("Qual é a segunda medida?"), retry: undefined },
  ]) {
    const r = await sessao(t, { plan: () => reply });
    await ask(r, requests[4]);
    await r.clock.advance(5000);
    assert.equal(r.state.plans.length, 1, JSON.stringify(reply));
    assert.equal(waits(r), 0);
  }
});
test("aula interrompida por falha na continuação segue do que já foi ensinado", async (t) => {
  const r = await sessao(t);
  const saved = globalThis.fetch;
  const seen = [];
  const step = (ink, speech) => ({
    ...passo(ink, speech, { block: "explain" }),
    evidence: "revisao",
  });
  globalThis.fetch = (url, init) => {
    if (url !== "/api/plan") return saved(url, init);
    seen.push(JSON.parse(init.body));
    const first = seen.length === 1;
    const text = first
      ? '{"stream":[\n' +
        JSON.stringify({
          mode: "step",
          index: 0,
          head: step("Começo", "Este é o primeiro passo da nossa explicação."),
        }) +
        ",\nnull]," +
        JSON.stringify({
          plan: { ...held(), continuation: { released: 1, start: 1 } },
        }).slice(1)
      : JSON.stringify({ plan: lesson() });
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: { get: () => (first ? "1" : null) },
      json: async () => JSON.parse(text),
      body: new Blob([text]).stream(),
    });
  };
  await ask(r, requests[1]);
  for (let i = 0; i < 8; i++) await r.clock.advance(100);
  for (let i = 0; i < 2; i++) {
    const cue = cues(r).at(-1);
    assert.ok(cue);
    await r.professor(cue);
    await r.clock.advance(1500);
  }
  assert.equal(seen.length, 2);
  // It goes on without announcing a problem the learner cannot solve.
  assert.ok(cues(r).every((c) => !/conferência|consegui|terminei/.test(c)));
  assert.match(seen[1].question, /^Continue exatamente de onde a explicação parou/);
  assert.ok(seen[1].question.endsWith(requests[1]));
  assert.equal(JSON.parse(seen[1].context).progress.goal, requests[1]);
  assert.equal(r.board.rows.length, 2);
});
for (const reply of ["Ok", "Tá bom", "Certo"])
  test("“" + reply + "” durante o recomeço não apaga o pedido", async (t) => {
    let n = 0;
    const r = await sessao(t, {
      plan: () =>
        ++n === 1
          ? held()
          : new Promise((resolve) => setTimeout(() => resolve(lesson()), 5000)),
    });
    await ask(r, requests[0]);
    await r.clock.advance(3000);
    await r.aluno(reply);
    await r.clock.advance(12000);
    assert.equal(r.state.plans.at(-1).question, requests[0]);
    assert.equal(r.board.rows.length, 1);
    assert.equal(cues(r).length, 1);
  });
test("um “sim” que aceita continuar também é repetido se a preparação falhar", async (t) => {
  let n = 0;
  const r = await sessao(t, {
    plan: () => (++n === 2 ? held() : passo("Ideia " + n, "Esta é a ideia número " + n + " do assunto.")),
  });
  await ask(r, requests[0]);
  r.state.audio = true;
  await r.clock.advance(300);
  for (const word of cues(r)[0].match(/\s*\S+/g)) {
    await r.clock.advance(150);
    r.delta("output", word);
  }
  await r.clock.advance(100);
  await r.aluno("Espera");
  r.state.audio = false;
  await r.clock.advance(2000);
  await ask(r, "Certo");
  await r.clock.advance(8000);
  assert.deepEqual(
    r.state.plans.map((p) => p.question),
    [requests[0], "Certo", "Certo"],
  );
  assert.equal(r.board.rows.length, 2);
});
test("completar a frase durante o recomeço dá ao pedido inteiro a sua própria chance", async (t) => {
  let n = 0;
  const r = await sessao(t, {
    plan: () =>
      ++n === 1
        ? { status: 503 }
        : n === 2
          ? new Promise((resolve) => setTimeout(() => resolve(lesson()), 3000))
          : n === 3
            ? held()
            : lesson(),
  });
  await r.aluno("Me explica como calcular o volume");
  r.delegar();
  await r.clock.advance(700);
  await r.aluno("da pirâmide");
  await r.clock.advance(12000);
  const whole = "Me explica como calcular o volume da pirâmide";
  assert.deepEqual(
    r.state.plans.slice(2).map((p) => p.question),
    [whole, whole],
  );
  assert.match(cues(r).at(-1), /ideia mais simples/);
});
test("dúvida lateral interrompida por falha é concluída antes de voltar à aula", async (t) => {
  const r = await sessao(t);
  const saved = globalThis.fetch;
  const seen = [];
  const step = (ink, speech, extra) => ({
    ...passo(ink, speech, { block: "explain", ...extra }),
    evidence: "revisao",
  });
  const guide = { stage: "guide" };
  const main = {
    ...step("Aula 1", "Este é o primeiro passo da aula original."),
    sequence: [
      step("Aula 2", "Este é o segundo passo da aula original.", guide),
      step("Aula 3", "Este é o terceiro passo da aula original.", guide),
    ],
  };
  const doubt = step("Dúvida 1", "A altura é a distância do topo até a base.", {
    stage: "guide",
    task: "difficulty",
  });
  const rest = step("Dúvida 2", "Por isso a altura não é a aresta lateral.", {
    stage: "guide",
    task: "next",
  });
  globalThis.fetch = (url, init) => {
    if (url !== "/api/plan") return saved(url, init);
    seen.push(JSON.parse(init.body).question);
    const stream = seen.length === 2;
    const text = stream
      ? '{"stream":[\n' +
        JSON.stringify({ mode: "step", index: 0, head: doubt }) +
        ",\nnull]," +
        JSON.stringify({
          plan: { ...held(), continuation: { released: 1, start: 1 } },
        }).slice(1)
      : JSON.stringify({ plan: seen.length === 1 ? main : rest });
    return Promise.resolve({
      ok: true,
      status: 200,
      headers: { get: () => (stream ? "1" : null) },
      json: async () => JSON.parse(text),
      body: new Blob([text]).stream(),
    });
  };
  await ask(r, requests[0]);
  await r.clock.advance(300);
  await r.professor(cues(r).at(-1));
  await r.clock.advance(1600);
  await ask(r, "Não entendi o que é altura.");
  await r.clock.advance(3000);
  for (let i = 0; i < 3; i++) {
    await r.professor(cues(r).at(-1));
    await r.clock.advance(2500);
  }
  const doubtText = "Não entendi o que é altura.";
  assert.deepEqual(seen, [requests[0], doubtText, doubtText]);
  assert.equal(r.board.rows.at(-1).ink, "Dúvida 2");
});
