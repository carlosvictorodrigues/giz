// A parte difícil da conta aparece: conversão, arredondamento, uma vez só.
import test from "node:test";
import assert from "node:assert/strict";
import { dictated, honestSign, openConversions, withoutCopies } from "./convert.js";
import { sequence } from "./teaching.js";
import { arithmetic } from "./arithmetic.js";
const note = (ink, role = "method", speech = "Fala do autor.", kind = "math") => ({ kind, ink, role, speech, highlight: false, labels: [], values: [], variant: "" });
test("converter unidade é uma conta, e a conta é mostrada e dita", () => {
  for (const [ink, op, said] of [
    ["2,5 h = 9.000 s", /2\{,\}5 \\times 3\.600/, /Uma hora tem 3\.600 segundos\. 2,5 vezes 3\.600 é 9\.000 segundos/],
    ["180\\text{ km} = 180.000\\text{ m}", /180 \\times 1\.000/, /Um quilômetro tem 1\.000 metros/],
    ["1500 g = 1,5 kg", /1\.500 \\div 1\.000/, /dividido por 1\.000 é 1,5 quilogramas/],
    ["10 min = 600 s", /10 \\times 60/, /Um minuto tem 60 segundos/],
    ["250 mL = 0,25 L", /250 \\div 1\.000/, /Um litro tem 1\.000 mililitros/],
  ]) {
    const [row, ...more] = openConversions([note(ink)], 14);
    assert.equal(more.length, 0);
    assert.match(row.ink, op);
    assert.match(row.speech, said);
    assert.notEqual(arithmetic(row.ink)?.ok, false, row.ink);
  }
  assert.equal(openConversions([note("180 km = 180.000 m; 2,5 h = 9.000 s")], 14).length, 2);
  // Conversão errada, dado comum e equação não são mexidos.
  for (const ink of ["2 h = 7000 s", "m = 5 kg", "x = 2", "1 h = 3600 s", "2 m = 2 s"])
    assert.equal(openConversions([note(ink)], 14)[0].ink, ink);
});
test("a mesma linha não é escrita duas vezes, e valor arredondado não é igual", () => {
  const rows = withoutCopies([note("C = 20\\text{ g} \\div 0{,}5\\text{ L}"), note("C = \\frac{20}{0{,}5}", "method", "Uma fala bem mais comprida do autor."), note("\\frac{20}{0{,}5} = 40", "result")]);
  assert.equal(rows.length, 2);
  assert.match(rows[0].ink, /text\{ g\}/);
  assert.match(rows[0].speech, /mais comprida/);
  assert.match(honestSign("1040{,}40 \\times 1{,}02 = 1061{,}21"), /approx/);
  for (const same of ["2 \\times 3 = 6", "x = 2", "a = b = 3"]) assert.equal(honestSign(same), same);
});
test("letra ditada vira letra, palavra comum fica como é", () => {
  assert.equal(dictated("o pai é azão azinho, chance de Azinhoazinho"), "o pai é Aa, chance de aa");
  assert.equal(dictated("cruzar bezão bezinho com bezinho bezinho"), "cruzar Bb com bb");
  for (const s of ["a razão e a vazão", "o pezinho do azulzinho", "sozinho no fuzão"]) assert.equal(dictated(s), s);
});
test("a aula de velocidade mostra as duas conversões e diz cada operação", () => {
  const plan = sequence({ mode: "more", target: -1, check: "", answer: "", say: "", part: "", rows: [
    note("Dados: 180 km em 2,5 h", "setup", "Estes são os dados.", "text"), note("v = d \\div t", "method", "Distância por tempo."),
    note("180\\text{ km} = 180.000\\text{ m};\\quad 2{,}5\\text{ h} = 9.000\\text{ s}", "method", "Convertemos."),
    note("v = 180.000 \\div 9.000 = 20\\text{ m/s}", "result", "Dividimos os metros pelos segundos."), note("20 \\times 9.000 = 180.000", "verify", "Volta à distância."),
  ] }, "solve", { task: "lesson", stage: "start" }, {}, () => {});
  const rows = [plan, ...plan.sequence].map((s) => s.rows[0]), all = rows.map((r) => r.ink).join(" | ");
  assert.match(all, /180 \\times 1\.000/);
  assert.match(all, /2\{,\}5 \\times 3\.600/);
  assert.ok(rows.some((r) => /180\.000 dividido por 9\.?000 é 20 (?:m\/s|metros)/.test(r.speech)), rows.map((r) => r.speech).join(" | "));
  assert.ok(rows.every((r) => !/Nesta passagem, temos/.test(r.speech)));
});
