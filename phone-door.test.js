import test from "node:test";
import assert from "node:assert/strict";
import { createServer, request } from "node:http";
import { forPhone, phoneDoor, servedAt } from "./phone-door.js";

const desk = { host: "127.0.0.1:5273", origin: "http://127.0.0.1:5273", cookie: "aula_5273=segredo" };
let port = 45275;
// O programa deste computador, trocado por um que só conta o que recebeu.
async function house(t, over = {}) {
  const seen = [], http = createServer((req, res) => {
    seen.push({ url: req.url, method: req.method, phone: req.phone, ...req.headers });
    res.end("dentro");
  });
  const mine = port++, name = "https://pc.exemplo.ts.net";
  const door = phoneDoor(http, desk, { port: mine, find: async () => name, ...over });
  t.after(() => door.close());
  const go = (path, { method = "GET", host = "pc.exemplo.ts.net", ...headers } = {}) =>
    new Promise((done, failed) => {
      const r = request({ port: mine, host: "127.0.0.1", path, method, headers: { host, ...headers } }, (res) => {
        let text = "";
        res.on("data", (x) => (text += x)).on("end", () => done({ status: res.statusCode, text, to: res.headers.location, cookie: res.headers["set-cookie"]?.[0] }));
      });
      r.on("error", failed);
      r.end();
    });
  return { door, seen, go };
}
const inside = async (h) => {
  const { url } = await h.door.open(), first = await h.go(new URL(url).pathname + new URL(url).search);
  return { url, first, pass: first.cookie.split(";")[0] };
};

test("sem abrir no computador não há porta, e sem convite ninguém entra", async (t) => {
  const h = await house(t);
  await assert.rejects(h.go("/"));
  assert.deepEqual(h.door.state(), { aberto: false, ligado: false });
  await h.door.open();
  for (const path of ["/", "/api/status", "/assets/x.js", "/?convite=" + "a".repeat(32), "/?convite="]) assert.equal((await h.go(path)).status, 403, path);
  assert.equal((await h.go("/", { cookie: "giz_celular=" + "a".repeat(32) })).status, 403);
  assert.equal(h.seen.length, 0, "nada chega ao programa");
});
test("o convite serve uma vez, deixa um passe seguro e some do endereço", async (t) => {
  const h = await house(t), { url, first, pass } = await inside(h);
  assert.deepEqual([first.status, first.to], [303, "/"]);
  assert.match(first.cookie, /HttpOnly; Secure; SameSite=Lax/);
  assert.deepEqual(h.door.state(), { aberto: true, ligado: true });
  const query = new URL(url).search;
  assert.equal((await h.go("/" + query)).status, 403, "outro aparelho com o mesmo código");
  assert.equal((await h.go("/" + query, { cookie: pass })).status, 303, "o mesmo aparelho pode recarregar");
  assert.equal((await h.go("/", { cookie: pass })).text, "dentro");
});
test("o celular dá aula e não chega à chave, às configurações nem ao passe do computador", async (t) => {
  const h = await house(t), { pass } = await inside(h), from = { cookie: pass, origin: "https://pc.exemplo.ts.net", "content-type": "application/json" };
  for (const path of ["/api/key", "/api/models", "/api/settings", "/api/phone", "/api/outra", "/api/plan?x=1"]) assert.equal((await h.go(path, { ...from, method: "POST" })).status, 403, path);
  assert.ok(!["/api/key", "/api/models", "/api/settings", "/api/phone"].some((p) => forPhone.has(p)));
  assert.equal(h.seen.length, 0);
  assert.equal((await h.go("/api/live", { ...from, method: "POST" })).text, "dentro");
  assert.deepEqual([h.seen[0].phone, h.seen[0].host, h.seen[0].origin, h.seen[0].cookie], [true, desk.host, desk.origin, desk.cookie]);
  // De outro site, com o passe do aluno, nada.
  assert.equal((await h.go("/api/live", { ...from, origin: "https://outro.exemplo", method: "POST" })).status, 403);
  assert.equal((await h.go("/api/live", { cookie: pass, method: "POST" })).status, 403);
  assert.equal((await h.go("/", { cookie: pass, host: "outro.exemplo" })).status, 403);
  assert.equal((await h.go("/", { cookie: pass, method: "DELETE" })).status, 403);
});
test("código novo tira quem estava, desconectar fecha, e adivinhar também", async (t) => {
  const h = await house(t), { pass } = await inside(h);
  await h.door.open();
  assert.equal((await h.go("/", { cookie: pass })).status, 403);
  for (let i = 0; i < 21; i++) await h.go("/?convite=" + String(i).padStart(32, "x")).catch(() => {});
  assert.equal(h.door.state().aberto, false);
  await inside(h);
  h.door.close();
  await assert.rejects(h.go("/"));
});
test("sem rede e com a porta ocupada, o motivo é dito", async (t) => {
  assert.deepEqual(await (await house(t, { find: async () => "", address: () => undefined })).door.open(), { erro: "rede" });
  const busy = createServer().listen(port, "127.0.0.1");
  t.after(() => busy.close());
  await new Promise((done) => busy.once("listening", done));
  assert.deepEqual(await (await house(t)).door.open(), { erro: "porta" });
});
test("na rede local o endereço é o do computador, com o certificado dele", async (t) => {
  const { certificate } = await import("./pairing.js");
  const x = await (await house(t, { find: async () => "", address: () => "127.0.0.1", keys: certificate })).door.open();
  assert.match(x.url, /^https:\/\/127\.0\.0\.1:\d+\/\?convite=[\w-]{32}$/);
  assert.ok(x.local && /^[0-9A-F]{2}(:[0-9A-F]{2}){31}$/.test(x.impressao));
});
test("o endereço do Tailscale só vale para esta porta, e nunca se for público", () => {
  const web = (proxy) => ({ Web: { "pc.exemplo.ts.net:443": { Handlers: { "/": { Proxy: proxy } } } } });
  assert.equal(servedAt(web("http://127.0.0.1:5275"), 5275), "https://pc.exemplo.ts.net");
  assert.equal(servedAt(web("http://localhost:5275/"), 5275), "https://pc.exemplo.ts.net");
  assert.equal(servedAt(web("http://127.0.0.1:3000"), 5275), "");
  assert.equal(servedAt({ ...web("http://127.0.0.1:5275"), AllowFunnel: { "pc.exemplo.ts.net:443": true } }, 5275), "");
  assert.equal(servedAt({}, 5275), "");
  assert.equal(servedAt(null, 5275), "");
});
