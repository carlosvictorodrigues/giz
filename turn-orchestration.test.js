// Integration tests. The rig supplies the browser and WebRTC entirely in memory.
// Resolve the project from this file so the tests work in the exported project.
import test from "node:test";
import assert from "node:assert/strict";
import { voiceContext, expiryMs, timing } from "./turn-state.js";
import { chunks, delivery } from "./delivery.js";
import { intent } from "./commands.js";
const { sessao, passo } = await import("./test-rig.mjs");

const parts = [
  ["Aquecimento", "O ar mais quente se expande e fica menos denso."],
  ["Subida", "O ar menos denso tende a subir, certo?"],
  ["Condensação", "No alto, o vapor pode condensar e formar pequenas gotas."],
];
const speech = parts.map(([, text]) => text);
const cloud = () => {
  const [head, ...sequence] = parts.map(([ink, text], i) =>
    passo(ink, text, { stage: i ? "guide" : "start", block: "explain" }),
  );
  return { ...head, sequence };
};
const cues = (r) => r.falas().map((e) => e.content.replace(/<\/?say>/g, ""));
async function start(t, plan = cloud) {
  const r = await sessao(t, { plan });
  await ask(r, "Como nascem as nuvens?");
  return r;
}
async function ask(r, question) {
  await r.aluno(question);
  r.delegar();
  await r.clock.advance(600);
}
async function listen(r, i) {
  await r.professor(speech[i]);
  await r.clock.advance(1280);
}
test("assentimento durante a narração mantém o bloco e o professor entrega os três trechos uma única vez", async (t) => {
  const r = await start(t);
  // T11 with audio and transcript for each subsequent utterance.
  r.state.audio = true;
  await r.clock.advance(350);
  r.delta("output", "O ar mais quente");
  await r.aluno("Aham");
  await r.professor(" se expande e fica menos denso.");
  await r.clock.advance(1280);
  assert.deepEqual(cues(r), speech.slice(0, 2));
  await listen(r, 1);
  assert.deepEqual(cues(r), speech);
  await listen(r, 2);
  assert.equal(r.board.phase, "listening");
  assert.equal(r.state.plans.length, 1);
  assert.deepEqual(
    r.board.rows.map((row) => row.ink),
    parts.map(([ink]) => ink),
  );
  assert.ok(
    r.board.timeline.every((x) => !x.unexpected),
    JSON.stringify(r.board.timeline),
  );
});
test("sem som do segundo passo, o texto aparece, a voz é chamada de novo e a aula segue sozinha", async (t) => {
  const r = await start(t);
  await listen(r, 0);
  await r.clock.advance(3600);
  assert.equal(r.board.caption, speech[1]);
  assert.deepEqual(cues(r), speech.slice(0, 2));
  await r.clock.advance(12000);
  assert.deepEqual(cues(r), speech);
  await listen(r, 2);
  assert.equal(r.board.phase, "listening");
  assert.equal(r.state.plans.length, 1);
  assert.equal(r.board.rows.length, 3);
  assert.ok(r.board.timeline.every((x) => !x.unexpected));
});
test("uma dúvida antes do fim de silêncio retoma a etapa seguinte, preservando o trecho já ouvido", async (t) => {
  const extra = "Isso significa ter menos massa em um mesmo volume.";
  const r = await start(t, (p) =>
    /menos denso/i.test(p.question)
      ? passo("Massa por volume", extra, {
          mode: "aside",
          task: "difficulty",
          stage: "revisit",
        })
      : cloud(),
  );
  await r.professor(speech[0]);
  await ask(r, "O que é menos denso?");
  await r.professor(extra);
  await r.clock.advance(1300);
  await ask(r, "Continue");
  // The second step was requested on the last word of the first, and comes
  // back after the question because nobody heard it.
  assert.deepEqual(cues(r), [speech[0], speech[1], extra, speech[1]]);
  await listen(r, 1);
  await listen(r, 2);
  assert.equal(r.state.plans.length, 2);
  assert.deepEqual(cues(r), [speech[0], speech[1], extra, speech[1], speech[2]]);
});
test("se a última pergunta planejada ficou pendente, uma confirmação genérica não a substitui", async (t) => {
  const check = "Em qual parte da atmosfera podem surgir gotas?";
  const expected = "RESPOSTA_SOMENTE_PARA_AVALIAR";
  const r = await start(t, () => passo(...parts[2], { check, expected }));
  await r.professor(speech[2] + " Faz sentido?");
  await r.clock.advance(1300);
  assert.notEqual(r.board.phase, "waiting");
  assert.ok(r.instrucoes().at(-1).content.includes(check));
  await r.professor(check);
  await r.clock.advance(1300);
  assert.equal(r.board.phase, "waiting");
  assert.ok(!voiceContext(r.board).includes(expected));
  assert.ok(r.state.sent.every((e) => !e.content?.includes(expected)));
  await ask(r, "Na troposfera");
  assert.equal(r.state.plans[1].context.step.expected, expected);
});
test("a expiração e uma falha do plano guardam a pergunta para o próximo pedido", async (t) => {
  let n = 0;
  const r = await start(t, () =>
    ++n === 1 ? new Promise(() => {}) : n === 2 ? { status: 503 } : cloud(),
  );
  // The first failure is repeated without the learner. After the second one
  // the question is still there for the next request.
  await r.clock.advance(timing.plan + 500);
  assert.deepEqual(
    r.state.plans.map((p) => p.question),
    ["Como nascem as nuvens?", "Como nascem as nuvens?"],
  );
  await ask(r, "Pode repetir a tentativa?");
  assert.deepEqual(r.state.plans[2].context.history, [
    "Como nascem as nuvens?",
  ]);
  assert.deepEqual(cues(r), [speech[0]]);
});
for (const code of ["plan_limit", "attempt_limit", "temporario"])
  test("HTTP 429 em plano com código " + code, async (t) => {
    const r = await sessao(t);
    const saved = globalThis.fetch;
    globalThis.fetch = (url, init) =>
      url === "/api/plan"
        ? Promise.resolve({
            status: 429,
            ok: false,
            json: async () => ({ code }),
          })
        : saved(url, init);
    await ask(r, "Qual é a causa do trovão?");
    assert.equal(r.board.history.at(-1), "Qual é a causa do trovão?");
    if (code === "temporario") {
      assert.equal(r.state.failures.length, 0);
      assert.equal(r.board.phase, "listening");
      assert.match(r.state.notices.at(-1).message, /Aguarde/);
    } else {
      assert.equal(r.state.failures.length, 1);
      assert.match(r.state.failures[0].message, /limite de pedidos/);
      assert.equal(r.board.phase, "ended");
      assert.equal(
        r.state.sent.filter((e) => e.type === "session.close").length,
        1,
      );
    }
  });
test("a aba oculta não bloqueia a explicação e não dispara pedido de desculpas", async (t) => {
  const r = await sessao(t, { plan: cloud });
  r.state.visibility = "hidden";
  await ask(r, "Como nascem as nuvens?");
  assert.deepEqual(cues(r), [speech[0]]);
  assert.equal(r.state.notices.length, 0);
});
test("a sessão aceita épocas em segundos ou milissegundos e nunca inverte o prazo", () => {
  const now = 1750000000000;
  assert.equal(expiryMs((now + 78000) / 1000, now), 78000);
  assert.equal(expiryMs(now + 41000, now), 41000);
  assert.equal(expiryMs(now - 5, now), 1);
  assert.equal(expiryMs(null), timing.fallbackExpiry);
});
test("o texto falado com a pergunta não é partido em 450 bytes nem vira contexto silencioso", async (t) => {
  const text = "A erosão remove o solo e muda a paisagem. ".repeat(7).trim();
  const check =
    "Como a água da chuva pode modificar a margem de um rio quando a vegetação que o protege desaparece e o solo fica exposto à força da água?";
  const say = "<say>" + text + " " + check + "</say>";
  assert.ok(Buffer.byteLength(say) > 450);
  assert.deepEqual(chunks(say), [say]);
  const r = await start(t, () => passo("Erosão", text, { check }));
  assert.deepEqual(
    r.falas().map((e) => e.content),
    [say],
  );
});
test("pedidos de explicação e negações não são comandos locais de edição", () => {
  const ctx = { visible: [[1, "text", "Exemplo"]], versions: ["Água"] };
  for (const q of [
    "Apague a linha 0",
    "Apague a luz",
    "O que quer dizer apague em inglês?",
    "Não destaque a segunda linha.",
    "Como funciona o zoom óptico?",
    "Apague tudo e explique de novo o problema",
    "Pode me mostrar um exemplo de tamanho normal?",
  ])
    assert.equal(intent(q, ctx), null, q);
  assert.deepEqual(intent("Pode ampliar a primeira linha, por favor?", ctx), {
    mode: "zoom",
    target: 1,
  });
});
test("um ruído sem palavras não segura a aula", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const board = {};
  let advanced = false;
  const s = delivery(
    board,
    () => {},
    () => {},
    () => {},
  );
  s.cue(speech[0], { speech: speech[0] }, false, () => {
    advanced = true;
  });
  for (let i = 0; i < 40; i++) {
    s.audio();
    t.mock.timers.tick(500);
  }
  assert.equal(board.caption, speech[0]);
  assert.equal(advanced, true);
  s.close();
});

test("um número trocado na narração não conta como conteúdo entregue", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let advanced = false;
  const sent = [];
  const s = delivery(
    {},
    (msg) => sent.push(msg),
    () => {},
    () => {},
  );
  const speech = "Na tabela, a pesquisa conta 73 participantes.";
  s.cue(speech, { speech }, false, () => {
    advanced = true;
  });
  s.output("Na tabela, a pesquisa conta 37 participantes.");
  s.audio();
  t.mock.timers.tick(2200);
  assert.equal(advanced, false);
  assert.match(sent[1], /73 participantes/);
  s.close();
});
test("uma leitura local que nunca responde libera o controle ao atingir o prazo", async (t) => {
  const book = {
    pages: [{}],
    start() {},
    stop() {},
    redraw() {},
    consult: async () => new Promise(() => {}),
  };
  const r = await sessao(t, { book });
  await ask(r, "Observe esta foto");
  await r.clock.advance(timing.selection + 1050);
  assert.notEqual(r.board.phase, "planning");
  assert.equal(r.state.plans.length, 0);
  assert.equal(r.falas().length, 1);
  assert.equal(r.state.failures.length, 0);
});
test("a voz de abertura não fecha a frase do aluno prematuramente", async (t) => {
  const r = await sessao(t, { plan: cloud });
  r.delta("input", "Fale da transformação da matéria");
  await r.clock.advance(150);
  r.delta("output", "Imagine ");
  await r.clock.advance(450);
  r.delta("input", " em um recipiente fechado.");
  r.delegar();
  await r.clock.advance(1200);
  assert.deepEqual(
    r.state.plans.map((x) => x.question),
    ["Fale da transformação da matéria em um recipiente fechado."],
  );
});

test("religar a voz conserva as últimas falas, o objetivo e a resposta curta ao convite de retomada", async (t) => {
  const r = await start(t);
  for (let i = 0; i < 3; i++) await listen(r, i);
  r.emit({ type: "session.closed" });
  r.clock.restore();
  const second = await sessao(t, {
    board: r.board,
    plan: () =>
      passo("Núcleos", "Partículas de poeira ajudam as gotas a se formar."),
  });
  await ask(second, "Sim");
  assert.equal(second.state.plans.length, 1);
  const context = second.state.plans[0].context;
  assert.equal(context.history.at(-1), "Como nascem as nuvens?");
  assert.ok(speech.every((s) => context.teacher.includes(s)));
  assert.equal(second.falas().length, 1);
});

test("números lidos por extenso correspondem às operações escritas, inclusive em transcrição fracionada", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const script =
    "Observe a passagem. 24 vezes 10 + 24 vezes 7 é igual a 240 + 168";
  const paraphrase = [
    " Agora, vinte",
    " e quatro vezes dez, mais vinte e quatro vezes sete, é igual a du",
    "zent",
    "os e quar",
    "enta mais cento e sessenta e oito.",
  ];
  const board = {},
    sent = [];
  let advanced = 0;
  const s = delivery(
    board,
    (x) => sent.push(x),
    () => {},
    () => {},
  );
  s.cue(script, { speech: script }, false, () => advanced++);
  for (const part of paraphrase) {
    s.output(part);
    s.audio();
    t.mock.timers.tick(520);
  }
  t.mock.timers.tick(1300);
  assert.equal(advanced, 1);
  assert.equal(sent.length, 1);
  s.close();
});
test("o professor lê por extenso uma nova operação, mas não pode omitir ou trocar o resultado", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const speech = "Trinta e seis vezes quatro dá 144.";
  for (const [said, expected] of [
    ["Então, trinta e seis vezes quatro dá cento e quarenta e quatro.", true],
    ["Então, trinta e seis vezes quatro dá cento e quarenta e três.", false],
    ["Então, trinta e seis vezes quatro dá", false],
    ["Falta conferir as duas parcelas e terminar.", false],
  ]) {
    let advanced = false;
    const s = delivery(
      {},
      () => {},
      () => {},
      () => {},
    );
    s.cue(speech, { speech }, false, () => (advanced = true));
    s.output(said);
    s.audio();
    t.mock.timers.tick(2150);
    assert.equal(advanced, expected, said);
    s.close();
  }
});
test("duas pausas naturais e pontuação tardia custam um plano, com a pergunta inteira", async (t) => {
  const r = await sessao(t, { plan: cloud });
  for (const [gap, word] of [
    [200, " Quanto"],
    [142, " é"],
    [1073, " vinte e"],
    [173, " quatro"],
    [136, " vezes"],
    [475, " dez"],
    [144, "ess"],
    [466, "ete"],
    [141, "?"],
    [1308, " Resolva"],
    [335, " passo"],
    [142, " a"],
    [475, " passo"],
    [117, " e"],
    [596, " confira"],
    [462, "."],
  ]) {
    await r.clock.advance(gap);
    r.delta("input", word);
  }
  r.delegar();
  await r.clock.advance(500);
  assert.deepEqual(
    r.state.plans.map((x) => x.question),
    [
      "Quanto é vinte e quatro vezes dezessete? Resolva passo a passo e confira.",
    ],
  );
});
test("delegação adiantada em uma frase introdutória não fragmenta o pedido seguinte", async (t) => {
  const r = await sessao(t, { plan: cloud });
  await r.aluno("Agora mostre uma outra conta.");
  r.delegar();
  await r.clock.advance(850);
  r.delta("output", "Certo, outra conta");
  await r.clock.advance(457);
  r.delta("input", " Quanto");
  await r.clock.advance(184);
  r.delta("output", ".");
  r.delta("input", " é");
  await r.aluno("três quartos de oitenta reais?", { passo: 320 });
  r.delegar();
  await r.clock.advance(550);
  assert.deepEqual(
    r.state.plans.map((x) => x.question),
    ["Agora mostre uma outra conta. Quanto é três quartos de oitenta reais?"],
  );
});

test("pausa explícita descarta som e texto residual do professor até a próxima fala do aluno", async (t) => {
  const r = await start(t);
  await r.professor("O ar mais quente");
  await ask(r, "Pare");
  assert.equal(r.board.phase, "paused");
  await r.professor("Trecho residual indevido");
  await r.clock.advance(2200);
  assert.equal(r.falas().length, 1);
  assert.equal(r.board.phase, "paused");
  await ask(r, "Continue");
  assert.equal(r.falas().length, 2);
  assert.equal(r.state.plans.length, 1);
  assert.ok(!r.board.teacher.includes("residual"));
  await listen(r, 0);
  assert.equal(cues(r).at(-1), speech[1]);
});

// Live may emit whitespace alone, delegate, speak an opening, then supply
// the punctuation of the previous sentence with the next input fragment.
async function replayBoundary(t, sequence, expected) {
  const r = await sessao(t, { plan: async () => new Promise(() => {}) });
  for (const [gap, delta, kind = "input"] of sequence) {
    await r.clock.advance(gap);
    if (kind === "delegate") r.delegar();
    else r.delta(kind, delta);
  }
  await r.clock.advance(650);
  assert.deepEqual(
    r.state.plans.map((x) => x.question),
    [expected],
  );
  assert.equal(r.state.aborted, 0);
}
test("pontuação tardia com abertura e duas delegações preserva toda a solicitação, sem cobrança duplicada", async (t) => {
  await replayBoundary(
    t,
    [
      [200, " Quanto"],
      [160, " é"],
      [371, " vinte"],
      [424, " e quatro"],
      [575, " vezes"],
      [492, " dez"],
      [197, "ess"],
      [196, "ete"],
      [160, " "],
      [154, "", "delegate"],
      [825, " Deixa", "output"],
      [182, " eu calcular", "output"],
      [172, ".", "output"],
      [126, "? Resol"],
      [195, "va"],
      [188, " passo"],
      [127, " a"],
      [459, " passo"],
      [155, " e"],
      [648, " confira"],
      [123, " "],
      [426, "", "delegate"],
    ],
    "Quanto é vinte e quatro vezes dezessete? Resolva passo a passo e confira",
  );
});
test("pontuação recebida com o começo da pergunta também preserva a introdução", async (t) => {
  await replayBoundary(
    t,
    [
      [200, " Agora"],
      [454, " mostre"],
      [150, " uma"],
      [390, " outra"],
      [738, " conta"],
      [102, " "],
      [1, "", "delegate"],
      [1045, ". Quanto"],
      [194, " é"],
      [145, " três"],
      [654, " quartos"],
      [157, " de"],
      [589, " oitenta"],
      [643, " reais"],
      [161, " "],
      [393, "", "delegate"],
    ],
    "Agora mostre uma outra conta. Quanto é três quartos de oitenta reais",
  );
});
test("se o plano já começou, uma pontuação retroativa cancela o rascunho sem perder o enunciado", async (t) => {
  const r = await sessao(t, { plan: async () => new Promise(() => {}) });
  await r.aluno("Como funciona uma bússola");
  r.delegar();
  await r.clock.advance(840);
  r.delta("output", "Vamos ver o princípio.");
  await r.clock.advance(720);
  r.delta("input", "? Mostre");
  await r.aluno("um exemplo com o polo sul.");
  r.delegar();
  await r.clock.advance(650);
  assert.equal(r.state.aborted, 1);
  assert.equal(
    r.state.plans.at(-1).question,
    "Como funciona uma bússola? Mostre um exemplo com o polo sul.",
  );
});
test("uma pergunta nova durante uma abertura substitui a anterior e não recebe o enunciado antigo", async (t) => {
  const r = await sessao(t, { plan: async () => new Promise(() => {}) });
  await r.aluno("Como funciona uma bússola?");
  r.delegar();
  await r.clock.advance(850);
  r.delta("output", "Vamos ver o princípio.");
  await r.clock.advance(705);
  r.delta("input", "Quais são os planetas rochosos?");
  r.delegar();
  await r.clock.advance(650);
  assert.equal(r.state.aborted, 1);
  assert.equal(
    r.state.plans.at(-1).question,
    "Quais são os planetas rochosos?",
  );
});
// A aula demora a ficar pronta e o aluno fala enquanto espera.
const slow = (r) => {
  const waiting = [];
  r.state.plan = () => new Promise((resolve) => waiting.push(() => resolve(cloud())));
  return waiting;
};
test("oi, cadê e pode continuar durante a espera não jogam fora a aula que está vindo", async (t) => {
  for (const said of ["Oi?", "Pode continuar.", "Professor, cadê a aula?", "E aí, travou?"]) {
    const r = await sessao(t, { plan: cloud }), ready = slow(r);
    await ask(r, "Como nascem as nuvens e por que chove?");
    await r.clock.advance(5000);
    assert.equal(r.board.phase, "planning", said);
    await r.aluno(said);
    await r.clock.advance(2500);
    assert.equal(r.state.plans.length, 1, said + " não vira outro pedido");
    assert.ok(!r.state.plans[0].aborted, said + " não cancela o preparo");
    ready[0]();
    await r.clock.advance(1500);
    assert.deepEqual(cues(r), speech.slice(0, 1), said);
  }
});
test("um pedido de verdade durante a espera toma o lugar, inteiro, e leva junto o que estava vindo", async (t) => {
  const r = await sessao(t, { plan: cloud });
  slow(r);
  await ask(r, "Como nascem as nuvens e por que chove?");
  await r.clock.advance(5000);
  await r.aluno("Pode explicar antes o que é vapor?");
  r.delegar();
  await r.clock.advance(2500);
  assert.equal(r.state.plans.length, 2);
  assert.equal(r.state.plans[1].question, "Pode explicar antes o que é vapor?");
  assert.match(JSON.stringify(r.state.plans[1]), /aguardando.*Como nascem as nuvens/);
});
test("o que foi dito na espera não gruda no ok, no espera nem no pedido que vem depois", async (t) => {
  for (const [after, phase] of [["Ok.", "speaking"], ["Espera.", "paused"]]) {
    const r = await sessao(t, { plan: cloud }), ready = slow(r);
    await ask(r, "Como nascem as nuvens e por que chove?");
    await r.clock.advance(5000);
    await r.aluno("Cadê a aula?");
    ready[0]();
    await r.clock.advance(700);
    r.state.audio = true;
    r.delta("output", "O ar mais quente");
    await r.clock.advance(200);
    await r.aluno(after);
    await r.clock.advance(900);
    assert.equal(r.state.plans.length, 1, after);
    assert.equal(r.board.phase, phase, after);
  }
});
test("espera aí durante o preparo adia o pedido, e pode continuar o traz de volta", async (t) => {
  for (const said of ["Pode continuar.", "Pronto, pode ir."]) {
    const r = await sessao(t, { plan: cloud });
    slow(r);
    await ask(r, "Como nascem as nuvens e por que chove?");
    await r.clock.advance(5000);
    await r.aluno("Espera aí.");
    await r.clock.advance(4000);
    assert.equal(r.board.phase, "paused", said);
    await r.aluno(said);
    r.delegar();
    await r.clock.advance(2500);
    assert.equal(r.state.plans.at(-1).question, "Como nascem as nuvens e por que chove?", said);
  }
});
// A aula chega em trechos enquanto é escrita. Cada um: [notas, quando].
const notes = ["O sol aquece a água do mar.", "A água vira vapor e sobe.", "Lá em cima o ar é mais frio.", "O vapor vira gotas pequenas.", "As gotas se juntam numa nuvem.", "A nuvem fica pesada.", "A chuva cai e volta para o mar."];
const written = (trechos, stops = [2, 4]) => {
  const [head, ...sequence] = notes.map((text, i) => passo("Nota " + (i + 1), text, { stage: i ? "guide" : "start", block: "explain", ...(stops.includes(i) ? { pause: "Entendido até aqui?" } : {}), ...(i === notes.length - 1 ? { pause: "Quer um exercício ou ficou dúvida?", close: true } : {}) }));
  return { ...head, sequence, emTrechos: trechos };
};
const said = (r) => cues(r).filter((x) => notes.some((n) => x.replace("Voltando para a aula. ", "").startsWith(n)));
async function follow(r, i) {
  await r.professor(notes[i]);
  await r.clock.advance(1280);
}
async function nod(r, i) {
  await r.professor(" Entendido até aqui?");
  await r.clock.advance(1300);
  await r.aluno("Entendi.");
  await r.clock.advance(1500);
}
test("trechos que chegam durante a fala: a aula segue inteira, com as paradas, num pedido só", async (t) => {
  const r = await sessao(t, { plan: () => written([[1, 0], [2, 1500], [2, 9000], [2, 15000]]) });
  await ask(r, "Como a chuva se forma, do zero?");
  for (let i = 0; i < notes.length; i++) {
    assert.equal(said(r).length, i + 1, "nota " + (i + 1) + " " + r.board.phase);
    await follow(r, i);
    if ([2, 4].includes(i)) await nod(r, i);
  }
  assert.equal(r.state.plans.length, 1);
  assert.deepEqual(r.board.rows.map((x) => x.ink), notes.map((_, i) => "Nota " + (i + 1)));
  assert.ok(r.board.timeline.every((x) => !x.unexpected), JSON.stringify(r.board.timeline.filter((x) => x.unexpected)));
});
test("trecho atrasado: a página espera por ele e continua de onde parou, sem outro pedido", async (t) => {
  const r = await sessao(t, { plan: () => written([[1, 0], [2, 20000], [4, 38000]]) });
  await ask(r, "Como a chuva se forma, do zero?");
  await follow(r, 0);
  await r.clock.advance(9000);
  assert.equal(said(r).length, 1);
  assert.equal(r.state.plans.length, 1);
  await r.clock.advance(9000);
  assert.equal(said(r).length, 2, "chegou e foi dito: " + r.board.phase);
  await follow(r, 1);
  await follow(r, 2);
  await nod(r, 2);
  await r.clock.advance(12000);
  assert.equal(said(r).length, 4, r.board.phase);
  assert.ok(!r.state.plans[0].cortado, "a espera conta do último trecho que veio");
});
test("dúvida no meio enquanto a aula ainda é escrita: responde e volta ao ponto certo", async (t) => {
  let n = 0;
  const r = await sessao(t, { plan: () => (++n === 1 ? written([[1, 0], [2, 1500], [4, 14000]]) : passo("Vapor", "Vapor é água em forma de gás.", { mode: "aside", stage: "revisit", task: "difficulty", block: "explain", pause: "Assim ficou mais claro?" })) });
  await ask(r, "Como a chuva se forma, do zero?");
  await follow(r, 0);
  r.state.audio = true;
  await r.professor("A água vira");
  await ask(r, "O que é vapor?");
  await r.clock.advance(800);
  assert.equal(cues(r).at(-1).startsWith("Vapor é água"), true, cues(r).at(-1));
  await r.professor("Vapor é água em forma de gás. Assim ficou mais claro?");
  await r.clock.advance(1500);
  await r.aluno("Entendi.");
  await r.clock.advance(9000);
  assert.ok(said(r).length >= 3, "voltou para a aula: " + JSON.stringify(cues(r)));
  assert.ok(!r.state.plans[0].cortado, "a escrita não foi cancelada pela dúvida");
});
test("se o resto nunca chega, a aula termina com um convite e não em silêncio", async (t) => {
  const r = await sessao(t, { plan: () => written([[1, 0], [2, 1000], [4]], []) });
  await ask(r, "Como a chuva se forma, do zero?");
  for (const i of [0, 1, 2]) await follow(r, i);
  await r.clock.advance(40000);
  assert.ok(cues(r).length > 3 || r.state.plans.length > 1, r.board.phase + " " + JSON.stringify(cues(r)));
});
test("primeira linha que já está na lousa não joga fora o resto da aula", async (t) => {
  let n = 0;
  const lesson = () => {
    n++;
    const [head, ...sequence] = [["Dados do problema", "Estes são os dados."], ["Passo " + n, "Este é o passo número " + n + "."]].map(([ink, text], i) => passo(ink, text, { stage: i ? "guide" : "start", block: "solve", requiresChange: true }));
    return { ...head, sequence };
  };
  const r = await sessao(t, { plan: lesson });
  await ask(r, "Resolve este exercício para mim?");
  await r.professor("Estes são os dados.");
  await r.clock.advance(1300);
  await r.professor("Este é o passo número 1.");
  await r.clock.advance(1500);
  await ask(r, "Pode explicar de outro jeito?");
  await r.clock.advance(800);
  assert.equal(cues(r).at(-1), "Este é o passo número 2.");
  assert.equal(r.board.rows.filter((x) => x.ink === "Dados do problema").length, 1);
});
test("palpite do aluno: certo, errado ou sem ideia, a aula segue dizendo qual foi, sem chamar o servidor", async (t) => {
  for (const [said, lead] of [["É quinze metros por segundo", "Isso mesmo!"], ["Acho que vinte", "Não é bem isso. Olhe só."], ["Não sei", "Tudo bem, vamos descobrir."]]) {
    let plans = 0;
    const [head, ...sequence] = [passo("Depois de 1 s: 20 m/s", "Em um segundo ele fica com vinte.", { stage: "start", block: "solve", pause: "Quanto ele terá depois de dois segundos?", guess: "15 m/s" }), passo("Depois de 2 s: 15 m/s", "Saem mais cinco e ficam quinze.", { stage: "guide", block: "solve" })];
    const r = await sessao(t, { plan: () => (plans++, { ...head, sequence }) });
    await ask(r, "Resolve este exercício para mim?");
    await r.professor("Em um segundo ele fica com vinte. Quanto ele terá depois de dois segundos?");
    await r.clock.advance(1300);
    await ask(r, said);
    // "Vinte" sem a unidade espera um pouco: o resto pode estar chegando.
    await r.clock.advance(1900);
    assert.equal(plans, 1, said);
    assert.equal(cues(r).at(-1), lead + " Saem mais cinco e ficam quinze.");
  }
});
test("resposta com palavra que muda o sentido não é julgada aqui, e a frase não sobra para outra fala", async (t) => {
  const lesson = () => { const [head, ...sequence] = [passo("Depois de 1 s: 20 m/s", "Em um segundo ele fica com vinte.", { stage: "start", block: "solve", pause: "Sobe ou desce, e para quanto?", guess: "15 m/s" }), passo("Depois de 2 s: 15 m/s", "Saem mais cinco e ficam quinze.", { stage: "guide", block: "solve" })]; return { ...head, sequence }; };
  for (const said of ["Sobe para quinze", "Um segundo"]) {
    let plans = 0;
    const r = await sessao(t, { plan: () => (++plans === 1 ? lesson() : { mode: "resume", rows: [], follow: true, lead: "Guarde esse palpite. Veja só." }) });
    await ask(r, "Resolve este exercício para mim?");
    await r.professor("Em um segundo ele fica com vinte. Sobe ou desce, e para quanto?");
    await r.clock.advance(1300);
    await ask(r, said);
    await r.clock.advance(900);
    assert.equal(plans, 2, said);
    assert.equal(cues(r).at(-1), "Guarde esse palpite. Veja só. Saem mais cinco e ficam quinze.");
  }
});
test("resposta que chega em dois pedaços é uma só: não vira pergunta nova nem derruba a aula", async (t) => {
  const lesson = (guess, fala) => { const [head, ...sequence] = [passo("Aos 1 s: 1 cm", "Em um segundo, um centímetro.", { stage: "start", block: "solve", pause: "Qual é a altura aos dois segundos?", guess, near: [2, 4] }), passo("Aos 2 s: 4 cm", fala, { stage: "guide", block: "solve" }), passo("A subida média é 3 cm/s", "Sobe três centímetros em um segundo.", { stage: "guide", block: "solve" })]; return { ...head, sequence }; };
  for (const [first, gap, rest, guess, lead] of [["Quatro", 1200, " centímetros", "4 cm", "Isso mesmo!"], ["Quatro", 2300, " centímetros", "4 cm", "Isso mesmo!"], ["Quatro", 1200, " vírgula um", "4,1 cm", "Isso mesmo!"]]) {
    let plans = 0;
    const r = await sessao(t, { plan: () => (plans++, lesson(guess, "Aos dois segundos chega lá.")) });
    await ask(r, "Resolve este exercício para mim?");
    await r.professor("Em um segundo, um centímetro. Qual é a altura aos dois segundos?");
    await r.clock.advance(1300);
    await r.aluno(first);
    r.delegar();
    await r.clock.advance(gap);
    await r.aluno(rest);
    await r.clock.advance(2600);
    assert.equal(plans, 1, first + rest + " em " + gap + ": nenhum pedido novo");
    assert.equal(cues(r).at(-1), lead + " Aos dois segundos chega lá.", first + rest + " em " + gap);
  }
});
test("logo depois do palpite, a pergunta do aluno chega inteira ao servidor", async (t) => {
  const lesson = (guess) => { const [head, ...sequence] = [passo("Aos 1 s: 1 cm", "Em um segundo, um centímetro.", { stage: "start", block: "solve", pause: "Qual é a altura aos dois segundos?", guess, near: [2, 4] }), passo("Aos 2 s: 4 cm", "Aos dois segundos chega lá.", { stage: "guide", block: "solve" }), passo("A subida média é 3 cm/s", "Sobe três centímetros em um segundo.", { stage: "guide", block: "solve" })]; return { ...head, sequence }; };
  for (const [said, more] of [["Quatro centímetros", "O que é raio?"], ["Quatro centímetros", "Que altura é essa?"], ["Quatro centímetros", "É em metros?"], ["Quatro centímetros", "E o tempo de subida, como fica?"]]) {
    const asked = [];
    const r = await sessao(t, { plan: (p) => (asked.push(p.question), asked.length === 1 ? lesson("4 cm") : { mode: "talk", rows: [], singleStep: true, stage: "revisit", task: "lesson", say: "Boa pergunta." }) });
    await ask(r, "Resolve este exercício para mim?");
    await r.professor("Em um segundo, um centímetro. Qual é a altura aos dois segundos?");
    await r.clock.advance(1300);
    await ask(r, said);
    await r.clock.advance(1700);
    await ask(r, more);
    await r.clock.advance(2500);
    const last = asked.at(-1).toLowerCase().replace(/[^\p{L}\s]/gu, "").trim();
    assert.equal(last, more.toLowerCase().replace(/[^\p{L}\s]/gu, "").trim(), asked.join(" | "));
  }
});
