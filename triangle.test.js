import test from "node:test";
import { illustrate } from "./aid.js";
import assert from "node:assert/strict";
import { metricTriangle } from "./triangle.js";
import { corner } from "./geometry.js";

// Minimal regression from a-visual25-Q54.json, without the original call data.
const row = Object.freeze({
  kind: "geometry",
  variant: "polygon",
  ink: "Poste, chão e cabo de 13 m",
  speech:
    "O poste e o chão formam um ângulo reto; o cabo inclinado é a hipotenusa. Os cinco metros vão da base até onde o cabo toca o chão.",
  highlight: false,
  labels: Object.freeze(["C", "B", "A"]),
  values: Object.freeze([20, 20, 80, 20, 20, 80]),
  role: "setup",
});
const blank = { ...row, ink: "", speech: "" };
const d = (q, i, j) =>
  Math.hypot(
    q.values[2 * i] - q.values[2 * j],
    q.values[2 * i + 1] - q.values[2 * j + 1],
  );
const near = (x, y) => assert.ok(Math.abs(x - y) < 1e-8, x + " ≠ " + y);
test("Q54 preserva os nomes, o ângulo e as informações da primeira etapa, sem revelar o valor calculado", () => {
  const question =
    "Um cabo de 13 metros liga o topo de um poste vertical ao chão plano, a cinco metros da base. Faça um desenho e calcule a altura do poste.";
  const q = metricTriangle(row, question, [
    row,
    { role: "method", ink: "13^2=5^2+h^2" },
    { role: "result", ink: "h=12\\text{ m}" },
  ]);
  assert.notEqual(q, row);
  assert.equal(corner(q.values), 0);
  near(d(q, 0, 1) / d(q, 0, 2), 5 / 12);
  near(d(q, 1, 2) / d(q, 0, 1), 13 / 5);
  assert.deepEqual({ ...q, values: row.values }, row);
  assert.ok(q.values[2] > q.values[0] && q.values[5] > q.values[1]);
  assert.equal(metricTriangle(q, question), q);
});
test("comprimentos nomeados dão a escala usando ambas as pernas ou uma delas e a hipotenusa", () => {
  const cases = [
    ["Base de 80 cm e altura de 1,5 m.", 8 / 15],
    [
      "Triângulo retângulo. O cateto horizontal mede 6 cm e a hipotenusa mede 10 cm.",
      0.75,
    ],
    [
      "A hipotenusa mede vinte e cinco metros, o cateto vertical mede 7 metros.",
      24 / 7,
    ],
    [
      "Catetos horizontal e vertical medem 8 e 15 centímetros, respectivamente.",
      8 / 15,
    ],
    [
      "Catetos vertical e horizontal valem, respectivamente, 24 m e 7 m.",
      7 / 24,
    ],
    [
      "A escada de 5 metros está encostada na parede e sua base fica a 3 metros do muro.",
      3 / 4,
    ],
    [
      "No triângulo, medi 5 metros na vertical e 13 metros no lado inclinado.",
      12 / 5,
    ],
    ["BC mede 16 e CA mede 30.", 8 / 15],
    ["O cateto AC mede 2,4 e a hipotenusa AB mede 2,5.", 7 / 24],
    ["O cabo de 17 m chega ao chão a oito metros da base.", 8 / 15],
  ];
  for (const [question, ratio] of cases) {
    const q = metricTriangle(blank, question, [row]);
    assert.notEqual(q, blank, question);
    near(d(q, 0, 1) / d(q, 0, 2), ratio);
  }
});
test("permutações, reflexões e rotações com lados nomeados preservam orientação e centro", () => {
  const examples = [
    { labels: ["B", "A", "C"], values: [15, 80, 85, 10, 85, 80] },
    { labels: ["B", "A", "C"], values: [20, 60, 60, 80, 50, 50] },
  ];
  for (const data of examples) {
    const t = { ...blank, ...data };
    const q = metricTriangle(t, "BC mede 5 e AC mede 12.");
    assert.equal(corner(q.values), 2);
    near(d(q, 0, 2) / d(q, 1, 2), 5 / 12);
    for (let i = 0; i < 2; i++) {
      const vec = (p) => [
        p.values[i * 2] - p.values[4],
        p.values[i * 2 + 1] - p.values[5],
      ];
      const [a, b] = vec(t),
        [x, y] = vec(q);
      near(a * y - b * x, 0);
      assert.ok(a * x + b * y > 0);
      const mid = (p) => {
        const values = [p.values[i], p.values[2 + i], p.values[4 + i]];
        return (Math.min(...values) + Math.max(...values)) / 2;
      };
      near(mid(t), mid(q));
    }
  }
});
test("não cria medida a partir de números soltos, conta posterior, alternativa, contradição ou razão impossível", () => {
  for (const question of [
    "As opções são 5, 12 e 13 metros. Mostre a altura.",
    "Os catetos medem 5 e 12. Determine a hipotenusa.",
    "O cateto horizontal mede 5 cm, descubra a altura.",
    "Um cabo de 13 metros está ao lado de um poste de 5 metros.",
    "Há 13 pessoas na sala. A base mede 5 m.",
    "A base vale 8 e a hipotenusa vale 7.",
    "A base vale 5 e a altura vale 12, mas a hipotenusa vale 17.",
    "Base de 5 cm, base de 7 cm e altura de 12 cm.",
    "Base igual a 5/3 e altura de 12.",
    "Um cone tem altura de 12 m e base de 5 m.",
    "A hipotenusa CB mede 5 e a altura mede 12.",
    "Base de 5 m e altura relativa à hipotenusa de 8 m.",
    "Triângulos com base de 5 m e altura de 8 m.",
    "A base mede cinco metros e a altura mede 65 graus.",
    "O cateto horizontal mede 5 ou 7 e o vertical mede 12.",
    "Um cabo de 13 metros liga o topo do poste ao chão inclinado a 5 metros da base.",
  ]) {
    assert.equal(
      metricTriangle(blank, question, [
        {
          role: "result",
          ink: "5^2+12^2=13^2",
          speech: "O lado vertical é de 12 metros.",
        },
      ]),
      blank,
      question,
    );
  }
  for (const other of [
    { kind: "bars" },
    { variant: "circle" },
    { values: [20, 20, 80, 30, 30, 80] },
    { values: [10, 10, 30, 30] },
    { values: [20, 20, 80, 20, 30, NaN] },
  ]) {
    const t = { ...blank, ...other };
    assert.equal(metricTriangle(t, "A base mede 5 e a altura mede 12."), t);
  }
});

test("o desenho explícito e o apoio lateral herdam a mesma proporção em cada passo", () => {
  const question =
    "Um cabo de 13 metros liga o topo de um poste vertical ao chão plano, a cinco metros da base.";
  const next = {
    kind: "text",
    ink: "Medidas",
    speech: "Compare os dois comprimentos.",
  };
  const outline = {
    kind: "polygon",
    labels: row.labels,
    values: row.values,
    scope: "lesson",
  };
  for (const first of [{ ...row }, { ...next }]) {
    const plan = {
      block: "solve",
      rows: [first],
      sequence: [{ rows: [{ ...next }] }],
    };
    illustrate(plan, first.kind === "text" ? outline : null, question);
    for (const line of [first, plan.sequence[0].rows[0]]) {
      const q = line.aid ?? line;
      near(d(q, 0, 1) / d(q, 0, 2), 5 / 12);
      assert.deepEqual(q.labels, row.labels);
    }
  }
});
