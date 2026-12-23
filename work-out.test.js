// Todo cálculo aparece aos poucos, em qualquer matéria: a relação, os números
// no lugar das letras, uma operação por vez e só então o resultado.
import test from "node:test";
import assert from "node:assert/strict";
import { between, workOut } from "./work-out.js";
import { arithmetic } from "./arithmetic.js";
import { sequence } from "./teaching.js";
import { compactSchema, unpackConstruction } from "./compact.js";
import { gradual, pedagogy } from "./pedagogy.js";
import { maxNotes } from "./teacher.js";
import { apart, expandEqualities } from "./math-steps.js";
import { openSigns } from "./work-out.js";

const note = (ink, role = "method", speech = "Explicação de " + ink + ".") => ({
  kind: "math",
  ink,
  role,
  speech,
  highlight: role === "result",
  labels: [],
  values: [],
  variant: "",
});
const inks = (rows, kind = "solve") => workOut(rows, maxNotes, kind).map((r) => r.ink);
const lesson = (given, rule, answer) => [
  note(given, "setup"),
  note(rule),
  note(answer, "result"),
];
test("da fórmula ao resultado, com os números e as operações no caminho", () => {
  for (const [subject, rows, expected] of [
    ["geometria", lesson("A_b = 36", "V = \\frac{1}{3} A_b h", "V = 120\\,\\text{cm}^3").toSpliced(1, 0, note("h = 10", "setup")),
      ["V = \\frac{1}{3} \\cdot 36 \\cdot 10", "V = 12 \\cdot 10"]],
    ["física", lesson("m = 2\\text{ kg},\\ v = 3\\text{ m/s}", "E = \\frac{m v^2}{2}", "E = 9\\text{ J}"),
      ["E = \\frac{2 \\cdot 3^{2}}{2}", "E = \\frac{2 \\cdot 9}{2}", "E = \\frac{18}{2}"]],
    ["química", lesson("m = 36\\text{ g},\\ M = 18\\text{ g/mol}", "n = \\frac{m}{M}", "n = 2\\text{ mol}"),
      ["n = \\frac{36}{18}"]],
    ["finanças", lesson("C = 1000,\\ i = 0{,}02,\\ t = 3", "M = C(1+i)^t", "M = 1061{,}21"),
      ["M = 1000 \\cdot (1 + 0{,}02)^{3}", "M = 1000 \\cdot 1{,}02^{3}",
        // A potência também é uma conta: 1,02 ao cubo não fica pulado.
        "M = 1000 \\cdot 1{,}061208"]],
    ["círculo", lesson("r = 5", "A = \\pi r^{2}", "A \\approx 78{,}5\\text{ cm}^2"),
      ["A = \\pi \\cdot 5^{2}", "A = 25\\pi"]],
  ]) {
    const out = workOut(rows, maxNotes, "solve");
    const at = out.length - 1 - expected.length;
    assert.deepEqual(out.slice(at, -1).map((r) => r.ink), expected, subject);
    // O que o modelo escreveu continua todo lá, na mesma ordem.
    assert.deepEqual(out.filter((r) => rows.includes(r)), rows, subject);
    assert.equal(out.at(-1).role, "result");
    assert.match(out[at].speech, /^Trocamos as letras pelos números: .* vale /);
  }
});
test("abre a conta já escrita, uma operação por linha", () => {
  assert.deepEqual(inks([note("\\frac{6+8+10}{3} = 8", "result")]), [
    "\\frac{6+8+10}{3} = \\frac{24}{3}",
    "\\frac{24}{3} = 8",
  ]);
  assert.deepEqual(between("\\frac{1}{3} \\cdot 6^2 \\cdot 10").map((s) => s.tex), [
    "\\frac{1}{3} \\cdot 36 \\cdot 10",
    "12 \\cdot 10",
  ]);
  assert.deepEqual(between("\\sqrt{169-25}")[0].words, ["169 menos 25 é 144"]);
  assert.deepEqual(between("(-3)^2 - 4\\cdot 1\\cdot 2")[0].words[0], "menos 3, ao quadrado, é 9");
});
test("não inventa: resultado errado, valor ausente, unidade diferente ou conta já aberta", () => {
  for (const rows of [
    lesson("b = 5,\\ h = 4", "A = \\frac{b h}{2}", "A = 12"),
    lesson("b = 5", "A = \\frac{b h}{2}", "A = 10"),
    lesson("b = 50\\text{ cm},\\ h = 4\\text{ m}", "A = b h", "A = 2\\text{ m}^2"),
    lesson("d = 450,\\ t = 90", "v = \\frac{450}{90}", "v = 5"),
    [note("7 \\cdot 8 = 54", "result")],
    [note("2x + 3 = 11", "setup"), note("2x = 8"), note("x = 4", "result")],
    [note("2 \\cdot 4 + 3 = 11", "verify")],
    [note("dV = A(x)\\,dx"), note("V = \\int_0^h A(x)\\,dx", "result")],
  ])
    assert.deepEqual(inks(rows), rows.map((r) => r.ink));
});
test("a lousa nunca passa do limite e cada linha acrescentada fecha", () => {
  let seed = 7;
  const pick = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const value = () => [1, 2, 3, 4, 5, 6, 8, 10, 12, 15, 0.5, 1.5, 2.25, 100][pick(14)];
  const rules = [
    ["a b c", (a, b, c) => a * b * c],
    ["\\frac{a b}{c}", (a, b, c) => (a * b) / c],
    ["a + b c", (a, b, c) => a + b * c],
    ["\\frac{a b^{2}}{2} + c", (a, b, c) => (a * b * b) / 2 + c],
    ["(a + b) c", (a, b, c) => (a + b) * c],
    ["\\frac{a + b + c}{3}", (a, b, c) => (a + b + c) / 3],
    ["a - b^{2} + 4 c", (a, b, c) => a - b * b + 4 * c],
    ["\\frac{a}{b} - \\frac{c}{4}", (a, b, c) => a / b - c / 4],
  ];
  const tex = (x) => String(+x.toFixed(4)).replace(".", "{,}");
  let opened = 0;
  for (let i = 0; i < 4000; i++) {
    const [rule, f] = rules[pick(rules.length)];
    const [a, b, c] = [value(), value(), value()];
    const rows = [
      note(`a = ${tex(a)},\\ b = ${tex(b)},\\ c = ${tex(c)}`, "setup"),
      note("S = " + rule),
      note("S = " + tex(f(a, b, c)), "result"),
    ];
    const out = workOut(rows, maxNotes, "solve");
    assert.ok(out.length <= maxNotes);
    assert.deepEqual(out.filter((r) => rows.includes(r)), rows);
    const added = out.filter((r) => !rows.includes(r));
    if (added.length) opened++;
    for (const r of added) {
      const right = r.ink.slice(4);
      assert.notEqual(arithmetic(right + " = " + rows[2].ink.slice(4))?.ok, false, r.ink);
      const real = right
        .replace(/\\frac\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}\{([^{}]*(?:\{[^{}]*\}[^{}]*)*)\}/g, "(($1)/($2))")
        .replace(/\{,\}/g, ".")
        .replace(/\\cdot/g, "*")
        .replace(/\\div/g, "/")
        .replace(/\^\{([^{}]*)\}/g, "**$1");
      assert.ok(Math.abs(Function("return " + real)() - f(a, b, c)) < 1e-3, `${r.ink} | ${real}`);
      assert.ok(r.speech.length <= 300 && !/[?<>\\]/.test(r.speech));
    }
  }
  assert.ok(opened > 3000, String(opened));
});
test("a regra vale para a voz, o quadro e os dois autores, e o exemplo tem espaço para a conta", () => {
  assert.ok(pedagogy.includes(gradual));
  const { application } = compactSchema("explain", { guided: true, integral: true }).properties;
  assert.equal(application.minItems, 2);
  const one = { ink: "x = 1", speech: "Vale um.", kind: "math" };
  const base = { opening: one, relation: one, reasoningSteps: [one], conclusion: one };
  for (const [data, n] of [[[one, one], 2], [one, 1]])
    assert.equal(
      unpackConstruction({ ...base, application: data }).rows.filter((r) => r.role === "verify").length,
      n,
    );
});
test("no fluxo completo, a aula sai gradual e pronta para a lousa", () => {
  const plan = sequence(
    {
      mode: "more",
      target: -1,
      check: "",
      answer: "",
      rows: [
        note("r = 3\\text{ cm},\\ h = 10\\text{ cm}", "setup", "O cilindro tem raio três e altura dez."),
        note("V = \\pi r^2 h", "method", "O volume é a área da base vezes a altura."),
        note("V = 90\\pi\\text{ cm}^3", "result", "O volume é noventa pi centímetros cúbicos."),
        note("90\\pi \\div 10 = 9\\pi", "verify", "Dividindo pela altura voltamos à área da base."),
      ],
    },
    "solve",
    { task: "lesson", stage: "start" },
    {},
    () => {},
  );
  const steps = [plan, ...plan.sequence].map((p) => p.rows[0]);
  assert.ok(steps.some((r) => r.ink === "V = \\pi \\cdot 3^{2} \\cdot 10"));
  assert.ok(steps.some((r) => r.ink === "V = 9 \\cdot 10\\pi"));
  assert.equal(new Set(steps.map((r) => r.speech)).size, steps.length);
  assert.ok(steps.length <= maxNotes);
});

test("o sinal ± são duas contas, uma de cada vez, com a fala de cada operação", () => {
  const r = (ink, role = "method") => ({ kind: "math", ink, role, speech: "Fala do autor.", highlight: role === "result" });
  const open = (...rows) =>
    workOut(expandEqualities(openSigns(rows.flatMap(apart), maxNotes)), maxNotes, "solve");
  const same = [
    [r("x = (5 ± √1)/2;   x₁ = 3, x₂ = 2", "result")],
    [r("x = \\frac{5 \\pm \\sqrt{1}}{2}"), r("x_1 = 3"), r("x_2 = 2", "result")],
    [r("x = \\frac{5 \\pm 1}{2}"), r("x = 2 \\text{ ou } x = 3", "result")],
  ];
  for (const rows of same) {
    const out = open(...rows);
    assert.equal(out.length, 7, out.map((x) => x.ink).join(" | "));
    assert.match(out[1].speech, /sinal de mais: 5 mais 1/);
    assert.match(out[3].ink, /= 3$/);
    assert.match(out[4].speech, /sinal de menos: 5 menos 1/);
    assert.match(out[6].ink, /= 2$/);
    assert.equal(new Set(out.map((x) => x.speech)).size, 7);
    assert.ok(out.every((x) => !("brief" in x)));
    for (const x of out.slice(1)) assert.ok(/sinal|é \d/.test(x.speech), x.speech);
  }
  // Uma resposta que não sai da conta não é apresentada.
  assert.throws(() => open(r("x = (5 ± 1)/2"), r("x₁ = 3, x₂ = 7", "result")), /row/);
  // Sem conta exata, fica como o autor escreveu.
  const kept = [r("x = \\frac{5 \\pm \\sqrt{7}}{2}"), r("x_1 = 3{,}82, x_2 = 1{,}18", "result")];
  assert.equal(open(...kept).length, 2);
  // Dados do enunciado continuam juntos.
  for (const ink of ["a = 1, b = −5, c = 6", "P = 5500\\text{ W};\\quad U = 220\\text{ V}", "m = 3,5 kg, a = 2 m/s²", "p = 240;\\quad d = 15\\%", "t=50\\,\\text{s},\\quad d_1=170\\,\\text{m}", "C = R\\$ 1000, i = 2\\%"])
    assert.equal(open(r(ink, "setup")).length, 1, ink);
});
test("sinais e soluções duplas: nunca '--', nunca uma igualdade cortada ao meio", () => {
  const r = (ink, role = "method") => ({ kind: "math", ink, role, speech: "Fala do autor.", highlight: false });
  const open = (...rows) =>
    workOut(expandEqualities(openSigns(rows.flatMap(apart), maxNotes)), maxNotes, "solve");
  for (const ink of ["-3 \\cdot (-4) = 12", "-2 \\cdot (-5) - 3 = 7", "-(2-6) = 4", "-\\frac{-12}{4} = 3", "-(2+3) = -5"]) {
    const out = open(r(ink));
    for (const x of out) assert.doesNotMatch(x.ink, /--|(-\d+) = \1$/, x.ink);
    assert.equal(new Set(out.map((x) => x.ink)).size, out.length);
  }
  for (const ink of ["x = 3 \\text{ ou } x = -3", "x = 3 ou x = -3", "x_1 = 3 e x_2 = -3"])
    assert.deepEqual(open(r(ink)).map((x) => x.ink), [ink]);
  assert.deepEqual(open(r("x - 2 = 0 \\text{ ou } x - 3 = 0")).map((x) => x.ink), ["x - 2 = 0", "x - 3 = 0"]);
  // Bhaskara já escrita sinal por sinal não é mexida nem recusada.
  const done = ["x = \\frac{5 \\pm 1}{2}", "x_1 = \\frac{5+1}{2}", "x_1 = 3", "x_2 = \\frac{5-1}{2}", "x_2 = 2"];
  const kept = open(...done.map((x) => r(x))).map((x) => x.ink);
  for (const ink of done) assert.ok(kept.includes(ink), ink + " em " + kept.join(" | "));
  // Decimal errada é barrada, arredondada fica.
  assert.throws(() => open(r("x = \\frac{7 \\pm 3}{4}"), r("x_1 = 2,5; x_2 = 1,5", "result")), /row/);
  assert.equal(open(r("t = \\frac{20 \\pm 14,1}{2}"), r("t_1 = 17, t_2 = 3", "result")).length, 2);
});
