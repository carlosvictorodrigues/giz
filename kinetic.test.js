import test from "node:test";
import assert from "node:assert/strict";
import {
  formula,
  world,
  evaluateWorld,
  equations,
  values,
  integrate,
} from "./kinetic.js";
import { compileFrame, linkMotion, syncMotion } from "./drawing.js";
import { partial, motionPlan, dynamicRoute } from "./motion-plan.js";
import { key } from "./progress.js";
const shape = (id, shape, expr, text = "") => ({
  op: "motion",
  id,
  shape,
  expr: expr.map(String),
  text,
  p: [],
  color: "teal",
  cue: "",
});
const calc = (a, state = world(), dt = 0.02) =>
  evaluateWorld(state, equations(compileFrame(a).objects), dt);
test("expressões numéricas limitadas, associatividade e domínio", () => {
  assert.equal(formula("-2^2+3*4+2^3^2")(values()), 520);
  assert.ok(
    Math.abs(formula("sin(π/2)+cos(tau)+max(2,3)")(values()) - 5) < 1e-6,
  );
  for (const s of [
    "fetch(t)",
    "document.cookie",
    "a.constructor",
    "this",
    "Math.random()",
    "sin(1,2)",
    "{}",
    "pow(0)",
    "x=2",
    "__proto__",
    "0/0",
    "1e9",
    "t".repeat(200),
    "1" + "+2".repeat(35),
  ]) {
    assert.throws(
      () => compileFrame([shape("x", "label", [s, 10], "P")]),
      /drawing/,
    );
  }
});
test("montagem incremental, ligações, remoção e limite de complexidade", () => {
  const a = shape("a1", "orb", [10, 20, 3]),
    b = shape("b1", "ball3", [40, 30, 50, 3]),
    c = shape("k", "bond", [], "a1|b1|tensão");
  assert.throws(() => compileFrame([a, c]));
  const { objects } = compileFrame([a, b, c]);
  const after = compileFrame([{ ...a, op: "erase" }], objects);
  assert.equal(after.objects.length, 1);
  assert.throws(() =>
    compileFrame(
      Array.from({ length: 13 }, (_, i) => shape("p" + i, "path", ["u", i])),
    ),
  );
  assert.throws(() =>
    compileFrame([shape("a", "body", [30, 30, 5, 1, -1, 4])]),
  );
});
test("forças conservam momento, centro e separação; alterar massa mantém velocidade e tempo", () => {
  const a = shape("aa", "body", [45, 32, 0, -2.5, 1500, 3]),
    b = shape("bb", "body", [65, 32, 0, 7.5, 500, 1]);
  const state = world();
  calc([a, b], state, 0);
  const bodies = [...state.bodies.values()];
  integrate(bodies, 6);
  const [left, right] = bodies;
  assert.ok(Math.abs(3 * left.x + right.x - 200) < 1e-8);
  assert.ok(Math.abs(3 * left.vy + right.vy) < 1e-8);
  assert.ok(
    Math.abs(Math.hypot(left.x - right.x, left.y - right.y) - 20) < 0.001,
  );
  const old = structuredClone(state);
  b.expr[4] = "1000";
  calc([a, b], state, 0);
  assert.equal(old.bodies.get("bb").mass, 500);
  assert.equal(state.bodies.get("bb").mass, 1000);
  assert.equal(right.vy, old.bodies.get("bb").vy);
  calc([a, b], state, 0.03);
  assert.ok(state.t > old.t);
});
test("ondas se somam ponto a ponto e respondem a parâmetros sem reiniciar", () => {
  const a = shape("a", "param", [1]),
    p = shape("p", "wave", [12, 4, 2, "a"]),
    q = shape("q", "wave", [32, 4, 2, 2]),
    s = shape("s", "sum", [51], "p|q|soma");
  const state = world(),
    run = () => calc([a, p, q, s], state, 0.08);
  let [x, y, z] = run();
  assert.ok(
    z.pts.every(
      (v, i) =>
        Math.abs(v[1] - 51 - (x.pts[i][1] - 12 + y.pts[i][1] - 32)) < 1e-8,
    ),
  );
  const k = key({ kind: "drawing", actions: [a] });
  a.expr = ["2"];
  assert.notEqual(k, key({ kind: "drawing", actions: [a] }));
  [x, y, z] = run();
  assert.equal(state.t, 0.16);
  assert.ok(
    z.pts.every((v, i) => Math.abs(v[1] - 51 - 2 * (y.pts[i][1] - 32)) < 1e-8),
  );
  assert.throws(() => compileFrame([p, s]));
});
test("partículas independentes, pausa determinística, dispersão e limites", () => {
  const state = world(),
    a = shape("mix", "walk", [23, 29, 400, 20, 1]);
  const run = (dt) => calc([a], state, dt)[0].pts;
  const initial = run(0);
  assert.equal(initial.length, 120);
  for (let i = 0; i < 60; i++) run(0.05);
  const later = run(0);
  assert.deepEqual(run(0), later);
  assert.ok(later.every(([x, y]) => x >= 4 && y >= 4 && x <= 96 && y <= 60));
  assert.ok(
    later.filter(([x, y]) => Math.hypot(x - 23, y - 29) > 5).length > 72,
  );
});
test("texto móvel, projeção 3D, trajetórias e campos vetoriais", () => {
  const a = [
    shape("a", "slide", [10, 20, 30, 40, 1], "Um"),
    shape("b", "curve3", ["u*60+10", "20+5*sin(t+u*tau)", 20]),
    shape("c", "field", ["u-.5", "i-.5"]),
    shape("d", "cloud", ["10+i", "11+u", 20, 0.4]),
    shape("e", "trail", ["20+cos(t)", 5, 2]),
  ];
  const state = world();
  const start = calc(a, state, 0);
  for (let i = 0; i < 20; i++) calc(a, state, 0.065);
  const end = calc(a, state, 0.065);
  assert.deepEqual(end[0].pts[0], [30, 40]);
  assert.notDeepEqual(start[1].pts, end[1].pts);
  assert.equal(end[2].pts.length, 84);
  assert.equal(end[3].pts.length, 20);
  assert.ok(end[4].trail.length > 15);
});
test("primeiro gesto é independente, sem aceitar texto parcial nem vazar etapas", () => {
  const a = shape("a", "param", [2]),
    b = shape("n", "dot", ["10+sin(t*a)", 10, 2], 'um } ] " teste');
  const row = {
    ink: "Teste",
    speech: "O centro percorre uma trajetória.",
    actions: [a, b],
  };
  const raw = { reuse: false, rows: [row] },
    payload = JSON.stringify(raw),
    context = {};
  const pose = (s) => partial(s, "explain", {}, context, true);
  assert.equal(pose(payload.slice(0, payload.indexOf("10+sin"))), undefined);
  assert.equal(pose(payload.slice(0, -4)).rows[0].actions.length, 2);
  assert.equal(
    partial(payload.slice(0, -4), "explain", {}, context, false),
    undefined,
  );
  const step = partial(payload, "explain", {}, context, false);
  assert.equal(step.rows[0].speech, row.speech);
  assert.equal(pose(payload.replace("false", "true")), undefined);
  assert.equal(pose(payload.replace("sin(t*a)", "fetch(t)")), undefined);
  const frame = compileFrame([a, b]);
  const topic = { speech: row.speech },
    r = { frame };
  linkMotion(topic, r);
  syncMotion(topic, "O centro", true);
  syncMotion(topic, "O centro", false);
  assert.equal(r.motion.playing, false);
});
test("decisão dinâmica preserva controles, modo só oral e aula estática", () => {
  const c = { dynamic: true, canvas: true, picture: [{ op: "motion" }] };
  assert.ok(
    dynamicRoute(
      "Mostre em movimento",
      { ...c, picture: [] },
      { task: "visual", tool: "vector" },
    ),
  );
  assert.ok(
    dynamicRoute("Agora reduza a velocidade do carrinho", c, {
      task: "control",
      tool: "edit",
    }),
  );
  for (const [q, task] of [
    ["Explique sem animar", "oral"],
    ["Desenhe sem animar", "visual"],
    ["Apague a animação", "control"],
    ["Zoom na animação", "control"],
    ["Repita", "repeat"],
    ["Desenhe um quadrado", "lesson"],
  ])
    assert.equal(dynamicRoute(q, c, { task, tool: "drawing" }), false);
});

import { reconcile, firstGesture } from "./motion-plan.js";
import { createBoard, director } from "./director.js";
test("troca preserva texto e cor de cada palavra quando o modelo duplicou a inversão", () => {
  const old = [
    shape("p", "slide", [8, 32, 40, 32, 4], "ana"),
    shape("q", "slide", [76, 32, 76, 32, 4], "lia"),
  ];
  old[1].color = "pink";
  const actions = [
    shape("p", "slide", [40, 32, 76, 32, 4], "lia"),
    shape("q", "slide", [76, 32, 40, 32, 4], "ana"),
  ];
  reconcile(actions, old);
  assert.deepEqual(
    actions.map((a) => [a.text, a.expr[2], a.color]),
    [
      ["ana", "76", "teal"],
      ["lia", "40", "pink"],
    ],
  );
  const state = world();
  calc(actions, state, 0);
  for (let i = 0; i < 20; i++) calc(actions, state, 0.1);
  const [left, right] = calc(actions, state, 0);
  assert.ok(left.pts[0][1] < right.pts[0][1]);
});
test("quando muda a trajetória, uma seta ancorada segue a mesma coordenada", () => {
  const old = [
    shape("obj", "orb", ["50+sin(t)", 40, 3]),
    shape("f", "vector", ["50+sin(t)", 40, 50, 40]),
  ];
  const actions = [shape("obj", "orb", ["50+sin(t)*exp(-s)", 40, 3])];
  reconcile(actions, old);
  assert.equal(actions.length, 2);
  assert.equal(actions[1].expr[0], actions[0].expr[0]);
  const state = world();
  for (let i = 0; i < 18; i++) calc(old, state, 0.1);
  const [point, force] = calc(actions, state, 0.01);
  assert.equal(point.pts[0][0], force.pts[0][0]);
  assert.equal(point.age, 0);
  assert.ok(state.t > 1.79);
});
test("um primeiro gesto cancelado não é publicado mesmo com resposta tardia", async () => {
  const c = new AbortController();
  const call = async () => ({
    output: [
      {
        type: "message",
        content: [
          {
            text: JSON.stringify({
              ink: "Mistura",
              shape: "walk",
              x: "50",
              y: "30",
              color: "teal",
              word: "",
            }),
          },
        ],
      },
    ],
  });
  const p = await firstGesture(call, "Mostre a mistura", c.signal);
  assert.equal(p.rows[0].actions[0].shape, "walk");
  const late = firstGesture(call, "Mostre a mistura", c.signal);
  c.abort();
  await assert.rejects(late, { name: "AbortError" });
});
test("a abertura do professor não quebra a segunda frase do aluno em vários pedidos", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const req = [],
    b = createBoard();
  const d = director(
    b,
    () => {},
    () => {},
    (q, c, signal) => {
      req.push({ q, signal });
      return new Promise(() => {});
    },
    { coordinated: true, adaptive: true, scroll: true },
  );
  let n = 0;
  function emit(delta, start_ms, student = true) {
    d.input({
      event_id: String(++n),
      type: "session." + (student ? "input" : "output") + "_transcript.delta",
      delta,
      start_ms,
      end_ms: start_ms + 200,
    });
  }
  emit("Mostre a gota de corante no copo", 12800);
  d.signalTurn();
  t.mock.timers.tick(170);
  emit("O corante se espalha", 13400, false);
  emit(" Como", 14000);
  emit(" o", 14200);
  emit(" movimento", 14400);
  emit(" ocorre", 14600);
  emit("?", 15000);
  t.mock.timers.tick(1500);
  assert.equal(req.length, 2);
  assert.equal(req[0].signal.aborted, true);
  assert.equal(
    req[1].q,
    "Mostre a gota de corante no copo Como o movimento ocorre?",
  );
  d.close();
});

test("as paredes de um recipiente limitam toda a trajetória, inclusive com difusividade variável", () => {
  const a = shape("cor", "walk", [50, 22, 52, 28, 0.8]),
    b = shape("cuba", "bar", [50, 38, 58, 38]);
  const sim = world(),
    eq = equations(compileFrame([b, a]).objects);
  for (let i = 0; i < 450; i++) {
    const row = evaluateWorld(sim, eq, 0.09)[1];
    assert.ok(
      row.pts.every(
        ([x, y, r]) => x - r >= 21 && x + r <= 79 && y - r >= 19 && y + r <= 57,
      ),
    );
  }
});
