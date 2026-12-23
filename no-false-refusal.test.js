// Forma não é conteúdo. O verificador local só barra quando a igualdade tem
// uma única leitura e ela não fecha. Etiqueta, ordem e layout são ajustados.
import test from "node:test";
import assert from "node:assert/strict";
import { arithmetic } from "./arithmetic.js";
import { inspectSteps, presentFormulas, fallbackRows } from "./claims.js";
import { sequence } from "./teaching.js";
import { evidencePlan } from "./review.js";
import { maxNotes, validate } from "./teacher.js";

const speech = "Veja com calma o que esta linha mostra.";
const row = (ink, role = "method", said = speech) => ({
  kind: /\\|[_^{}]/.test(ink) ? "math" : "text",
  ink,
  role,
  speech: said,
  highlight: false,
  labels: [],
  values: [],
  variant: "",
});
const refused = (ink, role) => {
  const plan = { mode: "more", rows: [row(ink, role)] };
  presentFormulas(plan);
  validate(plan);
  return inspectSteps(plan).some((x) => !x.ok);
};
const right = {
  cálculo: [
    "dV = A(x) dx",
    "V = \\int_0^h A(x)\\,dx",
    "\\int_0^3 x^2 dx = [x^3/3]_0^3 = 9",
    "V'(h) = Ab/3",
    "f'(x) = 2x - 4 = 0 ⇒ x = 2",
  ],
  geometria: [
    "V = \\frac{1}{3} \\cdot 6^2 \\cdot 10 = 120\\,\\text{cm}^3",
    "V = (1/3) · 36 · 10 = 120 cm³",
    "V = \\frac{4}{3} \\cdot 3{,}14 \\cdot 3^3 = 113{,}04\\ \\mathrm{cm}^{3}",
    "A = 3,14 × 5² ≈ 78,5 cm²",
    "V = 36\\pi = 113{,}04",
    "1 m³ = 1000 L",
    "1 cm³ = 1 mL",
  ],
  física: [
    "v = 450 m ÷ 90 s = 5 m/s",
    "5 m/s × 3,6 = 18 km/h",
    "18 km/h = 18 ÷ 3,6 = 5 m/s",
    "g ≈ 9,8 m/s² ≈ 10 m/s²",
    "E = 1500 W × 2 h = 3 kWh",
    "ρ = 200 g / 100 cm³ = 2 g/cm³",
  ],
  química: ["C = 10 g / 0,5 L = 20 g/L", "M(H₂O) = 2 · 1 + 16 = 18 g/mol"],
  álgebra: ["\\log_{10} 1000 = 3", "sen 30° = 1/2 = 0,5", "3/4 = 0,75 = 75%"],
  finanças: ["M = 1000 · (1 + 0,02)^3 = 1061,21", "15% de 240 = 36"],
  geografia: ["2 cm × 50.000 = 100.000 cm = 1 km", "200 hab / 10 km² = 20 hab/km²"],
  biologia: ["AA = 25%, Aa = 50%, aa = 25%", "46 cromossomos = 23 pares"],
  português: ["de + o = do", "sujeito composto = verbo no plural"],
};
for (const [subject, lines] of Object.entries(right))
  test("não recusa linha correta de " + subject, () => {
    for (const line of lines) {
      assert.equal(refused(line), false, line);
      for (const r of fallbackRows([{ role: "method", line, speech }], "solve"))
        assert.equal(refused(r.ink), false, r.ink);
    }
  });
test("continua recusando a conta errada, com ou sem unidade", () => {
  for (const line of [
    "7 × 8 = 54",
    "7 × 8 = 54 = 56",
    "V = \\frac{1}{3} \\cdot 6^2 \\cdot 10 = 130\\,\\text{cm}^3",
    "A = 3,14 × 5² = 87,5 cm²",
    "36\\pi\\approx110{,}2",
    "1 m³ = 100 L",
    "1 kg × 1000 = 1000 m",
    "450 m ÷ 90 s = 6 m/s",
    "3 cm × 4 cm = 13 cm²",
    "5 m/s = 20 km/h",
    "15% de 240 = 38",
    "\\log_{10} 1000 = 4",
    "E = 1500 W × 2 h = 4 kWh",
  ])
    assert.equal(refused(line), true, line);
});
test("cinquenta mil não vira cinquenta na solução alternativa", () => {
  const [r] = fallbackRows(
    [{ role: "concept", line: "A cidade tem 50.000 pessoas", speech }],
    "explain",
  );
  assert.match(r.ink, /50\.000/);
  const [d] = fallbackRows(
    [{ role: "concept", line: "A massa é 0.125 do total", speech }],
    "explain",
  );
  assert.match(d.ink, /0,125/);
});
const lesson = (kind, roles) =>
  sequence(
    {
      mode: "more",
      target: -1,
      check: "",
      answer: "",
      rows: roles.map((role, i) =>
        row("Ideia número " + "abcdefg"[i], role, "Esta é a explicação da ideia " + "abcdefg"[i] + "."),
      ),
    },
    kind,
    { task: "lesson", stage: "start" },
    {},
    () => {},
  );
test("a ordem das etiquetas internas não descarta a aula", () => {
  // Ordens que os modelos produziram em ensaios gravados.
  for (const [kind, roles] of [
    ["explain", "concept concept concept method method example method"],
    ["explain", "concept concept concept concept example example example"],
    ["explain", "concept method result variation"],
    ["solve", "setup method result method verify"],
    ["solve", "method method result verify"],
  ]) {
    const plan = lesson(kind, roles.split(" "));
    assert.equal(1 + plan.sequence.length, roles.split(" ").length, roles);
  }
  // Uma resposta sem o caminho não é demonstração.
  for (const [kind, roles] of [
    ["solve", "result verify method"],
    ["solve", "setup method method"],
    ["solve", "setup method"],
  ])
    assert.throws(() => lesson(kind, roles.split(" ")), /plan/, roles);
});
test("nota repetida sai sozinha e uma solução longa cabe na lousa", () => {
  const rows = ["concept", "example", "example", "variation"].map((role, i) =>
    row("Ideia " + (i === 2 ? 1 : i), role, "Esta é a explicação número " + "abcd"[i] + "."),
  );
  const plan = sequence(
    { mode: "more", target: -1, check: "", answer: "", rows },
    "explain",
    { task: "lesson", stage: "start" },
    {},
    () => {},
  );
  assert.equal(1 + plan.sequence.length, 3);
  const long = evidencePlan(
    {
      state: "answer",
      checks: [],
      ask: "",
      check: "",
      answer: "",
      steps: [
        { role: "setup", line: "d = 450 m; t = 90 s", speech: "Temos a distância e o tempo." },
        { role: "method", line: "v = d/t; 1 m/s = 3,6 km/h", speech: "Dividimos a distância pelo tempo." },
        { role: "result", line: "v = 450/90 = 5 m/s = 18 km/h", speech: "A velocidade é cinco metros por segundo." },
        { role: "verify", line: "5 × 3,6 = 18 km/h", speech: "A conversão confirma o resultado." },
      ],
    },
    {},
    { format: "solve", task: "lesson", stage: "start" },
  );
  assert.ok(long);
  assert.ok(1 + long.sequence.length <= maxNotes);
});
// 1 fecha, 0 não fecha, "n" sem veredito, "*" qualquer um menos recusar.
const quantities = [
[1,"120 = 120\\,\\text{cm}^3"],[1,"120 = 120 cm³"],[1,"120 = 120\\,\\mathrm{cm}^{3}"],[1,"1 m³ = 1000 L"],[1,"1 cm³ = 1 mL"],[0,"1 L = 100 mL"],[0,"2 m³ = 200 L"],[1,"\\log_{10} 1000 = 3"],["n","5 m/s × 3,6 = 18 km/h"],[1,"5 m/s = 18 km/h"],[0,"5 m/s = 20 km/h"],["*","9,8 m/s² ≈ 10 m/s²"],["*","3,14 × 5² ≈ 78,5 cm²"],[0,"3,14 × 5² = 87,5 cm²"],[0,"3 × 4 = 13 cm²"],[1,"3 cm × 4 cm = 12 cm²"],[0,"3 cm × 4 cm = 13 cm²"],[0,"1 km = 100 m"],[0,"450 m ÷ 90 s = 6 m/s"],[1,"450 m ÷ 90 s = 5 m/s"],[0,"2 kg = 200 g"],[0,"1 h 30 min = 100 min"],[1,"1 h 30 min = 90 min"],[0,"7×8=54"],[1,"60 km/h × 2 h = 120 km"],[0,"60 km/h × 2 h = 130 km"],[1,"1500 W × 2 h = 3 kWh"],[0,"1500 W × 2 h = 4 kWh"],[0,"10 m × 2 = 20 km"],
[0,"10 g / 0,5 L = 0,02 g/L"],[0,"500 g / 2 L = 0,25 g/L"],[0,"20 g/L × 3 L = 60 mg"],[0,"0,9 kg/L × 2 L = 1,8 g"],[1,"20 g/L × 500 mL = 10 g"],[1,"2 kg / 4 L = 500 g/L"],[1,"10 g / 0,5 L = 20 g/L"],[1,"200 g / 100 cm³ = 2 g/cm³"],
[0,"72 km/h = 72000 m / 3600 s = 30 = 20 m/s"],[0,"2 h = 120 min = 130 = 120 min"],[0,"4 km = 4000 m = 4001 = 4000 m"],[0,"3 kg = 4000 g = 3 kg"],[0,"6 m = 7 kg = 6 m"],[0,"5 m = 5 × 10 = 500 cm"],["*","18 km/h = 18 ÷ 3,6 = 5 m/s"],["*","72 km/h = 72 ÷ 3,6 = 20 m/s"],
[0,"200 cm + 3 m = 203 m"],[1,"200 cm + 3 m = 5 m"],[0,"2 kg + 500 g = 502 kg"],[1,"2 kg + 500 g = 2,5 kg"],[0,"1 h + 30 min = 31 min"],[0,"2 m + 3 m = 5 kg"],[0,"2 m + 3 kg = 5 m"],[0,"4 × 25 cm = 100 m"],[1,"4 × 25 cm = 1 m"],[0,"12 × 30 min = 360 h"],[1,"12 × 30 min = 6 h"],["n","5 m × 100 = 500 cm"],
[1,"\\sqrt{25\\,\\text{m}^2} = 5\\,\\text{m}"],[1,"(2\\,\\text{m})^3 = 8\\,\\text{m}^3"],[1,"(5 cm)^2 = 25 cm²"],[1,"\\cos 90^\\circ = 0"],[1,"\\sin 180^\\circ = 0"],[1,"\\sin 30^\\circ = 0,5"],[1,"1200 m / 4 min = 5 m/s"],[1,"30 km / 30 min = 60 km/h"],[1,"20 g / 500 mL = 40 g/L"],[1,"2 m / 50 cm = 4"],[1,"8 h 40 min - 7 h 10 min = 1 h 30 min"],[0,"8 h 40 min - 7 h 10 min = 1 h 50 min"],[1,"2 × 1 h 30 min = 3 h"],[0,"30 m + 5 m = 35 s"],[0,"12 km / 40 cm = 30000 W"],[1,"240 km ÷ 80 km/h = 3 h"],[0,"240 km ÷ 80 km/h = 4 h"],
["n","2h = 10"],["n","3m = 12"],["n","3m + 2s = 12"],["n","5g = 50"],["n","4m - 3 = 13"],["n","2^{2}3 = 12"],[0,"5 × 90 = 449 m"],[1,"5 × 90 = 450 m"],[0,"450/90 = 6 m/s"],[1,"450/90 = 5 m/s"],[1,"15% de 240 = 36"],[0,"15% de 240 = 38"],[1,"0,25 × 100 = 25%"],[1,"3/4 = 75%"],["n","36\\pi = 113,04"],["n","36\\pi ≈ 108"],[0,"36\\pi ≈ 110,2"],[1,"36\\pi ≈ 113,1"],[1,"1.000 × 1,1 = 1.100"],[1,"1000 · (1 + 0,02)^3 = 1061,21"],[1,"3 × 10^8 m/s × 2 s = 6 × 10^8 m"],[0,"1 kg × 1000 = 1000 m"],["*","15.000 m ÷ 1.000 = 15 km"],["*","1.500.000 cm ÷ 100 = 15.000 m"],["*","540 000 cm / 100 000 = 5.4 km"],["*","2 m + 3 = 5 m"],[0,"2 m + 3 = 6 m"],[1,"100 cm = 1 m = 0,001 km"],[1,"10 km/L × 5 L = 50 km"],[0,"20 g/L × 3 L = 70 g"],[1,"3 < 5"],[1,"2 km > 1500 m"],[0,"2 km < 1500 m"],[1,"5! = 120"],[0,"\\sqrt{-4} = 2"],[1,"0,1 + 0,2 = 0,3"],[1,"17 = 3 × 5 + 2"],
[1,"1/2 h = 30 min"],[1,"3/4 L = 750 mL"],[0,"1/2 h = 20 min"],[1,"45 min = 45/60 h = 0,75 h"],[1,"18 km/h = 18/3,6 m/s = 5 m/s"],["n","2/3 = 0,666"],[1,"2/3 = 0,667"],[0,"2/3 = 0,65"],["n","\\pi × 7^2 = 154"],["n","12345 ≈ 12000"],["n","987 ≈ 1000"],[0,"12345 ≈ 15000"],["n","2 m × 3 = 6 m²"],[0,"2 m × 3 = 7 m²"],[0,"10 m × 5 m × 2 m = 100 m²"],[0,"100 m / 20 s = 5 m"],[0,"7/2 = 3"]];
test("contas com unidade: calcula com a grandeza e só recusa sem ambiguidade", () => {
  for (const [expected, line] of quantities) {
    const r = arithmetic(line);
    const got = r ? (r.ok ? 1 : 0) : "n";
    assert.ok(
      expected === got || (expected === "*" && got !== 0),
      `${line}: esperado ${expected}, obtido ${got}`,
    );
  }
});
const solve = (rows) =>
  sequence(
    { mode: "more", target: -1, check: "", answer: "", rows },
    "solve",
    { task: "lesson", stage: "start" },
    {},
    () => {},
  );
const shown = (plan) => [plan, ...plan.sequence].map((p) => p.rows[0]);
test("repetição não apaga etapa: fica a nota e fica a fala", () => {
  const same = "Fazemos a mesma operação dos dois lados.";
  const steps = shown(
    solve([
      row("2x + 3 = 11", "setup", "Queremos o valor de x."),
      row("2x = 8", "method", same),
      row("x = 4", "result", same),
      row("2 × 4 + 3 = 11", "verify", "A conferência fecha com onze."),
    ]),
  );
  assert.deepEqual(steps.map((r) => r.ink), ["2x + 3 = 11", "2x = 8", "x = 4", "2 × 4 + 3 = 11"]);
  assert.equal(new Set(steps.map((r) => r.speech)).size, 4);
  const areas = shown(
    solve([
      row("Dois retângulos de 4 por 5", "setup", "São dois retângulos iguais."),
      row("A_1 = 4 \\times 5 = 20", "method", "A primeira área é vinte."),
      row("A_2 = 4 \\times 5 = 20", "method", "A segunda área também é vinte."),
      row("A = 20 + 20", "result", "Somamos as duas e temos quarenta."),
    ]),
  );
  for (const name of ["A_1", "A_2", "A = 20"])
    assert.ok(areas.some((r) => r.ink.includes(name)), name);
  assert.ok(areas.some((r) => /segunda área/.test(r.speech)));
  const again = shown(
    solve([
      row("x + 1 = 5", "setup", "Queremos o valor de x."),
      row("x = 5 - 1", "method", "Tiramos um dos dois lados."),
      row("x = 4", "method", "Fazemos a subtração."),
      row("x = 4", "result", "Portanto a resposta é quatro."),
    ]),
  );
  assert.equal(again.at(-1).ink, "x = 4");
  assert.match(again.at(-1).speech, /subtração.*resposta é quatro/);
  assert.equal(again.at(-1).role, "result");
});
test("notação quebrada continua fora da lousa", () => {
  for (const ink of [
    "A = \\pi r^2 \\approx 78{,}5 =",
    "x = \\frac{1}{2 = 0{,}5 = y",
    "x = 2(3 + 4 = 14 = y",
    "x = 4 \\Rightarrow = y = 2",
    "2x = 4 \\Rightarrow x = = 2",
  ])
    assert.throws(
      () =>
        solve([
          row("Dados", "setup", "Estes são os dados."),
          { ...row(ink, "method", "Fazemos a conta."), kind: "math" },
          row("x = 2", "result", "Este é o resultado."),
        ]),
      /row/,
      ink,
    );
});
test("inequação e decimal com ponto chegam certos na solução alternativa", () => {
  const rows = (line) => fallbackRows([{ role: "method", line, speech }], "solve");
  const double = rows("3 <= x <= 7");
  assert.ok(double.every((r) => !/[<>]/.test(r.speech)));
  assert.ok(double.some((r) => /3/.test(r.ink) && /7/.test(r.ink)));
  assert.match(rows("81 / 8 = 10.125").at(-1).ink, /10(?:\{,\}|,)125/);
  assert.match(rows("10 × 1000 = 10.000").at(-1).ink, /10\.000/);
});
