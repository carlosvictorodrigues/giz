import test from "node:test";
import assert from "node:assert/strict";
import { forms, pieceMark, pieces, scene, squared, tall, wide } from "./pieces.js";
import { figureKey, tell, validMark } from "./figures.js";
import { belongs, compileFigures, paintFigures } from "./storyboard.js";

const names = { circulo_em_fatias: ["metade do contorno", "raio"], paralelogramo: ["8 cm", "3 cm"], triangulo_dobrado: ["b", "h"], trapezio_dobrado: ["B", "b", "h"], quatro_triangulos: ["3 m", "4 m", "5 m"], quadrados_nos_lados: ["3 m", "4 m", "5 m"] };
// Os pontos de cada peça, já no lugar. O arco da fatia vira pontos também.
const corners = (p) => {
  const arc = p.d.match(/^M0 0L(-?[\d.]+) ([\d.]+)A([\d.]+) /);
  const local = arc
    ? (([x, y, R]) => { const h = Math.asin(-x / R), a = y < 0.01 ? Math.PI / 2 : h; return [[0, 0], ...Array.from({ length: 41 }, (_, i) => { const t = -a + (2 * a * i) / 40; return [R * Math.sin(t), R * Math.cos(t)]; })]; })(arc.slice(1).map(Number))
    : [...p.d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])]);
  const t = (p.turn * Math.PI) / 180;
  return local.map(([x, y]) => [p.x + x * Math.cos(t) - y * Math.sin(t), p.y + x * Math.sin(t) + y * Math.cos(t)]);
};
const area = (p) => Math.abs(p.reduce((s, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]; return s + x * b - a * y; }, 0)) / 2;
const within = ([x, y], p) => p.reduce((c, [x1, y1], i) => { const [x2, y2] = p[(i + 1) % p.length]; return (y1 > y) !== (y2 > y) && x < ((x2 - x1) * (y - y1)) / (y2 - y1) + x1 ? !c : c; }, false);
// Quanto do quadro está coberto, e se algum ponto está coberto duas vezes.
function covered(list) {
  let once = 0, twice = 0;
  for (let x = 2.13; x < wide; x += 4) for (let y = 1.71; y < tall; y += 4) { const n = list.filter((p) => within([x, y], p)).length; if (n) once += 16; if (n > 1) twice += 16; }
  return { once, twice };
}

test("as peças arrumadas são as mesmas, cabem no quadro e não se sobrepõem", () => {
  for (const [form, texts] of Object.entries(names)) {
    const spec = pieces(form, texts);
    assert.ok(spec, form);
    for (const marks of form === "quadrados_nos_lados" ? [[{ type: "mostrar", n: 3 }]] : form === "circulo_em_fatias" ? [6, 8, 9, 12, 16, 24].flatMap((n) => [[{ type: "cortar", n }], [{ type: "cortar", n }, { type: "arrumar" }]]) : [[], [{ type: "arrumar" }]]) {
      const s = scene({ ...spec, marks }), shown = s.pieces.filter((p) => !p.away).map(corners);
      for (const [x, y] of shown.flat()) assert.ok(x >= 0 && x <= wide && y >= 0 && y <= tall, `${form} ${JSON.stringify(marks)}: ${x}, ${y}`);
      const total = shown.reduce((t, p) => t + area(p), 0), { once, twice } = covered(shown);
      assert.ok(twice < total * 0.02, `${form} ${JSON.stringify(marks)} sobrepõe ${twice} de ${total}`);
      assert.ok(Math.abs(once - total) < total * 0.03, `${form}: cobre ${once} de ${total}`);
      for (const t of s.texts) assert.ok(t.x > 0 && t.x < wide && t.y > 12 && t.y < tall, `${form}: ${t.t} em ${t.x}, ${t.y}`);
    }
  }
});
test("a faixa do círculo tem de base metade do contorno e de altura o raio", () => {
  const s = scene({ ...pieces("circulo_em_fatias", ["πr", "r"]), marks: [{ type: "cortar", n: 24 }, { type: "arrumar" }] });
  const [base, height] = s.lines.map((l) => Math.hypot(l.x2 - l.x1, l.y2 - l.y1));
  assert.ok(Math.abs(base / height - Math.PI) < 0.04, String(base / height));
});
test("no quadrado dos quatro triângulos as sobras são a² mais b², e depois c²", () => {
  const spec = pieces("quatro_triangulos", ["3", "4", "?"]);
  const free = (marks) => 300 * 300 - scene({ ...spec, marks }).pieces.map(corners).reduce((t, p) => t + area(p), 0);
  const unit = (300 / 7) ** 2;
  assert.ok(Math.abs(free([]) / unit - 25) < 0.05 && Math.abs(free([{ type: "arrumar" }]) / unit - 25) < 0.05);
  // Os quadrados que sobram estão mesmo vazios.
  const clear = (marks, x, y) => !scene({ ...spec, marks }).pieces.map(corners).some((p) => within([x, y], p));
  const [x0, y0] = [(wide - 300) / 2, (tall - 300) / 2 + 8], k = 300 / 7;
  assert.ok(clear([], x0 + 1.5 * k, y0 + 1.5 * k) && clear([], x0 + 5 * k, y0 + 5 * k) && clear([{ type: "arrumar" }], x0 + 150, y0 + 150));
});
test("a lousa corta no número que a aula disse, e só faz a faixa que esse corte permite", () => {
  const spec = pieces("circulo_em_fatias", ["", "raio"]);
  for (const n of [2, 3, 4, 5, 8, 9]) {
    const marks = [{ type: "cortar", n }, { type: "arrumar" }], s = scene({ ...spec, marks }), strip = new Set(s.pieces.map((p) => Math.round(p.x))).size > 1;
    assert.equal(s.pieces.length, n);
    assert.equal(strip, n >= 4 && n % 2 === 0, String(n));
    assert.equal(/lado a lado/.test(tell({ ...spec, marks }, marks)), strip, "o revisor lê o que está desenhado: " + n);
  }
});
test("o lado que a aula ainda procura fica com interrogação, na mesma figura", () => {
  for (const base of ["quadrados_nos_lados", "triangulo"]) {
    const row = (ink) => ({ ink, speech: ink, kind: "text", role: "example", labels: [], values: [], variant: "", highlight: false });
    const rows = [row("Os lados do canto medem 3 m e 4 m"), row("Quanto mede o lado inclinado"), row("O lado inclinado mede 5 m")];
    const plan = { rows: [rows[0]], sequence: rows.slice(1).map((r) => ({ rows: [r] })) };
    const scenes = compileFigures([{ linha: 1, base, vista: "whole", rotulos: ["3 m", "4 m", "5 m"], values: [], celulas: "", eixos: "", legenda: "", marcas: [] }], rows, "Pitágoras", -1);
    paintFigures(plan, scenes, "Pitágoras");
    const names = rows.map((r) => (r.aid.sides || r.aid.labels).join(" "));
    assert.ok(names[0].includes("?") && !names[0].includes("5 m") && !names[1].includes("5 m") && names[2].includes("5 m"), base + ": " + names.join(" | "));
    if (base !== "triangulo") assert.equal(figureKey(rows[0].aid), figureKey(rows[2].aid));
  }
});
test("triângulo impossível, medidas trocadas e marca de outra forma não são desenhados", () => {
  assert.equal(pieces("quadrados_nos_lados", ["3", "4", "6"]), null);
  assert.equal(pieces("trapezio_dobrado", ["3", "5", "2"]), null);
  assert.equal(pieces("paralelogramo", ["3 m", "40 cm"]), null);
  assert.equal(pieceMark(pieces("quatro_triangulos", ["a", "b", "c"]), "cortar", 4), null);
  assert.equal(pieceMark(pieces("circulo_em_fatias", ["", ""]), "cortar", 40), null);
  assert.deepEqual(validMark(pieces("circulo_em_fatias", ["", ""]), { tipo: "cortar", a: 0, b: 0, n: 8, texto: "" }), { type: "cortar", a: 0, b: 0, n: 8 });
});
test("a área do quadrado só é escrita depois que a aula a encontra", () => {
  assert.equal(squared("3 m", () => false), "3²");
  assert.equal(squared("3 m", (n) => n === 9), "9 m²");
  assert.equal(squared("a", () => true), "a²");
  assert.equal(squared("escada", () => true), "");
});
test("a figura pedida linha a linha é uma só, que se move, e chega à lousa com as marcas", () => {
  const row = (ink, speech) => ({ ink, speech, kind: "text", role: "example", labels: [], values: [], variant: "", highlight: false });
  const rows = [row("A pizza é um círculo de raio 10 cm", "Vamos achar a área dela."), row("Cortamos a pizza em 8 fatias iguais", "Oito fatias, todas do mesmo tamanho."), row("As fatias lado a lado formam uma faixa", "Uma ponta para cima, outra para baixo."), row("A altura da faixa é o raio", "Da ponta até a borda são dez centímetros.")];
  const figure = (linha, base, marcas = [], rotulos = []) => ({ linha, base, vista: "whole", rotulos, values: [], celulas: "", eixos: "", legenda: "", marcas });
  const mark = (tipo, n = 0) => ({ tipo, a: 0, b: 0, n, texto: "" });
  const plan = { rows: [rows[0]], sequence: rows.slice(1).map((r) => ({ rows: [r] })) };
  const scenes = compileFigures([figure(1, "circulo_em_fatias", [], ["metade do contorno", "10 cm"]), figure(2, "mesma", [mark("cortar", 8)]), figure(3, "mesma", [mark("arrumar")])], rows, "De onde vem a área do círculo?", -1);
  assert.equal(paintFigures(plan, scenes, "De onde vem a área do círculo?"), 4);
  assert.equal(new Set(rows.map((r) => figureKey(r.aid))).size, 1, "a mesma figura do começo ao fim");
  assert.deepEqual(rows.map((r) => r.aid.marks.map((m) => m.type).join("+")), ["", "cortar", "cortar+arrumar", "cortar+arrumar"]);
  assert.match(tell(rows[2].aid, rows[2].aid.marks), /8 fatias iguais; as fatias foram postas lado a lado/);
  // Um número que a aula não disse não entra na figura, e não a derruba.
  assert.deepEqual(compileFigures([figure(1, "circulo_em_fatias", [], ["", "37 cm"])], [{ ...rows[0], aid: undefined }], "", -1)[0].spec.labels, ["", "?"]);
});

test("forma geométrica não faz o papel de célula, casa ou país", () => {
  const row = (ink, speech = ink, kind = "text") => ({ ink, speech, kind, role: "example", labels: [], values: [], variant: "", highlight: false });
  const ask = (base, rotulos) => [{ linha: 1, base, vista: "whole", rotulos, values: base === "polygon" ? [10, 10, 90, 10, 50, 80] : [], celulas: "", eixos: "", legenda: "", marcas: [] }];
  const cell = [row("O vacúolo central armazena água"), row("A parede celular fica por fora da membrana")];
  for (const base of ["retangulo", "circle", "sphere", "polygon", "circulo_em_fatias", "quatro_triangulos"]) assert.equal(compileFigures(ask(base, ["parede celular", "vacúolo"]), cell, "O que é uma célula vegetal?", -1).length, 0, base);
  // Onde se mede, se calcula ou se fala da própria forma, ela continua.
  assert.equal(compileFigures(ask("retangulo", ["parede", "chão"]), [row("A sala mede 4 m por 3 m")], "", -1).length, 1);
  assert.equal(compileFigures(ask("retangulo", ["base", "altura"]), [row("Todo retângulo tem quatro cantos retos")], "", -1).length, 1);
  assert.equal(compileFigures(ask("triangulo", ["a", "b", "c"]), [row("c^2=a^2+b^2", "A relação entre os lados.", "math")], "", -1).length, 1);
  assert.ok(belongs("table", cell) && belongs("chain", cell) && !belongs("cube", cell));
});
