import test from "node:test";
import assert from "node:assert/strict";
import { passo, sessao } from "./test-rig.mjs";
import { packed, titleOf, fileName, unpacked } from "./packing.js";
import { createBoard } from "./director.js";
import { StepCursor, stepFeed } from "./step-feed.js";

const lines = [["Aquecimento", "O ar mais quente se expande e fica menos denso."], ["Subida", "O ar menos denso sobe acima do ar frio."], ["Condensação", "No alto, o vapor vira pequenas gotas."], ["Nuvem", "As gotas juntas formam a nuvem."]];
const plan = () => {
  const [head, ...sequence] = lines.map(([a, b], i) => passo(a, b, { stage: i ? "guide" : "start", block: "explain" }));
  return { ...head, sequence };
};
// Pelo navegador e de volta: só o que cabe em texto sobrevive.
const stored = (board) => JSON.parse(JSON.stringify(packed(board)));
const reopened = (x) => Object.assign(createBoard(), unpacked(x));
async function ask(r, q) {
  await r.aluno(q);
  r.delegar();
  await r.clock.advance(600);
}
const heard = (r) => r.falas().map((e) => e.content.replace(/<\/?say>/g, ""));
async function stopped(t) {
  const r = await sessao(t, { plan });
  await ask(r, "Como nascem as nuvens?");
  await r.professor(lines[0][1]);
  await r.clock.advance(1280);
  await r.professor("O ar menos denso");
  return r.board;
}
test("a aula reaberta continua da linha em que a janela foi fechada, e vai até o fim", async (t) => {
  const kept = stored(await stopped(t));
  assert.equal(kept.titulo, "Como nascem as nuvens?");
  for (const word of ["Continue", "Sim"]) {
    const r = await sessao(t, { board: reopened(structuredClone(kept)), plan: () => passo("Outra coisa", "Veio do servidor.") });
    await r.professor("Quer continuar a explicação anterior ou mudar de assunto?");
    await r.clock.advance(1500);
    await ask(r, word);
    for (const [, speech] of lines.slice(1)) {
      await r.clock.advance(1500);
      assert.ok(heard(r).at(-1).includes(speech), word + ": " + heard(r).at(-1));
      await r.professor(speech);
    }
    assert.equal(r.state.plans.length, 0, "nada é preparado de novo");
    assert.deepEqual(r.board.rows.map((x) => x.ink), lines.map(([ink]) => ink));
  }
});
test("se o resto ainda estava sendo escrito, a aula reaberta dá o que tem e pede a continuação do mesmo ponto", async (t) => {
  const board = await stopped(t), feed = stepFeed();
  const part = (i) => passo(...lines[i], { stage: "guide", block: "explain", evidence: "revisao" });
  feed.accept({ index: 0, head: part(2) });
  board.continuations.set(board.step, new StepCursor(feed, 0));
  const kept = stored(board);
  assert.equal(kept.caminho.at(-1).inteira, false);
  const r = await sessao(t, { board: reopened(kept), plan: () => passo("As gotas pesam e caem", "Quando pesam demais, elas caem.") });
  await r.professor("Quer continuar a explicação anterior ou mudar de assunto?");
  await r.clock.advance(1500);
  await ask(r, "Continue");
  for (const i of [1, 2]) {
    await r.clock.advance(1500);
    assert.ok(heard(r).at(-1).includes(lines[i][1]), heard(r).at(-1));
    await r.professor(lines[i][1]);
  }
  await r.clock.advance(1500);
  assert.match(heard(r).at(-1), /Quer que eu continue daqui\?/);
  await r.professor("Quer que eu continue daqui?");
  await r.clock.advance(1500);
  await ask(r, "Sim");
  assert.equal(r.state.plans.length, 1);
  assert.match(r.state.plans[0].question, /^Continue exatamente de onde a explicação parou.*Como nascem as nuvens/);
  assert.equal(r.state.plans[0].context.begun, true);
});
test("aula terminada volta sem nada pendente, e já escrita", () => {
  const row = { kind: "text", ink: "Fim", speech: "Fim.", labels: [], values: [], turn: "a" };
  const x = unpacked(stored({ ...createBoard(), rows: [row], step: { id: "a", speech: "Fim.", completed: true }, history: ["Pergunta"], scenes: new Map([["k", { src: "data:," }]]) }));
  assert.equal(x.trail.length, 0);
  assert.equal(x.cut, undefined);
  assert.equal(x.rows[0].written, true);
  assert.equal(x.scenes.get("k").src, "data:,");
});
test("o que não dá para ler fica de fora, sem derrubar o resto", () => {
  const good = { kind: "text", ink: "Linha boa", speech: "" };
  assert.equal(unpacked(null), null);
  assert.equal(unpacked({ versao: 1, rows: "x" }), null);
  assert.equal(unpacked({ versao: 1, rows: [null, {}] }), null);
  assert.deepEqual(unpacked({ versao: 1, rows: [null, good, { ink: 3 }], caminho: [{}, null].filter(Boolean) }).rows.map((r) => r.ink), ["Linha boa"]);
});
test("o arquivo leva o nome da aula, sem sinais que o sistema recusa", () => {
  assert.equal(fileName("Giz", titleOf({ history: ["o que é a/b: razão?"] }), new Date(2026, 11, 22).getTime()), "Giz - O que é ab razão - 22-12-2026");
  assert.ok(titleOf({ history: ["palavra ".repeat(30)] }).length <= 81);
});
