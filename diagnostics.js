import { mkdir, appendFile, stat, rename, rm } from "node:fs/promises";
import { readFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const dir = join(process.cwd(), "logs");
const log = join(dir, "aula.jsonl");
export const trace = () => randomBytes(6).toString("hex");
export const browserEvents = new Set([
  "orientation",
  "step_ready",
  "step_sent",
  "step_skip",
  "step_error",
  "step_resume",
  "step_cancel",
  "step_shown",
  "picture_shown",
  "draft_budget",
  "reference_recovered",
  "deadline",
  "phase_change",
  "offscript",
  "early_return",
  "suspended",
  "resumed",
  "lesson_warning",
  "cue_rejected",
  "idle_warning",
  "board_context",
  "audio_drift",
  "material_wait",
  "material_ready",
  "material_error",
  "material_cancel",
  "metrics_gap",
  "canvas",
  "canvas_start",
  "gesture",
  "effort",
  "drawing_step",
  "layout_fix",
  "teaching",
  "planned_mode",
  "objective",
  "board_result",
  "incomplete",
  "replan",
  "after_input",
  "early_audio",
  "first_draw",
  "first_sound",
  "voice_lead",
  "voice_bridge",
  "usage",
  "api_error",
  "delegation",
  "cue",
  "cue_ack",
  "context_ack",
  "lecture",
  "cue_retry",
  "stalled",
  "asked",
  "speech_end",
  "speech_after_cue",
  "review_scroll",
  "offscreen",
  "mode",
  "archive",
  "voice_only",
  "media_ready",
  "media_dropped",
  "input_delta",
  "output_delta",
  "anchor",
  "mic",
  "connected",
  "input",
  "transcript",
  "audio",
  "preview",
  "paint",
  "closed",
  "frame_gap",
  "recover",
  "silence",
  "abort",
  "media_error",
  "network",
  "session_error",
  "rtc_lost",
  "rtc_jitter",
  "plan_wait",
  "prepare",
  "ready",
  "active",
  "stream_error",
  "denied",
]);
const reasons = new Set([
  "notation",
  "layout",
  "step_review",
  "reviewed",
  "prefix",
  "approved",
  "mismatch",
  "low",
  "medium",
  "high",
  "explain",
  "solve",
  "feedback",
  "practice",
  "hint",
  "examples",
  "brief",
  "interactive",
  "lesson",
  "difficulty",
  "visual",
  "next",
  "repair",
  "oral",
  "casual",
  "repeat",
  "control",
  "changed",
  "reused",
  "unchanged",
  "empty",
  "repeated",
  "new",
  "more",
  "aside",
  "talk",
  "point",
  "erase",
  "zoom",
  "back",
  "replace",
  "resume",
  "pause",
  "review_scroll",
  "offscreen",
  "invalid_request_error",
  "moderation_error",
  "text",
  "math",
  "solid",
  "geometry",
  "graph",
  "media",
  "flow",
  "mind",
  "vector",
  "table",
  "bars",
  "pie",
  "line",
  "timeline",
  "simulation",
  "timeout",
  "aborted",
  "unsafe",
  "blocked",
  "moderation",
  "not-found",
  "limit",
  "image",
  "photo",
  "illustration",
  "route",
  "cached",
  "drawing",
  "fallback",
  "network",
  "Error",
  "AbortError",
  "NotAllowedError",
  "NotFoundError",
  "TimeoutError",
  "api",
  "row",
  "plan",
  "failed",
  "disconnected",
  "ok",
  "none",
  "local",
  "closed",
  "accepted",
  "alternative",
  "single_review",
  "draft",
  "hold",
  "clarify",
  "fact",
  "calculation",
  "figure",
  "gap",
  "uncertain",
  "missing",
  "source",
  "conflict",
  "unavailable",
  "sourced",
  "arithmetic",
  "speech",
  "disputed",
  "incomplete",
  "attempt_limit",
  "plan_limit",
  "paused",
  "listening",
  "planning",
  "waiting",
  "presenting",
  "delivered",
  "speaking",
  "stalled",
  "ended",
  "busy",
  "size",
  "suspended",
  "unverified",
  "complete",
  "rejected",
  "limit",
  "unplanned",
  "unsafe",
  "filled",
  "none",
  "partial",
  "motion",
  "auto",
  "unknown",
  "invalid",
  "quota",
]);
const num = (n, max = 3600000) =>
  Number.isFinite(n) ? Math.max(0, Math.min(max, Math.round(n))) : 0;
// One write for everything that is waiting. A file opened again for each line
// falls minutes behind during a lesson, just when someone needs to read it.
let queue = Promise.resolve(),
  waiting = [],
  scheduled = false;
function append(row) {
  waiting.push(JSON.stringify(row) + "\n");
  if (scheduled) return;
  scheduled = true;
  queue = queue
    .then(async () => {
      await new Promise((resolve) => setTimeout(resolve, 200));
      scheduled = false;
      const lines = waiting;
      waiting = [];
      try {
        await mkdir(dir, { recursive: true });
        // Someone may be reading the file, and then it cannot be renamed. That
        // is no reason to lose what happened: go on in the same file.
        if ((await stat(log).catch(() => null))?.size >= 8 * 1024 * 1024)
          await rm(log + ".1", { force: true })
            .then(() => rename(log, log + ".1"))
            .catch(() => {});
        await appendFile(log, lines.join(""), { mode: 0o600 });
      } catch {
        // Try again with the next line, without growing for ever.
        waiting = [...lines, ...waiting].slice(-2000);
      }
    });
}
const stages = new Set([
  "step_recovery",
  "learner_gaps",
  "learner_check",
  "lesson_cases",
  "review_appeal",
  "lesson_figures",
  "lesson_pictures",
  "picture_check",
  "picture",
  "picture_drawn",
  "picture_tokens",
  "lesson_ready",
  "script_check",
  "guess_check",
  "lesson_path",
  "figure_check",
  "lesson_path",
  "lecture",
  "lesson_opening",
  "opening_check",
  "doubt_reason",
  "lesson_reason",
  "reason_check",
  "model_fallback",
  "doubt_check",
  "fact_check",
  "lesson_mend",
  "board",
  "independent_solution",
  "step_review",
  "material_review",
  "speech_review",
  "review",
  "gesture",
  "study_page",
  "school_topic",
  "web_search",
]);
export function diagnostic(id, turn = 0, record = append) {
  const base = { version: 26, id, turn: num(turn, 10000) };
  const row = (event, ms, reason, status) => ({
    at: new Date().toISOString(),
    ...base,
    event,
    ms: num(ms),
    reason: reasons.has(reason) ? reason : "unknown",
    status: num(status, 599),
  });
  const mark = (
    event,
    ms = 0,
    reason = "ok",
    status = 0,
    at_ms,
    start_ms,
    end_ms,
    usage,
  ) => {
    record({
      ...row(event, ms, reason, status),
      ...(start_ms != null
        ? { start_ms: num(start_ms), end_ms: num(end_ms) }
        : {}),
      ...(at_ms != null ? { at_ms: num(at_ms) } : {}),
      ...(usage
        ? {
            tokens: {
              input: num(usage.input_tokens),
              output: num(usage.output_tokens),
              cached: num(usage.input_tokens_details?.cached_tokens),
              reasoning: num(usage.output_tokens_details?.reasoning_tokens),
            },
          }
        : {}),
    });
  };
  // Server only. The same local call id spans HTTP retries. Token usage
  // stays on the single aggregate emitted by timed().
  mark.response = (name, timeout, stream) => {
    const stage = stages.has(name) ? name : "other";
    const call = trace();
    return (event, ms, reason, status, p) => {
      record({
        ...row(event, ms, reason, status),
        stage,
        call,
        attempt: num(p.attempt, 2),
        budget_ms: num(timeout),
        stream: Boolean(p.stream ?? stream),
        bytes: num(p.bytes, 100000000),
        chunks: num(p.chunks),
        chars: num(p.chars),
        deltas: num(p.deltas),
        ...(p.headers_ms != null ? { headers_ms: num(p.headers_ms) } : {}),
        ...(p.data_ms != null ? { data_ms: num(p.data_ms) } : {}),
        ...(p.delta_ms != null ? { delta_ms: num(p.delta_ms) } : {}),
        ...(p.last_data_ms != null
          ? { last_data_ms: num(p.last_data_ms) }
          : {}),
        ...(p.last_delta_ms != null
          ? { last_delta_ms: num(p.last_delta_ms) }
          : {}),
        ...(["request", "branch", "timer", "transport"].includes(p.abort_source)
          ? { abort_source: p.abort_source }
          : {}),
      });
    };
  };
  return mark;
}
export function timed(call, mark) {
  return async (name, body, ...args) => {
    const start = performance.now();
    const tag =
      name === "decisions"
        ? body.questions[0].name === "confirmation"
          ? "confirmation"
          : body.questions[0].name === "safe"
            ? "safety"
            : body.questions[0].name === "page"
              ? "locate"
              : "decisions"
        : name === "images/generations"
          ? "generate"
          : name === "moderations"
            ? "moderation"
            : body.text?.format?.name === "study_page"
              ? "scan"
              : "responses";
    try {
      const value = await call(name, body, ...args);
      mark(
        tag,
        performance.now() - start,
        "ok",
        0,
        undefined,
        undefined,
        undefined,
        value.usage,
      );
      return value;
    } catch (e) {
      mark(
        tag,
        performance.now() - start,
        e.code === "insufficient_quota"
          ? "quota"
          : e.name === "Error"
            ? e.message
            : e.name,
        e.status,
        undefined,
        undefined,
        undefined,
        e.usage,
      );
      throw e;
    }
  };
}
export function responseSummary(rows) {
  const attempts = rows.filter((r) =>
    ["response_end", "response_abort", "response_error"].includes(r.event),
  );
  return [...new Set(attempts.map((r) => r.stage))].map((stage) => {
    const group = attempts.filter((r) => r.stage === stage);
    const median = (key) => {
      const values = group
        .map((r) => r[key])
        .filter(Number.isFinite)
        .sort((a, b) => a - b);
      if (!values.length) return;
      const i = Math.floor(values.length / 2);
      return values.length % 2 ? values[i] : (values[i - 1] + values[i]) / 2;
    };
    return {
      função: stage,
      tentativas: group.length,
      cabeçalhos: median("headers_ms"),
      dados: median("data_ms"),
      texto_sse: median("delta_ms"),
      duração: median("ms"),
      bytes: median("bytes"),
      deltas: median("deltas"),
      canceladas: group.filter((r) => r.event === "response_abort").length,
      erros: group.filter((r) => r.event === "response_error").length,
    };
  });
}
if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let rows = [];
  for (const file of [log + ".1", log])
    try {
      for (const l of readFileSync(file, "utf8").split("\n"))
        if (l)
          try {
            rows.push(JSON.parse(l));
          } catch {}
    } catch {}
  const selected = process.argv[2] || rows.at(-1)?.id;
  if (!selected) console.log("Nenhuma medição local.");
  else {
    if (selected !== "all") rows = rows.filter((r) => r.id === selected);
    console.log("Sessão", selected, "• eventos", rows.length);
    console.table(rows.slice(-45));
    const summary = [];
    for (const event of new Set(rows.map((r) => r.event))) {
      const times = rows
        .filter((r) => r.event === event)
        .map((r) => r.ms)
        .sort((a, b) => a - b);
      summary.push({
        event,
        n: times.length,
        mediana_ms: times[Math.floor((times.length - 1) / 2)],
        p95_ms: times[Math.ceil(times.length * 0.95) - 1],
      });
    }
    console.table(summary);
    const byStage = responseSummary(rows);
    if (byStage.length) {
      console.log(
        "Responses por função. Medianas por tentativa, tempos em ms. Campos ausentes não entram na mediana.",
      );
      console.table(byStage);
    }
    const turns = new Map();
    for (const r of rows) {
      const key = r.id + "-" + r.turn;
      if (!turns.has(key)) turns.set(key, {});
      const t = turns.get(key);
      if (r.event === "cue") t.count = (t.count || 0) + 1;
      if (r.tokens) {
        for (const [k, v] of Object.entries(r.tokens))
          t[k + "Tokens"] = (t[k + "Tokens"] || 0) + v;
      }
      if (r.event === "input_delta") t.lastFragment = r;
      if (
        [
          "draft_done",
          "reference_done",
          "review_done",
          "review_compare",
          "plan",
        ].includes(r.event)
      )
        t[r.event] = r;
      t[r.event] ??= r;
    }
    const cues = [...turns.values()].filter(
      (t) => t.cue || t.input || t.plan || t.limit,
    );
    if (cues.length) {
      const report = cues.map((t) => {
        const early = t.early_audio || t.audio?.at_ms < t.cue?.at_ms;
        const latency = t.first_sound
          ? t.first_sound.ms
          : t.speech_after_cue && t.after_input && !early
            ? t.after_input.ms + t.speech_after_cue.ms
            : null;
        return {
          turno: (t.cue || t.input || t.plan || t.limit).turn,
          pedido: t.requested_tool?.reason,
          entregue: t.delivered_tool?.reason,
          troca: t.review_swap?.reason,
          veto: t.reference_rejected?.reason,
          desfecho:
            t.outcome?.reason ??
            t.limit?.reason ??
            t.stalled?.reason ??
            t.review_done?.reason,
          entrada: t.inputTokens,
          cache: t.cachedTokens,
          saida: t.outputTokens,
          raciocinio: t.reasoningTokens,
          formato: t.teaching?.reason,
          verificacao: t.review_done?.reason,
          comparacao_ms: t.review_compare?.ms,
          referencia_ms: t.reference_done?.ms,
          proposta_ms: t.draft_done?.ms,
          trechos: t.count,
          plano_ate_visivel_ms:
            t.paint && t.ready ? t.paint.at_ms - t.ready.at_ms : null,
          audio_antecipado: !!early,
          primeiro_som_ms: t.first_sound?.ms,
          primeiro_desenho_dinamico_ms: t.first_draw?.ms,
          ultimo_fragmento_ate_audio_ms: latency,
          objetivo: t.objective?.reason,
          lousa: t.board_result?.reason,
          refeito: !!t.replan,
          recebimento: !!t.cue_ack,
          pergunta: !!t.asked,
          nova_tentativa: !!t.cue_retry,
          sem_som: !!t.stalled,
        };
      });
      console.log(
        "Turnos registrados, incluindo áudio antecipado, cancelamentos e falhas. Tempos ausentes ficam em branco.",
      );
      console.table(report.slice(-20));
    }
  }
}
