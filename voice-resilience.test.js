// A voz pode atrasar, improvisar, parar no meio, emudecer ou chiar. A aula
// tem de chegar ao fim sem que o aluno precise pedir "repita".
import test from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { typeset } from "./notation.js";
const { sessao, passo } = await import("./test-rig.mjs");

const speech = [
  "Queremos o volume de uma pirâmide de base quadrada.",
  "O volume é um terço da base vezes a altura.",
  "Trocamos as letras pelos números: a base vale 36 e a altura vale 10.",
  "Primeiro, 36 dividido por 3 é 12.",
  "Depois, 12 vezes 10 é 120.",
  "O volume é 120 centímetros cúbicos.",
];
const lesson = (texts = speech) => {
  const [head, ...sequence] = texts.map((text, i) =>
    passo("Nota " + (i + 1), text, { stage: i ? "guide" : "start", block: "explain" }),
  );
  return { ...head, sequence };
};
const cues = (r) => r.falas().map((e) => e.content.replace(/<\/?say>/g, ""));
const clean = (r) =>
  assert.ok(r.board.timeline.every((x) => !x.unexpected), JSON.stringify(r.board.timeline));
async function start(t, plan = () => lesson()) {
  const r = await sessao(t, { plan });
  await r.aluno("Me explica esse assunto do zero.");
  r.delegar();
  await r.clock.advance(2600);
  return r;
}
test("ruído depois da última palavra não segura a aula", async (t) => {
  // O log mostrou 28 segundos de som sem nenhuma palavra.
  const r = await start(t);
  await r.professor(speech[0]);
  r.state.audio = true;
  await r.clock.advance(4500);
  assert.equal(cues(r).length, 2);
  r.state.audio = false;
  clean(r);
});
test("voz que ignora o passo duas vezes: o texto certo fica escrito e a aula segue", async (t) => {
  const r = await start(t);
  for (let i = 0; i < 2; i++) {
    await r.professor("Olha só, esse assunto aparece bastante e a gente chega lá com calma.");
    await r.clock.advance(3200);
    assert.equal(r.board.caption, speech[0]);
  }
  await r.clock.advance(9000);
  assert.equal(cues(r).length, 2);
  assert.notEqual(r.board.caption, speech[0]);
  assert.ok(r.state.notices.every((n) => !/repita/i.test(n.message)));
  clean(r);
});
test("o aluno pode interromper enquanto lê, e a aula não avança por cima dele", async (t) => {
  const r = await start(t, (p) =>
    /base/.test(p.question) ? passo("Base", "A base é a face de baixo.", { task: "difficulty", stage: "revisit", mode: "aside" }) : lesson(),
  );
  await r.clock.advance(7000);
  assert.equal(r.board.caption, speech[0]);
  await r.aluno("O que é a base?");
  r.delegar();
  await r.clock.advance(1500);
  assert.equal(cues(r).at(-1), "A base é a face de baixo.");
  assert.equal(r.board.caption, "");
  clean(r);
});
test("resposta só falada aparece escrita em vez de deixar o quadro vazio", async (t) => {
  const answer = "Sim, a foto está nítida e mostra três exercícios.";
  const r = await start(t, () => ({ mode: "talk", rows: [], say: answer, task: "oral", singleStep: true, noBoard: true }));
  assert.equal(r.board.rows.length, 0);
  assert.equal(r.board.caption, answer);
});
test("com voz irregular, toda aula chega ao fim", async (t) => {
  let seed = 11;
  const rnd = () => (seed = (Math.imul(seed, 1103515245) + 12345) & 0x7fffffff) / 0x7fffffff;
  const filler = "Olha só que interessante, isso aparece muito e com calma a gente chega lá sem pressa";
  for (let k = 0; k < 40; k++) {
    const close = [];
    const r = await start({ after: (f) => close.push(f) });
    let seen = 0, queue = [], now = null, hum = 0;
    const since = r.ms();
    for (;;) {
      for (const m of r.state.sent.slice(seen)) {
        const said = m.content?.match(/<say>([\s\S]*)<\/say>/)?.[1] ?? m.content;
        if (m.type === "session.commentary.append" && said) queue.push(said);
        else if (m.type === "session.instructions.append" && speech.some((s) => said?.includes(s))) queue.push(said);
      }
      seen = r.state.sent.length;
      if (!now && queue.length) {
        const s = rnd();
        let words = queue.shift().match(/\s*\S+/g);
        if (s < 0.06) words = [];
        else if (s < 0.12) words = filler.match(/\s*\S+/g);
        else if (s < 0.17) words = words.slice(0, Math.ceil(words.length / 2));
        now = { words, at: r.ms() + 500 + rnd() * (rnd() < 0.04 ? 6000 : 1500), hum: rnd() < 0.15 ? rnd() * 26000 : 0 };
      }
      if (now && r.ms() >= now.at) {
        if (now.words.length) {
          r.state.audio = true;
          r.delta("output", now.words.shift());
          now.at = r.ms() + 220;
        } else {
          hum = r.ms() + now.hum;
          now = null;
        }
      }
      if (!now && r.ms() > hum + 150) r.state.audio = false;
      if (r.board.rows.length === speech.length && r.board.phase === "listening" && !now && !queue.length) break;
      assert.ok(r.ms() - since < 200000, `aula ${k} parou na nota ${r.board.rows.length}, fase ${r.board.phase}`);
      await r.clock.advance(100);
    }
    clean(r);
    for (const f of close) f();
  }
});
test("fórmulas digitadas à mão viram escrita matemática, sem mudar nenhum número", () => {
  for (const [typed, written] of [
    ["a = ∛((164,8)²) ≈ 30,04 UA", "a = \\sqrt[3]{(164{,}8)^{2}} ≈ 30{,}04\\ \\text{UA}"],
    ["√27.000 ≈ 164,3 anos", "\\sqrt{27.000} ≈ 164{,}3\\ \\text{anos}"],
    ["v = 450 m ÷ 90 s = 5 m/s", "v = 450\\ \\text{m} ÷ 90\\ \\text{s} = 5\\ \\text{m/s}"],
    ["√√16 = 2", "\\sqrt{\\sqrt{16}} = 2"],
    ["dV = A(x) dx", "dV = A(x)\\,dx"],
    ["x = 3 e y = 4", "x = 3\\ \\text{e}\\ y = 4"],
    // Letras que multiplicam continuam letras. LaTeX pronto não muda.
    ["E = mgh", "E = mgh"],
    ["Δ = b² - 4ac", "Δ = b^{2} - 4ac"],
    ["V = \\frac{1}{3} A_b h = 120\\,\\text{cm}^3", "V = \\frac{1}{3} A_b h = 120\\,\\text{cm}^3"],
    ["\\lim_{x \\to 2} f(x) = 4", "\\lim_{x \\to 2} f(x) = 4"],
  ]) {
    const tex = typeset(typed);
    assert.equal(tex, written);
    katex.renderToString(tex, { throwOnError: true, strict: false });
    const digits = (s) => s.replace(/²/g, "2").replace(/∛/g, "3").replace(/\D/g, "").split("").sort().join("");
    assert.equal(digits(tex), digits(typed), typed);
  }
});
test("depois de responder a uma dúvida, o professor volta sozinho ao ponto da aula", async (t) => {
  const answer = "A base é a face de baixo.";
  const r = await start(t, (p) =>
    /base/.test(p.question) ? passo("Base", answer, { task: "difficulty", stage: "revisit", mode: "aside" }) : lesson(),
  );
  await r.professor(speech[0]);
  await r.clock.advance(1300);
  await r.professor(speech[1].slice(0, 20));
  await r.aluno("O que é a base?");
  r.delegar();
  await r.clock.advance(1500);
  assert.equal(cues(r).at(-1), answer);
  await r.professor(answer);
  // Há tempo para outra dúvida antes de seguir.
  await r.clock.advance(3000);
  assert.equal(cues(r).at(-1), answer);
  await r.clock.advance(3500);
  assert.ok(speech.some((s) => cues(r).at(-1) === "Voltando para a aula. " + s), cues(r).at(-1));
  assert.equal(r.state.plans.length, 2);
  clean(r);
});
test("“ok” e “aham” não interrompem em nenhum momento da explicação", async (t) => {
  for (const wait of [0, 400, 3400]) {
    const r = await start(t);
    await r.clock.advance(wait);
    await r.aluno("Ok");
    await r.clock.advance(200);
    await r.professor(speech[0]);
    await r.clock.advance(1800);
    assert.equal(cues(r).length, 2, String(wait));
    assert.equal(r.state.plans.length, 1);
  }
});
