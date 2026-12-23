import test from "node:test";
import assert from "node:assert/strict";
import {
  compose,
  journal,
  lessonPages,
  pageAid,
  pageBreak,
  trimArrow,
  fitWorld,
} from "./composition.js";
import { frameAt, compileFrame, packLabels } from "./drawing.js";
import { formula, values } from "./kinetic.js";
const action = (op, id, text = "", p = []) => ({
  op,
  id,
  text,
  p,
  color: "ink",
  cue: "",
});
const note = (id, text = id) => action("math", id, text, [50, 94]);
function next(role, actions, parent, n = parent?.frame.actions.length) {
  return {
    role,
    turn: (parent?.turn || 0) + 1,
    ink: "Seção " + role,
    priorNotes: parent ? journal(parent, n) : null,
    frame: compileFrame(actions, parent ? frameAt(parent.frame, n) : []),
  };
}
function view(row, n = row.frame.actions.length) {
  return compose(row, frameAt(row.frame, n), n, row.frame.actions[n - 1]?.id);
}
const ids = (a) => a.map((q) => q.id);
test("o título da próxima cena aguarda o início do traço, inclusive após pausa", () => {
  const a = next("concept", [note("base")]);
  const b = next("example", [note("exemplo")], a);
  assert.equal(journal(b, 0).title, a.ink);
  assert.equal(journal(b, 1).title, b.ink);
  assert.equal(journal(next("variation", [note("novo")], b, 0), 0).title, a.ink);
});
test("marcador solto de uma anotação não cria um painel gráfico vazio nem antecipa a fala", () => {
  const marker = action("dot", "item", "", [24, 52]);
  const caption = action("text", "texto", "Uma relação importante", [62, 52]);
  const row = next("example", [marker, caption]);
  assert.deepEqual(view(row, 1).work, []);
  assert.equal(view(row).plot.length, 0);
  assert.equal(view(row).work[0].text, "• Uma relação importante");
  const more = next(
    "variation",
    [action("text", "outro", "A segunda situação", [50, 75])],
    row,
  );
  assert.equal(view(more).plot.length, 0);
  assert.equal(view(more).past[0].text, "• Uma relação importante");
  assert.equal(view(more).work[0].text, "A segunda situação");
  for (const a of [
    [marker, caption, action("dot", "p", "", [32, 50])],
    [{ ...marker, text: "P" }, caption],
    [marker, { ...caption, p: [30, 68] }],
    [marker, action("text", "label", "P", [30, 52])],
  ]) {
    assert.ok(view(next("concept", a)).plot.some((o) => o.id === "item"));
  }
});

test("a pausa conserva apenas o que já entrou em cena", () => {
  const lesson = next("concept", [
    action("model", "forma", "torus", [20, 35, 24]),
    note("a", "A=4"),
    note("b", "B=8"),
  ]);
  assert.deepEqual(ids(view(lesson, 1).plot), ["forma"]);
  assert.equal(view(lesson, 1).work.length, 0);
  const other = next(
    "example",
    [action("text", "obs", "Uma nova hipótese", [20, 94])],
    lesson,
    2,
  );
  assert.deepEqual(ids(view(other).past), ["a"]);
  assert.deepEqual(ids(view(other).work), ["obs"]);
  assert.deepEqual(ids(view(lesson).work), ["a", "b"]);
});
test("alteração, resultado, verificação, remoção e limpeza não deixam cópias", () => {
  const a = next("setup", [note("taxa", "2"), note("base", "7")]);
  const b = next("method", [note("taxa", "3"), action("erase", "base")], a);
  const c = next("result", [action("text", "resp", "21 m", [36, 52])], b);
  const d = next("verify", [action("highlight", "resp")], c);
  assert.equal(view(c, 0).result.length, 0);
  assert.deepEqual(ids(view(d).result), ["resp"]);
  assert.deepEqual(
    view(d).work.map((t) => t.text),
    ["3"],
  );
  const e = next("variation", [action("clear", "x"), note("teste")], d);
  assert.equal(view(e).past.length, 0);
  assert.deepEqual(ids(view(e).work), ["teste"]);
});
test("um rótulo ligado é espacial, o argumento pertence à coluna", () => {
  const a = next("setup", [
    action("text", "de", "Texto de onde parte a seta", [20, 30]),
    action("text", "para", "Chegada", [70, 30]),
    action("link", "elo", "de|para|"),
    action("text", "aviso", "O processo depende de energia.", [38, 20]),
  ]);
  assert.equal(view(a, 1).plot.length, 1);
  assert.deepEqual(ids(view(a).plot), ["de", "para", "elo"]);
  assert.deepEqual(ids(view(a).work), ["aviso"]);
});
test("rótulos animados acompanham a cena e explicações fixas deixam a ilustração", () => {
  const label = (id, expr) => ({
    ...action("motion", id, "Uma informação extensa sobre o processo"),
    shape: "label",
    expr,
  });
  const a = next("concept", [
    label("fixo", ["50", "60"]),
    label("movel", ["20+5*sin(t)", "60"]),
  ]);
  assert.deepEqual(ids(view(a).plot), ["movel"]);
  assert.deepEqual(ids(view(a).work), ["fixo"]);
});
test("a largura e altura disponíveis determinam a página, com no máximo três passos", () => {
  const steps = [1, 1, 2, 2, 3].map((turn) => ({ turn }));
  assert.equal(pageBreak(steps, [20, 20, 20, 20, 20], 100), 2);
  assert.equal(pageBreak(steps, [20, 20, 20, 20, 20], 43), 4);
  assert.equal(pageBreak(steps, [20, 20, 20, 20, 120], 43), 4);
  const a = next(
    "method",
    ["a", "b", "c", "d", "e"].map((id) => note(id)),
  );
  const b = next("detail", [action("focus", "a")], a);
  assert.equal(view(b).work.at(-1).id, "a");
});
test("a área de mídia não pode receber legendas presas, nem perder texto", () => {
  const boxes = [{ x: 500, y: 320, w: 450, h: 450 }];
  const labels = [{ x: 500, y: 320, w: 300, h: 44, s: "ABC" }];
  const [p] = packLabels(labels, boxes);
  assert.ok(Math.abs(p.y - 320) >= 250);
  const legend = [];
  assert.equal(
    packLabels(labels, [{ x: 500, y: 320, w: 1000, h: 640 }], legend).length,
    0,
  );
  assert.equal(legend[0].s, "ABC");
  assert.equal(fitWorld([{ op: "model" }], [], boxes).flat, false);
});
test("a seta termina antes do texto em qualquer direção", () => {
  const boxes = [
    { x: 0, y: 0, w: 20, h: 20 },
    { x: 100, y: 0, w: 20, h: 20 },
  ];
  assert.deepEqual(trimArrow([0, 0, 100, 0], boxes), [16, 0, 84, 0]);
  assert.deepEqual(trimArrow([100, 0, 0, 0], boxes), [84, 0, 16, 0]);
  assert.deepEqual(trimArrow([0, 100, 0, 0], boxes), [0, 100, 0, 16]);
  assert.deepEqual(trimArrow([10, 30, 50, 75], boxes), [10, 30, 50, 75]);
});
test("uma fórmula composta cabe no limite de operações sem liberar expressões arbitrárias", () => {
  const f = formula(
    "32-9*(exp(-((u-(0.5-0.22*cos(2*pi*t/8)))/0.08)^2)+exp(-((u-(0.5+0.22*cos(2*pi*t/8)))/0.08)^2))",
  );
  assert.equal(f({ ...values(), u: 0.5, t: 2 }), 14);
  assert.throws(() => formula("(".repeat(49) + "1" + ")".repeat(49)));
  assert.throws(() => formula("1" + "+2".repeat(34)));
});
test("tabelas, gráficos e linhas de texto mantêm os índices originais", () => {
  const rows = [
    { kind: "table", role: "concept" },
    { kind: "bars", role: "example" },
    { kind: "text", role: "method" },
    { kind: "text", role: "variation" },
    { kind: "math", role: "method" },
    { kind: "drawing", role: "example", frame: {} },
    { kind: "text" },
  ];
  assert.deepEqual(
    lessonPages(rows).map((p) => p.indices),
    [[0, 1, 2, 3, 4], [5], [6]],
  );
});
test("a conta inteira fica numa página, e a volta de uma dúvida traz as últimas linhas", () => {
  const line = (turn, extra) => ({ kind: "math", role: "method", turn, ...extra });
  const lesson = Array.from({ length: 9 }, (_, i) => line("s1" + (i ? "." + i : "")));
  assert.deepEqual(lessonPages(lesson).map((p) => p.indices.length), [9]);
  const rows = [...lesson.slice(0, 5), line("s2"), line("s3.1", { lesson: "s1" }), line("s3", { lesson: "s1" })];
  assert.deepEqual(lessonPages(rows), [
    { guided: true, indices: [0, 1, 2, 3, 4] },
    { guided: true, indices: [5] },
    { guided: true, indices: [6, 7], recap: [3, 4] },
  ]);
  // The figure stays with the lines that follow it.
  rows[1].aid = { kind: "graph" };
  assert.equal(pageAid(rows, [0, 1, 2, 3, 4], 4), 1);
  assert.equal(pageAid(rows, [0, 1, 2, 3, 4], 0), undefined);
});
