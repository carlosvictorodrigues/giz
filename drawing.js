import { crossesStroke } from "./ink-layout.js";
import { constructions, checkGeometry } from "./construction.js";
import { checkFigure, auditWorld, parameterRefs } from "./kinetic.js";
import { normalize } from "./attention.js";
export const operations = [
  ...constructions,
  "motion",
  "circle",
  "ellipse",
  "box",
  "dot",
  "line",
  "arrow",
  "path",
  "polygon",
  "curve",
  "text",
  "math",
  "overlap",
  "highlight",
  "move",
  "rotate",
  "scale",
  "erase",
  "clear",
  "focus",
  "sets",
  "reveal",
  "ring",
  "model",
  "clip",
  "seek",
  "trace",
  "grid",
  "bars",
  "link",
];
export const colors = [
  "blue",
  "teal",
  "gold",
  "pink",
  "purple",
  "ink",
  "green",
];
export const models = [
  "water",
  "helix",
  "sphere",
  "cube",
  "cone",
  "cylinder",
  "torus",
  "pyramid",
];
export const clips = ["odds", "projection"];
export function selectArt(r, c) {
  const teach =
    c.canvas && !["control", "repeat", "oral", "casual"].includes(r.task);
  const draw = !!(
    teach &&
    (["motion", "drawing", "vector"].includes(r.tool) ||
      (c.picture?.length &&
        ["next", "difficulty"].includes(r.task) &&
        ["auto", "none"].includes(r.tool)) ||
      (r.task === "repair" && !["illustration", "photo"].includes(r.tool)))
  );
  const effort = !teach
    ? r.effort
    : r.effort === "high"
      ? "high"
      : draw
        ? r.effort === "medium"
          ? "medium"
          : "low"
        : ["solve", "explain", "examples"].includes(r.format)
          ? "medium"
          : r.effort;
  return { draw, effort };
}
const fail = () => {
  throw Error("drawing");
};
const unsafe =
  /<|>|https?:|javascript:|data:|\\(?:html|href|url|def|includegraphics|require|input|newcommand)|[\x00-\x1f]/i;
export function safeAction(a) {
  if (
    !a ||
    !operations.includes(a.op) ||
    typeof a.id !== "string" ||
    !/^[\p{L}\d_-]{1,32}$/u.test(a.id) ||
    !colors.includes(a.color) ||
    !Array.isArray(a.p) ||
    a.p.length > 48 ||
    a.p.some((v) => !Number.isFinite(v) || Math.abs(v) > 1e7) ||
    ![a.text, a.cue].every((v) => typeof v === "string" && !unsafe.test(v)) ||
    a.text.length > 130 ||
    a.cue.length > 65
  )
    fail();
  if (a.op === "motion") checkFigure(a);
}
const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
function apply(objects, a) {
  const { id, op, text, color } = a;
  let p = a.p.slice();
  const at = objects.findIndex((o) => o.id === id),
    old = objects[at];
  if (op === "clear") {
    objects.length = 0;
    return;
  }
  const count = (n) => {
    if (p.length !== n) fail();
  };
  const coords = () => {
    if (p.some((x) => x < 0 || x > 100)) fail();
  };
  const requireOld = () => {
    if (!old) fail();
  };
  if (op === "seek") {
    if (old?.op !== "clip") fail();
    count(1);
    coords();
    objects[at] = { ...old, stop: p[0] };
    return;
  }
  if (op === "highlight" || op === "focus") {
    requireOld();
    return;
  }
  if (op === "erase") {
    requireOld();
    objects.splice(at, 1);
    const gone = [id];
    for (const source of gone)
      for (let i = objects.length - 1; i >= 0; i--)
        if (objects[i].refs?.includes(source)) {
          gone.push(objects[i].id);
          objects.splice(i, 1);
        }
    return;
  }
  if (op === "reveal") {
    if (
      old?.op !== "sets" ||
      !["both", "all", "groups", "left", "right"].includes(text)
    )
      fail();
    objects[at] = { ...old, show: text };
    return;
  }
  if (op === "move" || op === "rotate" || op === "scale") {
    requireOld();
    if (
      !old.p.length ||
      constructions.includes(old.op) ||
      ["sets", "ring", "overlap", "clip", "bars"].includes(old.op)
    )
      fail();
    if (op === "move") {
      count(2);
      coords();
      const dx = p[0] - old.p[0],
        dy = p[1] - old.p[1];
      const pairs = [
        "line",
        "arrow",
        "polygon",
        "path",
        "curve",
        "trace",
      ].includes(old.op);
      p = old.p.map((v, i) => (pairs || i < 2 ? v + (i % 2 ? dy : dx) : v));
      if (pairs) coords();
      const moved = { ...old, p };
      apply(objects, moved);
      objects[at] = { ...old, p: objects[at].p };
    } else {
      count(1);
      objects[at] = {
        ...old,
        [op]: clamp(
          p[0],
          op === "scale" ? 0.2 : -720,
          op === "scale" ? 3 : 720,
        ),
      };
    }
    return;
  }
  const obj = { id, op, text, color, p };
  if (constructions.includes(op)) {
    if (op !== "rightTriangle") {
      const source = text.split("|")[0];
      if (source === id || !objects.some((o) => o.id === source)) fail();
      obj.refs = [source];
    }
  } else if (op === "motion") {
    obj.shape = a.shape;
    obj.expr = a.expr.slice();
    const refs = ["bond", "sum"].includes(a.shape)
      ? text.split("|").slice(0, 2)
      : [];
    refs.push(...parameterRefs(a.expr));
    if (refs.length) obj.refs = refs;
  } else if (op === "sets") {
    count(3);
    const [x, y, u] = p;
    if (
      !p.every(Number.isSafeInteger) ||
      Math.max(x, y) > u ||
      x + y < u ||
      Math.min(x, y) < 0 ||
      u < 1 ||
      text.split("|").length < 2
    )
      fail();
    obj.counts = [u - y, x + y - u, u - x];
  } else if (op === "ring") {
    if (text.split("|").length < 3 || text.split("|").length > 8) fail();
  } else if (op === "link") {
    const [from, to, ...label] = text.split("|");
    if (
      !from ||
      !to ||
      id === from ||
      id === to ||
      from === to ||
      label.length > 1
    )
      fail();
    if (
      [from, to].some(
        (k) =>
          !objects.some(
            (o) =>
              o.id === k &&
              [
                "box",
                "dot",
                "circle",
                "grid",
                "ellipse",
                "model",
                "text",
                "math",
              ].includes(o.op),
          ),
      )
    )
      fail();
    obj.refs = [from, to];
    obj.p = [];
  } else if (op === "overlap") {
    const ids = text.trim().split(/[, |]+/);
    if (ids.length !== 2 || ids[0] === ids[1]) fail();
    const [a, b] = ids.map((k) => objects.find((o) => o.id === k));
    if (
      a?.op !== "circle" ||
      b?.op !== "circle" ||
      Math.hypot(a.p[0] - b.p[0], (a.p[1] - b.p[1]) * 0.64) >= a.p[2] + b.p[2]
    )
      fail();
    obj.refs = ids;
  } else if (op === "clip") {
    if (!clips.includes(text)) fail();
    if (p.length === 1) {
      coords();
      obj.stop = p[0];
    } else if (a.stop != null) {
      if (!Number.isFinite(a.stop) || a.stop < 0 || a.stop > 100) fail();
      obj.stop = a.stop;
    }
    obj.p = [50, 50, 85];
  } else if (op === "bars") {
    if (
      !p.length ||
      p.length > 8 ||
      p.some((x) => x < 0) ||
      !p.some(Boolean) ||
      text.split("|").length !== p.length
    )
      fail();
  } else {
    coords();
    const n = {
      circle: 3,
      dot: 2,
      ellipse: 4,
      box: 4,
      line: 4,
      arrow: 4,
      curve: 8,
      text: 2,
      math: 2,
      model: 3,
      grid: 4,
    }[op];
    if (op === "dot" && p.length === 3) p.pop();
    if (n) count(n);
    else if (p.length % 2 || p.length < (op === "polygon" ? 6 : 4)) fail();
    if (["text", "math"].includes(op) && !text.trim()) fail();
    if (op === "model" && !models.includes(text)) fail();
    if (["box", "ellipse", "circle", "model", "grid"].includes(op)) {
      if (p[2] <= 0 || p[3] <= 0) fail();
      const rx = op === "circle" || op === "ellipse" ? p[2] : p[2] / 2;
      const ry =
        op === "ellipse"
          ? p[3] / 0.64
          : op === "box" || op === "grid"
            ? p[3] / 2
            : rx / 0.64;
      if (rx > 49.6 || ry > 49.6) fail();
      p[0] = clamp(p[0], rx + 0.3, 99.7 - rx);
      p[1] = clamp(p[1], ry + 0.3, 99.7 - ry);
    }
  }
  if (at >= 0) {
    objects[at] = obj;
    for (let i = objects.length - 1; i >= 0; i--) {
      const k = objects[i];
      if (
        k.refs?.includes(id) &&
        ((k.op === "overlap" && op !== "circle") ||
          (k.op === "link" &&
            ![
              "box",
              "dot",
              "circle",
              "grid",
              "ellipse",
              "model",
              "text",
              "math",
            ].includes(op)))
      )
        objects.splice(i, 1);
    }
  } else objects.push(obj);
}
export function compileFrame(
  actions,
  start = [],
  { recoverMotion = false } = {},
) {
  if (
    !Array.isArray(actions) ||
    !actions.length ||
    actions.length > 14 ||
    !Array.isArray(start) ||
    start.length > 44
  )
    fail();
  const objects = [];
  for (const a of start) {
    safeAction({ ...a, cue: "" });
    apply(objects, a);
    if (a.op === "sets" && a.show)
      apply(objects, { op: "reveal", id: a.id, text: a.show, p: [] });
    for (const op of ["rotate", "scale"])
      if (Number.isFinite(a[op])) apply(objects, { op, id: a.id, p: [a[op]] });
  }
  auditWorld(objects);
  checkGeometry(objects);
  const initial = objects.slice();
  const accepted = [],
    dropped = [],
    missing = new Set();
  for (const a of actions) {
    const trial = objects.slice();
    try {
      safeAction(a);
      if (
        a.op === "motion" &&
        a.expr.some((s) =>
          (s.match(/\b[abcdf]\b/gi) || []).some((k) =>
            missing.has(k.toLowerCase()),
          ),
        )
      )
        fail();
      if (
        missing.has(a.id) &&
        [
          "highlight",
          "focus",
          "move",
          "rotate",
          "scale",
          "seek",
          "reveal",
        ].includes(a.op)
      )
        fail();
      apply(trial, a);
      if (trial.some((item) => item.refs?.some((id) => missing.has(id))))
        fail();
      auditWorld(trial);
      if (a.op !== "motion") checkGeometry(trial);
    } catch (err) {
      // Keep the hard resource limits and strict contract for raw motion
      // frames. The planner additionally opts into partial motion recovery.
      if (err.message !== "drawing" || (a?.op === "motion" && !recoverMotion))
        throw err;
      if (a?.id && !objects.some((o) => o.id === a.id)) missing.add(a.id);
      dropped.push(a);
      continue;
    }
    if (
      trial.length > 44 ||
      trial.filter((q) => q.op === "model").length > 4 ||
      trial.filter((q) => q.op === "clip").length > 1
    )
      fail();
    objects.splice(0, objects.length, ...trial);
    missing.delete(a.id);
    accepted.push(a);
  }
  if (!accepted.length || !objects.some((o) => o.shape !== "param")) fail();
  return { start: initial, actions: accepted, objects, dropped };
}
export function frameAt(f, n) {
  const objects = f.start.slice();
  for (const a of f.actions.slice(0, n)) apply(objects, a);
  return objects;
}
// Distinct ordered word boundaries, shared by plan production and replay.
// An absent or repeated anchor is replaced with a position in the utterance,
// not matched against the first homonym. A later cue cannot unlock its peers.
const anchors = new WeakMap();
const filler = new Set(
  "a o e as os um uma de do da dos das em no na nos nas num numa que se com por para ao aos 1".split(
    " ",
  ),
);
const words = (s) => normalize(s).split(/\s+/).filter(Boolean);
export function cueSchedule(actions, speech) {
  const list = words(speech),
    total = list.length;
  const exact = actions.map((a, i) => {
    const target = words(a.cue || "");
    if (!target.some((w) => !filler.has(w))) return;
    const indices = [];
    for (let k = 0; k < total; k++)
      if (target.every((w, j) => list[k + j] === w))
        indices.push(k + target.length - 1);
    const at = indices[0];
    if (indices.length === 1 && at >= i && at <= total - actions.length + i)
      return { at, target };
  });
  let previous = -1;
  return actions.map((a, i) => {
    const next = exact.findIndex(
      (q, j) => j > i && q && q.at >= 3 && q.at >= previous + 1 + j - i,
    );
    const reserve =
      !exact[i] && next >= 0
        ? exact[next].at - next + i
        : total - actions.length + i;
    const max = Math.min(total - 1, Math.max(previous + 1, reserve));
    const min = Math.min(
      max,
      Math.max(previous + 1, Math.floor(((i * total) / actions.length) * 0.7)),
    );
    // Exact, unambiguous landmarks take precedence over uniform pacing.
    // A later marker cannot drag an earlier, valid landmark forward.
    let index =
      exact[i] &&
      exact[i].at > previous &&
      exact[i].at <= max &&
      (i === 0 || i < actions.length - 1 || exact[i].at >= 3)
        ? exact[i].at
        : null;
    if (index === null) {
      const goal = Math.min(
        max,
        Math.max(min, Math.floor(((i + 0.25) * total) / actions.length)),
      );
      const candidates = list
        .map((w, j) => j)
        .filter(
          (j) =>
            j >= min &&
            j <= max &&
            !filler.has(list[j]) &&
            list.indexOf(list[j]) === list.lastIndexOf(list[j]),
        );
      const names = [normalize(a.id), normalize(a.text)];
      const rank = (j) =>
        names.includes(list[j]) ? names.indexOf(list[j]) : 2;
      index =
        candidates.sort(
          (a, b) =>
            rank(a) - rank(b) || Math.abs(a - goal) - Math.abs(b - goal),
        )[0] ?? goal;
    }
    previous = index;
    let cue = exact[i]?.at === index ? exact[i].target.join(" ") : "";
    for (let len = 1; !cue && len <= 3 && len <= index + 1; len++) {
      const phrase = list.slice(index - len + 1, index + 1);
      if (!phrase.some((w) => !filler.has(w))) continue;
      const first = list.findIndex((_, k) =>
        phrase.every((w, j) => list[k + j] === w),
      );
      const last = list.findLastIndex((_, k) =>
        phrase.every((w, j) => list[k + j] === w),
      );
      if (first >= 0 && first === last) cue = phrase.join(" ");
    }
    return { at: index + 1, cue: cue.length <= 65 ? cue : "" };
  });
}
// Prefer boundaries from the exact speech. When the teacher inserts an
// introduction or paraphrases, consume ordered anchors instead of counting
// unrelated words. Completion is signalled separately by the audio pipeline.
function playback(frame, spoken, speech) {
  const heard = words(spoken);
  if (!heard.length) return { count: 0, fraction: 0 };
  let cached = anchors.get(frame);
  if (!cached || cached.speech !== speech) {
    const planned = words(speech);
    const schedule = cueSchedule(frame.actions, speech).map(
      ({ at, cue }, i) => {
        const tokens = words(cue);
        const end = tokens.at(-1);
        const label = frame.actions[i].text;
        // A short vertex may double as an article. Keep it only when the
        // speaker also uses it as a label in an explicit multiword cue.
        const allowLetter =
          end?.length === 1 && tokens.length > 1 && normalize(label) === end;
        const alternatives = tokens.filter(
          (w) =>
            (!filler.has(w) || (allowLetter && w === end)) &&
            (w === end || planned.indexOf(w) === planned.lastIndexOf(w)),
        );
        return { at, tokens, alternatives };
      },
    );
    cached = { speech, planned, schedule };
    anchors.set(frame, cached);
  }
  const { planned, schedule } = cached;
  const total = Math.max(planned.length, 1);
  const prefix = Math.min(planned.length, heard.length);
  if (
    planned.length &&
    heard.slice(0, prefix).every((w, i) => w === planned[i])
  ) {
    return {
      count: schedule.filter((s) => s.at <= prefix).length,
      fraction: prefix / total,
    };
  }
  let cursor = 0,
    count = 0,
    last = 0;
  const bound = Math.min(3, planned.length);
  const start = heard.findIndex(
    (_, i) =>
      bound && planned.slice(0, bound).every((w, k) => heard[i + k] === w),
  );
  if (start >= 0) cursor = start;
  for (const { at, tokens, alternatives } of schedule) {
    let end = -1;
    for (let k = cursor; k < heard.length; k++) {
      if (tokens.length && tokens.every((w, j) => heard[k + j] === w)) {
        end = k + tokens.length;
        break;
      }
    }
    if (end < 0) {
      const k = heard.findIndex(
        (w, i) => i >= cursor && alternatives.includes(w),
      );
      if (k >= 0) end = k + 1;
    }
    if (end < 0 && count > 0) {
      // If an ASR paraphrase skipped one expression, use only a distinctive
      // word from its *own* interval. Never skip ahead to another cue.
      const until = schedule[count + 1]?.at ?? total + 1;
      const near = planned
        .slice(at, Math.min(at + 4, until - 1))
        .filter(
          (w) =>
            !filler.has(w) && planned.indexOf(w) === planned.lastIndexOf(w),
        );
      const k = heard.findIndex((w, i) => i >= cursor && near.includes(w));
      if (k >= 0) end = k + 1;
    }
    if (end < 0) break;
    count++;
    cursor = end;
    last = at;
  }
  return { count, fraction: last / total };
}
export function progressAt(frame, spoken, speech) {
  return playback(frame, spoken, speech).count;
}
export function packLabels(labels, obstacles = [], overflow, paths = []) {
  const placed = [...obstacles];
  for (const item of labels) {
    const { w, h } = item;
    const x = clamp(item.x, w / 2 + 5, 995 - w / 2),
      y = clamp(item.y, h / 2 + 5, 635 - h / 2);
    let best = null,
      score = Infinity;
    for (const dy of [0, 1, -1, 2, -2, 3, -3, 4, -4, 5, -5, 6, -6, 7, -7]) {
      for (const dx of paths.length
        ? [0, 0.5, -0.5, 1, -1, 1.5, -1.5, 2, -2, 3, -3]
        : [0, 1, -1, 2, -2, 3, -3]) {
        const px = clamp(x + dx * (w + 8), w / 2 + 5, 995 - w / 2),
          py = clamp(y + dy * (h + 6), h / 2 + 5, 635 - h / 2);
        const distance = Math.hypot(px - x, py - y);
        if (
          distance >= score ||
          crossesStroke(paths, item.id, px, py, w, h) ||
          placed.some(
            (q) =>
              (!q.avoids || q.avoids.includes(item.id)) &&
              Math.abs(px - q.x) < (q.w + w) / 2 + 4 &&
              Math.abs(py - q.y) < (q.h + h) / 2 + 3,
          )
        )
          continue;
        best = {
          ...item,
          x: px,
          y: py,
          ...(paths.length ? { anchor: [item.x, item.y] } : {}),
        };
        score = distance;
      }
      if (!score) break;
    }
    if (best) placed.push(best);
    else if (overflow) overflow.push(item);
    else fail();
  }
  return placed.slice(obstacles.length);
}
const tracks = new WeakMap();
export function linkMotion(step, row) {
  if (!row?.frame) return;
  const clock = (row.motion ??= { count: 0, playing: false, done: false });
  tracks.set(step, { clock, frame: row.frame });
}
export function syncMotion(step, text, playing, done = false) {
  const track = tracks.get(step);
  if (!track) return;
  const { clock, frame } = track;
  const oldCount = clock.count,
    oldPlaying = clock.playing,
    oldDone = clock.done,
    first = (clock.fraction || 0) < 0.37;
  if (playing || done) {
    const state = done
      ? { count: frame.actions.length, fraction: 1 }
      : playback(frame, text, step.speech);
    clock.count = Math.max(clock.count, state.count);
    clock.fraction = Math.max(clock.fraction || 0, state.fraction);
  }
  clock.playing = playing;
  clock.done = done;
  if (
    oldCount !== clock.count ||
    oldPlaying !== playing ||
    oldDone !== done ||
    first !== (clock.fraction || 0) < 0.37
  )
    clock.notify?.();
}
