import { browserEvents, diagnostic, timed, trace } from "./diagnostics.js";
import { learner, voice } from "./profiles.js";
import { chosenModels, exchange, roles } from "./models.js";
import { voiceRate } from "./prices.js";
import { dollar } from "./exchange.js";
import { askOpenAI, ending, forgetKey, looksLikeKey, savedKey, savedModels, saveKey, saveModels, tidyKey } from "./vault.js";
import { attachPairing } from "./pairing.js";
import { phoneDoor } from "./phone-door.js";
import { inspect, locate, imageOK } from "./pages.js";
import { preview } from "vite";
import { randomUUID } from "node:crypto";
import { instructions } from "./teacher.js";
import { client } from "./api.js";
import { teachTurn } from "./review.js";
import { released } from "./reload.js";
const port = Number(process.env.AULA_DESK_PORT || 5273),
  host = "127.0.0.1",
  origin = "http://" + host + ":" + port;
let key = process.env.OPENAI_API_KEY || "",
  origem = key ? process.env.AULA_CHAVE_DE || "ambiente" : "",
  chosen = chosenModels(await savedModels()),
  listing = null;
let opening = !key && process.env.AULA_CHAVE_DE === "salva"
  ? savedKey().then((found) => {
      // One written on the screen meanwhile is newer, and a forgotten one is gone.
      if (opening && !key && found) [key, origem] = [found, "salva"];
      opening = null;
    })
  : null;
delete process.env.OPENAI_API_KEY;
delete process.env.AULA_CHAVE_DE;
// The key itself never goes back to the page. Its last letters tell which one it is.
const settingsNow = () => ({
  chave: key ? { de: origem, fim: ending(key) } : opening ? { de: "abrindo", fim: "" } : null,
  // Does the account show the model of the voice? null when nobody asked yet.
  voz: listing ? listing.includes(exchange(chosen)(roles.voz.model)) : null,
  modelos: Object.entries(roles).map(([id, r]) => ({ id, nome: r.nome, faz: r.faz, padrao: r.model, atual: chosen[id] || r.model })),
});
const checked = async (candidate) => {
  const found = await askOpenAI(candidate);
  if (found.state === "ok") listing = found.list;
  return found.state;
};
// One after the other: a key forgotten while it was being kept stays forgotten.
let keeping = Promise.resolve();
async function configure(url, data) {
  if (url === "/api/phone") {
    if (data.abrir !== true) return [200, (door.close(), door.state())];
    const opened = await door.open();
    return [opened.erro ? 409 : 200, opened];
  }
  if (url === "/api/key") {
    if (data.esquecer === true) {
      key = origem = "";
      listing = opening = null;
      await forgetKey();
      keeping = keeping.then(() => key || forgetKey());
      return [200, settingsNow()];
    }
    const candidate = tidyKey(data.chave);
    if (!looksLikeKey(candidate)) return [400, { code: "format" }];
    const state = await checked(candidate);
    if (state === "invalid") return [401, { code: "invalid" }];
    if (state === "network") return [502, { code: "network" }];
    key = candidate;
    origem = "salvando";
    // It is good from now on. The one before leaves the disk first: with the
    // program closed in the middle, it is better to have none than the old one.
    // Not being able to keep it is no reason not to teach today.
    await forgetKey().catch(() => {});
    keeping = keeping
      .then(forgetKey)
      .then(() => key === candidate && saveKey(candidate))
      .then(
        () => key === candidate && (origem = "salva"),
        () => key === candidate && (origem = "sessao"),
      );
    return [200, settingsNow()];
  }
  if (url === "/api/models") {
    if (!listing && key) await checked(key);
    return [200, { lista: listing || [] }];
  }
  chosen = chosenModels(data.modelos);
  await saveModels(chosen);
  return [200, settingsNow()];
}
const desktop = "aula_" + port + "=" + randomUUID();
let connecting = 0,
  door = null;
const tickets = new Map(),
  calls = [];
// Ready before the first lesson, and asked again when it gets old.
void dollar();
const bill = () => ({ texto: 0, imagens: 0, estimado: 0, semPreco: new Set() });
const billed = (b) => ({ texto: b.texto, imagens: b.imagens, estimado: b.estimado, semPreco: [...b.semPreco] });
function readObject(raw) {
  try {
    const data = JSON.parse(raw);
    if (data && typeof data === "object" && !Array.isArray(data)) return data;
  } catch {}
}
async function api(req, res, next) {
  res.setHeader(
    "Content-Security-Policy",
    "frame-ancestors 'none'; object-src 'none'; base-uri 'none'; script-src 'self'",
  );
  res.setHeader("Cache-Control", "no-store");
  if (req.headers.host !== host + ":" + port) {
    res.writeHead(403);
    return res.end();
  }
  if (!req.url.startsWith("/api/")) {
    if (
      req.method === "GET" &&
      ["/", "/index.html"].includes(req.url.split("?")[0])
    )
      // The pass of this computer does not go to a telephone.
      if (!req.phone)
        res.setHeader(
          "Set-Cookie",
          desktop + "; HttpOnly; Path=/api; SameSite=Strict",
        );
    return next();
  }
  const reply = (status, data = {}) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(JSON.stringify(data));
  };
  if (req.url === "/api/status")
    return reply(200, req.phone ? { enabled: Boolean(key || opening), voiceProfiles: true, noCelular: true } : { enabled: Boolean(key || opening), voiceProfiles: true, ...settingsNow(), celular: door?.state() });
  const setting = ["/api/key", "/api/models", "/api/settings", "/api/phone"].includes(req.url);
  if (setting && req.phone) return reply(403);
  // Without a key a lesson can still be ended.
  const free = setting || ["/api/end", "/api/metrics"].includes(req.url);
  if (!key && !free) await opening;
  if (!key && !free) return reply(503);
  if (
    req.method !== "POST" ||
    !req.headers.cookie?.split(/;\s*/).includes(desktop) ||
    ![
      "/api/live",
      "/api/plan",
      "/api/metrics",
      "/api/end",
      "/api/read",
      "/api/locate",
      "/api/key",
      "/api/models",
      "/api/settings",
      "/api/phone",
    ].includes(req.url) ||
    req.headers.origin !== origin ||
    req.headers["content-type"] !== "application/json"
  )
    return reply(403);
  const now = Date.now();
  for (const [id, t] of tickets)
    if (t.until < now) {
      for (const a of t.jobs) a.abort();
      tickets.delete(id);
    }
  while (calls.length && calls[0] < now - 60000) calls.shift();
  const abort = new AbortController();
  const start = performance.now();
  let mark,
    job,
    reserving = false;
  res.on("close", () => {
    job?.delete(abort);
    if (!res.writableEnded)
      mark?.("aborted", performance.now() - start, "aborted");
  });
  res.on("close", () => abort.abort());
  try {
    let text = "";
    req.setEncoding("utf8");
    for await (const part of req) {
      text += part;
      if (
        text.length >
        (req.url === "/api/read"
          ? 3800000
          : req.url === "/api/plan"
            ? 7500000
            : 65536)
      )
        return reply(413);
    }
    const payload = readObject(text);
    if (!payload) return reply(400);
    if (setting) return reply(...(await configure(req.url, payload)));
    const {
      sdp,
      ticket,
      question,
      context,
      image,
      catalog,
      active,
      focus,
      photos = [],
      settings,
      stream,
      turn,
      events,
    } = payload;
    const id = trace();
    const live = req.url === "/api/live";
    let body;
    if (live) {
      mark = diagnostic(id);
      if (typeof sdp !== "string" || !sdp.startsWith("v=0")) return reply(400);
      if (calls.length >= 5 || tickets.size + connecting >= 3)
        return reply(429, { code: "session_limit" });
      reserving = true;
      connecting++;
      calls.push(now);
      body = {
        session: {
          model: exchange(chosen)(roles.voz.model),
          audio: { output: { voice } },
          delegation: { type: "client", acknowledgement_delay_ms: 250 },
          store: false,
          instructions: (await released("teacher.js", "instructions", instructions))(settings),
        },
        transport: { type: "webrtc", sdp },
      };
    } else {
      const t = tickets.get(ticket);
      if (!t) return reply(403, { code: "session_expired" });
      mark = diagnostic(t.id, turn);
      if (req.url === "/api/metrics") {
        if (
          !Array.isArray(events) ||
          events.length > 40 ||
          t.metrics < events.length
        )
          return reply(400);
        t.metrics -= events.length;
        for (const e of events)
          if (browserEvents.has(e?.event))
            diagnostic(t.id, e.turn)(
              e.event,
              e.ms,
              e.reason,
              e.status,
              e.at_ms,
              e.start_ms,
              e.end_ms,
            );
        return reply(200, { custo: billed(t.bill) });
      }
      if (req.url === "/api/end") {
        if (Array.isArray(events))
          for (const e of events.slice(0, 40))
            if (browserEvents.has(e?.event))
              diagnostic(t.id, e.turn)(
                e.event,
                e.ms,
                e.reason,
                e.status,
                e.at_ms,
                e.start_ms,
                e.end_ms,
              );
        for (const a of t.jobs) a.abort();
        mark("end", Date.now() - t.started);
        tickets.delete(ticket);
        // What was running has just been cut, and is counted in this moment.
        await new Promise((r) => setTimeout(r, 30));
        return reply(200, { custo: billed(t.bill) });
      }
      job = t.jobs;
      job.add(abort);
      const call = timed(client(key, abort.signal, mark, undefined, exchange(chosen, ["/api/read", "/api/locate"].includes(req.url)), (cost, model, guess) => {
        if (!cost) return guess ? undefined : void t.bill.semPreco.add(model);
        t.bill[cost.kind] += cost.usd;
        if (guess) t.bill.estimado += cost.usd;
      }), mark);
      if (req.url === "/api/read") {
        if (!imageOK(image)) return reply(400);
        if (t.pages-- <= 0) return reply(429);
        return reply(200, await inspect(call, image));
      }
      if (req.url === "/api/locate") {
        if (
          typeof question !== "string" ||
          question.length > 1200 ||
          !Array.isArray(catalog) ||
          !catalog.length ||
          catalog.some((p) => !p || typeof p !== "object") ||
          catalog.length > 12
        )
          return reply(400);
        if (t.lookups-- <= 0) return reply(429);
        return reply(200, {
          page: await locate(call, question, catalog, active, focus),
        });
      }
      if (!Array.isArray(photos) || photos.length > 2 || !photos.every(imageOK))
        return reply(400);
      if (
        typeof question !== "string" ||
        !question.trim() ||
        question.length > 1200 ||
        typeof context !== "string" ||
        context.length > 14500
      )
        return reply(400);
      if (t.remaining <= 0 || t.attempts >= 120) {
        const code = t.remaining <= 0 ? "plan_limit" : "attempt_limit";
        mark("limit", 0, code, 429);
        return reply(429, { code });
      }
      const parsed = readObject(context);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed))
        return reply(400);
      t.attempts++;
      t.remaining--;
      t.last = now;
      const progress =
        stream === true
          ? (preview) => {
              if (res.destroyed) return;
              if (!res.headersSent) {
                mark("first_chunk", performance.now() - start);
                res.writeHead(200, {
                  "Content-Type": "application/json",
                  "X-Aula-Stream": "1",
                  "Cache-Control": "no-store, no-transform",
                });
                res.write('{"stream":[\n');
              }
              res.write(JSON.stringify(preview) + ",\n");
            }
          : undefined;
      let completed = false;
      const result = await (await released("review.js", "teachTurn", teachTurn))(
        call,
        question,
        { ...parsed, settings: learner(settings) },
        t,
        abort.signal,
        photos,
        progress,
        mark,
        payload.progressive === 1,
      )
        .then((result) => {
          completed =
            !abort.signal.aborted &&
            !result.plan.fallback &&
            !result.plan.control &&
            ![
              "conflict",
              "unavailable",
              "source",
              "control",
              "missing",
            ].includes(result.review?.status);
          mark("requested_tool", 0, result.route?.tool ?? "none");
          mark(
            "delivered_tool",
            0,
            result.plan.rows?.[0]?.aid?.kind ??
              result.plan.rows?.[0]?.kind ??
              "none",
          );
          mark(
            "outcome",
            performance.now() - start,
            result.review?.status ?? (completed ? "complete" : "fallback"),
          );
          return result;
        })
        .finally(() => {
          if (!completed) t.remaining++;
        });
      mark("planned_mode", 0, result.plan?.mode);
      mark(
        "plan",
        performance.now() - start,
        result.plan?.fallback ? "fallback" : "ok",
      );
      if (res.headersSent)
        return res.end("null]," + JSON.stringify(result).slice(1));
      return reply(200, result);
    }
    // A connection that never opened reached nobody, so trying once more cannot
    // start two sessions. Any answer, even an error, is final.
    const post = (url, options) =>
      fetch(url, options).catch((e) => {
        const never = ["UND_ERR_CONNECT_TIMEOUT", "ECONNREFUSED", "ENOTFOUND", "EAI_AGAIN", "ENETUNREACH"];
        if (!never.includes(e?.cause?.code) || abort.signal.aborted) throw e;
        mark("live", performance.now() - start, "network", 0);
        return fetch(url, options);
      });
    const open = () => post(
      "https://api.openai.com/v1/" + (live ? "live/sessions" : "responses"),
      {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: JSON.stringify(body),
        signal: AbortSignal.any([abort.signal, AbortSignal.timeout(25000)]),
      },
    );
    let upstream = await open();
    // The voice chosen by hand was refused, and no session began. The default one
    // takes its place, as with the other models.
    if (live && body.session.model !== roles.voz.model && [400, 403, 404].includes(upstream.status)) {
      mark("model_fallback", performance.now() - start, "api", upstream.status);
      await upstream.body?.cancel().catch(() => {});
      body.session.model = roles.voz.model;
      upstream = await open();
    }
    const data = await upstream.json();
    mark(
      "live",
      performance.now() - start,
      upstream.ok ? "ok" : "api",
      upstream.status,
    );
    if (!upstream.ok)
      return reply(upstream.status, {
        code: data.error?.code,
        param: data.error?.param,
      });
    {
      const cambio = await dollar();
      if (abort.signal.aborted || res.destroyed) return;
      const ticketId = randomUUID();
      const epoch = Number(data.session?.expires_at ?? data.expires_at);
      const expiry = epoch < 1e12 ? epoch * 1000 : epoch;
      const until =
        Number.isFinite(expiry) && expiry > now
          ? Math.min(expiry, now + 60 * 60000)
          : now + 30 * 60000;
      tickets.set(ticketId, {
        id,
        bill: bill(),
        metrics: 36000,
        jobs: new Set(),
        started: Date.now(),
        until,
        images: 2,
        pages: 18,
        lookups: 60,
        sources: 4,
        remaining: 50,
        attempts: 0,
        replans: 0,
        imageAttempts: 0,
        last: 0,
      });
      return reply(201, {
        ticket: ticketId,
        sdp: data.transport.sdp,
        expires_at: Math.floor(until / 1000),
        modelo: body.session.model,
        tarifa: voiceRate(body.session.model),
        cambio,
      });
    }
  } catch (e) {
    if (!abort.signal.aborted)
      mark?.("error", performance.now() - start, e.name, e.status);
    if (res.headersSent)
      return res.end('null],"plan":{"mode":"talk","rows":[],"fallback":true}}');
    return reply(502, {
      code: ["row", "plan"].includes(e.message) ? e.message : e.name,
    });
  } finally {
    if (reserving) connecting--;
  }
}
const server = await preview({
  build: { outDir: process.env.AULA_DIST || "dist" },
  preview: { host, port, strictPort: true },
  plugins: [
    {
      name: "local",
      configurePreviewServer(s) {
        s.middlewares.use(api);
      },
    },
  ],
});
attachPairing(server.httpServer, origin);
door = phoneDoor(server.httpServer, { host: host + ":" + port, origin, cookie: desktop });
void dollar();
server.printUrls();
