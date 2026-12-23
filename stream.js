import { validate } from "./teacher.js";
import { splitSteps } from "./director.js";
// Só texto e fórmulas, nunca os eventos brutos do provedor.
export function peek(json, stage) {
  const m = json.match(
    /^\s*\{\s*"mode"\s*:\s*"(new|more|aside)"\s*,\s*"target"\s*:\s*-?\d+\s*,\s*"rows"\s*:\s*\[\s*\{\s*"kind"\s*:\s*"(text|math)"\s*,\s*"ink"\s*:\s*"((?:[^"\\]|\\.)*)(")?/,
  );
  if (!m) return null;
  const [, mode, kind, raw, complete] = m;
  if (kind === "math" && !complete) return null;
  try {
    let ink = JSON.parse('"' + raw + '"');
    if (!complete) ink = ink.replace(/\S+$/u, "").trimEnd();
    if (!ink || ink.length > 160 || /[<>]/.test(ink)) return null;
    const row = validate({
      mode,
      rows: [{ kind, ink, speech: "Observe", highlight: false }],
    }).rows[0];
    return {
      mode: stage === "revisit" ? "aside" : mode,
      row: splitSteps([row])[0],
    };
  } catch {
    return null;
  }
}
export async function readSSE(body, onDelta) {
  let remaining = "",
    raw = "";
  for await (const part of body.pipeThrough(new TextDecoderStream())) {
    remaining += part;
    const lines = remaining.split("\n");
    remaining = lines.pop();
    for (const line of lines) {
      if (!line.startsWith("data:")) continue;
      const str = line.slice(5).trim();
      if (!str || str === "[DONE]") continue;
      const e = JSON.parse(str);
      if (e.type === "response.output_text.delta") {
        raw += e.delta;
        if (raw.length > 20000) throw Error("oversize");
        onDelta(raw);
      }
      if (e.type === "response.completed") return e.response;
      // It is paid for, whole or not, and says how much it was.
      if (["response.failed", "response.incomplete", "error"].includes(e.type))
        throw Object.assign(Error("stream"), { usage: e.response?.usage });
    }
  }
  throw Error("stream");
}
export async function consume(response, onPreview, signal) {
  if (response.headers.get("X-Aula-Stream") !== "1")
    return (await response.json()).plan;
  // The lesson is ready before the last picture is. After it, only pictures and
  // what the answer to a side question already told of the lesson that waits.
  return new Promise((ready, failed) => {
    let done = false;
    const early = (plan) => ((done = true), ready(plan));
    follow(response, (x) => (x.mode === "plan" ? !done && early(x.plan) : (!done || ["image", "told"].includes(x.mode)) && onPreview?.(x)), signal, () => done).then(ready, failed);
  });
}
async function follow(response, onPreview, signal, given) {
  let raw = "",
    remaining = "";
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    signal.throwIfAborted();
    if (!given()) raw += value;
    remaining += value;
    const lines = remaining.split("\n");
    remaining = lines.pop();
    for (const line of lines) {
      if (line.startsWith("{") && line.endsWith(",")) {
        const item = JSON.parse(line.slice(0, -1));
        if (typeof item.mode === "string") onPreview(item);
      }
    }
  }
  signal.throwIfAborted();
  return given() ? undefined : JSON.parse(raw).plan;
}
// While the next passage is being checked, says that the work goes on. The page
// used to count from the last line it had, and threw away a solution that was
// seconds from being ready. It says so for a limited time, and never before the
// first line: until then the page has its own way of waiting.
export async function pulsing(emit, run, { every = 4000, limit = 45000 } = {}) {
  if (!emit) return run(emit);
  let last = 0;
  const timer = setInterval(() => {
    if (last && performance.now() - last < limit) emit({ mode: "pulse" });
  }, every);
  try {
    return await run((x) => {
      if (x?.mode === "step") last = performance.now();
      return emit(x);
    });
  } finally {
    clearInterval(timer);
  }
}
