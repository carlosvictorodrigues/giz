// A conta de cada resposta, da voz e do câmbio, contra valores feitos à mão.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { checked, costOf, guessed, voiceRate } from "./prices.js";
import { meter, reais } from "./meter.js";
import { askBank, dollar, spare } from "./exchange.js";
import { client } from "./api.js";
import { roles } from "./models.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, a + " ≠ " + b);
test("texto: entrada nova, do cache, gravada no cache e saída têm preços próprios", () => {
  // 10.000 lidos, 4.000 do cache e 1.000 gravados: 5.000 a US$ 1, 4.000 a 0,05, 1.000 a 1,25 e 2.000 a 5.
  near(costOf("responses", "gpt-6.1-terra", { input_tokens: 10000, output_tokens: 2000, input_tokens_details: { cached_tokens: 4000, cache_write_tokens: 1000 } }).usd, 0.005 + 0.0002 + 0.00125 + 0.01);
  near(costOf("responses", "gpt-6-luna", { input_tokens: 5748, output_tokens: 400 }).usd, 0.0005748 + 0.0002);
  near(costOf("responses", "gpt-6-luna-2026-10-02", { input_tokens: 1e6, output_tokens: 0 }).usd, 0.1);
});
test("a decisão paga só o que lê, a pesquisa paga por busca e a moderação não paga", () => {
  near(costOf("decisions", "gpt-6-luna", { input_tokens: 5748, output_tokens: 900 }).usd, 0.0005748);
  near(costOf("responses", "gpt-5.4-mini", { input_tokens: 1000, output_tokens: 100 }, [{ type: "web_search_call" }, { type: "message" }]).usd, 0.00075 + 0.00045 + 0.01);
  near(costOf("moderations").usd, 0);
});
test("imagem: palavras, imagem de referência e imagem feita", () => {
  // O registro de uma aula real: 369 de texto e 363 de imagem.
  const made = costOf("images/generations", "gpt-image-2.5-flare", { input_tokens: 369, output_tokens: 363 });
  assert.equal(made.kind, "imagens");
  near(made.usd, 0.001845 + 0.01089);
  near(costOf("images/generations", "gpt-image-2", { input_tokens: 300, output_tokens: 0, input_tokens_details: { text_tokens: 100, image_tokens: 200 } }).usd, 0.0005 + 0.0016);
});
test("todo modelo padrão tem preço, e modelo desconhecido não vira zero", () => {
  assert.match(checked, /^\d{4}-\d{2}-\d{2}$/);
  for (const [id, { model }] of Object.entries(roles)) assert.ok(id === "voz" ? voiceRate(model) : costOf(id === "imagem" ? "images/generations" : id === "protecao" ? "moderations" : "responses", model, { input_tokens: 1 }), id);
  assert.equal(costOf("responses", "gpt-9-novo", { input_tokens: 10 }), null);
  assert.equal(costOf("responses", "gpt-5.4-outro", { input_tokens: 10 }), null, "não usa o preço de um parecido");
  assert.equal(voiceRate("gpt-live-9"), null);
});
test("a voz do exemplo da OpenAI: 2 minutos com 1 de vídeo custam US$ 0,12", () => {
  let t = 0;
  const m = meter(() => t), s = m.open({ tarifa: voiceRate("gpt-live-1.2"), cambio: { valor: 5, data: "2026-12-22" } });
  s.began();
  s.film(true);
  t = 60000;
  s.film(false);
  t = 120000;
  near(m.read().voz, 0.12 * 5);
});
test("o número da OpenAI substitui o relógio, nunca soma, e o último é o que vale", () => {
  let t = 0;
  const m = meter(() => t), at = () => Math.round((m.read().voz / 5 / 0.05) * 60);
  assert.equal(m.read(), null, "sem aula não há o que mostrar");
  const s = m.open({ tarifa: voiceRate("gpt-live-1.2"), cambio: { valor: 5, data: "2026-12-22" } });
  t = 4000;
  assert.equal(at(), 0, "antes de a voz começar não corre");
  s.began();
  t = 14000;
  assert.equal(at(), 10);
  s.used(12);
  assert.equal(at(), 12);
  t = 20000;
  assert.equal(at(), 18, "entre um aviso e outro, o relógio segue");
  s.used(17);
  s.used(17);
  assert.equal(at(), 17);
  s.ended();
  t = 90000;
  assert.equal(at(), 17, "desligada, não corre");
  s.used(16);
  assert.equal(at(), 16);
});
test("ligar de novo soma, e o que chega tarde fica na sessão certa", () => {
  let t = 0;
  const m = meter(() => t), open = { tarifa: voiceRate("gpt-live-1.2"), cambio: { valor: 5, data: "2026-12-22" } };
  const a = m.open(open);
  a.used(60);
  a.server({ texto: 0.01, imagens: 0.02, estimado: 0 });
  a.ended();
  const b = m.open(open);
  b.used(30);
  a.used(61);
  a.server({ texto: 0.03, imagens: 0.02, estimado: 0, semPreco: ["gpt-9"] });
  b.server({ texto: 0.005 });
  const c = m.read();
  near(c.voz, ((61 + 30) * 0.05 * 5) / 60);
  near(c.texto, 0.035 * 5);
  near(c.total, c.voz + c.texto + c.imagens);
  assert.deepEqual(c.semPreco, ["gpt-9"]);
  assert.match(reais(1234.5), /^R\$ 1\.234,50$/);
});
test("cada chamada é somada com o modelo que respondeu, e a cortada entra como estimativa", async () => {
  const spent = [], usage = { input_tokens: 1000, output_tokens: 100 };
  const run = (transport, model, signal) => client("x", signal, undefined, transport, model, (cost, name, guess) => spent.push([name, cost?.usd, !!guess]));
  await run(async () => Response.json({ usage }))("responses", { model: "gpt-6-luna" });
  // Recusado com 404 não custa. Quem respondeu foi o padrão.
  let n = 0;
  await run(async () => (n++ ? Response.json({ usage }) : Response.json({ error: {} }, { status: 404 })), () => "gpt-6-astra")("responses", { model: "gpt-6-luna" });
  assert.deepEqual(spent.map((s) => s[0]), ["gpt-6-luna", "gpt-6-luna"]);
  near(spent[1][1], 0.0001 + 0.00005);
  const cut = new AbortController();
  const pending = run((_, o) => new Promise((_, no) => o.signal.addEventListener("abort", () => no(o.signal.reason))), undefined, cut.signal)("responses", { model: "gpt-6-luna", input: "a".repeat(4000) });
  cut.abort();
  await assert.rejects(pending);
  assert.equal(spent.at(-1)[2], true);
  assert.ok(spent.at(-1)[1] > 0.0001 && spent.at(-1)[1] < 0.00011);
  // Sem rede ninguém cobrou nada.
  await assert.rejects(run(async () => { throw TypeError("fetch failed"); })("responses", { model: "gpt-6-luna" }));
  assert.equal(spent.length, 3);
  // Uma imagem interrompida conta como uma das que as aulas pedem.
  const image = guessed("images/generations", "gpt-image-2", "a".repeat(400));
  assert.ok(image.kind === "imagens" && image.usd > 0.01 && image.usd < 0.013);
  // A foto vai como um milhão de letras, e não é paga por letra.
  const photo = guessed("responses", "gpt-6-luna", JSON.stringify({ input: [{ image_url: "data:image/jpeg;base64," + "A".repeat(1.2e6) }] }));
  assert.ok(photo.usd < 0.0002, String(photo.usd));
  // Interrompida pelo servidor, a resposta diz quanto foi. Antes de sair, não custa.
  const sse = (event) => async () => new Response("data: " + JSON.stringify(event) + "\n\n", { headers: { "Content-Type": "text/event-stream" } });
  await assert.rejects(run(sse({ type: "response.incomplete", response: { usage } }))("responses", { model: "gpt-6-luna" }, 5000, () => {}));
  near(spent.at(-1)[1], 0.0001 + 0.00005);
  const count = spent.length;
  await assert.rejects(run(async (_, o) => { o.signal.throwIfAborted(); }, undefined, AbortSignal.abort())("responses", { model: "gpt-6-luna", input: "a".repeat(4000) }));
  assert.equal(spent.length, count);
});
test("o dólar vem do Banco Central, sem rede vale o último guardado, e nada absurdo entra", async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), "aula-cambio-")), before = process.env.AULA_DADOS;
  process.env.AULA_DADOS = dir;
  t.after(async () => {
    if (before === undefined) delete process.env.AULA_DADOS;
    else process.env.AULA_DADOS = before;
    await rm(dir, { recursive: true, force: true });
  });
  let url;
  const bank = (valor, data = "2026-12-22 13:11:21.128598") => async (u) => ((url = u), Response.json({ value: valor ? [{ cotacaoVenda: valor, dataHoraCotacao: data }] : [] }));
  assert.deepEqual(await askBank(new Date(2026, 11, 26, 12), bank(5.6635)), { valor: 5.6635, data: "2026-12-22" });
  assert.match(url, /dataInicial='12-16-2026'&@dataFinalCotacao='12-26-2026'/);
  for (const ruim of [0, 0.02, 900]) await assert.rejects(askBank(new Date(), bank(ruim)));
  assert.deepEqual(await dollar(async () => { throw Error("sem rede"); }), spare);
});
