// A chave é de quem usa: fica fora do projeto, não volta para a tela e só é
// guardada depois que a OpenAI a reconhece.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { askOpenAI, ending, folder, forgetKey, looksLikeKey, savedKey, savedModels, saveKey, saveModels, tidyKey } from "./vault.js";
import { chosenModels, exchange, roles } from "./models.js";
import { client } from "./api.js";
import { readFileSync, readdirSync } from "node:fs";

const fake = "sk-teste-" + "a1B2c3D4".repeat(5);
async function place(t) {
  const dir = await mkdtemp(path.join(tmpdir(), "aula-cofre-")), before = process.env.AULA_DADOS;
  process.env.AULA_DADOS = path.join(dir, "dados");
  t.after(async () => {
    if (before === undefined) delete process.env.AULA_DADOS;
    else process.env.AULA_DADOS = before;
    await rm(dir, { recursive: true, force: true });
  });
  return process.env.AULA_DADOS;
}
test("a chave colada volta inteira na próxima vez, e no Windows o arquivo não a mostra", async (t) => {
  const dir = await place(t);
  assert.equal(await savedKey(), "");
  await saveKey(fake);
  assert.equal(await savedKey(), fake);
  const raw = await readFile(path.join(dir, "chave.json"), "utf8");
  if (process.platform === "win32") assert.ok(!raw.includes(fake.slice(9, 25)));
  else assert.equal((await stat(path.join(dir, "chave.json"))).mode & 0o077, 0);
  await forgetKey();
  assert.equal(await savedKey(), "");
  await forgetKey();
});
test("sem a variável de teste, a pasta fica na casa do usuário, fora do projeto", () => {
  const before = process.env.AULA_DADOS;
  delete process.env.AULA_DADOS;
  assert.match(folder(), /\.giz$/);
  assert.ok(!folder().startsWith(process.cwd()));
  if (before !== undefined) process.env.AULA_DADOS = before;
});
test("espaço, aspas e quebra de linha em volta não estragam a chave", () => {
  assert.equal(tidyKey(` "${fake}"\n`), fake);
  assert.ok(looksLikeKey(fake));
  for (const s of ["", "minha chave", "pk-" + "a".repeat(40), "sk-curta", null]) assert.ok(!looksLikeKey(tidyKey(s)), String(s));
  assert.equal(ending(fake).length, 4);
});
test("a chave é conferida por uma consulta que não custa nada", async () => {
  const seen = [];
  const answer = (status, body = {}) => async (url, o) => (seen.push([url, o]), Response.json(body, { status }));
  assert.deepEqual(await askOpenAI(fake, answer(200, { data: [{ id: "gpt-b" }, { id: "gpt-a" }] })), { state: "ok", list: ["gpt-a", "gpt-b"] });
  assert.equal(seen[0][0], "https://api.openai.com/v1/models");
  assert.equal(seen[0][1].method, undefined);
  for (const [status, state] of [[401, "invalid"], [403, "limited"], [500, "network"]]) assert.equal((await askOpenAI(fake, answer(status))).state, state);
  assert.equal((await askOpenAI(fake, async () => { throw Error("sem rede"); })).state, "network");
});
test("modelo trocado vale no lugar do padrão, e só o que mudou é guardado", async (t) => {
  await place(t);
  const chosen = chosenModels({ escrita: "gpt-novo", passos: roles.passos.model, imagem: "", voz: "nome com espaço", inventado: "x", leitura: " gpt-olhos " });
  assert.deepEqual(chosen, { escrita: "gpt-novo", leitura: "gpt-olhos" });
  await saveModels(chosen);
  assert.deepEqual(await savedModels(), chosen);
  assert.equal(exchange(chosen)(roles.escrita.model), "gpt-novo");
  assert.equal(exchange(chosen)(roles.passos.model), roles.passos.model, "a leitura não muda os outros passos");
  assert.equal(exchange(chosen, true)(roles.leitura.model), "gpt-olhos");
  assert.equal(exchange()("qualquer"), "qualquer");
});
test("se o modelo escolhido recusa o pedido, a aula segue com o padrão", async () => {
  const asked = [];
  const call = client("x", undefined, undefined, async (_, o) => (asked.push(JSON.parse(o.body).model), Response.json(asked.length === 1 ? { error: { code: "model_not_found" } } : { ok: 1 }, { status: asked.length === 1 ? 404 : 200 })), () => "gpt-inexistente");
  assert.deepEqual(await call("responses", { model: roles.passos.model }), { ok: 1 });
  assert.deepEqual(asked, ["gpt-inexistente", roles.passos.model]);
});
test("todo modelo que o código pede tem um papel que se pode trocar", () => {
  const known = new Set(Object.values(roles).map((r) => r.model));
  // prices.js has a price for models that nobody asks for by default.
  const skip = /\.test\.js$|-check\.js$|lesson-mocks|audit|trial|prices/;
  for (const f of readdirSync(".").filter((f) => f.endsWith(".js") && !skip.test(f)))
    for (const [, name] of readFileSync(f, "utf8").matchAll(/"((?:gpt|omni|o\d)-[a-z0-9.-]+)"/g)) assert.ok(known.has(name), f + ": " + name);
});
