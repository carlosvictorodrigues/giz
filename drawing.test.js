import { test } from "node:test";
import assert from "node:assert/strict";
import { compileFrame, progressAt, packLabels, selectArt } from "./drawing.js";
const action = (op, id, p = [], text = "", cue = "", color = "blue") => ({
  op,
  id,
  p,
  text,
  cue,
  color,
});
test("relações gerais de conjuntos e auditoria dos totais", () => {
  const base = compileFrame([
    action("sets", "s", [650, 480, 876], "≥ 12 m|≤ 12 m|Exatos 12 m"),
  ]);
  assert.deepEqual(base.objects[0].counts, [396, 254, 226]);
  const next = compileFrame(
    [action("reveal", "s", [], "both", "interseção")],
    base.objects,
  );
  assert.equal(next.objects[0].show, "both");
  assert.equal(base.objects[0].show, undefined);
  assert.throws(() =>
    compileFrame([action("sets", "s", [10, 5, 19], "A|B|comum")]),
  );
});
test("duas curvas, interseção, movimento, remoção e identidade", () => {
  const a = compileFrame([
    action("circle", "a", [35, 50, 17]),
    action("circle", "b", [60, 50, 17]),
    action("overlap", "ab", [], "a b"),
  ]);
  assert.equal(a.objects.length, 3);
  const b = compileFrame(
    [action("move", "a", [40, 50]), action("erase", "ab")],
    a.objects,
  );
  assert.equal(b.objects[0].p[0], 40);
  assert.equal(a.objects[0].p[0], 35);
  assert.throws(() => compileFrame([action("move", "missing", [2, 2])]));
});
test("desenho recusa código, arquivos, estouro e coordenadas inválidas", () => {
  for (const a of [
    action("script", "x"),
    action("model", "m", [20, 30, 10], "../private"),
    action("text", "t", [10, 30], "<svg>"),
    action("circle", "a", [1000, 50, 12]),
    action("line", "a", [0, 0, 1, NaN]),
  ])
    assert.throws(() => compileFrame([a]));
  assert.throws(() =>
    compileFrame(
      Array.from({ length: 50 }, (_, i) =>
        action("circle", "s" + i, [20, 20, 3]),
      ),
    ),
  );
});
test("as falas liberam os traços e o tempo não libera a resposta", () => {
  const f = compileFrame([
    action("circle", "a", [34, 50, 20], "", "primeiro"),
    action("circle", "b", [55, 50, 20], "", "outro"),
  ]);
  const speech = "Temos o primeiro círculo e agora um outro conjunto.";
  assert.equal(progressAt(f, "", speech), 0);
  assert.equal(progressAt(f, "Temos o primeiro", speech), 1);
  assert.equal(progressAt(f, speech, speech), 2);
});
test("rótulos coincidentes são reposicionados com limites", () => {
  const labels = packLabels([
    { x: 500, y: 320, w: 144, h: 40 },
    { x: 500, y: 320, w: 144, h: 40 },
    { x: 2, y: 5, w: 220, h: 40 },
  ]);
  assert.ok(Math.abs(labels[0].y - labels[1].y) >= 40);
  assert.ok(labels[2].x >= 110);
});
test("esforço depende da tarefa e da necessidade de reparo, com preservação de controles", () => {
  assert.equal(
    selectArt(
      { task: "repair", tool: "geometry", effort: "low" },
      { canvas: true },
    ).effort,
    "low",
  );
  assert.equal(
    selectArt(
      { task: "lesson", format: "solve", tool: "math", effort: "low" },
      { canvas: true },
    ).effort,
    "medium",
  );
  assert.equal(
    selectArt(
      { task: "oral", tool: "drawing", effort: "low" },
      { canvas: true },
    ).draw,
    false,
  );
});
import { makeArt, opening } from "./art-plan.js";
import { frameAt, linkMotion, syncMotion } from "./drawing.js";
import { director, createBoard } from "./director.js";
import { delivery } from "./delivery.js";
const route = { task: "lesson", stage: "start", tool: "drawing" };
const materials = {
  reuse: false,
  rows: [
    {
      role: "concept",
      ink: "A ponte",
      speech: "Veja a primeira margem e depois a outra.",
      actions: [
        action("dot", "a", [20, 50], "A", "primeira"),
        action("dot", "b", [80, 50], "B", "outra"),
      ],
    },
    {
      role: "example",
      ink: "Percurso",
      speech: "Um caminho liga estas duas margens.",
      actions: [action("line", "via", [20, 50, 80, 50], "", "caminho")],
    },
    {
      role: "variation",
      ink: "Trajeto curvo",
      speech: "Agora experimente seguir uma trajetória curva.",
      actions: [
        action("curve", "via", [20, 50, 30, 30, 60, 30, 80, 50], "", "curva"),
      ],
    },
  ],
  check: "",
  answer: "",
};
test("só a abertura completa e segura sai do fluxo antes da validação da sequência", () => {
  const s = JSON.stringify(materials),
    end = s.indexOf('},{"role":"example"') + 2;
  assert.equal(opening(s.slice(0, end - 3), "explain", route, {}), undefined);
  const head = opening(s.slice(0, end), "explain", route, {});
  assert.deepEqual(head.rows, makeArt(materials, "explain", route, {}).rows);
  assert.equal(head.sequence, undefined);
  assert.equal(
    opening(s.replace('"op":"dot"', '"op":"script"'), "explain", route, {}),
    undefined,
  );
});
test("preserva todas as formas durante a explicação e congela a cena ao cortar o som", () => {
  const b = createBoard(),
    frame = compileFrame(materials.rows[0].actions);
  const row = { frame },
    step = { speech: materials.rows[0].speech };
  const voice = delivery(
    b,
    () => {},
    () => {},
    () => {},
  );
  linkMotion(step, row);
  voice.cue(step.speech, step);
  voice.output("Veja a primeira margem ");
  assert.equal(row.motion.count, 0);
  voice.audio();
  assert.equal(row.motion.count, 1);
  voice.cancel();
  voice.output("e depois a outra.");
  voice.audio();
  assert.equal(row.motion.count, 1);
  assert.equal(row.motion.playing, false);
  const context = { picture: frameAt(frame, row.motion.count) };
  assert.throws(() =>
    makeArt(
      {
        reuse: true,
        rows: [{ ...materials.rows[1], actions: [action("highlight", "b")] }],
      },
      null,
      route,
      context,
      () => {},
    ),
  );
  syncMotion(step, step.speech, true);
  assert.equal(row.motion.count, 2);
  voice.close();
});
test("partes posteriores de uma aula interrompida não podem tocar ou desenhar até um pedido de retomada", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const b = createBoard(),
    delivered = [];
  const full = makeArt(materials, "explain", route, {});
  const { sequence, ...first } = full;
  let resolve;
  const tail = new Promise((r) => (resolve = r));
  const d = director(
    b,
    () => {},
    () => {},
    async () => ({ ...first, tail }),
    {
      adaptive: true,
      coordinated: true,
      scroll: true,
      deliver: (s, step, done) => delivered.push({ s, step, done }),
    },
  );
  const inject = async (delta, n) => {
    d.input({
      type: "session.input_transcript.delta",
      event_id: String(n),
      start_ms: 5000 * n,
      end_ms: 5000 * n + 800,
      delta,
    });
    t.mock.timers.tick(1600);
    for (let i = 0; i < 10; i++) await Promise.resolve();
  };
  await inject("Mostre a travessia", 1);
  const one = delivered[0];
  syncMotion(one.step, one.s, false, true);
  const waiting = one.done();
  await inject("Pare", 2);
  resolve(full);
  await waiting;
  assert.equal(delivered.length, 1);
  assert.equal(b.rows[0].frame.objects.length, 2);
  await inject("Continue", 3);
  assert.equal(delivered[1].s, one.s);
  await delivered[1].done();
  assert.equal(delivered[2].s, materials.rows[1].speech);
  assert.equal(b.rows.length, 1);
  assert.equal(b.rows[0].frame.start.length, 2);
  syncMotion(delivered[2].step, delivered[2].s, false, true);
  await delivered[2].done();
  assert.equal(b.rows.length, 1);
  assert.equal(b.rows[0].frame.objects.at(-1).op, "curve");
  assert.equal(b.rows[0].frame.start.at(-1).op, "line");
  d.close();
});
test("a conta não revela a interseção antes do resultado, e a conferência substitui a operação anterior", () => {
  const row = (role, ...actions) => ({
    role,
    speech: "Mostro como funciona este trecho " + role,
    ink: role,
    actions,
  });
  const p = makeArt(
    {
      reuse: false,
      rows: [
        row("setup", action("sets", "x", [40, 37, 65], "A|B|Ambos")),
        row(
          "method",
          action("reveal", "x", [], "both"),
          action("math", "x1", [10, 10], "40+37-65=12"),
        ),
        row("result", action("text", "t", [50, 90], "12")),
        row("verify", action("text", "t", [50, 50], "65")),
      ],
    },
    "solve",
    route,
    {},
  );
  let objects = [];
  for (const part of [p, ...p.sequence]) {
    const r = part.rows[0];
    objects = compileFrame(r.actions, objects).objects;
    if (r.role === "method") {
      assert.equal(objects[0].show, undefined);
      assert.ok(!objects[1].text.includes("12"));
    }
    if (r.role === "result") assert.equal(objects[0].show, "both");
  }
  assert.equal(objects.length, 2);
  assert.equal(objects[0].show, "all");
  assert.equal(objects[1].text, "28 + 12 + 25 = 65");
});
test("repertório dos objetos, modelos e formas de animar", () => {
  const part = compileFrame([
    action("bars", "f", [10, 13], "A|B"),
    action("ring", "c", [], "1|2|3"),
    action("grid", "g", [50, 30, 15, 20]),
    action("box", "rect", [30, 60, 10, 12]),
    action("trace", "path", [5, 5, 10, 30, 15, 60]),
    action("arrow", "s", [5, 5, 25, 50]),
    action("polygon", "t", [10, 50, 30, 60, 24, 30]),
    action("ellipse", "e", [61, 45, 12, 4]),
    action("clip", "a", [], "odds"),
    action("model", "b", [40, 50, 30], "water"),
  ]);
  const update = compileFrame(
    [
      action("scale", "t", [1.5]),
      action("rotate", "t", [90]),
      action("focus", "t"),
      action("move", "t", [25, 50]),
    ],
    part.objects,
  );
  assert.equal(update.objects.find((o) => o.id === "t").rotate, 90);
  assert.equal(
    compileFrame(
      [action("clear", "g"), action("dot", "m", [11, 23])],
      update.objects,
    ).objects.length,
    1,
  );
});

test("ligações acompanham os nós e desaparecem ao apagar suas origens", () => {
  const f = compileFrame([
    action("box", "a", [20, 50, 16, 10], "Sol"),
    action("dot", "b", [75, 50], "Terra"),
    action("link", "raio", [], "a|b|Luz"),
  ]);
  const g = compileFrame([action("move", "b", [64, 44])], f.objects);
  assert.deepEqual(g.objects.at(-1).refs, ["a", "b"]);
  assert.equal(
    compileFrame([action("erase", "a")], g.objects).objects.length,
    1,
  );
  assert.throws(() =>
    compileFrame([action("link", "raio", [], "a|c|Luz")], f.objects),
  );
});

test("a animação preserva o instante até ouvir a próxima marca", () => {
  const base = compileFrame([action("clip", "filme", [25], "projection")]);
  const next = compileFrame(
    [action("seek", "filme", [50], "", "meia volta")],
    base.objects,
  );
  assert.equal(frameAt(next, 0)[0].stop, 25);
  assert.equal(frameAt(next, 1)[0].stop, 50);
  assert.throws(() =>
    compileFrame([action("seek", "filme", [150])], base.objects),
  );
});

test("um traçado estático nunca duplica a animação que ele descreve", () => {
  const r = {
    ink: "Giro",
    speech: "Veja como a altura do ponto muda.",
    role: "detail",
    actions: [
      action("clip", "p", [25], "projection"),
      action("dot", "t", [30, 30]),
      action("line", "r", [30, 30, 75, 38]),
    ],
  };
  const q = makeArt({ reuse: false, rows: [r] }, null, route, {}, () => {});
  assert.deepEqual(
    q.rows[0].actions.map((a) => a.op),
    ["clip"],
  );
});
