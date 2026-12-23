import test from "node:test";
import assert from "node:assert/strict";
import {
  compileFrame,
  cueSchedule,
  frameAt,
  progressAt,
  packLabels,
} from "./drawing.js";
import { projectGeometry } from "./construction.js";
import { obstaclesFor, crossesStroke } from "./ink-layout.js";
import { formula, world, equations, evaluateWorld } from "./kinetic.js";
import { motionPlan, partial, checkWaveSpeed } from "./motion-plan.js";
import { makeArt } from "./art-plan.js";
import { validateGeometry, plotFunction, trajectory } from "./geometry.js";

const shape = (op, id, p = [], text = "", cue = "") => ({
  op,
  id,
  p,
  text,
  cue,
  color: "blue",
});
const motion = (id, shapeName, expr, text = "") => ({
  ...shape("motion", id, [], text),
  shape: shapeName,
  expr: expr.map(String),
});
const raw = (actions) => ({
  reuse: false,
  rows: [{ ink: "Foco", speech: "Veja como a partícula se desloca.", actions }],
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + " ≠ " + b);
const coords = ({ p }) => p.map((v, k) => v * (k % 2 ? 6.4 : 10));
const vector = (o) => {
  const [x, y, u, v] = coords(o);
  return [u - x, v - y];
};
const triangle = shape("polygon", "p", [20, 75, 60, 75, 20, 45]);

test("um item parcial e o que depende dele não invalidam o desenho", () => {
  const actions = [
    triangle,
    shape("circle", "bad", [50, 40, -3]),
    shape("midpoint", "m", [], "bad|M"),
    shape("highlight", "m"),
    shape("dot", "q", [50, 50]),
  ];
  const f = compileFrame(actions);
  assert.deepEqual(
    f.actions.map((a) => a.id),
    ["p", "q"],
  );
  assert.equal(f.dropped.length, 3);
  assert.deepEqual(frameAt(f, 2), f.objects);
  assert.deepEqual(
    frameAt(f, 1).map((a) => a.id),
    ["p"],
  );
  assert.throws(() => compileFrame(actions.slice(1, 4)), /drawing/);
  const r = raw(actions);
  r.rows[0].speech = "Encontre o ponto que fica no centro.";
  assert.equal(makeArt(r, null, {}, {}, () => {}).rows[0].discarded, 3);
  r.rows[0].speech = "Agora veja o objeto bad que faltou.";
  assert.throws(() => makeArt(r, null, {}, {}, () => {}), /drawing/);
});

test("a animação preserva movimentos válidos sem expor abertura truncada", () => {
  const r = raw([
    motion("q", "orb", [25, "28+atan2(1,1)", 1]),
    motion("z", "orb", [10, "sqrt(8-t)", 1]),
    motion("f", "bond", [], "q|z"),
  ]);
  const row = motionPlan(r, null, {}, {}, () => {}).rows[0];
  assert.equal(row.discarded, 2);
  assert.deepEqual(
    row.actions.map((a) => a.id),
    ["q"],
  );
  assert.equal(partial(JSON.stringify(r), "explain", {}, {}, false), undefined);
  assert.throws(
    () => compileFrame([motion("z", "orb", [10, "sqrt(8-t)", 1])]),
    /drawing/,
  );
  assert.throws(
    () => compileFrame([motion("q", "orb", [20, "3+a", 2])]),
    /drawing/,
  );
});

test("a gramática usa a constante de Euler e rejeita chamadas e propriedades livres", () => {
  near(formula("e^(-t)")({ t: 3 }), Math.exp(-3));
  near(formula("atan2(1,-1)")({}), (3 * Math.PI) / 4);
  for (const text of [
    "self.alert(1)",
    "a.b",
    "fetch(1)",
    "process.exit(1)",
    "toString(1)",
  ])
    assert.throws(() => formula(text), /drawing/);
});

test("partículas permanecem no recipiente por 25 s, inclusive ao cair de cima", () => {
  for (const walls of [
    [
      motion("l", "line", [21, 15, 21, 45]),
      motion("r", "line", [76, 15, 76, 45]),
      motion("floor", "line", [21, 45, 76, 45]),
    ],
    [motion("v", "bar", [48.5, 30, 55, 30])],
  ]) {
    const f = compileFrame([
      ...walls,
      motion("pts", "walk", [50, 11, 48, 270, 0.8]),
    ]);
    const state = world(),
      items = equations(f.objects);
    for (let i = 0; i < 250; i++) {
      const q = evaluateWorld(state, items, 0.1).find((o) => o.id === "pts");
      assert.equal(q.pts.length, 48);
      assert.ok(
        q.pts.every(
          ([x, y, r]) =>
            x - r >= 21 && x + r <= 76 && y - r >= 15 && y + r <= 45,
        ),
      );
    }
  }
});

test("marcas repetidas, vagas ou fora de ordem preservam progressão por palavras", () => {
  const speech =
    "A gota percorre um trecho e a segunda desliza pelo canal até o fim";
  const actions = ["a", "a", "e", "trecho", "nenhum", "canal"].map((cue, i) =>
    shape("dot", "id" + i, [20, 20], cue, cue),
  );
  const schedule = cueSchedule(actions, speech);
  assert.equal(new Set(schedule.map((s) => s.at)).size, actions.length);
  const frame = compileFrame(actions);
  const words = speech.split(" ");
  let count = 0;
  for (let i = 0; i <= words.length; i++) {
    const n = progressAt(frame, words.slice(0, i).join(" "), speech);
    assert.ok(n === count || n === count + 1);
    count = n;
  }
  assert.equal(count, actions.length);
  assert.equal(progressAt(frame, "", speech), 0);
});

test("o plano métrico conserva as razões e o ângulo na tela", () => {
  for (const obj of [triangle, shape("rightTriangle", "abc", [4, 3])]) {
    const [p] = projectGeometry(compileFrame([obj]).objects);
    const [a, b, c, d, e, f] = coords(p);
    near(Math.hypot(a - c, b - d) / Math.hypot(a - e, b - f), 4 / 3);
    near(Math.hypot(c - e, d - f) / Math.hypot(a - e, b - f), 5 / 3);
    near((a - c) * (a - e) + (b - d) * (b - f), 0);
  }
  const invalid = shape("math", "deg", [60, 75], "90^\\circ");
  assert.equal(compileFrame([triangle, invalid]).dropped.length, 1);
  assert.equal(
    compileFrame([triangle, { ...invalid, p: [20, 75] }]).dropped.length,
    0,
  );
});

test("dependências geométricas são refeitas ao arrastar e apagadas em cascata", () => {
  const f = compileFrame([
    shape("line", "e", [15, 23, 62, 66]),
    shape("midpoint", "m", [], "e|M"),
    shape("perpendicular", "n", [44, 46, 38], "e|Normal"),
    shape("parallel", "r", [48, 38, 31], "n"),
    shape("move", "e", [19, 34]),
  ]);
  const [a, m, n, r] = projectGeometry(f.objects);
  const [x, y, u, v] = coords(a);
  near(coords(m)[0], (x + u) / 2);
  near(coords(m)[1], (y + v) / 2);
  const [dx, dy] = vector(a),
    [nx, ny] = vector(n),
    [rx, ry] = vector(r);
  near(dx * nx + dy * ny, 0);
  near(nx * ry - ny * rx, 0);
  const g = compileFrame(
    [shape("erase", "e"), shape("dot", "q", [20, 15])],
    f.objects,
  );
  assert.deepEqual(
    g.objects.map((o) => o.id),
    ["q"],
  );
  assert.equal(
    compileFrame([{ ...a, cue: "" }, shape("parallel", "e", [35, 50, 32], "e")])
      .dropped.length,
    1,
  );
  assert.equal(
    compileFrame([
      { ...a, cue: "" },
      shape("dot", "m", [20, 70], "Ponto médio"),
    ]).dropped.length,
    1,
  );
});

test("a tangente usa a distância projetada, uma secante não é rotulada como tangente", () => {
  const c = shape("circle", "c", [45, 42, 15]);
  const [q, l] = projectGeometry(
    compileFrame([c, shape("tangent", "t", [22, 50], "c|Tangente")]).objects,
  );
  const [x, y] = coords(q),
    [a, b] = coords(l),
    [dx, dy] = vector(l);
  near(Math.abs((a - x) * dy - (b - y) * dx) / Math.hypot(dx, dy), 150);
  assert.equal(
    compileFrame([c, shape("line", "l", [18, 42, 90, 42], "Tangente")]).dropped
      .length,
    1,
  );
});

test("rótulos são deslocados para fora de traços de outros elementos", () => {
  const strokes = obstaclesFor([
    shape("line", "l", [12, 50, 80, 50]),
    shape("circle", "c", [50, 50, 23]),
  ]);
  const captions = ["x", "y", "z"].map((id) => ({
    id,
    x: 500,
    y: 320,
    w: 140,
    h: 45,
  }));
  const placed = packLabels(captions, [], [], strokes);
  assert.equal(placed.length, 3);
  for (const q of placed)
    assert.equal(crossesStroke(strokes, q.id, q.x, q.y, q.w, q.h), false);
});

test("a função desenhada deve concordar com o título e os pontos indicados", () => {
  const p = {
    kind: "graph",
    variant: "poly",
    ink: "y = x³ − 2x + 1",
    labels: ["2,5", "1,0"],
    values: [1, 0, -2, 1],
  };
  assert.doesNotThrow(() => validateGeometry(p));
  near(plotFunction(p)(2), 5);
  assert.throws(() => validateGeometry({ ...p, values: [1, -2, 1] }), /graph/);
  assert.throws(() => validateGeometry({ ...p, labels: ["2,9"] }), /graph/);
  assert.throws(
    () =>
      validateGeometry({
        kind: "geometry",
        variant: "polygon",
        ink: "Triângulo retângulo",
        values: [10, 30, 70, 50, 40, 95],
      }),
    /geometry/,
  );
});

test("o lançamento oblíquo tem escala única e respeita a direção inicial", () => {
  const a = trajectory(27, 30),
    b = trajectory(27, 60);
  near(a.reach, b.reach);
  near(b.height / a.height, 3);
  const [x, y] = a.point(0),
    [u, v] = a.point(0.5);
  near(((y - v) / (u - x)) * 2, Math.tan(Math.PI / 6));
  assert.throws(
    () =>
      validateGeometry({
        kind: "simulation",
        variant: "wave",
        values: [4, 2, 1000],
      }),
    /simulation/,
  );
});

test("uma introdução longa não antecipa o desenho e a marca repetida usa os nomes", () => {
  const frame = compileFrame([
    shape("line", "AB", [20, 50, 45, 50], "5", "lado"),
    shape("line", "BC", [45, 50, 88, 50], "12", "lado"),
  ]);
  const speech = "O lado AB mede cinco e o lado BC mede doze.";
  const leading =
    "Antes da primeira conta vamos observar juntos o desenho e seus detalhes. ";
  assert.deepEqual(
    cueSchedule(frame.actions, speech).map((s) => s.cue),
    ["ab", "bc"],
  );
  assert.equal(progressAt(frame, leading, speech), 0);
  assert.equal(
    progressAt(frame, leading + "O lado AB mede cinco e o lado", speech),
    1,
  );
  assert.equal(progressAt(frame, leading + speech, speech), 2);
});

test("o domínio depende do valor real do parâmetro, e apagar esse valor retira dependentes", () => {
  const parameter = motion("a", "param", [4]),
    q = motion("orb", "orb", ["sqrt(a-2)", 30, 2]);
  const frame = compileFrame([parameter, q]);
  assert.equal(frame.actions.length, 2);
  assert.throws(() => compileFrame([motion("a", "param", [0]), q]), /drawing/);
  const next = compileFrame(
    [shape("erase", "a"), shape("dot", "z", [10, 10])],
    frame.objects,
  );
  assert.deepEqual(
    next.objects.map((o) => o.id),
    ["z"],
  );
});

test("vínculos de parâmetros e velocidades narradas são verificados quando aplicáveis", () => {
  const plan = raw([motion("a", "param", [5]), motion("q", "dot", [20, 30])]);
  assert.throws(() => motionPlan(plan, "explain", {}, {}, () => {}), /drawing/);
  const waves = [
    motion("p", "wave", [12, 3, 2, 1]),
    motion("q", "wave", [42, 3, 2, 2]),
  ];
  assert.doesNotThrow(() => checkWaveSpeed(waves, "O meio é dispersivo."));
  assert.throws(
    () =>
      checkWaveSpeed(waves, "As duas ondas têm a mesma velocidade de fase."),
    /drawing/,
  );
  waves[1].expr[2] = "4";
  assert.doesNotThrow(() =>
    checkWaveSpeed(
      waves,
      "No caso não dispersivo, compare os comprimentos de onda.",
    ),
  );
});

test("a forma atualizada usa o parâmetro recém-criado sem modificar a ordem visual", () => {
  const start = compileFrame([
    motion("x", "orb", [10, 32, 3]),
    motion("y", "orb", [90, 32, 2]),
    motion("b", "bond", [], "x|y"),
  ]);
  const next = compileFrame(
    [
      motion("a", "param", [0.12]),
      motion("x", "orb", ["10+5*exp(-a*t)", 32, 3]),
    ],
    start.objects,
  );
  assert.deepEqual(
    next.objects.map((o) => o.id),
    ["x", "y", "b", "a"],
  );
  assert.deepEqual(
    compileFrame([shape("erase", "a")], next.objects).objects.map((o) => o.id),
    ["y"],
  );
});
