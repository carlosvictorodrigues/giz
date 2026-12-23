import assert from "node:assert/strict";
import { test } from "node:test";
import { fork } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { resolve, dirname, basename } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

// The child boots the real Vite middleware but has no upstream transport
// and no inherited deployment credentials. Its diagnostics are isolated.
const root = dirname(fileURLToPath(import.meta.url));
const desk = "127.0.0.1";
const fixture = "local-fixture-only";
async function serveFixture() {
  globalThis.fetch = async (url, opt) => {
    assert.equal(opt.headers.Authorization, "Bearer " + fixture);
    assert.match(
      url,
      /^https:\/\/api\.openai\.com\/v1\/(live\/sessions|decisions|responses)$/,
    );
    const b = JSON.parse(opt.body);
    if (url.endsWith("/live/sessions")) {
      assert.equal(b.session.model, "gpt-live-1.2");
      return Response.json({
        transport: { sdp: "v=0 fixture" },
        session: { expires_at: Date.now() + 600000 },
      });
    }
    const answers = (values) =>
      Response.json({
        answers: Object.entries(values).map(([name, choice]) => ({
          name,
          choice,
          confidence: 0.98,
        })),
      });
    const result = (data) =>
      Response.json({
        output: [
          {
            type: "message",
            content: [{ type: "output_text", text: JSON.stringify(data) }],
          },
        ],
        usage: { input_tokens: 2, output_tokens: 2 },
      });
    if (b.questions?.[0]?.name === "tool") {
      const casual = b.input.includes("Bom dia");
      return answers({
        tool: casual ? "none" : "text",
        direction: casual ? "casual" : "lesson",
        format: "brief",
        stage: casual ? "control" : "start",
        effort: "low",
        evidence: "internal",
      });
    }
    if (b.text?.format?.name === "review")
      return result({
        conclusion: "Duas sílabas.",
        falha: "none",
        review: "draft",
        coverage: "covered",
        consistency: "consistent",
      });
    if (b.input.includes("FALHA")) {
      process.send("transient");
      return Response.json(
        { error: { code: "temporarily_unavailable" } },
        { status: 503, headers: { "retry-after": "0" } },
      );
    }
    if (b.input.includes("INTERROMPER")) {
      process.send("pending");
      return new Promise((_, reject) =>
        opt.signal.addEventListener(
          "abort",
          () => {
            process.send("aborted");
            reject(opt.signal.reason);
          },
          { once: true },
        ),
      );
    }
    const line = "A palavra casa tem duas sílabas.";
    if (b.text.format.name === "independent_solution")
      return result({
        state: "answer",
        steps: [{ line, speech: line, role: "concept" }],
        checks: [],
        check: "",
        answer: "",
        ask: "",
      });
    if (b.text.format.name === "board")
      return result({
        mode: "more",
        target: -1,
        rows: [{ kind: "text", ink: line, speech: line, highlight: false }],
        check: "",
        answer: "",
      });
    throw Error("Chamada externa inesperada");
  };
  await import("./server.js");
  process.send("ready");
}
async function localPort() {
  const server = createServer();
  server.listen(0, desk);
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve) => server.close(resolve));
  assert.ok(![5273, 5276].includes(port));
  return port;
}
if (process.argv[2] === "--server-fixture") {
  await serveFixture();
} else
  test(
    "servidor HTTP com provedor local simulado",
    { timeout: 25000 },
    async (t) => {
      const folder = resolve(root, "test-results");
      await mkdir(folder, { recursive: true });
      const cwd = await mkdtemp(resolve(folder, "server24-"));
      await mkdir(resolve(cwd, "empty"));
      const port = await localPort();
      const origin = "http://" + desk + ":" + port;
      const events = [];
      const child = fork(fileURLToPath(import.meta.url), ["--server-fixture"], {
        cwd,
        windowsHide: true,
        silent: true,
        execArgv: [],
        env: {
          PATH: process.env.PATH,
          SystemRoot: process.env.SystemRoot,
          TEMP: cwd,
          TMP: cwd,
          AULA_DESK_PORT: String(port),
          AULA_DIST: "empty",
          AULA_IP: desk,
          AULA_DADOS: resolve(cwd, "dados"),
          OPENAI_API_KEY: fixture,
        },
      });
      child.on("message", (m) => events.push(m));
      let err = "";
      child.stderr.on("data", (s) => (err += String(s).slice(0, 350)));
      child.stdout.resume();
      t.after(async () => {
        if (child.exitCode === null && child.signalCode === null) {
          const exited = once(child, "exit");
          child.kill();
          await exited;
        }
        if (
          dirname(cwd) === folder &&
          /^server24-[a-zA-Z0-9]+$/.test(basename(cwd))
        )
          await rm(cwd, { recursive: true, force: true, maxRetries: 3 });
      });
      async function until(name, n = 1) {
        for (let i = 0; i < 500; i++) {
          if (events.filter((e) => e === name).length >= n) return;
          if (child.exitCode !== null) break;
          await delay(10);
        }
        assert.fail("O servidor não emitiu " + name + " " + err);
      }
      await until("ready");
      const page = await fetch(origin + "/index.html");
      const header = page.headers.get("set-cookie");
      await page.text();
      assert.match(header, /HttpOnly; Path=\/api; SameSite=Strict/);
      const cookie = header.split(";")[0];
      async function post(path, data, headers = {}) {
        const r = await fetch(origin + "/api/" + path, {
          method: "POST",
          headers: {
            cookie,
            origin,
            "content-type": "application/json",
            ...headers,
          },
          body: typeof data === "string" ? data : JSON.stringify(data),
          signal: AbortSignal.timeout(5000),
        });
        return { status: r.status, body: await r.json() };
      }
      async function start() {
        const r = await post("live", { sdp: "v=0 test" });
        assert.equal(r.status, 201);
        assert.equal(r.body.sdp, "v=0 fixture");
        assert.ok(r.body.ticket);
        assert.deepEqual([r.body.modelo, r.body.tarifa], ["gpt-live-1.2", { minuto: 0.05, video: 0.02 }]);
        assert.ok(r.body.cambio.valor > 1 && /^\d{4}-\d{2}-\d{2}$/.test(r.body.cambio.data));
        return r.body.ticket;
      }
      const plan = (ticket, question, extra = {}) =>
        post("plan", { ticket, question, context: "{}", ...extra });
      await t.test(
        "cookie, origem, tipo de conteúdo, ticket e validações de entrada",
        async () => {
          for (const h of [
            { cookie: "" },
            { cookie: "aula_1=wrong" },
            { origin: "http://localhost:1234" },
            { "content-type": "text/plain" },
          ]) {
            assert.equal((await post("live", { sdp: "v=0" }, h)).status, 403);
          }
          assert.equal((await post("live", "{")).status, 400);
          assert.equal((await post("live", { sdp: "x" })).status, 400);
          assert.equal(
            (await plan("inválido", "teste")).body.code,
            "session_expired",
          );
          const ticket = await start();
          for (const args of [
            { question: " " },
            { question: "a".repeat(1201) },
            { context: "{" },
            { context: "[]" },
            { context: "null" },
            { context: "a".repeat(14501) },
            { photos: ["https://invalid"] },
            { photos: null },
            { photos: ["a", "b", "c"] },
          ])
            assert.equal((await plan(ticket, "pergunta", args)).status, 400);
          assert.equal(
            (await post("read", { ticket, image: "x" })).status,
            400,
          );
          assert.equal(
            (await post("locate", { ticket, question: "onde", catalog: [] }))
              .status,
            400,
          );
          assert.equal(
            (await post("metrics", { ticket, events: Array(41).fill({}) }))
              .status,
            400,
          );
          assert.equal((await post("end", { ticket })).status, 200);
          assert.equal((await plan(ticket, "teste")).status, 403);
        },
      );
      await t.test(
        "end aborta os dois pedidos pendentes e invalida o ticket",
        async () => {
          const ticket = await start();
          const run = plan(ticket, "INTERROMPER");
          await until("pending", 2);
          assert.equal((await post("end", { ticket })).status, 200);
          await until("aborted", 2);
          const ended = await run;
          assert.notEqual(ended.status, 200);
          assert.equal((await plan(ticket, "teste")).status, 403);
        },
      );
      await t.test(
        "erro transitório repete uma vez e preserva as 50 etapas completas",
        async () => {
          const ticket = await start();
          const failed = await plan(ticket, "FALHA");
          assert.equal(failed.body.review.status, "unavailable");
          await until("transient", 4);
          assert.equal(events.filter((e) => e === "transient").length, 4);
          for (let i = 0; i < 50; i++) {
            const result = await plan(ticket, "Separe as sílabas de casa");
            assert.equal(result.status, 200);
            assert.equal(result.body.review.status, "accepted");
            assert.equal(result.body.plan.rows[0].kind, "text");
          }
          // Cada chamada da simulação lê 2 e escreve 2: a soma volta com as medições.
          const { custo } = (await post("metrics", { ticket, events: [] })).body;
          assert.ok(custo.texto > 0 && custo.texto < 0.05, String(custo.texto));
          assert.deepEqual([custo.imagens, custo.semPreco], [0, []]);
          const limit = await plan(ticket, "Teste");
          assert.equal(limit.status, 429);
          assert.equal(limit.body.code, "plan_limit");
          await post("end", { ticket });
        },
      );
      await t.test(
        "120 tentativas sem conclusão esgotam o limite próprio de tentativas",
        async () => {
          const ticket = await start();
          for (let i = 0; i < 120; i++) {
            const control = await plan(ticket, "Bom dia");
            assert.equal(control.status, 200);
            assert.equal(control.body.review.status, "control");
          }
          const limit = await plan(ticket, "Mais");
          assert.equal(limit.status, 429);
          assert.equal(limit.body.code, "attempt_limit");
          await post("end", { ticket });
        },
      );
    },
  );
