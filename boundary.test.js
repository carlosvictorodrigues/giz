import test from "node:test";
import assert from "node:assert/strict";
import { client } from "./api.js";
import { profile, greeting } from "./profiles.js";
import { timed } from "./diagnostics.js";
const reply = (status, data = {}, after = "0") =>
  Response.json(data, { status, headers: { "Retry-After": after } });
test("sem palavrões em qualquer nível, conhecido ou não", () => {
  for (const grade of [undefined, null, -1, 0, 1, 5, 9, 10, 12, 13, "12"]) {
    assert.match(profile({ grade }), /Sem palavrões/);
    assert.doesNotMatch(greeting() + profile({ grade }), /porra|Use palavrões/i);
  }
});
test("429 temporário só repete uma vez, mantém store false e registra uso total", async () => {
  let n = 0;
  const events = [],
    mark = (...args) => events.push(args);
  const api = timed(
    client("local", undefined, mark, async (_, opts) => {
      assert.equal(JSON.parse(opts.body).store, false);
      return ++n === 1
        ? reply(429)
        : reply(200, {
            status: "completed",
            usage: {
              input_tokens: 9,
              output_tokens: 7,
              input_tokens_details: { cached_tokens: 4 },
              output_tokens_details: { reasoning_tokens: 3 },
            },
          });
    }),
    mark,
  );
  await api("responses", { store: true });
  assert.equal(n, 2);
  assert.equal(events[0][0], "retry");
  assert.equal(events.at(-1).at(-1).output_tokens_details.reasoning_tokens, 3);
});
test("Respeita cota, cancelamento, prazo, recusa e limites de material", async () => {
  for (const [path, code, why, after, n] of [
    ["decisions", 503, "service_unavailable", "0", 2],
    ["responses", 429, "insufficient_quota", "0", 1],
    ["responses", 429, "rate_limit_exceeded", "4", 1],
    ["responses", 400, "invalid", "0", 1],
    ["images/generations", 503, "service_unavailable", "0", 1],
  ]) {
    let i = 0;
    const api = client("local", undefined, undefined, async (_, o) => {
      if (path === "decisions") assert.ok(!("store" in JSON.parse(o.body)));
      i++;
      return reply(code, { error: { code: why } }, after);
    });
    await assert.rejects(api(path, {}), { status: code, code: why });
    assert.equal(i, n);
  }
  const cancel = new AbortController();
  let i = 0;
  const api = client(
    "local",
    cancel.signal,
    () => cancel.abort(),
    async () => {
      i++;
      return reply(503);
    },
  );
  await assert.rejects(api("responses", {}), { name: "AbortError" });
  assert.equal(i, 1);
});
test("Resposta incompleta nunca equivale a uma solução", async () => {
  const api = client("local", undefined, undefined, async () =>
    reply(200, {
      status: "incomplete",
      usage: { input_tokens: 20 },
      output: [{ text: "parcial" }],
    }),
  );
  await assert.rejects(
    api("responses", {}),
    (e) => e.code === "incomplete" && e.usage.input_tokens === 20,
  );
});
