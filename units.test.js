import test from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { arithmetic, unitConversion } from "./arithmetic.js";
import { inspectSteps, presentFormulas } from "./claims.js";
import { sequence } from "./teaching.js";

// Board sample from the synthetic question teste-progressiva26-Q63.json.
// Keep this replay independent of optional logs and of network access.
const board = {
  outline: {
    kind: "chain",
    view: "whole",
    labels: ["450 m em 90 s", "velocidade em m/s", "velocidade em km/h"],
    values: [],
    scope: "lesson",
  },
  mode: "more",
  target: -1,
  rows: [
    {
      kind: "math",
      ink: "v = 450 m ÷ 90 s",
      speech:
        "A bicicleta percorre 450 metros em 90 segundos; para achar a velocidade, dividimos distância pelo tempo.",
      role: "setup",
    },
    {
      kind: "math",
      ink: "v = 5 m/s",
      speech:
        "Essa divisão mostra quantos metros a bicicleta percorre a cada segundo, mantendo a velocidade constante.",
      role: "method",
    },
    {
      kind: "math",
      ink: "5 m/s × 3,6 = 18 km/h",
      speech:
        "Para converter metros por segundo em quilômetros por hora, multiplicamos por 3,6, pois as unidades de tempo e distância mudam.",
      role: "method",
    },
    {
      kind: "text",
      ink: "Velocidade: 5 m/s, ou 18 km/h.",
      speech:
        "Assim, a velocidade da bicicleta é cinco metros por segundo, equivalente a dezoito quilômetros por hora.",
      role: "result",
    },
    {
      kind: "math",
      ink: "5 m/s × 90 s = 450 m",
      speech:
        "Conferindo: em 90 segundos, cinco metros por segundo totalizam os 450 metros informados no enunciado.",
      role: "verify",
    },
  ],
  check: "",
  answer: "",
};
const render = (ink) =>
  katex.renderToString(ink, {
    strict: "error",
    trust: false,
    throwOnError: true,
  });
const inspect = (
  ink,
  speech = "Convertemos a medida para a unidade solicitada.",
) => {
  const row = { kind: "math", ink, speech, role: "method" };
  const plan = { rows: [row] };
  presentFormulas(plan);
  return { row, checks: inspectSteps(plan) };
};
test("Q63 • a bicicleta conserva a velocidade e a conferência dos 450 metros", () => {
  const raw = structuredClone(board);
  for (const row of raw.rows) row.highlight = row.role === "result";
  const route = {
    format: "solve",
    tool: "math",
    stage: "start",
    move: "demonstrate",
    direction: "lesson",
    task: "lesson",
    requiresChange: true,
  };
  const plan = sequence(
    raw,
    route.format,
    route,
    { withReview: true },
    () => {},
  );
  // Read literally it does not close, read as a conversion it does. The local
  // check neither approves nor refuses it.
  assert.equal(arithmetic(raw.rows[2].ink), null);
  presentFormulas(plan);
  const checks = inspectSteps(plan);
  const rows = [plan, ...plan.sequence].map((s) => s.rows[0]);
  assert.deepEqual(
    rows.map((r) => r.speech),
    board.rows.map((r) => r.speech),
  );
  assert.match(rows[2].ink, /\\xrightarrow\{\\times 3\{,\}6\}/);
  render(rows[2].ink);
  assert.deepEqual(checks, [
    { left: 5, right: 5, ok: true, conversion: true, factor: 3.6, step: 3 },
    { left: 450, right: 450, ok: true, step: 5 },
  ]);
  const saved = structuredClone(plan);
  presentFormulas(plan);
  assert.deepEqual(inspectSteps(plan), checks);
  assert.deepEqual(plan, saved);
});
test("Conversão exata • volume, energia, duração, velocidade, área e massa", () => {
  for (const ink of [
    "2 L × 1000 = 2000 mL",
    "2 Wh · 3600 = 7200 J",
    "45 min × 60 = 2700 s",
    "18 km/h ÷ 3,6 = 5 m/s",
    "1 m² × 10000 = 10000 cm²",
    "1 kg × 1000 = 1000 g",
    "5\\,\\mathrm{m/s}\\times3{,}6=18\\,\\mathrm{km/h}",
  ]) {
    const { row, checks } = inspect(ink);
    assert.match(row.ink, /\\xrightarrow/, ink);
    assert.equal(checks.length, 1, ink);
    assert.ok(checks[0].ok && checks[0].conversion, ink);
    render(row.ink);
  }
});
test("Fator, quantidade ou dimensão errados continuam barrados, mesmo partindo de zero", () => {
  for (const ink of [
    "5 m/s × 3,6 = 17 km/h",
    "5 m/s × 3,5 = 18 km/h",
    "1 kg × 1000 = 1000 m",
    "0 kg × 5 = 0 g",
    "18 km/h ÷ 3,6 = 6 m/s",
    "5 m/s × 90 s = 449 m",
  ]) {
    const { row, checks } = inspect(ink);
    assert.doesNotMatch(row.ink, /\\xrightarrow/, ink);
    assert.ok(
      checks.some((c) => !c.ok),
      ink,
    );
  }
});
test("O revisor recalcula uma seta de conversão recebida pronta", () => {
  const { ink } = unitConversion("5 m/s × 3,6 = 18 km/h");
  for (const changed of [
    ink.replace("3{,}6", "3{,}5"),
    ink.replace("18", "19"),
    ink.replace("km/h", "kg"),
  ]) {
    assert.ok(
      inspect(changed, "").checks.some((c) => !c.ok),
      changed,
    );
  }
});
test("Multiplicações físicas mantêm o sentido literal e não são reescritas", () => {
  const literal = "5 m/s × 3,6 = 18 km/h";
  const { row, checks } = inspect(
    literal,
    "A conversa é sobre aumentar a velocidade.",
  );
  assert.equal(row.ink, literal);
  assert.ok(!checks.some((c) => c.ok));
  for (const ink of [
    "5 m/s × 2 = 36 km/h",
    "5 m/s × 90 s = 450 m",
    "2 kg × 2 = 4 kg",
  ]) {
    const got = inspect(ink);
    assert.equal(got.row.ink, ink);
    assert.ok(
      got.checks.length && got.checks.every((c) => c.ok && !c.conversion),
    );
  }
  assert.equal(unitConversion("1 2 kg × 1000 = 12000 g"), undefined);
});
