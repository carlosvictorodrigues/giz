import test from "node:test";
import assert from "node:assert/strict";
import {
  sectionView,
  sectionKind,
  sectionGeometry,
  dimensions,
  kindOf,
  features,
} from "./measure.js";

const solid = (variant, speech, section) => ({
  kind: "solid",
  variant,
  speech,
  section,
});
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9);
test("cortes são uma vista dos sólidos e não transformam outros conteúdos", () => {
  assert.equal(
    sectionView(solid("sphere", "Qual é o raio da esfera?")),
    undefined,
  );
  assert.equal(
    sectionView(solid("sphere", "Podemos calcular por integral?")),
    "slice",
  );
  assert.equal(sectionView(solid("cone", "Seção paralela à base")), "slice");
  assert.equal(sectionView(solid("cube", "A soma das fatias")), "stack");
  assert.equal(sectionView(solid("cylinder", "Olhe de perfil")), "section");
  assert.equal(
    sectionView(solid("sphere", "O volume sem usar a integral")),
    undefined,
  );
  assert.equal(
    sectionView(solid("prism", "O prisma cortado", "stack")),
    "stack",
  );
  assert.equal(sectionView(solid("torus", "Há várias fatias")), undefined);
  assert.equal(
    sectionView({
      kind: "mind",
      variant: "sphere",
      ink: "Fatia de mercado",
      section: "stack",
    }),
    undefined,
  );
  assert.equal(
    sectionView({ kind: "geometry", variant: "circle", ink: "Área de disco" }),
    undefined,
  );
  assert.equal(sectionKind(solid("section")), "sphere");
  assert.equal(kindOf(solid("slice")), "sphere");
});

test("distância, raio e área do disco concordam com a seção de uma esfera", () => {
  for (let i = -100; i <= 100; i++) {
    const x = i / 100;
    const q = sectionGeometry("sphere", x);
    near(q.size ** 2 + x ** 2, 1);
    near(q.areaRatio, 1 - x ** 2);
    near(sectionGeometry("sphere", -x).size, q.size);
    assert.equal(q.shape, "disk");
  }
  assert.equal(sectionGeometry("sphere", -2).size, 0);
  assert.equal(sectionGeometry("sphere", 0).size, 1);
  assert.equal(sectionGeometry("sphere", 1).size, 0);
});

test("tamanho e área de uma fatia seguem a semelhança em todas as bases", () => {
  const expected = {
    cone: "disk",
    cylinder: "disk",
    prism: "triangle",
    tetrahedron: "triangle",
    cube: "square",
    pyramid: "square",
  };
  for (const [kind, shape] of Object.entries(expected)) {
    for (let i = 0; i <= 100; i++) {
      const q = sectionGeometry(kind, i / 100);
      const factor = ["cone", "pyramid", "tetrahedron"].includes(kind)
        ? 1 - i / 100
        : 1;
      near(q.size, factor);
      near(q.areaRatio, factor ** 2);
      assert.equal(q.shape, shape);
    }
    assert.ok(features[kind].includes("section"));
  }
  assert.throws(() => sectionGeometry("sphere", NaN), /section/);
  assert.throws(() => sectionGeometry("circle", 0), /section/);
});

test("ponteiro distingue o raio do sólido do raio da fatia e identifica o deslocamento", () => {
  assert.deepEqual(dimensions("O raio da fatia e o raio da esfera", "sphere"), [
    "sliceRadius",
    "radius",
  ]);
  assert.deepEqual(dimensions("A distância do centro", "sphere"), ["offset"]);
  assert.deepEqual(dimensions("Altura do corte", "pyramid"), ["offset"]);
  assert.deepEqual(dimensions("A aresta da seção", "pyramid"), ["sliceEdge"]);
  assert.deepEqual(dimensions("O raio do disco", "cone"), ["sliceRadius"]);
});
