// O servidor sobe sem chave, pede uma, confere e passa a usá-la. Ela nunca
// volta para a página, e ninguém de fora mexe nela.
import assert from "node:assert/strict";
import { test } from "node:test";
import { fork } from "node:child_process";
import { createServer } from "node:net";
import { mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { once } from "node:events";
import { fileURLToPath } from "node:url";
import { resolve, dirname } from "node:path";

const root = dirname(fileURLToPath(import.meta.url));
const good = "sk-teste-boa-" + "a1B2c3D4".repeat(4), bad = "sk-teste-ruim-" + "a1B2c3D4".repeat(4), down = "sk-teste-fora-" + "a1B2c3D4".repeat(4);
async function serve() {
  const { default: assert } = await import("node:assert/strict");
  globalThis.fetch = async (url, o) => {
    const key = o.headers.Authorization.replace("Bearer ", "");
    if (url.endsWith("/v1/models")) {
      if (key === down) throw Error("sem rede");
      return key === good ? Response.json({ data: [{ id: "gpt-live-1.2" }, { id: "gpt-outro" }] }) : Response.json({ error: { code: "invalid_api_key" } }, { status: 401 });
    }
    assert.ok(url.endsWith("/live/sessions"));
    if (JSON.parse(o.body).session.model === "gpt-live-recusado") return Response.json({ error: { code: "model_not_found" } }, { status: 404 });
    process.send({ key: key === good, model: JSON.parse(o.body).session.model, voice: JSON.parse(o.body).session.audio.output.voice });
    return Response.json({ transport: { sdp: "v=0 fixture" }, session: { expires_at: Date.now() + 600000 } });
  };
  await import("./server.js");
  process.send("ready");
}
if (process.argv[2] === "--chave") await serve();
else
  test("sem chave, com chave recusada, com chave boa e sem ela outra vez", { timeout: 60000 }, async (t) => {
    const probe = createServer();
    probe.listen(0, "127.0.0.1");
    await once(probe, "listening");
    const port = probe.address().port;
    await new Promise((r) => probe.close(r));
    await mkdir(resolve(root, "test-results"), { recursive: true });
    const cwd = await mkdtemp(resolve(root, "test-results", "chave-"));
    await mkdir(resolve(cwd, "empty"));
    const child = fork(fileURLToPath(import.meta.url), ["--chave"], { cwd, windowsHide: true, silent: true, execArgv: [], env: { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, TEMP: cwd, TMP: cwd, AULA_DESK_PORT: String(port), AULA_DIST: "empty", AULA_DADOS: resolve(cwd, "dados") } });
    const said = [];
    let log = "";
    child.on("message", (m) => said.push(m));
    child.stdout.on("data", (s) => (log += s));
    child.stderr.on("data", (s) => (log += s));
    t.after(async () => {
      if (child.exitCode === null) {
        const exited = once(child, "exit");
        child.kill();
        await exited;
      }
      await rm(cwd, { recursive: true, force: true, maxRetries: 8, retryDelay: 400 });
    });
    for (let i = 0; i < 1500 && !said.includes("ready"); i++) await new Promise((r) => setTimeout(r, 10));
    assert.ok(said.includes("ready"), log.slice(0, 400));
    const origin = "http://127.0.0.1:" + port;
    const cookie = (await fetch(origin + "/index.html")).headers.get("set-cookie").split(";")[0];
    const replies = [];
    const post = async (path, data, headers = {}) => {
      const r = await fetch(origin + "/api/" + path, { method: "POST", headers: { cookie, origin, "content-type": "application/json", ...headers }, body: JSON.stringify(data) });
      const text = await r.text();
      replies.push(text);
      return { status: r.status, body: JSON.parse(text || "{}") };
    };
    const status = async () => (await fetch(origin + "/api/status")).json();

    const first = await status();
    assert.deepEqual([first.enabled, first.chave, first.modelos.length], [false, null, 7]);
    assert.ok(first.modelos.every((m) => m.atual === m.padrao && m.nome && m.faz));
    assert.equal((await post("live", { sdp: "v=0" })).status, 503);
    for (const path of ["key", "models", "settings"])
      for (const h of [{ cookie: "" }, { origin: "http://localhost:1" }, { "content-type": "text/plain" }]) assert.equal((await post(path, { chave: good }, h)).status, 403, path);
    for (const [chave, code, http] of [["oi", "format", 400], [bad, "invalid", 401], [down, "network", 502]]) {
      const r = await post("key", { chave });
      assert.deepEqual([r.status, r.body.code], [http, code]);
    }
    assert.equal((await status()).enabled, false, "chave recusada não fica");

    const saved = await post("key", { chave: `  ${good}\n` });
    assert.equal(saved.status, 200);
    assert.deepEqual([saved.body.chave, saved.body.voz], [{ de: "salvando", fim: good.slice(-4) }, true]);
    // A que estava no disco sai antes de a nova entrar.
    for (let i = 0; i < 400 && (await status()).chave.de === "salvando"; i++) await new Promise((r) => setTimeout(r, 100));
    assert.equal((await status()).chave.de, "salva");
    await stat(resolve(cwd, "dados/chave.json"));
    assert.deepEqual((await post("models", {})).body.lista, ["gpt-live-1.2", "gpt-outro"]);
    assert.equal((await post("live", { sdp: "v=0" })).status, 201);
    assert.deepEqual(said.at(-1), { key: true, model: "gpt-live-1.2", voice: "bossa" });

    const changed = await post("settings", { modelos: { voz: "gpt-live-novo", passos: "nome inválido!" } });
    assert.equal(changed.body.modelos.find((m) => m.id === "voz").atual, "gpt-live-novo");
    assert.equal(changed.body.modelos.find((m) => m.id === "passos").atual, "gpt-6-luna");
    assert.deepEqual(JSON.parse(await readFile(resolve(cwd, "dados/modelos.json"), "utf8")), { voz: "gpt-live-novo" });
    await post("live", { sdp: "v=0" });
    assert.equal(said.at(-1).model, "gpt-live-novo");
    // Voz recusada pela conta: a aula começa com a padrão.
    assert.equal((await post("settings", { modelos: { voz: "gpt-live-recusado" } })).body.voz, false);
    const began = await post("live", { sdp: "v=0" });
    assert.deepEqual([began.status, said.at(-1).model], [201, "gpt-live-1.2"]);
    assert.equal((await post("settings", { modelos: {} })).body.modelos.find((m) => m.id === "voz").atual, "gpt-live-1.2");

    assert.equal((await post("key", { esquecer: true })).body.chave, null);
    await assert.rejects(stat(resolve(cwd, "dados/chave.json")));
    // Sem chave no meio da aula, ainda se consegue encerrar.
    assert.equal((await post("end", { ticket: began.body.ticket })).status, 200);
    assert.equal((await post("live", { sdp: "v=0" })).status, 503);
    assert.ok(![...replies, JSON.stringify(await status()), log].join().includes(good), "a chave nunca volta");
  });
