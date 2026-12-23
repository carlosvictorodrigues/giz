import { setTimeout as wait } from "node:timers/promises";
import { readSSE } from "./stream.js";
import { costOf, guessed } from "./prices.js";
// The key given by who opens the program, for one run and never written down.
export function credential() {
  const key = process.env.AULA_OPENAI_API_KEY?.trim() || "";
  delete process.env.AULA_OPENAI_API_KEY;
  return key;
}
// fetch resolves at headers. Count bytes without cloning the response
// or decoding SSE twice. readSSE reports the accumulated text.
async function receive(send, onDelta, guard, signal, branch, report, attempt, progress = {}) {
  const start = performance.now();
  Object.assign(progress, { attempt, bytes: 0, chunks: 0, chars: 0, deltas: 0 });
  let status = 0;
  const emit = (event, reason = "ok", milestone) => {
    if (!report) return;
    const elapsed = performance.now() - start;
    if (milestone) progress[milestone] = elapsed;
    report(event, elapsed, reason, status, progress);
  };
  emit("response_start");
  try {
    guard.throwIfAborted();
    const response = await send();
    status = response.status;
    progress.stream = !!(
      response.ok &&
      onDelta &&
      response.headers.get("content-type")?.includes("text/event-stream")
    );
    emit("response_headers", response.ok ? "ok" : "api", "headers_ms");
    guard.throwIfAborted();
    const body =
      report && response.body
        ? response.body.pipeThrough(
            new TransformStream({
              transform(chunk, controller) {
                if (chunk.byteLength) {
                  progress.bytes += chunk.byteLength;
                  if (++progress.chunks === 1)
                    emit("response_data", "ok", "data_ms");
                  progress.last_data_ms = performance.now() - start;
                }
                controller.enqueue(chunk);
              },
            }),
            { signal: guard },
          )
        : response.body;
    const data = progress.stream
      ? await readSSE(body, (raw) => {
          guard.throwIfAborted();
          if (raw.length > progress.chars) {
            progress.chars = raw.length;
            if (++progress.deltas === 1)
              emit("response_delta", "ok", "delta_ms");
            progress.last_delta_ms = performance.now() - start;
          }
          onDelta(raw);
        })
      : await (body === response.body ? response : new Response(body))
          .json()
          .catch(() => null);
    guard.throwIfAborted();
    if (report && !progress.stream && Array.isArray(data?.output)) {
      for (const item of data.output)
        if (Array.isArray(item?.content))
          for (const part of item.content)
            if (part?.type === "output_text" && typeof part.text === "string")
              progress.chars += part.text.length;
    }
    if (
      response.ok &&
      (!data ||
        ["incomplete", "failed", "cancelled", "queued", "in_progress"].includes(
          data.status,
        ))
    )
      throw Object.assign(Error("incomplete"), {
        code: "incomplete",
        usage: data?.usage,
      });
    emit(
      response.ok ? "response_end" : "response_error",
      response.ok
        ? "ok"
        : data?.error?.code === "insufficient_quota"
          ? "quota"
          : "api",
    );
    return { response, data };
  } catch (e) {
    if (
      guard.aborted ||
      e?.name === "AbortError" ||
      e?.name === "TimeoutError"
    ) {
      progress.abort_source = signal?.aborted
        ? "request"
        : branch?.aborted
          ? "branch"
          : guard.aborted
            ? "timer"
            : "transport";
      emit(
        "response_abort",
        (guard.reason ?? e)?.name === "TimeoutError" ? "timeout" : "aborted",
      );
    } else {
      emit(
        "response_error",
        e?.code === "incomplete" ? "incomplete" : status ? "failed" : "network",
      );
    }
    throw e;
  }
}
// Retry only explicit transient HTTP rejections of planning calls. A lost
// connection or a partially delivered stream does not prove a safe retry.
export function client(key, signal, mark = () => {}, transport = fetch, model = (m) => m, spent = () => {}) {
  return async (endpoint, body, timeout = 25000, onDelta, branch) => {
    let used = model(body.model);
    const planning = ["responses", "decisions"].includes(endpoint);
    const payload = () =>
      JSON.stringify({
        ...body,
        ...(used ? { model: used } : {}),
        ...(endpoint === "responses" ? { store: false } : {}),
        ...(onDelta ? { stream: true } : {}),
      });
    const deadline = performance.now() + timeout;
    const guard = AbortSignal.any(
      [
        signal,
        branch,
        AbortSignal.timeout(Math.max(1, Math.floor(timeout))),
      ].filter(Boolean),
    );
    const report =
      endpoint === "responses" &&
      mark.response?.(
        body.text?.format?.name ??
          (Array.isArray(body.tools) &&
          body.tools.some((t) => t?.type === "web_search")
            ? "web_search"
            : "other"),
        timeout,
        !!onDelta,
      );
    // What was given up before it left is not paid for.
    let left = false;
    const send = () =>
      (left ||= !guard.aborted, transport)("https://api.openai.com/v1/" + endpoint, {
        method: "POST",
        headers: {
          Authorization: "Bearer " + key,
          "Content-Type": "application/json",
        },
        body: payload(),
        signal: guard,
      });
    for (let attempt = 0; attempt < 2; attempt++) {
      const progress = {},
        sent = payload();
      let result;
      try {
        result = await receive(send, onDelta, guard, signal, branch, report, attempt + 1, progress);
      } catch (e) {
        // Cut in the middle it was still paid for. An answer that came short says
        // how much it was; of one that was given up, only a guess can be made.
        if (e?.usage) spent(costOf(endpoint, used, e.usage), used);
        else if (left && (guard.aborted || progress.chars)) spent(guessed(endpoint, used, sent, progress.chars), used, true);
        throw e;
      }
      const { response, data } = result;
      if (response.ok) {
        spent(data?.usage ? costOf(endpoint, used, data.usage, data.output) : endpoint === "moderations" ? costOf(endpoint) : guessed(endpoint, used, sent), used, !data?.usage && endpoint !== "moderations");
        return data;
      }
      const code = data?.error?.code;
      const after = response.headers.get("retry-after");
      const delay =
        after === null
          ? 185
          : Number.isFinite(Number(after))
            ? Math.ceil(Number(after) * 1000)
            : Date.parse(after) - Date.now();
      if (
        !attempt &&
        planning &&
        [429, 502, 503, 504].includes(response.status) &&
        !["insufficient_quota", "billing_hard_limit_reached"].includes(code) &&
        Number.isFinite(delay) &&
        delay >= 0 &&
        delay <= 800 &&
        deadline - performance.now() > delay + 500
      ) {
        mark("retry", delay, "api", response.status);
        await wait(Math.max(30, delay), undefined, { signal: guard });
        continue;
      }
      // A model chosen by hand may not exist for this account, or not take this
      // kind of request. The lesson goes on with the one that is known to work.
      if (!attempt && used !== body.model && [400, 403, 404].includes(response.status)) {
        mark("model_fallback", 0, "api", response.status);
        used = body.model;
        continue;
      }
      throw Object.assign(Error("api"), {
        status: response.status,
        code,
        param: data?.error?.param,
      });
    }
  };
}
