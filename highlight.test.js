// A palavra acende quando é dita, uma vez, e só a que está sendo lida.
import { test } from "node:test";
import assert from "node:assert/strict";
import { focusMatch, highlights } from "./attention.js";
const { sessao, passo } = await import("./test-rig.mjs");

async function lit(t, ink, speech, kind = "text") {
  const plan = passo(ink, speech);
  plan.rows[0].kind = kind;
  const r = await sessao(t, { plan: () => plan });
  await r.aluno("Me explica isso");
  r.delegar();
  await r.clock.advance(2200);
  r.state.audio = true;
  const seen = [];
  let last;
  for (const w of speech.split(/(?= )/)) {
    await r.professor(w);
    for (let i = 0; i < 6; i++) {
      await r.clock.advance(120);
      if (r.board.pointer && r.board.pointer.serial !== last) {
        last = r.board.pointer.serial;
        seen.push(r.board.pointer.code.replace("word:", ""));
      }
    }
  }
  return seen;
}
test("palavra dita de novo não acende outra vez, nem reacende as que vieram depois", async (t) => {
  // Cada volta mudava a ordem da lista, e “folha” e “planta” acendiam de novo.
  assert.deepEqual(
    await lit(t, "A luz chega na folha da planta", "A luz chega na folha. Essa luz alimenta a planta, porque a luz vira energia na folha."),
    ["luz", "chega", "folha", "planta"],
  );
});
test("escrita duas vezes, acende a que está sendo lida", async (t) => {
  assert.deepEqual(await lit(t, "Zumbi voltou e Palmares seguiu Zumbi", "Zumbi voltou, e Palmares seguiu Zumbi até o fim. Zumbi morreu depois."), ["zumbi#1/2", "voltou", "palmares", "seguiu", "zumbi#2/2"]);
  const codes = highlights("tres mais quatro e quatro de novo", [{ kind: "math", ink: "3+4+4=11" }]).map((m) => m.code);
  assert.deepEqual(codes, ["word:3", "word:+#1/2", "word:4#1/2", "word:4#2/2"]);
});
test("quando a voz termina, a última palavra apaga", async (t) => {
  const r = await sessao(t, { plan: () => passo("A planta usa a luz", "A planta usa a luz") });
  await r.aluno("Me explica isso");
  r.delegar();
  await r.clock.advance(2200);
  r.state.audio = true;
  await r.professor("A planta usa a luz.");
  await r.clock.advance(600);
  assert.match(r.board.pointer.code, /^word:/);
  await r.clock.advance(4200);
  assert.equal(r.board.pointer, null);
});
const el = (text, anchor) => { const c = new Set(); return { textContent: text, dataset: anchor ? { anchor } : {}, classList: { add: (x) => c.add(x), remove: (x) => c.delete(x) }, on: () => c.has("spoken-focus") }; };
const screen = (words, drawn = []) => ({ root: { querySelectorAll: (q) => (q.includes("katex") ? [] : q === ".written-word" ? words : drawn) }, lit: () => [...words, ...drawn].map((w, i) => (w.on() ? i : -1)).filter((i) => i >= 0) });
test("na tela, só uma das iguais recebe a marca, e ela sai depois", () => {
  const { root, lit } = screen(["Zumbi", "voltou", "seguiu", "Zumbi."].map((t) => el(t)));
  const off = focusMatch(root, "word:zumbi#1/2");
  assert.deepEqual(lit(), [0]);
  off();
  assert.deepEqual(lit(), []);
  focusMatch(root, "word:zumbi#2/2");
  assert.deepEqual(lit(), [3]);
});
test("na figura, acende a peça e não o título, e a legenda acende junto com a sua fatia", () => {
  const flow = screen(["Ciclo", "evaporação"].map((t) => el(t)), ["evaporação", "chuva"].map((t) => el(t)));
  focusMatch(flow.root, "word:evaporacao");
  assert.deepEqual(flow.lit(), [2]);
  const pie = screen([], [el("60%", "Aluguel"), el("40%", "Comida"), el("Aluguel · 60%", "Aluguel")]);
  focusMatch(pie.root, "word:aluguel");
  assert.deepEqual(pie.lit(), [0, 2]);
});
test("se a tela tem outra quantidade delas, a primeira vez acende todas e as outras, nada", () => {
  const { root, lit } = screen(["luz", "e", "luz", "luz"].map((t) => el(t)));
  focusMatch(root, "word:luz#2/2");
  assert.deepEqual(lit(), []);
  focusMatch(root, "word:luz#1/2");
  assert.deepEqual(lit(), [0, 2, 3]);
});
test("a mesma linha lida de novo acende de novo", async (t) => {
  const r = await sessao(t, { plan: () => passo("A luz chega na folha", "A luz chega na folha") });
  const read = async () => {
    const seen = new Set();
    r.state.audio = true;
    for (const w of ["A", " luz", " chega", " na", " folha."]) {
      await r.professor(w);
      for (let i = 0; i < 5; i++) {
        await r.clock.advance(120);
        if (r.board.pointer) seen.add(r.board.pointer.code);
      }
    }
    return [...seen];
  };
  await r.aluno("Me explica isso");
  r.delegar();
  await r.clock.advance(2200);
  const once = await read();
  assert.deepEqual(once, ["word:luz", "word:chega", "word:folha"]);
  await r.clock.advance(3000);
  await r.aluno("Repita o passo");
  r.delegar();
  await r.clock.advance(2200);
  assert.deepEqual(await read(), once);
});
