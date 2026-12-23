import assert from "node:assert/strict";
import test from "node:test";
import { evidencePlan, judge, describe } from "./review.js";
const concept = {
  state: "answer",
  steps: [
    {
      role: "concept",
      line: "Ao aquecer, o metal se dilata.",
      speech:
        "O espaço médio entre os átomos do metal aumenta quando a temperatura sobe.",
    },
    {
      role: "example",
      line: "A tampa de metal",
      speech:
        "O que muda? O diâmetro da tampa aumenta e ela se solta com mais facilidade.",
    },
    {
      role: "variation",
      line: "Nas pontes",
      speech:
        "Juntas de dilatação deixam espaço para a variação de comprimento da ponte.",
    },
  ],
  outline: { kind: "chain", labels: ["Aquecimento", "Dilatação"] },
  checks: [],
  check: "Como uma barra muda ao ser resfriada?",
  answer: "Ela se contrai.",
};
const route = { format: "explain", stage: "start" };
test("O esquema independente mantém a pergunta para o fim e valida os rótulos", () => {
  const p = evidencePlan(concept, { withReview: true }, route);
  assert.equal(p.rows[0].kind, "flow");
  assert.equal(p.rows[0].variant, "chain");
  assert.ok(!p.check);
  assert.doesNotMatch(p.sequence[0].rows[0].speech, /\?/);
  assert.equal(p.sequence.at(-1).check, concept.check);
  assert.equal(p.sequence.at(-1).expected, concept.answer);
  assert.equal(
    evidencePlan(
      { ...concept, outline: { kind: "group", labels: ["A", "<img>"] } },
      {},
      route,
    ).rows[0].kind,
    "text",
  );
});
test("Só a exibição final é auditada quando o rascunho não é candidato. Um erro ou lacuna ainda veta.", async () => {
  const p = evidencePlan(concept, { withReview: true }, route);
  for (const [consistency, coverage, expected] of [
    ["consistent", "covered", "alternative"],
    ["error", "covered", "hold"],
    ["consistent", "gap", "hold"],
  ]) {
    const api = async (_, body) => {
      const target = JSON.parse(body.input).controle;
      assert.deepEqual(Object.keys(target), ["exibicao"]);
      assert.equal(target.exibicao[0].rows[0].kind, "flow");
      return {
        answers: Object.entries({
          review: "alternative",
          consistency,
          coverage,
        }).map(([name, choice]) => ({ name, choice })),
      };
    };
    assert.equal(
      await judge(
        api,
        "O que é dilatação?",
        {},
        route,
        null,
        { ...concept, exibicao: describe(p) },
        {},
      ),
      expected,
    );
  }
});

import { voiceResult } from "./claims.js";
test("O resultado escalar é narrado antes da revisão sem esconder números divergentes", () => {
  const r = {
    role: "result",
    kind: "math",
    ink: "d/t=6\\text{ m/s}",
    speech: "Dividimos a distância pelo tempo.",
  };
  voiceResult(r);
  assert.match(r.speech, /6 metros por segundo/);
  for (const speech of [
    "O resultado é sete.",
    "São seis metros por segundo.",
    "O resultado é 9.",
  ]) {
    const x = { ...r, speech };
    voiceResult(x);
    assert.equal(x.speech, speech);
  }
  const formula = { ...r, ink: "A=2x", speech: "Esta é a forma geral." };
  voiceResult(formula);
  assert.equal(formula.speech, "Esta é a forma geral.");
});

import { proseCaption } from "./notation.js";
test("Pontuação de frases e rótulos não transforma prosa em fórmula", () => {
  for (const x of [
    "Predicado · núcleo da oração",
    "Está certo? “Muito bem!”",
    "Oceano (água) e terra",
  ])
    assert.equal(proseCaption(x), true);
  for (const x of [
    "a · b",
    "x = 6",
    "\\frac{3}{4}",
    "0{,}3",
    "\\text{Orações}",
  ])
    assert.equal(proseCaption(x), false);
});
