import test from "node:test";
import assert from "node:assert/strict";
import { director, createBoard } from "./director.js";
import { validate } from "./teacher.js";
const row = (ink, speech) => ({
  ink,
  speech,
  highlight: true,
  kind: "math",
  coefficients: [],
});
const example = () => ({
  mode: "new",
  rows: [
    row("x^2-5x+6=0", "Equação do segundo grau"),
    row("b=-5", "Coeficiente negativo"),
    row("\\Delta=1", "Discriminante positivo"),
    row("x_1=2", "Primeira raiz"),
    row("x_2=3", "Segunda raiz"),
  ],
});
function setup(t, request = async () => example()) {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const board = createBoard(),
    said = [];
  const d = director(
    board,
    () => {},
    (s) => said.push(s),
    request,
  );
  let n = 0;
  function event(delta, input = false, ms = ++n * 10) {
    return d.input({
      type: input
        ? "session.input_transcript.delta"
        : "session.output_transcript.delta",
      delta,
      start_ms: ms,
      end_ms: ms + 9,
      event_id: String(ms),
    });
  }
  async function ask(text) {
    event(text, true);
    t.mock.timers.tick(951);
    await Promise.resolve();
  }
  return { board, said, d, event, ask };
}
test("só escreve após fala e áudio, ignora repetição e atraso", async (t) => {
  const { board, d, ask, event } = setup(t);
  await ask("resolva");
  d.play();
  assert.equal(board.rows.length, 0);
  event("Equação");
  assert.equal(board.rows.length, 0);
  d.play();
  event("Coeficiente", false, 20);
  event("Coeficiente", false, 2);
  d.play();
  assert.equal(board.rows.length, 1);
  event("Coefici");
  d.play();
  event("ente negativo");
  d.play();
  assert.equal(board.rows.at(-1).ink, "b=-5");
});
test("interrompe, coloca dúvida ao lado, retoma o restante", async (t) => {
  const { board, d, ask, event } = setup(t, async (q) =>
    q === "dúvida"
      ? { mode: "aside", rows: [row("(-5)^2=25", "Produto positivo")] }
      : example(),
  );
  await ask("resolver");
  event("Equação Coeficiente");
  d.play();
  d.play();
  await ask("dúvida");
  event("Produto");
  d.play();
  assert.equal(board.rows.length, 2);
  assert.equal(board.aside.length, 1);
  await ask("continue");
  event("Discriminante Primeira Segunda");
  d.play();
  d.play();
  d.play();
  assert.deepEqual(board.rows, validate(example()).rows);
  assert.equal(board.aside.length, 0);
});
test("resposta antiga descartada após fechamento", async (t) => {
  let resolve;
  const { d, ask, said } = setup(
    t,
    () =>
      new Promise((r) => {
        resolve = r;
      }),
  );
  await ask("história");
  d.close();
  resolve(example());
  await Promise.resolve();
  assert.equal(said.length, 0);
});
test("pausa não consulta o planejador", async (t) => {
  let count = 0;
  const { ask } = setup(t, () => {
    count++;
  });
  await ask("pausa");
  assert.equal(count, 0);
});
test("validação de dados e limites", () => {
  for (const invalid of [
    { kind: "script" },
    { ink: "<script>ola</script>" },
    { ink: "\\href{url}{x}" },
    { speech: "<say>" },
    { ink: "x".repeat(400) },
    { kind: "graph", coefficients: [1, 0, Infinity] },
  ]) {
    const p = example();
    Object.assign(p.rows[0], invalid);
    assert.throws(() => validate(p));
  }
});
test("gráfico com intercepto coerente", () => {
  const r = {
    ...row("y=2x-3", "Reta"),
    kind: "graph",
    coefficients: [0, 2, -3],
  };
  assert.equal(validate({ mode: "new", rows: [r] }).rows[0].values[2], -3);
});
