import test from "node:test";
import assert from "node:assert/strict";
import katex from "katex";
import { schoolFormula } from "./school-notation.js";
import { outerEqualities } from "./notation.js";
import { fallbackRows, inspectSteps, presentFormulas } from "./claims.js";
import { evidencePlan } from "./review.js";
import { sequence } from "./teaching.js";

const sample = "−R até R : V = integral pi(R² − x²) dx";
const speech = "Somamos as contribuições ao longo do intervalo indicado.";
const input = (s) => ({ line: s, speech, role: "concept" });
const html = (s) =>
  katex.renderToString(s, {
    throwOnError: true,
    trust: false,
    strict: "error",
    maxExpand: 60,
    maxSize: 5,
    displayMode: true,
  });
const assertIntegral = (tex) => {
  assert.match(tex, /\\int_\{-R\}\^\{R\}/);
  assert.match(tex, /\\pi\s*\(R\^\{2\}\s*-\s*x\^\{2\}\)/);
  assert.match(tex, /\\mathrm\{d\}x$/);
  assert.doesNotMatch(tex, /integral|até|\\text/);
  assert.match(html(tex), /∫/);
};
test("a legenda do print vira uma integral completa no controle e nas linhas e figuras do quadro", () => {
  const plan = evidencePlan(
    { state: "answer", steps: [input(sample)], checks: [] },
    { withReview: true },
    { stage: "start", format: "brief" },
  );
  assert.equal(plan.rows[0].kind, "math");
  assertIntegral(plan.rows[0].ink);
  assert.equal(plan.rows[0].speech, speech);
  const other = {
    rows: [{ kind: "math", ink: sample, speech }],
    sequence: [
      { rows: [{ kind: "text", ink: sample, speech }] },
      {
        rows: [
          {
            kind: "drawing",
            ink: "Integração",
            actions: [
              { op: "math", text: sample },
              { op: "text", text: "Faça o cálculo no intervalo." },
            ],
          },
        ],
      },
    ],
  };
  presentFormulas(other);
  assertIntegral(other.rows[0].ink);
  assert.equal(other.sequence[0].rows[0].kind, "math");
  assertIntegral(other.sequence[0].rows[0].ink);
  assertIntegral(other.sequence[1].rows[0].actions[0].text);
  assert.equal(
    other.sequence[1].rows[0].actions[1].text,
    "Faça o cálculo no intervalo.",
  );
  const before = JSON.stringify(other);
  presentFormulas(other);
  assert.equal(JSON.stringify(other), before);
});
test("preserva variáveis, limites, sinais, diferenciais e argumentos diferentes", () => {
  for (const [original, re] of [
    [
      "C = integral de 0 até 2 de t³ dt",
      /\\int_\{0\}\^\{2\} t\^\{3\}\\,\\mathrm\{d\}t/,
    ],
    ["integral de f(y) dy de -2 a 7", /\\int_\{-2\}\^\{7\} f\(y\)/],
    ["P=∫[0;5] cos(t) dt", /\\int_\{0\}\^\{5\} \\cos/],
    ["I = integral de 0,5 até 1,5 x² dx", /\\int_\{0\{,\}5\}\^\{1\{,\}5\}/],
    [
      "Q = integral sen(θ) dθ",
      /\\int \\sin\s*\(\\theta\s*\)\\,\\mathrm\{d\}\\theta/,
    ],
    ["L=lim x→0 sen(x)/x", /\\lim_\{x\\to 0\} \\sin/],
    ["d = √(a²+b²)", /\\sqrt\{a\^\{2\}\+b\^\{2\}\}/],
    ["E=mc²", /mc\^\{2\}/],
    ["n₁=10⁻²", /n_\{1\}=10\^\{-2\}/],
  ]) {
    const tex = schoolFormula(original);
    assert.match(tex, re, original);
    assert.ok(html(tex));
  }
});
test("o índice do somatório não divide a fórmula em passos nem libera igualdades extras", () => {
  for (const src of [
    "S=∑_{i=1}^n i²",
    "S=\\sum_{i=1}^{n} i^2",
    "S=somatório de i=1 até n de i²",
    "P=produtório de i=1 a n de i",
  ]) {
    const rows = fallbackRows([input(src)], "brief");
    assert.equal(rows.length, 1);
    const tex = rows[0].ink;
    assert.equal(outerEqualities(tex), 1);
    assert.equal(outerEqualities(tex + "=4"), 2);
    assert.match(tex, /\\(?:sum|prod)_\{i=1\}/);
    const p = sequence(
      { mode: "more", rows },
      "evidence",
      { task: "lesson" },
      {},
    );
    assert.equal(p.rows[0].ink, tex);
    assert.ok(html(tex));
  }
  assert.equal(outerEqualities("2=3=5"), 2);
});
test("KaTeX canônica fica íntegra e a verificação numérica ainda veta uma conta falsa", () => {
  for (const tex of [
    "\\int_{a}^{b} f(x)\\,dx",
    "\\lim_{x\\to 0}\\frac{\\sin x}{x}",
    "\\frac{2}{3}",
    "\\sqrt{a^2+b^2}",
  ]) {
    assert.equal(fallbackRows([input(tex)], "brief")[0].ink, tex);
  }
  const bad = { rows: fallbackRows([input("√(25)=4")], "brief") };
  assert.equal(inspectSteps(bad)[0].ok, false);
});
test("prosa, intervalos conflitantes e comandos externos não são convertidos", () => {
  for (const s of [
    "Pão integral de 45 g",
    "A jornada integral termina às 17 horas.",
    "Limite de velocidade",
    "integral de 0 até 5 de f(x)",
    "de 2 até 5: integral de 3 a 6 x dx",
    "O PI da equipe",
    "\\href{https://exemplo.invalid}{x}",
    "\\includegraphics{z}",
    "\\def\\a{1}",
    "x=\\frac{1}{",
    "∫[a,b] \\htmlClass{x}{y} dy",
    "A=1=2",
  ]) {
    assert.equal(schoolFormula(s), null, s);
  }
  for (const s of ["\\def\\a{1}", "\\href{x}{z}", "\\includegraphics{y}"])
    assert.throws(() => fallbackRows([input(s)], "brief"), /row|unsafe/);
});

test("converte extremos Unicode explícitos de integrais e primitivas sem inventar o outro extremo", () => {
  for (const line of [
    "V = ∫₋ᴿᴿ π(R² − y²) dy",
    "V = ∫₋Rᴿ π(R² − x²) dx",
    "V = π[R²y − y³/3]₋ᴿᴿ",
    "V = π[ R²x − x³/3 ]₋Rᴿ",
  ]) {
    const tex = schoolFormula(line);
    assert.match(tex, /_\{-R\}\^\{R\}/);
    assert.doesNotMatch(tex, /[₋ᴿ²³]/);
    assert.ok(html(tex));
  }
  for (const [line, re] of [
    ["I = ∫₋ᵀᵁ f(z) dz", /\\int_\{-T\}\^\{U\}/],
    ["W = ∫ₐᵇ F(x) dx", /\\int_\{a\}\^\{b\}/],
    ["S = [t²]₋₂³", /\]_\{-2\}\^\{3\}/],
    [
      "Vₕₑₘᵢₛfₑᵣₐ = ∫₀ᴿ π(R² − x²) dx",
      /V_\{\\mathrm\{hemisfera\}\} = \\int_\{0\}\^\{R\}/,
    ],
    ["Eₖ = m v²/2", /E_\{k\}/],
  ]) {
    const tex = schoolFormula(line);
    assert.match(tex, re);
    assert.ok(html(tex));
  }
  for (const line of [
    "I = ∫₋ᴿ z dz",
    "H = ∫₋² f(t) dt",
    "J = [q²]₋T",
    "J = [q²]₋ᵀᵀᵀ",
  ]) {
    assert.equal(schoolFormula(line), null, line);
  }
});
test("rótulos numéricos com fórmula preservam a condição, a conta e o veto aritmético", () => {
  const src = "Para R=3: V=36\\pi\\approx113,1";
  const p = { rows: [{ kind: "text", ink: src, speech }] };
  presentFormulas(p);
  const tex = p.rows[0].ink;
  assert.equal(p.rows[0].kind, "math");
  assert.equal(tex, "\\text{Para R=3: }V=36\\pi\\approx113{,}1");
  assert.equal(outerEqualities(tex), 1);
  assert.equal(outerEqualities(tex + "=4"), 2);
  assert.equal(schoolFormula(tex), tex);
  assert.equal(inspectSteps(p)[0].ok, true);
  assert.ok(html(tex));
  for (const line of [
    src,
    "Se R=3 cm, V=36π cm³",
    "Com a=1,5: x=2\\pi",
    "Quando t=2 s, h=4π",
  ]) {
    const rows = fallbackRows([input(line)], "brief");
    assert.equal(rows.length, 1);
    assert.equal(rows[0].kind, "math");
    assert.ok(html(rows[0].ink));
    assert.ok(
      sequence({ mode: "more", rows }, "evidence", { task: "lesson" }, {}),
    );
  }
  const bad = {
    rows: fallbackRows([input("Para R=3: V=36\\pi\\approx110,2")], "brief"),
  };
  assert.equal(inspectSteps(bad)[0].ok, false);
  for (const line of [
    "Para 2+2=5: V=36π",
    "Se R=2=3: V=36π",
    "Para R=3: V=36π=42",
  ]) {
    assert.equal(schoolFormula(line), null);
  }
});
