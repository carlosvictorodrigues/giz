// O que se escreve em cada lado vai para aquele lado, e o tamanho desenhado não
// desmente a medida escrita.
import { test } from "node:test";
import assert from "node:assert/strict";
import { length, rectangle, rightTriangle, soundCorners, soundSides } from "./sides.js";
import { compileFigures, paintFigures, guide, figure } from "./storyboard.js";
import { corner } from "./geometry.js";
import { tell } from "./figures.js";
import { unspoiled } from "./aid.js";

const row = (ink, speech = ink, kind = "text", role = "example") => ({ kind, ink, speech, role, labels: [], values: [], variant: "", highlight: false });
const lesson = (rows) => { const [h, ...t] = rows.map((r) => ({ mode: "more", block: "explain", singleStep: true, check: "", stage: "guide", task: "lesson", rows: [r] })); return { ...h, sequence: t }; };
const fig = (linha, base, o = {}) => ({ linha, base, vista: "whole", rotulos: [], values: [], celulas: "", eixos: "", legenda: "", marcas: [], ...o });
const mark = (tipo, n, texto = "") => ({ tipo, a: 0, b: 0, n, texto });
const old = { kind: "geometry", variant: "polygon", labels: ["pé", "parede", "janela"], values: [20, 20, 20, 80, 80, 20] };
const drawn = ({ values: v }) => [Math.hypot(v[4] - v[0], v[5] - v[1]), Math.hypot(v[2] - v[0], v[3] - v[1]), Math.hypot(v[4] - v[2], v[5] - v[3])];

test("triângulo pedido pelos lados: escala, ângulo reto e cada texto no seu lado", () => {
  for (const [lados, razao] of [[["4 m", "3 m", "?"], 4 / 3], [["8 m", "6 m", "10 m"], 4 / 3], [["x", "6 m", "10 m"], 4 / 3], [["5 cm", "12 cm", "13 cm"], 5 / 12], [["b", "c", "a"], 4 / 3], [["50 m", "2 m", "?"], 3.2]]) {
    const spec = rightTriangle(lados), [lying, standing, slanted] = drawn(spec);
    assert.ok(Math.abs(lying / standing - razao) < 0.02, lados.join());
    assert.ok(slanted > lying && slanted > standing);
    assert.ok(corner(spec.values) >= 0 && spec.values.every((n) => n >= 5 && n <= 95));
    // sides segue a ordem dos lados do desenho: em pé, inclinado, deitado.
    assert.deepEqual(spec.sides, [lados[1], lados[2], lados[0]]);
  }
  // Três medidas sem ângulo reto, cateto maior que a hipotenusa, nome trocado, unidades misturadas.
  for (const lados of [["5 m", "7 m", "9 m"], ["12 m", "3 m", "10 m"], ["hipotenusa", "3 m", "4 m"], ["3 m", "4 m", "cateto"], ["3 m", "40 cm", "?"]]) assert.equal(rightTriangle(lados), null, lados.join());
  const q = rectangle(["8 cm", "5 cm"]);
  assert.equal(q.sides[3], "8 cm");
  assert.ok(Math.abs((q.values[6] - q.values[0]) / (q.values[3] - q.values[1]) - 1.6) < 0.01);
});
test("medida é medida; ângulo, letra, área e conta não são", () => {
  assert.deepEqual(["6 m", "b = 6 m", "6,5", "lado de 6 metros"].map((t) => length(t)?.value), [6, 6, 6.5, 6]);
  for (const t of ["30°", "A", "9 m²", "3 + 4", "(2, 3)", "50%", "P1", ""]) assert.equal(length(t), null, t);
});
test("a aula de Pitágoras: hipotenusa e catetos vão para os seus lados, e medida não fica em canto", () => {
  // Do jeito que o desenhista pediu na aula: hipotenusa no lado 1 e catetos no lado 2.
  const marks = soundSides(old, [{ type: "destaque", n: 1, text: "hipotenusa" }, { type: "destaque", n: 2, text: "catetos" }]);
  assert.deepEqual(marks.map((m) => [m.text, m.n]).sort(), [["cateto", 1], ["cateto", 3], ["hipotenusa", 2]]);
  assert.deepEqual(soundCorners({ ...old, labels: ["6 m", "8 m", "10 m"] }).labels, []);
  assert.deepEqual(soundCorners({ ...old, labels: ["A", "B", "10 m"] }).labels, ["A", "B", ""]);
  assert.equal(soundCorners(old), old);
  // 10 m no lado curto e 6 m no comprido: o desenho desmente, e as medidas saem.
  assert.deepEqual(soundSides(old, [{ type: "medida", n: 1, text: "10 m" }, { type: "medida", n: 2, text: "6 m" }]), []);
  assert.equal(soundSides(old, [{ type: "medida", n: 1, text: "6 m" }, { type: "medida", n: 2, text: "10 m" }]).length, 2);
  // Área não é o que um lado mede: fica o destaque, sem o texto.
  assert.deepEqual(soundSides(old, [{ type: "destaque", n: 1, text: "4²" }, { type: "medida", n: 3, text: "9 m²" }]), [{ type: "destaque", n: 1 }]);
  // Sem ângulo reto não há hipotenusa.
  assert.deepEqual(soundSides({ ...old, values: [20, 20, 45, 80, 85, 20] }, [{ type: "destaque", n: 1, text: "hipotenusa" }]), []);
  // Forma que não é triângulo e gráfico passam como vieram.
  const graph = [{ type: "ponto", a: 1 }];
  assert.equal(soundSides({ kind: "graph" }, graph), graph);
});
test("na lousa: a base, o destaque no lado certo e a medida só quando a aula a encontra", () => {
  const rows = [row("A janela está a 3 m do chão", "A janela fica a três metros."), row("A base fica a 4 m da parede", "E a base, a quatro."), row("A escada é a hipotenusa", "A escada é o lado maior, a hipotenusa."), row("c = 5 m", "A escada mede cinco metros.", "math", "result")];
  const plan = lesson(rows);
  const scenes = compileFigures([
    fig(1, "triangulo", { rotulos: ["", "3 m", "escada"] }),
    fig(2, "triangulo", { rotulos: ["4 m", "3 m", "?"] }),
    fig(3, "mesma", { marcas: [mark("destaque", 3, "hipotenusa")] }),
    fig(4, "triangulo", { rotulos: ["4 m", "3 m", "5 m"], marcas: [mark("medida", 3, "5 m")] }),
  ], rows, "Qual é o tamanho da escada?");
  assert.equal(scenes.length, 4);
  assert.match(tell(scenes[2].spec, scenes[2].marks), /“4 m” no lado deitado.*destaque no lado inclinado, que é a hipotenusa “hipotenusa”/);
  paintFigures(plan, scenes, "Qual é o tamanho da escada?");
  const aids = [plan, ...plan.sequence].map((p) => p.rows[0].aid);
  assert.deepEqual(aids[2].sides, ["3 m", "?", "4 m"]);
  assert.deepEqual(aids[2].marks.map((m) => [m.n, m.label]), [[2, "hipotenusa"]]);
  assert.deepEqual(aids[3].sides, ["3 m", "5 m", "4 m"]);
  // Medida que a aula nunca disse não entra.
  // A medida que ninguém disse vira interrogação. O triângulo continua.
  assert.deepEqual(compileFigures([fig(1, "triangulo", { rotulos: ["7 m", "3 m", "?"] })], rows, "", -1)[0]?.spec.sides ?? compileFigures([fig(2, "triangulo", { rotulos: ["7 m", "3 m", "?"] })], rows, "")[0].spec.sides, ["3 m", "?", "?"]);
  assert.deepEqual(compileFigures([fig(1, "triangulo", { rotulos: ["4 m", "3 m"] })], rows, ""), []);
});
test("a medida que a aula ainda vai encontrar aparece como interrogação", () => {
  const rows = [row("Uma rampa de 10 m sobe 6 m", undefined, "text", "setup"), row("x = 8 m", "Oito metros.", "math", "result")];
  assert.deepEqual(unspoiled(rightTriangle(["8 m", "6 m", "10 m"]), rows, 0, "").spec.sides, ["6 m", "10 m", "?"]);
  assert.deepEqual(unspoiled(rightTriangle(["8 m", "6 m", "10 m"]), rows, 1, "").spec.sides, ["6 m", "10 m", "8 m"]);
});
test("quem desenha sabe que existem as duas formas", () => {
  for (const nome of ["triangulo", "retangulo"]) {
    assert.ok(figure.properties.base.enum.includes(nome));
    assert.match(guide, new RegExp(nome + ": "));
  }
});
