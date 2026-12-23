// Fórmula dita por gente: nunca código, nunca unidade virando multiplicação.
import test from "node:test";
import assert from "node:assert/strict";
import { numeral, verbalNumber } from "./claims.js";
import { typeset } from "./notation.js";
import { aloud, markup, pronounceable } from "./aloud.js";
const cases = {
  "t^2 = \\frac{40}{9{,}8}": "Aqui, t ao quadrado é 40 dividido por 9,8.",
  "\\frac{40}{9,8} = \\frac{200}{49}": "40 dividido por 9,8 é igual a 200 dividido por 49.",
  "M(H_{2}O) = 2 \\times 1 + 16": "Aqui, M de H2O é igual a 2 vezes 1 mais 16.",
  "M(\\mathrm{H_2O}) = 2(1)+16": "Aqui, M de H2O é igual a 2 vezes 1 mais 16.",
  "m = 180 g": "Aqui, m vale 180 g.",
  "g = 9{,}8 m/s^{2}": "Aqui, g vale 9,8 m/s².",
  "h = 12\\,\\text{m};\\quad g = 10\\,\\text{m/s}^2;\\quad v_0 = 0": "Aqui, h vale 12 m, g vale 10 m/s² e v 0 vale 0.",
  "\\Delta = b^2 - 4ac": "Delta é b ao quadrado menos 4 vezes a vezes c.",
  "10\\% = 10/100": "10 por cento é igual a 10 dividido por 100.",
  "\\mathrm{CH_4 + 2O_2 \\rightarrow CO_2 + 2H_2O}": "CH4 mais 2O2 produz CO2 mais 2H2O.",
  "x > 3": "Aqui, x é maior que 3.",
  "2\\,x = 4": "2 vezes x é igual a 4.",
  "P = 2(a + b)": "Aqui, P é 2 vezes o resultado de a mais b.",
  "C = \\frac{5}{9}(F - 32)": "Aqui, C é 5 dividido por 9 vezes o resultado de F menos 32.",
  "x = 5 - (3 - 1)": "Aqui, x é 5 menos o resultado de 3 menos 1.",
  "M = 1000 \\cdot (1 + 0{,}1)^2": "Aqui, M é 1000 vezes o quadrado do resultado de 1 mais 0,1.",
  "s = s_0 + v_0 t + \\frac{at^2}{2}": "Aqui, s é s 0 mais v 0 vezes t mais a vezes t ao quadrado dividido por 2.",
  "a = \\sqrt[3]{27}": "Aqui, a é a raiz cúbica de 27.",
  "f(2) = 5": "Aqui, f de 2 é igual a 5.", "P(A) = \\frac{1}{2}": "Aqui, P de A é meio.",
  "\\log_2 8 = 3": "Logaritmo de 8 na base 2 é igual a 3.", "Fe = 56": "Fe é 56.", "pH = 7": "Aqui, pH é 7.", "a_n = a_1 + (n-1)r": "Aqui, a n é a 1 mais o produto de n menos 1 por r.",
  "M = C(1+i)^t": "Aqui, M é C vezes a potência de base 1 mais i e expoente t.", "U = Ri": "Aqui, U é R vezes i.", "Q = mL": "Aqui, Q é m vezes L.", "A = 180º - 150º": "Aqui, A é 180 graus menos 150 graus.",
  "T = 20°C + 5°C": "Aqui, T é 20 graus Celsius mais 5 graus Celsius.", "\\operatorname{sen} 30^{\\circ} = 0{,}5": "Seno de 30 graus é igual a 0,5.",
  "\\Delta = (-5)^2 - 4 \\cdot 6": "Delta é menos 5 entre parênteses, ao quadrado, menos 4 vezes 6.", "1^{\\text{o}} \\text{mês} = 2": "1º mês é igual a 2.",
  "R = 10 \\Omega": "Aqui, R vale 10 ohms.",
};
test("qualquer fórmula escolar vira frase, com unidade, substância e porcentagem", () => {
  for (const [tex, said] of Object.entries(cases)) assert.equal(aloud(typeset(tex)), said, tex);
});
test("o que não sabe dizer inteiro não é dito pela metade", () => {
  for (const tex of ["[H^+] = 10^{-3}", "Ca^{2+}", "\\begin{matrix}1\\end{matrix}", "\\cos^2 x + \\sin^2 x = 1", "|x| = 3", "n! = 6", "\\frac{1}", "x_", ""])
    assert.equal(aloud(tex), null, tex);
});
test("a fala nunca carrega código de fórmula, seja quem for o autor", () => {
  const row = (speech, ink = "t^2 = \\frac{40}{10}", kind = "math") => ({ kind, ink, speech });
  for (const s of ["T^2 é igual a \\frac{40}{9,8}", "Temos \\sqrt{4} aqui", "O valor \\(x^2\\) cresce", "Logo $v_0$ é zero"]) {
    for (const kind of ["math", "text"]) {
      const said = pronounceable(row(s, kind === "math" ? "t^2 = \\frac{40}{10}" : "Uma nota", kind));
      assert.doesNotMatch(said, markup, said);
      assert.doesNotMatch(said, /null|undefined/);
    }
  }
  const plain = "A pedra leva 2,02 segundos (quase dois) e custa R$ 20,00.";
  assert.equal(pronounceable(row(plain)), plain);
});
test("número por extenso de qualquer tamanho vale o mesmo que em algarismos", () => {
  const all = {
    "cinco mil e quinhentos": 5500, "mil e cem": 1100, "dois mil e quatrocentos": 2400, "mil": 1000,
    "duzentos e quarenta": 240, "duas mil duzentas e vinte e duas": 2222, "trezentos mil": 300000,
    "um milhão e duzentos mil": 1200000, "três": 3, "zero": 0, "cento e um": 101, "vinte e três": 23,
    "cinquenta mil e dois": 50002, "dezesseis": 16, "cem mil": 100000, "cento e vinte e cinco": 125,
  };
  for (const [s, n] of Object.entries(all)) assert.equal(verbalNumber(s), n, s);
  for (const s of ["três e cinco", "vinte e trinta", "cinco e quinhentos", "água", "", "dez e um", "5"])
    assert.equal(verbalNumber(s), null, s);
  // Lado a lado continuam sendo dois números.
  assert.deepEqual(numeral(["três", "e", "cinco"]), { value: 3, end: 1 });
  assert.deepEqual(numeral(["5", "mil", "e", "500", "watts"]), { value: 5500, end: 4 });
  assert.equal(numeral(["5", "500"]), null);
  assert.deepEqual(numeral(["vinte", "três", "vezes"]), { value: 20, end: 1 });
  assert.deepEqual(numeral(["cem", "duas", "lâmpadas"]), { value: 100, end: 1 });
  assert.deepEqual(numeral(["cem", "e", "cinquenta"]), { value: 100, end: 1 });
});
test("limite, integral, soma, derivada e parênteses são ditos como um professor diz", () => {
  for (const [tex, said] of [
    ["\\int_0^h A(y)\\,dy = 1", /integral, de 0 até h, de A de y/],
    ["f'(3) = \\lim_{h \\to 0} \\frac{(3+h)^2 - 9}{h}", /f linha de 3 é igual ao limite, com h tendendo a 0, da fração com .* em cima e h embaixo/],
    ["S = \\sum_{i=1}^{n} f(x_i)", /a soma, com i de 1 até n, de f de x i/],
    ["\\frac{x+1}{2} + 3 = 7", /a fração com x mais 1 em cima e 2 embaixo mais 3/],
    ["f(x+1) = 3", /f calculada em x mais 1/],
    ["v(t+2) = 5", /v calculada em t mais 2/],
    ["-(-3) = 3", /Menos menos 3 é igual a 3/],
    ["K = \\frac{[C][D]}{[A]}", /concentração de C vezes concentração de D/],
    ["\\frac{3}{4} \\text{ de } 20 = 15", /^3 quartos de 20/],
    ["v = 36 km/h", /36 km\/h/],
    ["AaBb", /^AaBb/],
    ["F = G(M+m)", /G vezes o resultado de M mais m/],
  ]) {
    assert.match(aloud(tex) || "", said, tex);
    assert.doesNotMatch(aloud(tex), markup);
    assert.doesNotMatch(aloud(tex), / de o | de a | a o |, *[.,]/);
  }
});
