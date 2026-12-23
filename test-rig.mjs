// A lesson without a browser, a network or a voice. The real modules of the page
// run against a simulated clock, WebRTC, audio and window, and the test plays the
// part of who speaks: it sends what the learner and the teacher said and reads
// what the page asked for.
export const load = (file) => import(new URL(file, import.meta.url).href);

const real = {
  setTimeout: globalThis.setTimeout,
  clearTimeout: globalThis.clearTimeout,
  setInterval: globalThis.setInterval,
  clearInterval: globalThis.clearInterval,
  setImmediate: globalThis.setImmediate,
  now: performance.now,
  timeout: AbortSignal.timeout,
  fetch: globalThis.fetch,
};

export function fakeClock() {
  let now = 1000,
    seq = 0;
  const timers = new Map();
  globalThis.setTimeout = (fn, ms = 0, ...args) => {
    const id = ++seq;
    timers.set(id, { id, at: now + Math.max(0, Number(ms) || 0), fn, args });
    return id;
  };
  globalThis.setInterval = (fn, ms = 0, ...args) => {
    const id = ++seq;
    timers.set(id, { id, at: now + ms, fn, args, every: Math.max(1, ms) });
    return id;
  };
  globalThis.clearTimeout = globalThis.clearInterval = (id) => {
    timers.delete(id);
  };
  performance.now = () => now;
  AbortSignal.timeout = (ms) => {
    const c = new AbortController();
    globalThis.setTimeout(
      () => c.abort(new DOMException("timeout", "TimeoutError")),
      ms,
    );
    return c.signal;
  };
  const drain = () => new Promise((r) => real.setImmediate(r));
  async function advance(ms) {
    const target = now + ms;
    for (;;) {
      let next = null;
      for (const t of timers.values())
        if (
          t.at <= target &&
          (!next || t.at < next.at || (t.at === next.at && t.id < next.id))
        )
          next = t;
      if (!next) break;
      now = Math.max(now, next.at);
      if (next.every) next.at += next.every;
      else timers.delete(next.id);
      next.fn(...next.args);
      await drain();
    }
    now = target;
    await drain();
  }
  function restore() {
    globalThis.setTimeout = real.setTimeout;
    globalThis.clearTimeout = real.clearTimeout;
    globalThis.setInterval = real.setInterval;
    globalThis.clearInterval = real.clearInterval;
    performance.now = real.now;
    AbortSignal.timeout = real.timeout;
    globalThis.fetch = real.fetch;
  }
  return { advance, drain, restore, now: () => now, timers };
}

// Sessão completa: live.js real ligado a um "Live" e a um "/api/plan" de mentira.
export async function sessao(t, { plan, board: reuse, book } = {}) {
  const clock = fakeClock();
  const { connect } = await load("live.js");
  const { createBoard } = await load("director.js");
  const board = reuse || createBoard();
  const state = {
    visibility: "visible",
    audio: false,
    sent: [], // tudo o que o aplicativo mandou ao Live
    plans: [], // corpo de cada POST /api/plan
    notices: [], // avisos mostrados na tela (update(message))
    failures: [], // mensagens de encerramento (fail(message))
    aborted: 0,
    plan: plan || (async () => ({ mode: "talk", rows: [] })),
  };
  class Channel {
    readyState = "open";
    send(data) {
      state.sent.push({ at: Math.round(clock.now() - t0), ...JSON.parse(data) });
    }
  }
  let channel;
  globalThis.RTCPeerConnection = class {
    connectionState = "new";
    createDataChannel() {
      return (channel = new Channel());
    }
    addTransceiver() {
      return { currentDirection: "sendonly", sender: { replaceTrack: async () => {} } };
    }
    async getStats() {
      return new Map();
    }
    addTrack() {}
    async createOffer() {
      return { type: "offer", sdp: "v=0\r\n" };
    }
    async setLocalDescription() {}
    async setRemoteDescription() {}
    close() {}
  };
  globalThis.RTCRtpSender = { getCapabilities: () => ({ codecs: [] }) };
  class AudioNode_ {
    connect(n) {
      return n;
    }
  }
  globalThis.AudioContext = class {
    currentTime = 0;
    destination = new AudioNode_();
    createAnalyser() {
      const a = new AudioNode_();
      a.getFloatTimeDomainData = (s) => s.fill(state.audio ? 0.2 : 0);
      return a;
    }
    createGain() {
      const g = new AudioNode_();
      g.gain = { cancelScheduledValues() {}, setTargetAtTime() {} };
      return g;
    }
    createMediaStreamSource() {
      return new AudioNode_();
    }
    async resume() {}
    close() {}
  };
  globalThis.Audio = class {
    play() {
      return Promise.resolve();
    }
  };
  globalThis.MediaStream = class {};
  const bus = new EventTarget();
  globalThis.window = {
    addEventListener: (...a) => bus.addEventListener(...a),
    removeEventListener: (...a) => bus.removeEventListener(...a),
    dispatchEvent: (e) => bus.dispatchEvent(e),
  };
  // DOM mínimo para scene.visible(): toda linha que está no quadro "existe" na
  // página, dentro da janela e sem animação pendente. Só a visibilidade da aba varia.
  const child = {
    getBoundingClientRect: () => ({ top: 100, bottom: 300, left: 20, right: 900, width: 880, height: 200 }),
    getAnimations: () => [],
    scrollIntoView() {},
  };
  const element = {
    ...child,
    isConnected: true,
    closest: (sel) => (sel === ".paused" && board.paused ? {} : null),
    querySelector: (sel) => (sel === "img" || sel.startsWith(".art-current") ? null : child),
  };
  globalThis.document = {
    documentElement: { dataset: {} },
    get hidden() {
      return state.visibility === "hidden";
    },
    get visibilityState() {
      return state.visibility;
    },
    hasFocus: () => state.visibility !== "hidden",
    querySelector(sel) {
      const id = /data-object="(.*)"\]$/.exec(sel)?.[1];
      const rows = [...board.rows, ...board.aside, board.preview?.row].filter(Boolean);
      return rows.some((r) => String(r.turn) === id) ? element : null;
    },
  };
  globalThis.CSS = { escape: (s) => String(s) };
  globalThis.getComputedStyle = () => ({ visibility: "visible", opacity: "1" });
  globalThis.innerHeight = 800;
  globalThis.innerWidth = 1280;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      mediaDevices: {
        getUserMedia: async () => ({
          getTracks: () => [{ stop() {} }],
          getAudioTracks: () => [{}],
        }),
      },
    },
  });
  const response = (status, data) => ({
    ok: status >= 200 && status < 300,
    status,
    headers: { get: () => null },
    json: async () => data,
    clone() {
      return this;
    },
  });
  globalThis.fetch = async (url, init = {}) => {
    if (url === "/api/live") return response(201, { ticket: "auditoria", sdp: "v=0\r\n" });
    if (url !== "/api/plan") return response(200, {});
    const body = JSON.parse(init.body);
    const entry = { at: Math.round(clock.now() - t0), question: body.question, context: JSON.parse(body.context), aborted: false };
    state.plans.push(entry);
    let settled = false;
    const cancelled = new Promise((_, reject) => {
      const fire = () => {
        if (settled) return; // aborto depois da resposta não conta
        entry.aborted = true;
        state.aborted++;
        reject(init.signal.reason);
      };
      if (init.signal?.aborted) fire();
      else init.signal?.addEventListener("abort", fire, { once: true });
    });
    const value = await Promise.race([Promise.resolve(state.plan(body, entry)), cancelled]);
    settled = true;
    if (value?.status) return response(value.status, {});
    // Aula dada enquanto é escrita: cada trecho é [quantas notas, em que ms]. O último vem no plano final.
    // Se o último não tem hora, nunca chega.
    if (value?.emTrechos) {
      const { emTrechos, ...p } = structuredClone(value), { sequence = [], ...head } = p, steps = [head, ...sequence];
      const encoder = new TextEncoder();
      let at = 0;
      const parts = emTrechos.map(([n, ms], i) => {
        const from = at;
        at += n;
        return { ms, text: (i ? "" : '{"stream":[\n') + (i === emTrechos.length - 1 ? 'null],"plan":' + JSON.stringify({ ...p, evidence: "revisao", continuation: { released: from, start: from } }) + "}" : steps.slice(from, from + n).map((step, k) => JSON.stringify({ mode: "step", index: from + k, head: { ...step, evidence: "revisao" } }) + ",\n").join("")) };
      });
      return new Response(
        new ReadableStream({
          start(controller) {
            const fail = () => {
              entry.cortado = true;
              try { controller.error(init.signal.reason); } catch {}
            };
            init.signal?.addEventListener("abort", fail, { once: true });
            for (const [i, part] of parts.entries())
              if (part.ms !== undefined)
                setTimeout(() => {
                  if (init.signal?.aborted) return;
                  controller.enqueue(encoder.encode(part.text));
                  if (i === parts.length - 1) controller.close();
                }, part.ms);
          },
        }),
        { headers: { "X-Aula-Stream": "1" } },
      );
    }
    // Como o servidor de verdade entrega: a primeira nota sai antes e o resto vem no mesmo fluxo.
    if (value?.emPartes && value.sequence?.length) {
      const { emPartes, contou, ...p } = structuredClone(value), { sequence, ...head } = p;
      const { pause, close, ...first } = { ...head, evidence: "revisao" };
      // A resposta sai, e depois chega o que ela já contou da aula que espera.
      const depois = contou ? [{ mode: "plan", plan: { ...p, evidence: "revisao", continuation: { released: 1, start: 1 } } }, { mode: "told", id: entry.context.porVir?.id, ...contou }].map((x) => JSON.stringify(x) + ",\n").join("") : "";
      return new Response(
        '{"stream":[\n' + JSON.stringify({ mode: "step", index: 0, head: first }) + ',\n' + depois + 'null],"plan":' +
          JSON.stringify({ ...p, evidence: "revisao", continuation: { released: 1, start: 1 } }) + "}",
        { headers: { "X-Aula-Stream": "1" } },
      );
    }
    return response(200, { plan: value });
  };

  const t0 = clock.now();
  const stop = connect(
    board,
    (message) => {
      if (message) state.notices.push({ at: Math.round(clock.now() - t0), message });
    },
    (message) => state.failures.push({ at: Math.round(clock.now() - t0), message }),
    book,
  );
  t.after(() => {
    try {
      stop();
    } catch {}
    clock.restore();
  });
  await clock.advance(40);
  let n = 0;
  const emit = (e) => channel.onmessage({ data: JSON.stringify(e) });
  emit({ type: "session.started", session: { audio: { output: { voice: "bossa" } } } });
  await clock.advance(10);
  const ms = () => Math.round(clock.now() - t0);
  const delta = (kind, text) => {
    const end = ms();
    emit({
      type: `session.${kind}_transcript.delta`,
      delta: text,
      start_ms: end - 200,
      end_ms: end,
      event_id: "e" + ++n,
    });
  };
  // Fala do aluno: um fragmento por palavra, 200 ms cada, como nos logs reais
  // (duração de todo input_delta = 200 ms; intervalo mediano de chegada = 237 ms).
  // Como numa transcrição real, cada palavra depois da primeira da sessão leva o espaço à frente.
  let falou = false;
  async function aluno(text, { passo = 200 } = {}) {
    const words = text.match(/\s*\S+/g) || [];
    for (const [i, w] of words.entries()) {
      await clock.advance(passo);
      delta("input", i === 0 && falou && !/^\s/.test(w) ? " " + w : w);
      falou = true;
    }
  }
  // Fala do professor (Live): áudio com energia + fragmentos de transcrição.
  async function professor(text, { passo = 200 } = {}) {
    state.audio = true;
    for (const w of text.match(/\s*\S+/g) || []) {
      await clock.advance(passo);
      delta("output", w);
    }
    await clock.advance(120);
    state.audio = false;
  }
  const delegar = (id = "d" + ++n) => emit({ type: "session.delegation.created", delegation: { id, target: "client" } });
  const falas = () => state.sent.filter((e) => e.type === "session.commentary.append" && e.content);
  const instrucoes = () => state.sent.filter((e) => e.type === "session.instructions.append");
  return { clock, board, state, emit, aluno, professor, delegar, falas, instrucoes, ms, delta };
}

export const texto = (ink, speech) => ({ kind: "text", ink, speech, highlight: false, labels: [], values: [], variant: "" });
export const passo = (ink, speech, extra = {}) => ({ mode: "more", singleStep: true, stage: "start", task: "lesson", rows: [texto(ink, speech)], ...extra });
export const resumo = (r) =>
  JSON.stringify({
    fase: r.board.phase,
    pausado: r.board.paused,
    linhas: r.board.rows.length,
    planos: r.state.plans.map((p) => [p.at, p.question, p.aborted ? "abortado" : "ok"]),
    falas: r.falas().map((e) => [e.at, e.content.slice(0, 60)]),
    instrucoes: r.instrucoes().map((e) => [e.at, e.content.slice(0, 70)]),
    avisos: r.state.notices,
    encerramento: r.state.failures,
  });
