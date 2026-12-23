import test from "node:test";
import assert from "node:assert/strict";
import { delivery } from "./delivery.js";

const speech = "A soma de 29 com 13 resulta em 42.";
function voice(t, alreadyTalking = false) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const board = {},
    sent = [],
    events = [],
    notices = [];
  let now = 0,
    advanced = 0;
  const speaker = delivery(
    board,
    (text, type) => sent.push({ text, type }),
    (e) => events.push(e),
    (n) => notices.push(n),
    () => now,
  );
  speaker.cue(speech, { speech }, alreadyTalking, () => advanced++);
  t.after(() => speaker.close());
  return {
    board,
    sent,
    events,
    notices,
    speaker,
    get advanced() {
      return advanced;
    },
    tick(ms) {
      now += ms;
      t.mock.timers.tick(ms);
    },
    say(text) {
      speaker.output(text);
      speaker.audio();
    },
  };
}
test("fala residual não provoca repetição antes da confirmação de recebimento do pedido", (t) => {
  const r = voice(t, true);
  r.tick(325);
  r.say("Agora, observe.");
  r.tick(2192);
  assert.equal(r.sent.length, 1);
  r.speaker.acknowledge();
  r.tick(180);
  r.say(speech);
  r.tick(1300);
  assert.equal(r.advanced, 1);
  assert.deepEqual(r.notices.filter(Boolean), []);
});
test("uma pausa de 1718 ms durante a recuperação não encerra a explicação que vem logo depois", (t) => {
  const r = voice(t);
  r.say("Vamos verificar.");
  r.tick(2300);
  assert.equal(r.sent.length, 2);
  r.tick(490);
  r.say("Agora sim, veja esta conta.");
  r.tick(1718);
  assert.deepEqual(r.notices.filter(Boolean), []);
  r.say(speech);
  r.tick(1400);
  assert.equal(r.advanced, 1);
  assert.equal(r.sent.length, 2);
  assert.equal(r.board.phase, "listening");
});
test("transcrição incompleta seguida da continuação exata conserva o começo ouvido antes da recuperação", (t) => {
  const r = voice(t);
  r.say("A soma de vinte e nove com treze");
  r.tick(2300);
  assert.equal(r.sent.length, 2);
  r.say(" resulta em quarenta e dois.");
  r.tick(1400);
  assert.equal(r.advanced, 1);
  assert.deepEqual(r.notices.filter(Boolean), []);
});
test("não monta uma resposta juntando partes divergentes: o resultado trocado é corrigido por escrito", (t) => {
  const r = voice(t);
  r.say("A soma de vinte e nove com treze");
  r.tick(2300);
  r.say(" resulta em quarenta e três.");
  r.tick(4500);
  // The wrong result never counts as said. The right one stays in writing,
  // with time to be read, and only then the lesson goes on.
  assert.equal(r.advanced, 0);
  assert.match(r.board.caption, /resulta em 42/);
  r.tick(30000);
  assert.equal(r.advanced, 1);
  assert.equal(r.sent.length, 2);
});
test("uma interrupção dentro da margem de recuperação impede o restante da fala de avançar o quadro", (t) => {
  const r = voice(t);
  r.say("Estou olhando.");
  r.tick(2300);
  r.say("Vamos por partes.");
  r.tick(1300);
  r.speaker.cancel();
  r.say(speech);
  r.tick(30000);
  assert.equal(r.advanced, 0);
  assert.deepEqual(r.notices.filter(Boolean), []);
});
test("a margem extra não atrasa uma narração confirmada da próxima etapa", (t) => {
  const r = voice(t);
  r.say(speech);
  r.tick(480);
  assert.equal(r.advanced, 1);
  assert.equal(r.sent.length, 1);
});

test("uma delegação solicitada durante a interpretação dá tempo para o fim do trecho, sem duplicar a fala", (t) => {
  const r = voice(t);
  r.say("A soma de 29 com 13");
  r.tick(526);
  r.speaker.delegated();
  r.tick(1650);
  assert.equal(r.sent.length, 1);
  r.say(" resulta em 42.");
  r.tick(600);
  assert.equal(r.advanced, 1);
  assert.equal(r.sent.length, 1);
});
test("uma explicação lenta não perde a recuperação só por chegar perto do primeiro prazo", (t) => {
  const r = voice(t);
  r.say("A soma de 29 com 13");
  for (let i = 0; i < 19; i++) {
    r.tick(1000);
    r.speaker.audio();
  }
  r.tick(2100);
  assert.equal(r.sent.length, 2);
  r.tick(1800);
  r.say(" resulta em 42.");
  r.tick(1200);
  assert.equal(r.advanced, 1);
  assert.deepEqual(r.notices.filter(Boolean), []);
});

test("a lousa termina o bloco quando o Live intercala uma fala na pintura e uma delegação durante uma pausa", async (t) => {
  const { sessao, passo } = await import("./test-rig.mjs");
  const lines = [
    ["Amostras", "Na primeira coleta encontramos vinte e nove amostras."],
    ["Total", speech],
    ["Conclusão", "As duas coletas juntas passaram de quarenta amostras."],
  ];
  const [head, ...sequence] = lines.map(([ink, text], i) =>
    passo(ink, text, { stage: i ? "guide" : "start", block: "explain" }),
  );
  const r = await sessao(t, { plan: () => ({ ...head, sequence }) });
  await r.aluno("Some as duas coletas e compare com a meta.");
  r.delegar();
  await r.clock.advance(2100);
  assert.equal(r.falas().length, 1);
  await r.professor(lines[0][1]);
  // The next step is requested on the last word, without a hole of silence.
  await r.clock.advance(400);
  assert.equal(r.falas().length, 2);
  r.delta("output", "Pois bem.");
  await r.clock.advance(240);
  assert.equal(r.falas().length, 2);
  await r.professor("A soma de vinte e nove com treze");
  await r.clock.advance(526);
  r.delegar();
  await r.clock.advance(1192);
  assert.equal(r.falas().length, 2);
  await r.professor(" resulta em quarenta e dois.");
  await r.clock.advance(1100);
  assert.equal(r.falas().length, 3);
  await r.professor(lines[2][1]);
  await r.clock.advance(1500);
  assert.equal(r.board.phase, "listening");
  assert.deepEqual(
    r.board.rows.map((x) => x.ink),
    lines.map((x) => x[0]),
  );
  assert.deepEqual(r.state.notices, []);
  assert.equal(r.state.plans.length, 1);
});

test("se já há áudio de transição e não chega ACK, recupera uma vez dentro da janela de fala", (t) => {
  const r = voice(t, true);
  r.tick(320);
  r.say("Estou preparando aqui.");
  r.tick(80);
  r.speaker.audio();
  r.tick(2480);
  assert.equal(r.sent.length, 2);
  assert.match(r.sent[1].text, /A espera terminou/);
  assert.equal(r.advanced, 0);
  r.say(speech);
  r.tick(2000);
  assert.equal(r.advanced, 1);
  assert.equal(r.sent.length, 2);
});

test("o que a voz já começou a dizer conta, e ela não precisa repetir", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  let now = 0,
    advanced = 0;
  const sent = [];
  const tick = (ms) => {
    now += ms;
    t.mock.timers.tick(ms);
  };
  const s = delivery({}, (...e) => sent.push(e), () => {}, () => {}, () => now);
  const text = "O bloco tem massa de duzentos gramas e volume de oitenta centímetros cúbicos.";
  // No ensaio real a voz já dizia a frase quando o pedido chegou.
  for (const d of ["É um cálculo de densidade. ", "O bloco tem massa de du"]) s.output(d);
  s.cue(text, { speech: text }, true, () => advanced++);
  s.output("zentos gramas e volume de oitenta centímetros cúbicos.");
  s.acknowledge();
  s.audio();
  tick(400);
  s.output(" Agora");
  s.audio();
  tick(1300);
  assert.equal(advanced, 1);
  assert.equal(sent.length, 1);
  // Uma conversa qualquer antes do pedido não conta como explicação dada.
  s.output("Certo, vamos ver isso com calma, combinado.");
  s.cue(text, { speech: text }, true, () => advanced++);
  s.audio();
  tick(2700);
  assert.equal(advanced, 1);
  s.close();
});
