import test from "node:test";
import assert from "node:assert/strict";
import { setTimeout as wait } from "node:timers/promises";
import { client } from "./api.js";
import {
  diagnostic,
  timed,
  browserEvents,
  responseSummary,
} from "./diagnostics.js";

const sentinel = "conteúdo-privado-simulado";
const prompt = (name) => ({ input: sentinel, text: { format: { name } } });
const completed = {
  status: "completed",
  output: [
    { type: "message", content: [{ type: "output_text", text: sentinel }] },
  ],
  usage: { input_tokens: 77, output_tokens: 22 },
};
function fixture(transport, signal) {
  const rows = [];
  const mark = diagnostic("local", 3, (row) => rows.push(row));
  const call = timed(client(sentinel, signal, mark, transport), mark);
  return { call, rows, mark };
}
const frame = (obj) => Buffer.from("data: " + JSON.stringify(obj) + "\n\n");
const delta = (text) =>
  frame({ type: "response.output_text.delta", delta: text });
const stream = (chunks) =>
  new Response(
    new ReadableStream({
      start(controller) {
        for (const chunk of chunks) controller.enqueue(chunk);
        controller.close();
      },
    }),
    { headers: { "Content-Type": "text/event-stream; charset=utf-8" } },
  );

test("SSE distingue dados e texto UTF-8 fragmentado, sem duplicar tokens nem armazenar conteúdo", async () => {
  const bytes = delta(sentinel);
  const cut = bytes.indexOf("ú") + 1;
  const pieces = [
    frame({ type: "response.created" }),
    delta(""),
    bytes.subarray(0, cut),
    bytes.subarray(cut),
    delta("!"),
    frame({ type: "response.completed", response: completed }),
  ];
  const { call, rows } = fixture(async () => stream(pieces));
  const chunks = [];
  const result = await call("responses", prompt("board"), 3000, (raw) =>
    chunks.push(raw),
  );
  assert.deepEqual(chunks, ["", sentinel, sentinel + "!"]);
  assert.deepEqual(result, completed);
  assert.deepEqual(
    rows.map((x) => x.event),
    [
      "response_start",
      "response_headers",
      "response_data",
      "response_delta",
      "response_end",
      "responses",
    ],
  );
  const [start, headers, data, first, end, summary] = rows;
  assert.equal(start.stage, "board");
  assert.equal(start.stream, true);
  assert.equal(start.budget_ms, 3000);
  assert.equal(end.call, start.call);
  assert.equal(end.status, 200);
  assert.equal(end.attempt, 1);
  assert.equal(end.headers_ms, headers.ms);
  assert.equal(end.data_ms, data.ms);
  assert.equal(end.delta_ms, first.ms);
  assert.ok(end.last_data_ms >= end.data_ms && end.last_data_ms <= end.ms);
  assert.ok(end.last_delta_ms >= end.delta_ms && end.last_delta_ms <= end.ms);
  assert.ok(headers.ms <= data.ms && data.ms <= first.ms && first.ms <= end.ms);
  assert.equal(data.chars, 0);
  assert.equal(first.chars, sentinel.length);
  assert.equal(end.chunks, pieces.length);
  assert.equal(end.bytes, Buffer.concat(pieces).length);
  assert.equal(end.deltas, 2);
  assert.equal(end.chars, sentinel.length + 1);
  assert.equal(rows.filter((x) => x.tokens).length, 1);
  assert.equal(summary.tokens.output, 22);
  assert.ok(rows.every((x) => x.version === 26 && x.turn === 3));
  assert.ok(!JSON.stringify(rows).includes(sentinel));
});

test("JSON e pesquisas concorrentes distinguem funções sem inventar delta SSE", async () => {
  const { call, rows } = fixture(async () => Response.json(completed));
  await Promise.all([
    call("responses", prompt("independent_solution")),
    call("responses", prompt("step_review")),
    call("responses", prompt(sentinel)),
    call("responses", { tools: [{ type: "web_search" }] }),
    call("responses", prompt("study_page")),
    call("decisions", { questions: [{ name: "tool" }] }),
  ]);
  const final = rows.filter((x) => x.event === "response_end");
  assert.deepEqual(final.map((x) => x.stage).sort(), [
    "independent_solution",
    "other",
    "step_review",
    "study_page",
    "web_search",
  ]);
  assert.equal(new Set(final.map((x) => x.call)).size, 5);
  assert.ok(
    final.every(
      (x) =>
        x.bytes > 0 &&
        x.data_ms >= 0 &&
        x.chars === sentinel.length &&
        !x.stream &&
        x.deltas === 0 &&
        x.delta_ms == null,
    ),
  );
  assert.ok(!rows.some((x) => x.event === "response_delta"));
  assert.equal(rows.filter((x) => x.event === "scan").length, 1);
  assert.ok(!JSON.stringify(rows).includes(sentinel));
});

test("interrupção entre deltas preserva progresso, cancela a leitura e impede o próximo delta", async () => {
  const branch = new AbortController();
  const { call, rows } = fixture(async () =>
    stream([delta(sentinel), delta("extra")]),
  );
  let delivered = 0;
  await assert.rejects(
    call(
      "responses",
      prompt("board"),
      2000,
      () => {
        delivered++;
        branch.abort();
      },
      branch.signal,
    ),
    { name: "AbortError" },
  );
  assert.equal(delivered, 1);
  const abort = rows.find((x) => x.event === "response_abort");
  assert.equal(abort.abort_source, "branch");
  assert.equal(abort.reason, "aborted");
  assert.equal(abort.chars, sentinel.length);
  assert.equal(abort.deltas, 1);
  assert.equal(abort.status, 200);
  assert.ok(!rows.some((x) => x.event === "response_end"));
  assert.ok(!JSON.stringify(rows).includes(sentinel));
});

test("distingue aborto antes dos cabeçalhos e prazo após receber o corpo parcial", async () => {
  const cancel = new AbortController();
  const early = fixture(async (_, opts) => {
    cancel.abort();
    opts.signal.throwIfAborted();
  }, cancel.signal);
  await assert.rejects(early.call("responses", prompt("board")), {
    name: "AbortError",
  });
  assert.deepEqual(
    early.rows.map((x) => x.event),
    ["response_start", "response_abort", "responses"],
  );
  assert.equal(early.rows[1].status, 0);
  assert.equal(early.rows[1].abort_source, "request");
  assert.equal(early.rows[1].headers_ms, undefined);
  const stop = new AbortController();
  const late = fixture(
    async () =>
      new Response(
        new ReadableStream({
          start(controller) {
            controller.enqueue(Buffer.from("{"));
          },
        }),
      ),
  );
  const request = late.call(
    "responses",
    prompt("step_review"),
    2000,
    undefined,
    stop.signal,
  );
  await wait(5);
  stop.abort(new DOMException(sentinel, "TimeoutError"));
  await assert.rejects(request, { name: "TimeoutError" });
  const abort = late.rows.find((x) => x.event === "response_abort");
  assert.equal(abort.reason, "timeout");
  assert.equal(abort.abort_source, "branch");
  assert.equal(abort.bytes, 1);
  assert.equal(abort.chars, 0);
  assert.ok(!JSON.stringify(late.rows).includes(sentinel));
});

test("prazo real do cliente interrompe a espera antes do primeiro byte", async () => {
  const { call, rows } = fixture(async (_, opts) => {
    await wait(2000, undefined, { signal: opts.signal });
    assert.fail("O cliente não interrompeu o transporte");
  });
  await assert.rejects(call("responses", prompt("board"), 15), {
    name: "AbortError",
  });
  const abort = rows.find((x) => x.event === "response_abort");
  assert.equal(abort.reason, "timeout");
  assert.equal(abort.abort_source, "timer");
  assert.equal(abort.bytes, 0);
  assert.equal(abort.delta_ms, undefined);
});

test("relatório separa as funções, omite marcas intermediárias e não interpreta medidas ausentes como zero", () => {
  const result = responseSummary([
    { event: "response_headers", stage: "board", ms: 2 },
    { event: "response_abort", stage: "board", ms: 40, bytes: 0, deltas: 0 },
    {
      event: "response_end",
      stage: "board",
      ms: 80,
      headers_ms: 5,
      data_ms: 9,
      delta_ms: 12,
      bytes: 400,
      deltas: 12,
    },
    {
      event: "response_error",
      stage: "review",
      ms: 5,
      headers_ms: 1,
      bytes: 14,
      deltas: 0,
    },
    { event: "responses", ms: 160 },
  ]);
  assert.equal(result.length, 2);
  assert.deepEqual(result[0], {
    função: "board",
    tentativas: 2,
    cabeçalhos: 5,
    dados: 9,
    texto_sse: 12,
    duração: 60,
    bytes: 200,
    deltas: 6,
    canceladas: 1,
    erros: 0,
  });
  assert.equal(result[1].função, "review");
  assert.equal(result[1].texto_sse, undefined);
  assert.equal(result[1].erros, 1);
});

test("retry de HTTP transitório identifica as duas tentativas e registra o consumo só uma vez", async () => {
  let n = 0;
  const { call, rows } = fixture(async () =>
    ++n === 1
      ? Response.json(
          { error: { message: sentinel } },
          { status: 503, headers: { "retry-after": "0" } },
        )
      : Response.json(completed),
  );
  await call("responses", prompt("review"));
  const attempts = rows.filter((x) => x.event === "response_start");
  assert.equal(attempts.length, 2);
  assert.equal(attempts[0].call, attempts[1].call);
  assert.deepEqual(
    attempts.map((x) => x.attempt),
    [1, 2],
  );
  assert.equal(rows.find((x) => x.event === "response_error").status, 503);
  assert.equal(rows.find((x) => x.event === "response_end").attempt, 2);
  assert.equal(rows.filter((x) => x.tokens).length, 1);
  assert.ok(!JSON.stringify(rows).includes(sentinel));
});

test("erros de transporte, SSE truncado e JSON incompleto não viram sucesso", async () => {
  for (const [transport, reason] of [
    [
      async () => {
        throw Error(sentinel);
      },
      "network",
    ],
    [async () => stream([delta(sentinel)]), "failed"],
    [
      async () => Response.json({ ...completed, status: "incomplete" }),
      "incomplete",
    ],
  ]) {
    const { call, rows } = fixture(transport);
    await assert.rejects(call("responses", prompt("board"), 2000, () => {}));
    assert.equal(rows.find((x) => x.event === "response_error").reason, reason);
    assert.ok(!rows.some((x) => x.event === "response_end"));
    assert.equal(rows.filter((x) => x.event === "response_start").length, 1);
    assert.ok(!JSON.stringify(rows).includes(sentinel));
  }
});

test("eventos do aluno permanecem separados de medições do servidor", () => {
  const { mark, rows } = fixture(() => assert.fail());
  const events = [
    "orientation",
    "step_ready",
    "step_sent",
    "step_skip",
    "step_error",
    "step_resume",
    "step_cancel",
    "step_shown",
    "draft_budget",
    "reference_recovered",
  ];
  const reasons = [
    "notation",
    "speech",
    "layout",
    "step_review",
    "reviewed",
    "prefix",
    "partial",
    "rejected",
    "approved",
    "mismatch",
  ];
  for (let i = 0; i < events.length; i++) {
    assert.ok(browserEvents.has(events[i]));
    mark(events[i], 12, reasons[i]);
  }
  assert.deepEqual(
    rows.map((x) => x.reason),
    reasons,
  );
  assert.ok(![...browserEvents].some((e) => e.startsWith("response_")));
});
