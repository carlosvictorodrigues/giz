import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { teachTurn } from "./review.js";

// Uma aula pronta só pode ser descartada por erro encontrado, nunca por
// silêncio, lacuna ou dúvida de outro autor. Modelos simulados, sem rede.
const reply = (d) => ({
  output: [
    {
      type: "message",
      content: [{ type: "output_text", text: JSON.stringify(d) }],
    },
  ],
  usage: { input_tokens: 1, output_tokens: 1 },
});
const row = (role, ink, speech) => ({
  role,
  ink,
  speech,
  kind: "text",
  variant: "",
  labels: [],
  values: [],
  highlight: false,
});
const rows = [
  row(
    "concept",
    "Pressão das Cortes portuguesas",
    "As Cortes de Lisboa queriam reduzir a autonomia que o Brasil tinha ganhado.",
  ),
  row(
    "example",
    "Dia do Fico, janeiro de 1822",
    "Dom Pedro recusou a ordem de voltar a Portugal e ficou no Brasil.",
  ),
  row(
    "variation",
    "Setembro de 1822",
    "O rompimento veio quando novas ordens de Lisboa anularam os atos dele.",
  ),
];
const silence = (signal) =>
  new Promise((_, reject) => {
    const stop = () => reject(signal.reason);
    if (signal.aborted) stop();
    else signal.addEventListener("abort", stop, { once: true });
  });
// opts: review(n) = "ok" | "silent" | "gap" | "fact" | "doubt" | status HTTP
function lesson(opts = {}) {
  const calls = [];
  const controller = new AbortController();
  const answered = (kind, body) => {
    const props = body.text.format.schema.properties;
    const accepts = props.review.enum.includes("draft")
      ? "draft"
      : "alternative";
    const speech = Object.keys(props.falas?.properties || {});
    return reply({
      ...(speech.length
        ? { falas: Object.fromEntries(speech.map((k) => [k, "ok"])) }
        : {}),
      conclusion: "",
      falha:
        { gap: "gap", fact: "fact", doubt: "uncertain" }[kind] || "none",
      review: ["fact", "doubt"].includes(kind) ? "hold" : accepts,
      consistency: kind === "fact" ? "error" : "consistent",
      coverage: kind === "gap" ? "gap" : "covered",
      skip: "1",
    });
  };
  const call = async (path, body, _, delta, signal) => {
    const name = path === "decisions" ? path : body.text.format.name;
    calls.push(name);
    const count = calls.filter((x) => x === name).length;
    if (name === "decisions")
      return {
        answers: Object.entries({
          direction: "lesson",
          stage: "start",
          format: "explain",
          tool: "text",
          effort: "low",
        }).map(([name, choice]) => ({ name, choice })),
      };
    if (name === "board")
      return reply({ mode: "more", target: -1, rows, check: "", answer: "" });
    if (name === "independent_solution") {
      const state = opts.state || "answer";
      return reply({
        state,
        checks: [],
        ask: "",
        check: "",
        answer: "",
        steps:
          state === "answer"
            ? rows.map(({ role, ink, speech, kind }) => ({
                role,
                line: ink,
                speech,
                kind,
              }))
            : [],
      });
    }
    if (name === "speech_review") {
      if (opts.speech === "silent") return silence(signal);
      return reply({
        afirmacaoFinal: "",
        conclusaoEsperada: "",
        erro: "",
        ok: opts.speech !== "wrong",
      });
    }
    if (name === "review") {
      const kind = opts.review?.(count) ?? "ok";
      opts.onReview?.(count, controller);
      if (kind === "silent") return silence(signal);
      if (typeof kind === "number")
        throw Object.assign(Error("api"), { status: kind });
      return answered(kind, body);
    }
    if (name === "step_recovery") return reply({ lesson: null });
    throw Error("unexpected " + name);
  };
  const run = () =>
    teachTurn(
      call,
      "Por que o Brasil declarou independência?",
      {},
      {},
      controller.signal,
    );
  return { run, calls, count: (n) => calls.filter((x) => x === n).length };
}
const taught = (r) =>
  !["conflict", "unavailable", "missing"].includes(r.review.status) &&
  r.plan.rows.length > 0;

describe("continuidade da aula conferida", { concurrency: true }, () => {
  test("um atraso do revisor repete o pedido e mantém a aula", async () => {
    const x = lesson({ review: (n) => (n === 1 ? "silent" : "ok") });
    const r = await x.run();
    assert.ok(taught(r));
    assert.equal(r.review.status, "accepted");
    assert.equal(x.count("review"), 2);
  });
  test("resposta no tempo normal não gera segundo pedido nem leitura reserva", async () => {
    const x = lesson();
    assert.equal((await x.run()).review.status, "accepted");
    assert.equal(x.count("review"), 1);
    assert.equal(x.count("speech_review"), 0);
  });
  test("revisor mudo: vale outra leitura do mesmo texto, com evidência menor", async () => {
    const x = lesson({ review: () => "silent" });
    const r = await x.run();
    assert.ok(taught(r));
    assert.equal(r.review.status, "single_review");
    assert.equal(x.count("speech_review"), 1);
  });
  test("sem nenhuma aprovação independente, nada é entregue", async () => {
    for (const speech of ["silent", "wrong"]) {
      const r = await lesson({ review: () => 503, speech }).run();
      assert.ok(!taught(r), speech);
    }
  });
  test("lacuna não apaga aula sem erro; erro de fato e dúvida continuam barrando", async () => {
    assert.ok(taught(await lesson({ review: () => "gap" }).run()));
    for (const kind of ["fact", "doubt"])
      assert.ok(!taught(await lesson({ review: () => kind }).run()), kind);
  });
  test("a dúvida de um autor não impede julgar o outro, nem conta como concordância", async () => {
    const r = await lesson({ state: "uncertain" }).run();
    assert.ok(taught(r));
    assert.equal(r.review.status, "single_review");
    assert.ok(
      !taught(
        await lesson({ state: "uncertain", review: () => "fact" }).run(),
      ),
    );
  });
  test("pedido recusado pelo serviço não é repetido", async () => {
    const x = lesson({ review: () => 400 });
    await x.run();
    assert.equal(x.count("review"), 1);
  });
  test("interrupção encerra o turno sem iniciar nova chamada", async () => {
    const x = lesson({
      review: () => "silent",
      onReview: (n, controller) => setTimeout(() => controller.abort(), 50),
    });
    await assert.rejects(x.run(), { name: "AbortError" });
    const before = x.calls.length;
    await new Promise((resolve) => setTimeout(resolve, 2100));
    assert.equal(x.calls.length, before);
    assert.equal(x.count("review"), 1);
  });
});
