import { frameAt } from "./drawing.js";
import { features, kindOf } from "./measure.js";
import { normalize, highlights } from "./attention.js";

export function parts(row) {
  if (!row) return [];
  if (row.frame)
    return frameAt(row.frame, row.motion.count).map((o) => "art:" + o.id);
  if (row.aid && row.aid.kind !== "none") return parts(row.aid);
  const list = (features[kindOf(row)] || []).map((p) => "measure:" + p);
  if (row.variant === "polygon") {
    const n = row.values.length / 2;
    for (let i = 0; i < n; i++) list.push("v" + i, "e" + i);
  }
  return list;
}
// What is drawn, in few words: a picture with marks on every line would take
// the room of the conversation.
const brief = ({ kind, variant, labels, values, section, marks, caption }) => ({
  kind,
  variant: variant?.slice(0, 120),
  labels: labels?.slice(0, 8),
  values: values?.slice(0, 12),
  ...(section ? { section } : {}),
  ...(marks?.length ? { marcas: marks.filter((m) => !m.old).map((m) => [m.type, m.a, m.b, m.n, m.label].filter(Boolean).join(" ")) } : {}),
  ...(caption ? { legenda: caption } : {}),
});
export function scene(board) {
  const selected = new Set([
    board.focus,
    board.zoom,
    board.rows.findIndex((r) => r.turn === board.step?.id),
  ]);
  return board.rows.flatMap((r, i) => {
    if (i < board.rows.length - 6 && !selected.has(i)) return [];
    return [
      {
        index: i + 1,
        id: r.turn?.slice(-12),
        kind: r.kind,
        variant: r.variant?.slice(0, 65),
        labels: r.labels?.slice(0, 8).map((l) => l.slice(0, 24)),
        values: r.values?.slice(0, 12),
        parts: parts(r),
        ...(r.aid && r.aid.kind !== "none" ? { aid: brief(r.aid) } : {}),
      },
    ];
  });
}
export function anchor(r, part, speech) {
  if (!r) return;
  if (parts(r).includes(part)) return part;
  if (part?.startsWith("word:")) {
    const w = normalize(part.slice(5));
    if (
      w &&
      normalize([r.ink, r.variant, ...r.labels].join(" "))
        .split(" ")
        .includes(w)
    )
      return "word:" + w;
  }
  return highlights(speech, [r])[0]?.code;
}
// A frame callback alone can run before the browser has presented any pixels.
export function visible(row, signal, part, plan = {}) {
  if (!row) return Promise.resolve(true);
  return new Promise((resolve) => {
    let poll,
      settled = false,
      brought = false,
      seen = null;
    const start = performance.now();
    function done(ok) {
      if (settled) return;
      settled = true;
      clearTimeout(poll);
      signal.removeEventListener("abort", abort);
      resolve(ok);
    }
    const abort = () => done(false);
    if (signal.aborted) return abort();
    signal.addEventListener("abort", abort, { once: true });
    function inspect() {
      const elapsed = performance.now() - start;
      const root = document.querySelector(
        '[data-object="' + CSS.escape(row.turn) + '"]',
      );
      if (
        root &&
        document.visibilityState !== "hidden" &&
        !root.closest(".paused")
      ) {
        const target =
          root.querySelector(
            ".art-current,.spoken-focus,.side-trace,[data-active]",
          ) ||
          root.querySelector(
            "svg,img,.written-word,.katex-html,.flow span,td,th",
          ) ||
          root;
        const rect = target.getBoundingClientRect();
        const viewport =
          rect.bottom > 55 &&
          rect.top < innerHeight - 4 &&
          rect.right > 0 &&
          rect.left < innerWidth;
        const reading =
          !viewport &&
          row.kind === "text" &&
          !plan.requiresChange &&
          !plan.control &&
          !["point", "zoom", "back"].includes(plan.mode);
        if (
          !viewport &&
          !reading &&
          !brought &&
          elapsed > 160 &&
          root.isConnected
        ) {
          brought = true;
          target.scrollIntoView({ block: "center", behavior: "instant" });
        }
        const image = root.querySelector("img");
        const animation = target
          .getAnimations()
          .filter(
            (a) =>
              a.playState !== "finished" &&
              a.effect.getTiming().iterations !== Infinity,
          );
        if (elapsed > 1150)
          for (const a of animation) if (a.playState === "running") a.finish();
        const style = getComputedStyle(target);
        const available =
          (viewport || reading) &&
          (rect.width > 0 || rect.height > 0) &&
          style.visibility !== "hidden" &&
          +style.opacity > 0.88 &&
          (!image || image.naturalWidth > 0) &&
          (!row.media || !!image) &&
          (!animation.length || elapsed > 1150) &&
          (!part?.startsWith("measure:") ||
            !!root.querySelector("svg") ||
            (!!row.aid &&
              !!root
                .closest(".lesson-page")
                ?.querySelector(".lesson-aid svg,.row.diagram svg")));
        if (available && seen === target)
          return done(reading ? "review" : true);
        seen = available ? target : null;
      } else seen = null;
      if (elapsed >= 1750) return done(false);
      poll = setTimeout(inspect, 38);
    }
    inspect();
  });
}
