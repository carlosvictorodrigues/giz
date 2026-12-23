// "Entendido até aqui?" nos pontos que sustentam o resto. A resposta decide:
// seguir de onde parou, ou explicar a mesma ideia por outro caminho.
import test from "node:test";
import assert from "node:assert/strict";
import { clearer, closing, closingSolved, pace, pausePoints } from "./cadence.js";
import { freshAid } from "./aid.js";
import { compactPrompt, compactSchema, reframe } from "./compact.js";
import { teachTurn } from "./review.js";
const { sessao, passo } = await import("./test-rig.mjs");

const row = (role, ink, kind = "math") => ({ role, ink, kind });
const solving = [
  row("setup", "h = 20\\text{ m}"),
  row("method", "A pedra ganha velocidade enquanto cai", "text"),
  row("method", "h = \\frac{g t^2}{2}"),
  row("method", "20 = \\frac{10 t^2}{2}"),
  row("method", "t = \\sqrt{\\frac{40}{10}}"),
  row("method", "t = \\sqrt{4}"),
  row("result", "t = 2\\text{ s}"),
  row("verify", "\\frac{10 \\cdot 2^2}{2} = 20"),
];
const planOf = (rows, extra) => {
  const [head, ...sequence] = rows.map((r) => ({
    mode: "more", block: "solve", singleStep: true, check: "", rows: [r],
  }));
  return { ...head, sequence, ...extra };
};
test("para antes de usar a relação e antes de conferir, nunca a cada linha", () => {
  const points = [...pausePoints(solving).keys()];
  assert.ok(points.includes(2), "depois da relação");
  assert.ok(points.length <= 3 && points.length >= 2, String(points));
  for (let i = 1; i < points.length; i++) assert.ok(points[i] - points[i - 1] >= 2);
  // Qualquer matéria: conceito, exemplo e variação.
  const history = "concept concept example method variation".split(" ").map((r, i) => row(r, "Ideia " + i, "text"));
  assert.deepEqual([...pausePoints(history).keys()], [1, 3]);
  // Um trecho longo sem fronteira natural também tem uma parada.
  const long = Array.from({ length: 9 }, (_, i) => row("concept", "Ideia " + "abcdefghi"[i], "text"));
  assert.deepEqual([...pausePoints(long).keys()], [4]);
});
test("a aula termina com um convite, e o que já foi mostrado não ganha pausa", () => {
  const plan = pace(planOf(solving), { format: "solve", released: 2 });
  const steps = [plan, ...plan.sequence];
  assert.ok(!steps[0].pause && !steps[1].pause);
  assert.ok(steps.some((s) => s.pause && !s.close));
  assert.equal(steps.at(-1).pause, closingSolved);
  assert.equal(steps.at(-1).close, true);
  // Quem pediu para não ser perguntado, ou só quer uma resposta curta, não é parado.
  for (const options of [{ format: "solve", quiet: true }, { format: "brief" }, { format: "hint" }]) {
    const p = pace(planOf(solving), options);
    assert.ok([p, ...p.sequence].every((s) => !s.pause));
  }
  const again = pace(planOf(solving.slice(1, 4)), { format: "explain", review: true });
  assert.deepEqual([again, ...again.sequence].map((s) => s.pause), [undefined, undefined, clearer]);
});
test("explicar de novo exige um desenho de outra natureza", () => {
  const kinds = freshAid(["flow", "chain", "math"]).properties.kind.enum;
  for (const k of ["none", "chain", "group", "mind", "timeline"]) assert.ok(!kinds.includes(k), k);
  for (const k of ["bars", "poly", "circle", "cube"]) assert.ok(kinds.includes(k), k);
  const mode = { again: reframe({}), seen: ["graph"] };
  assert.ok(!compactSchema("explain", mode).properties.outline.properties.kind.enum.includes("poly"));
  assert.match(compactPrompt("explain", mode), /por outro caminho/);
  assert.doesNotMatch(compactPrompt("explain", {}), /por outro caminho/);
  // Uma dúvida tem de duas a quatro linhas, e nenhuma ordem de fazer uma aula inteira.
  const { rows } = compactSchema("explain", mode).properties;
  assert.deepEqual([rows.minItems, rows.maxItems], [2, 4]);
  assert.doesNotMatch(compactPrompt("explain", mode), /3 a 12 linhas|check contém/);
  assert.match(compactPrompt("explain", {}), /3 a 12 linhas/);
  assert.match(reframe({ duvida: true, porVir: { linhas: [{ n: 1 }] } }), /por outro caminho[^]*a aula pula o que você contar/);
  assert.doesNotMatch(reframe({ porVir: { linhas: [{ n: 1 }] } }), /a aula pula o que você contar/);
});
const speech = [
  "Quando a pedra cai, ela ganha velocidade aos poucos.",
  "A altura é metade da gravidade vezes o tempo ao quadrado.",
  "Trocamos as letras pelos números: a altura vale 20 metros.",
  "O tempo de queda é de 2 segundos.",
];
const lesson = () => {
  const [head, ...sequence] = speech.map((text, i) =>
    passo("Nota " + (i + 1), text, {
      stage: i ? "guide" : "start",
      block: "solve",
      ...(i === 1 ? { pause: "Entendido até aqui?" } : {}),
      ...(i === 3 ? { pause: closing, close: true } : {}),
    }),
  );
  return { ...head, sequence };
};
const cues = (r) => r.falas().map((e) => e.content.replace(/<\/?say>/g, ""));
async function upToPause(t, answer) {
  const r = await sessao(t, { plan: (p, e) => (r_plans(p, e) ? lesson() : answer(p, e)) });
  function r_plans(p, e) { return !e.context.stop && !e.context.step; }
  await r.aluno("Quanto tempo a pedra leva para cair? Explica do zero.");
  r.delegar();
  await r.clock.advance(2600);
  await r.professor(speech[0]);
  await r.clock.advance(1300);
  assert.equal(cues(r)[1], speech[1] + " Entendido até aqui?");
  await r.professor(speech[1] + " Entendido até aqui?");
  await r.clock.advance(1300);
  assert.equal(r.board.phase, "waiting");
  assert.equal(cues(r).length, 2);
  return r;
}
const reply = async (r, text, ms = 2200) => {
  await r.aluno(text);
  r.delegar();
  await r.clock.advance(ms);
};
test("“entendi” segue de onde parou, sem novo pedido", async (t) => {
  const r = await upToPause(t, () => assert.fail("não deveria planejar"));
  await reply(r, "Entendi");
  assert.equal(cues(r).at(-1), speech[2]);
  assert.equal(r.state.plans.length, 1);
  assert.equal(r.board.rows.length, 3);
});
test("quem fica olhando a lousa em silêncio não trava a aula", async (t) => {
  const r = await upToPause(t, () => assert.fail("não deveria planejar"));
  await r.clock.advance(4000);
  assert.equal(cues(r).length, 2);
  await r.clock.advance(5000);
  assert.equal(cues(r).at(-1), speech[2]);
  assert.equal(r.state.plans.length, 1);
});
test("gíria e hesitação são entendidas pelo servidor; se for para seguir, segue", async (t) => {
  const r = await upToPause(t, () => ({ mode: "resume", rows: [], follow: true }));
  await reply(r, "Suave, tô ligado");
  assert.equal(r.state.plans.length, 2);
  const { stop } = r.state.plans[1].context;
  assert.equal(stop.pergunta, "Entendido até aqui?");
  // Tudo o que foi dito desde o último ponto: a dúvida pode ser sobre qualquer parte.
  assert.equal(stop.trecho, speech[0] + " " + speech[1]);
  assert.equal(cues(r).at(-1), speech[2]);
});
test("“não entendi” traz outra explicação, confere, e a aula volta ao ponto", async (t) => {
  const other = "Pense numa bicicleta descendo a ladeira: cada segundo rende mais metros.";
  const r = await upToPause(t, () =>
    passo("Ladeira", other, { stage: "guide", task: "difficulty", block: "explain", pause: clearer }),
  );
  await reply(r, "Não entendi essa parte");
  assert.equal(cues(r).at(-1), other + " " + clearer);
  await r.professor(other + " " + clearer);
  await r.clock.advance(1300);
  assert.equal(r.board.phase, "waiting");
  await reply(r, "Sim");
  assert.equal(cues(r).at(-1), "Voltando para a aula. " + speech[2]);
  assert.equal(r.state.plans.length, 2);
  // A continuação pertence à mesma aula, não à dúvida.
  assert.equal(r.board.rows.at(-1).lesson, r.board.rows[0].turn);
  assert.ok(r.board.timeline.every((x) => !x.unexpected), JSON.stringify(r.board.timeline));
});
test("a reexplicação chega em partes, como no servidor, e mesmo assim a aula volta ao ponto", async (t) => {
  const others = [
    "Pense numa bicicleta descendo a ladeira: cada segundo rende mais metros.",
    "A altura conta esses metros, e por isso o tempo aparece ao quadrado.",
  ];
  const how = { stage: "guide", task: "difficulty", block: "explain" };
  for (const [signal, answer] of [
    ["Sim", () => assert.fail("não deveria planejar")],
    ["Ah, agora sim", () => ({ mode: "resume", rows: [], follow: true })],
    ["", () => assert.fail("não deveria planejar")],
  ]) {
    let asked = 0;
    const r = await upToPause(t, () =>
      asked++
        ? answer()
        : {
            ...passo("Ladeira", others[0], how),
            sequence: [passo("Metros", others[1], { ...how, pause: clearer })],
            emPartes: true,
          },
    );
    await reply(r, "Não entendi essa parte");
    assert.equal(cues(r).at(-1), others[0]);
    await r.professor(others[0]);
    await r.clock.advance(1300);
    assert.equal(cues(r).at(-1), others[1] + " " + clearer);
    await r.professor(others[1] + " " + clearer);
    await r.clock.advance(1300);
    assert.equal(r.board.phase, "waiting");
    if (signal) await reply(r, signal);
    else await r.clock.advance(9000);
    assert.equal(cues(r).at(-1), "Voltando para a aula. " + speech[2], signal || "silêncio");
    assert.equal(r.board.rows.at(-1).lesson, r.board.rows[0].turn);
  }
});
test("no servidor, o sentido da resposta decide o caminho", async () => {
  const run = async (sign, stop = {}) => {
    const seen = [];
    const call = async (path, body) => {
      if (path === "decisions")
        return {
          answers: Object.entries({ direction: "lesson", stage: "revisit", format: "brief", tool: "text", effort: "low", sign }).map(([name, choice]) => ({ name, choice })),
        };
      seen.push(body);
      throw Object.assign(Error("api"), { status: 400 });
    };
    const result = await teachTurn(call, "ah tá, saquei", { stop: { pergunta: "Entendido até aqui?", trecho: speech[1], vistos: ["flow"], ...stop }, step: { speech: speech[1], check: "Entendido até aqui?" }, progress: { goal: "queda livre" } }, {}, new AbortController().signal);
    return { result, seen };
  };
  const go = await run("follow");
  assert.equal(go.result.plan.follow, true);
  assert.equal(go.seen.length, 0);
  const bye = await run("done", { fecho: true });
  assert.match(bye.result.plan.say, /^Combinado/);
  assert.equal(bye.seen.length, 0);
  const again = await run("unsure");
  assert.ok(again.seen.length >= 2);
  assert.ok(again.seen.slice(0, 2).every((b) => /por outro caminho/.test(b.instructions)));
  assert.ok(again.seen.slice(0, 2).every((b) => b.text.format.schema.properties.outline.properties.kind.enum.every((k) => !["none", "chain"].includes(k))));
  const practice = await run("practice", { fecho: true });
  assert.ok(practice.seen.some((b) => /exercício parecido/.test(JSON.stringify(b.input))));
});
// A resposta da dúvida contou a linha seguinte. A aula não conta de novo, não
// pula o que é conta nem o fecho, e o servidor soube o que ainda vinha.
for (const [name, contou, next] of [
  ["a linha já contada não se repete", { whole: [1], answered: [] }, 3],
  ["nada contado: segue da linha seguinte", { whole: [], answered: [] }, 2],
  ["o fecho nunca é pulado", { whole: [1, 2], answered: [] }, 3],
  ["número de linha que não existe não faz nada", { whole: [9, -1, "1"], answered: [7] }, 2],
])
  test("dúvida que adianta a aula: " + name, async (t) => {
    const how = { stage: "guide", task: "difficulty", block: "explain" };
    const r = await upToPause(t, () => ({
      ...passo("Ladeira", "Pense numa bicicleta descendo a ladeira.", how),
      sequence: [passo("Metros", "A altura conta esses metros.", { ...how, pause: clearer })],
      emPartes: true,
      contou,
    }));
    await reply(r, "Não entendi essa parte");
    const { porVir } = r.state.plans[1].context;
    assert.deepEqual(porVir.linhas.map((l) => [l.n, l.quadro]), [[1, "Nota 3"], [2, "Nota 4"]]);
    await r.professor("Pense numa bicicleta descendo a ladeira.");
    await r.clock.advance(1300);
    await r.professor("A altura conta esses metros. " + clearer);
    await r.clock.advance(1300);
    await reply(r, "Sim");
    assert.ok(cues(r).at(-1).startsWith("Voltando para a aula. " + speech[next]), cues(r).at(-1));
    assert.equal(r.state.plans.length, 2);
  });
// O que um adolescente diz no meio de uma aula. Em todas, a aula continua.
const talk = (say, extra = {}) => ({ mode: "talk", rows: [], singleStep: true, stage: "revisit", task: "lesson", say, ...extra });
const doubt = (extra = {}) => passo("Ladeira", "Pense numa bicicleta descendo a ladeira.", { stage: "guide", task: "difficulty", block: "explain", pause: clearer, ...extra });
const scenes = {
  "pede um instante e depois diz que entendeu": [["Deixa eu pensar", "Entendi"], []],
  "pede um instante e depois não entendeu": [["Espera", "Não entendi essa parte", ">", "Sim"], [doubt()]],
  "a voz responde sem usar a lousa": [["O que é gravidade mesmo?", ">"], [talk("A gravidade é o puxão da Terra.")]],
  "pede exercício, acerta": [["Me dá um para eu tentar", ">", "Um segundo", ">"], [
    { ...passo("Uma pedra cai de 5 m", "Uma pedra cai de cinco metros.", { mode: "aside", stage: "revisit", task: "lesson" }), check: "Quanto tempo ela leva?", expected: "1 s" },
    passo("Isso", "Isso mesmo, ela leva um segundo.", { stage: "advance", task: "lesson" })]],
  "pede para repetir a dúvida": [["Não entendi essa parte", "Pode repetir?", ">", "Sim"], [doubt()]],
};
for (const [name, [says, plans]] of Object.entries(scenes))
  test("a aula não se perde quando o aluno " + name, async (t) => {
    const queue = [...plans];
    const r = await upToPause(t, () => queue.shift() ?? assert.fail("pedido a mais"));
    for (const s of says) {
      if (s === ">") {
        await r.professor(cues(r).at(-1));
        await r.clock.advance(1300);
      } else await reply(r, s);
    }
    await r.clock.advance(4500);
    assert.equal(cues(r).filter((c) => c.endsWith(speech[2])).length, 1, cues(r).join(" / "));
    assert.ok(r.board.timeline.every((x) => !x.unexpected));
  });
test("agradecer ou pedir zoom no meio da fala não encerra a aula; dúvida depois do fim termina com convite", async (t) => {
  for (const [say, plan] of [["Valeu", null], ["Aumenta essa parte aí", { mode: "zoom", target: -1, rows: [] }]]) {
    const r = await sessao(t, { plan: (p, e) => (e.context.step ? plan : lesson()) });
    await reply(r, "Quanto tempo a pedra leva para cair?");
    await r.professor("Quando a pedra cai,");
    await reply(r, say);
    if (plan) await r.professor(cues(r).at(-1));
    await r.clock.advance(6000);
    assert.equal(cues(r).at(-1), speech[0], say);
  }
  const r = await sessao(t, { plan: (p, e) => (e.context.step ? doubt() : { ...lesson(), sequence: undefined, pause: closing, close: true }) });
  await reply(r, "Quanto tempo a pedra leva para cair?");
  await r.professor(speech[0] + " " + closing);
  await r.clock.advance(1300);
  await reply(r, "Não entendi a raiz");
  await r.professor(cues(r).at(-1));
  await r.clock.advance(1300);
  await reply(r, "Sim");
  assert.match(cues(r).at(-1), /Quer que eu passe um exercício/);
  // E a sessão que cai na pergunta continua dali ao religar.
  assert.equal(r.board.trail.length, 0);
});
test("reexplicação que falha duas vezes não deixa a aula num beco: ela segue", async (t) => {
  const failed = () => ({ mode: "talk", rows: [], noBoard: true, singleStep: true, control: true, retry: true, say: "Não consegui confirmar essa parte com segurança." });
  const r = await upToPause(t, failed);
  await reply(r, "Não entendi de onde sai isso", 4000);
  assert.match(cues(r).at(-1), /Vamos seguir/);
  await r.professor(cues(r).at(-1));
  await r.clock.advance(6000);
  assert.equal(cues(r).at(-1), speech[2]);
});
