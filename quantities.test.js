import test from "node:test";
import assert from "node:assert/strict";
import { drawnFrom, expressions, quantities, sameExpression } from "./quantities.js";
import { faithful } from "./opening.js";
import { afterOpening } from "./progressive.js";

const one = (s) => quantities(s).map((x) => x.value + " " + x.unit);
test("a mesma quantidade é lida em algarismo, por extenso e em LaTeX", () => {
  for (const [a, b] of [["200 g", "duzentos gramas"], ["5.500 W", "cinco mil e quinhentos watts"], ["2,5 h", "duas horas e meia"], ["0,5 L", "meio litro"], ["15%", "quinze por cento"], ["R$ 240,00", "duzentos e quarenta reais"], ["2,5 m", "dois vírgula cinco metros"], ["4 m/s²", "4 metros por segundo ao quadrado"], ["80 cm³", "oitenta centímetros cúbicos"], ["12.500 pessoas", "12 500 pessoas"], ["3\\,\\text{m/s}^2", "3 m/s2"]]) assert.deepEqual(one(a), one(b), a);
  assert.deepEqual(one("14h30"), ["14 h", "30 min"]);
  assert.deepEqual(one("CO2 e x_1"), []);
});
test("número trocado de grandeza, inventado ou cortado não passa; linguagem comum passa", () => {
  assert.ok(!drawnFrom("5 m/s e 25 m/s²", "um trem a 25 m/s freia com 5 m/s²"));
  assert.ok(!drawnFrom("30 lápis para 12 alunos", "12 lápis para 30 alunos"));
  assert.ok(!drawnFrom("300 m com 15 m² de frente", "300 m² e 15 m de frente"));
  assert.ok(!drawnFrom("atrito 0,3", "um corpo de 5 kg"));
  assert.ok(drawnFrom("Duas palavras parecidas", "clima e tempo"));
});
test("a mesma expressão em qualquer notação, e só inteira", () => {
  for (const [a, b] of [["x^2 - 5x + 6 = 0", "Resolva x² − 5x + 6 = 0"], ["3 \\cdot (x + 2) = 18", "Calcule 3 . (x + 2) = 18"], ["\\frac{x}{2} + 3 = 7", "Resolva x/2 + 3 = 7"], ["12 + 3 \\times 4 - 5", "Calcule 12 + 3 × 4 − 5"], ["\\frac{2}{3} \\cdot 60", "Calcule 2/3 de 60"]]) assert.ok(sameExpression(a, b), a + " | " + expressions(a) + " | " + expressions(b));
  for (const [a, b] of [["2x + 6 = 14", "Resolva 2x + 6 = 14x - 30"], ["5x + 6 = 0", "Resolva x² - 5x + 6 = 0"], ["3x + 12 = 0", "Resolva -3x + 12 = 0"], ["2x + 15 = 15", "Resolva 2x + 15 = 150"]]) assert.ok(!sameExpression(a, b), a);
});
test("exercício falado abre pelo enunciado do mesmo jeito que o escrito", () => {
  for (const [q, quadro] of [
    ["Um bloco tem duzentos gramas e ocupa oitenta centímetros cúbicos. Qual é a densidade?", "Bloco: 200 g em 80 cm³. Densidade em g/cm³"],
    ["Um chuveiro de cinco mil e quinhentos watts ligado em duzentos e vinte volts puxa quantos amperes?", "Chuveiro: 5.500 W, 220 V. Corrente em amperes"],
    ["Um ônibus anda cento e oitenta quilômetros em duas horas e meia. Qual a velocidade média?", "Ônibus: 180 km em 2,5 h. Velocidade média em m/s"],
    ["Se eu colocar mil reais a dois por cento ao mês, quanto tenho em três meses", "R$ 1.000 a 2% ao mês. Total em 3 meses"],
    ["Qual é a energia cinética de uma moto de duzentos quilos a vinte metros por segundo?", "Moto: 200 kg a 20 m/s. Energia cinética"],
  ]) assert.ok(faithful({ tipo: "text", quadro, fala: "A situação está acontecendo e queremos descobrir o que se pede." }, q), quadro);
});
test("depois da abertura sai só a linha que repete os dados, nunca a que traz relação, sinal ou letra", () => {
  const opening = { row: { role: "setup", kind: "text", ink: "Trem a 25 m/s, freia com 5 m/s². Tempo até parar", speech: "O trem vem a 25 e freia." } };
  const keep = (ink, kind = "text") => afterOpening([{ role: "setup", kind, ink }], opening).length === 1;
  assert.ok(!keep("a) Trem: velocidade inicial 25 m/s; velocidade final 0 m/s; frenagem 5 m/s²."));
  assert.ok(keep("a = -5\\,\\text{m/s}^2", "math"));
  assert.ok(keep("v = v_0 + a t", "math"));
  assert.ok(keep("O carro da frente está a 40 m"));
});
