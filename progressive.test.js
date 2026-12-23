import test from "node:test";
import assert from "node:assert/strict";
import { closedNotes, progressiveReview } from "./progressive.js";
import { stepFeed } from "./step-feed.js";
import { teachTurn, judge, describe } from "./review.js";

const { sessao, passo } = await import("./test-rig.mjs");

const plan = [
  [
    "concept",
    "Inércia",
    "Sem força resultante, a velocidade permanece constante.",
  ],
  [
    "example",
    "Um disco desliza no gelo",
    "O atrito pequeno deixa o disco deslizar mais longe.",
  ],
  ["variation", "Atrito maior", "Com atrito maior, o disco para mais cedo."],
].map(([role, ink, text], i) => {
  const part = passo(ink, text, {
    stage: i ? "guide" : "start",
    block: "explain",
    evidence: "revisao",
  });
  part.rows[0].role = role;
  return part;
});
const board = {
  mode: "more",
  target: -1,
  rows: plan.map((p) => p.rows[0]),
  check: "",
  answer: "",
};
const early = (index) => ({ mode: "step", index, head: plan[index] });
const complete = (n = 2) => ({
  ...plan[0],
  sequence: plan.slice(1),
  continuation: { released: n, start: n },
});
const reply = (data) => ({
  output: [
    {
      type: "message",
      content: [{ type: "output_text", text: JSON.stringify(data) }],
    },
  ],
  usage: { input_tokens: 1, output_tokens: 1 },
});
const ok = {
  correct: true,
  supported: true,
  consistent: true,
  introductory: true,
};
const choice = {
  review: "draft",
  falha: "none",
  consistency: "consistent",
  coverage: "covered",
  skip: "2",
};
const flush = () => new Promise(setImmediate);
const route = {
  direction: "lesson",
  stage: "start",
  format: "explain",
  tool: "text",
  effort: "low",
};
const answers = (value) => ({
  answers: Object.entries(value).map(([name, choice]) => ({ name, choice })),
});
const ref = {
  state: "answer",
  checks: [],
  steps: board.rows.map(({ role, ink: line, speech }) => ({
    role,
    line,
    speech,
  })),
};

test("troca de plano exige aprovação de cada fala, mesmo com resultado global correto", async () => {
  for (const [state, expected] of [
    ["erro", "hold"],
    ["incerto", "hold"],
    [undefined, "hold"],
    ["ok", "alternative"],
  ]) {
    const call = async (_, body) => {
      assert.deepEqual(body.text.format.schema.properties.falas.required, [
        "etapa1",
        "etapa2",
        "etapa3",
      ]);
      return reply({
        ...choice,
        review: "alternative",
        falas: { etapa1: "ok", etapa2: state, etapa3: "ok" },
      });
    };
    assert.equal(
      await judge(
        call,
        "Como funciona a inércia?",
        {},
        route,
        null,
        { ...ref, exibicao: describe(complete()) },
        {},
      ),
      expected,
    );
  }
});
test("SSE só expõe objetos inteiros, inclusive com aspas, escapes, aids e KaTeX", () => {
  const a = { ...board.rows[0], ink: 'Escreva "}]" e \\frac{2}{3}' };
  const json = JSON.stringify({
    outline: { labels: ["}"] },
    ...board,
    rows: [a, board.rows[1]],
  });
  const n = json.indexOf(JSON.stringify(a)) + JSON.stringify(a).length;
  for (let i = 0; i < n; i++)
    assert.deepEqual(closedNotes(json.slice(0, i)), []);
  assert.deepEqual(closedNotes(json.slice(0, n))[0].row, a);
  assert.equal(closedNotes(json).length, 2);
  const guided = JSON.stringify({ opening: a, relation: a, conclusion: a });
  assert.deepEqual(
    closedNotes(guided, true).map((x) => x.row.role),
    ["concept", "method"],
  );
});
test("uma segunda aprovação rápida não ultrapassa a primeira, nem resgata uma linha vetada", async () => {
  for (const approve of [true, false]) {
    const releases = [],
      promises = [Promise.withResolvers(), Promise.withResolvers()];
    let i = 0;
    const stream = progressiveReview({
      question: "Inércia",
      context: {},
      budget: {},
      summary: {},
      signal: new AbortController().signal,
      mark() {},
      ms: () => 0,
      emit: (x) => releases.push(x),
      review: () => promises[i++].promise,
    });
    stream.accept({
      mode: "candidate",
      json: JSON.stringify(board),
      block: "explain",
      route,
    });
    promises[1].resolve(true);
    await flush();
    assert.equal(releases.length, 0);
    promises[0].resolve(approve);
    await flush();
    assert.equal(releases.length, approve ? 2 : 0);
    assert.equal(stream.close().length, releases.length);
  }
});
test("a primeira etapa chega enquanto os dois planos estão pendentes e não mostra a conclusão", async () => {
  const gates = [Promise.withResolvers(), Promise.withResolvers()],
    packets = [],
    calls = [];
  const run = teachTurn(
    async (path, body, timeout, delta) => {
      const name = body.text?.format.name || "tool";
      calls.push(name);
      if (name === "tool") return answers(route);
      if (name === "board") {
        assert.ok(timeout > 8000);
        delta(JSON.stringify(board).slice(0, -4));
        await gates[0].promise;
        return reply(board);
      }
      if (name === "independent_solution") {
        await gates[1].promise;
        return reply(ref);
      }
      if (name === "step_review") return reply(ok);
      if (name === "review") return reply(choice);
      throw Error(name);
    },
    "Como funciona a inércia?",
    { canvas: true },
    {},
    new AbortController().signal,
    [],
    (x) => packets.push(x),
    () => {},
    true,
  );
  await flush();
  assert.deepEqual(
    packets.filter((p) => p.mode === "step").map((p) => p.index),
    [0],
  );
  assert.ok(!JSON.stringify(packets).includes("Atrito maior"));
  assert.ok(!calls.includes("review"));
  gates.forEach((g) => g.resolve());
  const result = await run;
  assert.equal(result.review.status, "accepted");
  // Só a abertura sai antes da escolha: o resto vem inteiro de um autor.
  assert.deepEqual(result.plan.continuation, { released: 1, start: 1 });
});
test("controle vetado, correção curta e novo julgamento sem reutilizar o resultado reprovado", async () => {
  let attempts = 0,
    judgments = 0;
  const packets = [];
  const result = await teachTurn(
    async (path, body, ms, delta) => {
      const name = body.text?.format.name || "tool";
      if (name === "tool") return answers(route);
      if (name === "board") {
        delta(JSON.stringify(board));
        await flush();
        return reply(board);
      }
      if (name === "independent_solution") return reply(ref);
      if (name === "step_review") return reply(ok);
      if (name === "review")
        return reply(
          ++judgments === 1 ? { ...choice, review: "hold" } : choice,
        );
      if (name === "step_recovery") {
        attempts++;
        assert.doesNotMatch(body.input, /Atrito maior/);
        return reply({
          lesson: { example_1: plan[1].rows[0], variation_2: { ...plan[2].rows[0], ink: "Piso áspero" } },
        });
      }
      throw Error(name);
    },
    "Como funciona a inércia?",
    { canvas: true },
    {},
    new AbortController().signal,
    [],
    (x) => packets.push(x),
    () => {},
    true,
  );
  assert.equal(attempts, 1);
  assert.equal(judgments, 2);
  assert.equal(result.review.recovered, true);
  assert.equal(result.plan.sequence.at(-1).rows[0].ink, "Piso áspero");
});
test("aula que já foi toda dita, ou com uma linha repetida, não é aula quebrada", async () => {
  const read = async (feed, head) => {
    const out = [];
    for (let p = head; p; p = await p.nextStep.next()) out.push(p.rows[0]?.ink || "? " + (p.pause || p.check));
    return out;
  };
  // A dúvida respondida em uma linha só: falta perguntar, e mais nada.
  let feed = stepFeed(), head = feed.accept(early(0));
  const only = { ...complete(1), sequence: [], pause: "Assim ficou mais claro?", continuation: { released: 1, start: 1 } };
  feed.finish(only);
  assert.deepEqual(await read(feed, head), [plan[0].rows[0].ink, "? Assim ficou mais claro?"]);
  feed = stepFeed();
  head = feed.accept(early(0));
  feed.finish({ ...only, pause: undefined, check: "" });
  assert.deepEqual(await read(feed, head), [plan[0].rows[0].ink]);
  // A linha repetida sai. O que se perguntava nela é perguntado depois da anterior.
  feed = stepFeed();
  head = feed.accept(early(0));
  const v = structuredClone(complete(1)), again = { ...structuredClone(v.sequence[0]), check: "", pause: "Entendido até aqui?" };
  v.sequence.splice(1, 0, again);
  feed.finish(v);
  const told = await read(feed, head);
  assert.equal(new Set(told).size, told.length, told.join(" | "));
  assert.equal(told.length, v.sequence.length);
});
test("falha tardia e pacotes corrompidos preservam o que já foi revisado", async () => {
  const feed = stepFeed();
  assert.throws(() => feed.accept(early(1)));
  const p = feed.accept(early(0));
  feed.accept(early(1));
  assert.throws(() => feed.finish(complete(1)));
  const second = await p.nextStep.next();
  assert.equal(second.rows[0].ink, plan[1].rows[0].ink);
  const end = await second.nextStep.next();
  assert.equal(end.control, true);
  assert.equal(await end.nextStep.next(), null);
});
test("pacote final inválido é rejeitado por inteiro sem perder a abertura", async () => {
  const f = stepFeed(),
    head = f.accept(early(0));
  const v = structuredClone(complete(1));
  v.sequence[1].rows[0].speech = "";
  assert.throws(() => f.finish(v));
  const next = await head.nextStep.next();
  assert.ok(next.control && !next.rows.length);
});
test("sem aprovação da revisão curta nem uma nota incompleta nem uma igualdade falsa são reveladas", async () => {
  const packets = [];
  const controller = new AbortController();
  const input = {
    question: "Exercício",
    context: {},
    summary: {},
    budget: {},
    signal: controller.signal,
    mark() {},
    ms: () => 0,
    emit: (p) => packets.push(p),
  };
  let calls = 0;
  const invalid = progressiveReview({
    ...input,
    review: async () => {
      calls++;
      return true;
    },
  });
  const wrong = structuredClone(board);
  Object.assign(wrong.rows[0], { kind: "math", ink: "12+3=24" });
  invalid.accept({
    mode: "candidate",
    json: JSON.stringify(wrong),
    block: "explain",
    route,
  });
  assert.equal(calls, 0);
  const slow = progressiveReview({ ...input, review: async () => true });
  slow.accept({
    mode: "candidate",
    json: JSON.stringify(board),
    block: "explain",
    route,
  });
  controller.abort();
  await flush();
  assert.equal(packets.length, 0);
});
test("material, voz exclusiva e pedidos de pista não vazam um esboço", async () => {
  for (const [changes, c, photos] of [
    [{}, { material: "foto" }, ["forged"]],
    [{ direction: "oral" }, {}, []],
    [{ format: "hint" }, {}, []],
  ]) {
    const calls = [],
      packets = [];
    await teachTurn(
      async (path, b, _, delta) => {
        const name = b.text?.format?.name || "tool";
        calls.push(name);
        if (name === "tool") return answers({ ...route, ...changes });
        if (name === "independent_solution") return reply(ref);
        if (name === "board") {
          assert.equal(delta, undefined);
          return reply(board);
        }
        if (name === "review") return reply(choice);
        if (name === "material_review")
          return reply({
            draft: true,
            alternative: true,
            missing: false,
            ask: "",
          });
        throw Error(name);
      },
      "Explique a inércia.",
      c,
      {},
      new AbortController().signal,
      photos,
      (x) => packets.push([x.mode, ...calls]),
      () => {},
      true,
    );
    // Nada sai antes de conferido. Com foto, só a abertura da aula já aprovada
    // pela revisão e pela leitura da foto.
    if (photos.length) {
      assert.ok(packets.length <= 1);
      for (const [mode, ...before] of packets) {
        assert.equal(mode, "step");
        assert.ok(before.includes("review") && before.includes("material_review"));
      }
    } else assert.equal(packets.length, 0);
    assert.ok(
      !calls.includes("step_review") && !calls.includes("step_recovery"),
    );
  }
});
test("mudar de tema encerra o produtor anterior e descarta o restante", async () => {
  let aborted = 0;
  const feed = stepFeed(() => aborted++);
  const head = feed.accept(early(0));
  head.nextStep.feed.abandon();
  assert.equal(await head.nextStep.next(), null);
  assert.throws(() => feed.accept(early(1)));
  assert.equal(aborted, 1);
});
async function ask(r, s) {
  await r.aluno(s);
  r.delegar();
  await r.clock.advance(750);
}
async function say(r, i) {
  await r.professor(plan[i].rows[0].speech);
  await r.clock.advance(1550);
}
async function session(t) {
  const r = await sessao(t, { plan: () => complete() });
  let stream;
  const original = globalThis.fetch;
  globalThis.fetch = async (url, opts) => {
    if (url !== "/api/plan") return original(url, opts);
    assert.equal(JSON.parse(opts.body).progressive, 1);
    return new Response(
      new ReadableStream({
        start(s) {
          stream = s;
        },
      }),
      { headers: { "X-Aula-Stream": "1" } },
    );
  };
  const write = (s) => stream.enqueue(new TextEncoder().encode(s));
  await ask(r, "Como funciona a inércia?");
  write('{"stream":[\n' + JSON.stringify(early(0)) + ",\n");
  await r.clock.advance(500);
  const finish = () => {
    write(
      JSON.stringify(early(1)) +
        ',\nnull],"plan":' +
        JSON.stringify(complete()) +
        "}",
    );
    stream.close();
  };
  assert.equal(r.board.rows.length, 1);
  return { r, finish };
}
test("HTTP real em memória e voz simulada não passam de linha por tempo nem repetem a abertura", async (t) => {
  const { r, finish } = await session(t);
  finish();
  await r.clock.advance(500);
  assert.equal(r.board.rows.length, 1);
  for (const i of [0, 1, 2]) await say(r, i);
  assert.deepEqual(
    r.board.rows.map((x) => x.ink),
    board.rows.map((x) => x.ink),
  );
  assert.equal(r.falas().length, 3);
  assert.equal(r.board.phase, "listening");
  assert.deepEqual(
    r.board.timeline.filter((x) => x.unexpected),
    [],
  );
});
test("interrupção entre os pacotes interrompe a fala, chegada tardia não repinta e retomar conserva o ponto", async (t) => {
  const { r, finish } = await session(t);
  await say(r, 0);
  await ask(r, "Pare");
  finish();
  await r.clock.advance(600);
  assert.equal(r.board.rows.length, 1);
  await ask(r, "Continue");
  assert.equal(r.board.rows.length, 2);
  for (const i of [1, 2]) await say(r, i);
  assert.equal(r.falas().length, 3);
  assert.equal(r.board.phase, "listening");
});
test("um complemento após uma pausa na abertura mantém o pedido inteiro", async (t) => {
  const r = await sessao(t, { plan: async () => new Promise(() => {}) });
  await r.aluno("Explique as marés");
  r.delegar();
  await r.clock.advance(810);
  r.delta("output", "Vamos investigar isso");
  await r.clock.advance(740);
  r.delta("input", " Mostre");
  await r.aluno("um desenho também.");
  r.delegar();
  await r.clock.advance(1600);
  assert.match(
    r.state.plans.at(-1).question,
    /Explique as marés\s+Mostre um desenho também/,
  );
});
test("ponto em fragmento separado não perde o assunto durante a introdução", async (t) => {
  const r = await sessao(t, { plan: async () => new Promise(() => {}) });
  await r.aluno("Como o vento forma as dunas do litoral");
  r.delta("input", ".");
  r.delegar();
  await r.clock.advance(810);
  r.delta("output", "Vamos começar pelo");
  await r.clock.advance(640);
  r.delta("input", " Use");
  await r.aluno("um esquema.");
  r.delegar();
  await r.clock.advance(1600);
  assert.match(
    r.state.plans.at(-1).question,
    /dunas do litoral\.\s+Use um esquema/,
  );
});
