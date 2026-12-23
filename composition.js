import { key } from "./progress.js";
import { content } from "./answers.js";
import { figureKey } from "./figures.js";
// Notes are a view of the revealed objects, never a second source of scene state.
// Keeping ids lets correction, erase, undo and interruption use the same timeline.
const opensPage = new Set(["setup", "concept", "example", "variation"]);
const annotation = (o) =>
  o.op === "math" ||
  o.op === "text" ||
  (o.op === "motion" && o.shape === "label");

export function journal(row, n) {
  const entries = new Map(row.priorNotes?.entries || []);
  let page = row.priorNotes?.page;
  const shown = row.frame.actions.slice(0, n);
  if (
    !page ||
    (shown.some(
      (a) => !["focus", "highlight", "seek", "reveal"].includes(a.op),
    ) &&
      opensPage.has(row.role))
  )
    page = row.turn;
  for (const a of shown) {
    if (a.op === "clear") entries.clear();
    else if (a.op === "erase") entries.delete(a.id);
    else if (annotation(a)) {
      entries.delete(a.id);
      entries.set(a.id, {
        page,
        role: row.role,
        title: row.ink,
        turn: row.turn,
      });
    } else if (
      !["highlight", "focus", "move", "rotate", "scale"].includes(a.op)
    )
      entries.delete(a.id);
  }
  // While the next cue is pending the old drawing is still on screen.
  const title = n ? row.ink : row.priorNotes?.title;
  return { page, entries, title };
}
function independent(o, hasPicture, linked, role) {
  if (!annotation(o) || linked.has(o.id)) return false;
  if (o.op === "motion") {
    // Moving labels and the ends of arrows always belong to the animation.
    return (
      o.expr.every((s) => Number.isFinite(Number(s))) &&
      (Number(o.expr[1]) >= 58 || o.text.length > 24)
    );
  }
  if (!hasPicture || role === "result" || o.p[1] >= 86) return true;
  if (
    o.op === "math" &&
    o.p[1] < 86 &&
    o.text.length <= 13 &&
    !/[+≈<>]/.test(o.text)
  )
    return false;
  if (o.op === "math") return o.text.length > 5 || /[=+≈<>]/.test(o.text);
  return o.text.length > 19 || o.text.trim().split(/\s+/).length > 3;
}
export function compose(row, objects, n, focus) {
  const { page, entries } = journal(row, n);
  // Reserve anchors before a connector is spoken without rendering future content.
  const structure = objects.concat(row.frame.objects);
  const linked = new Set(structure.flatMap((o) => o.refs || []));
  // A standalone bullet beside a line of prose must not reserve an entire
  // drawing pane. Preserve spatial labels, anchors and multi-point scenes.
  const shapes = structure.filter((o) => !annotation(o) && o.shape !== "param");
  const dot = shapes[0];
  const bullet =
    dot?.op === "dot" &&
    !dot.text &&
    !linked.size &&
    shapes.every((o) => o.id === dot.id && o.op === "dot" && !o.text) &&
    structure.every(
      (o) => o.id === dot.id || (o.op === "text" && o.text.length > 12),
    ) &&
    !row.frame.actions.some((a) => a.id === dot.id && a.op !== "dot")
      ? structure.find(
          (o) =>
            o.op === "text" &&
            o.p[0] > dot.p[0] &&
            Math.abs(o.p[1] - dot.p[1]) <= 1,
        )
      : null;
  const picture = !bullet && shapes.length > 0;
  const notes = new Map(),
    plot = [];
  for (const o of objects) {
    if (bullet && o.id === dot.id) continue;
    // A full-page cycle layered over another figure can add a false return
    // path. Keep its items as a neutral summary alongside that figure.
    if (
      o.op === "ring" &&
      structure.some(
        (s) => s.id !== o.id && !annotation(s) && s.shape !== "param",
      )
    )
      notes.set(o.id, {
        ...o,
        op: "text",
        text: o.text.split("|").join(" · "),
      });
    else if (
      o.op === "text" &&
      objects.some(
        (s) =>
          s.id !== o.id &&
          ["circle", "dot", "box", "ellipse"].includes(s.op) &&
          s.text &&
          s.text === o.text &&
          Math.hypot(s.p[0] - o.p[0], s.p[1] - o.p[1]) < 15 &&
          !linked.has(o.id),
      )
    )
      continue;
    else if (independent(o, picture, linked, entries.get(o.id)?.role))
      notes.set(o.id, o);
    else plot.push(o);
  }
  const past = [],
    work = [],
    result = [];
  for (const id of new Set([...entries.keys(), ...notes.keys()])) {
    const o = notes.get(id);
    if (!o) continue;
    const meta = entries.get(id) || { page, title: row.ink };
    const item = {
      ...meta,
      id,
      text:
        bullet?.id === id && objects.some((x) => x.id === dot.id)
          ? "• " + o.text
          : o.text,
      math: o.op === "math",
      color: o.color,
      hot: id === focus,
    };
    const pointing =
      item.hot && ["highlight", "focus"].includes(row.frame.actions[n - 1]?.op);
    if (meta.page !== page && !pointing) past.push(item);
    else if (meta.role === "result") result.push(item);
    else work.push(item);
  }
  // Bring a requested earlier explanation back into the reading window.
  const active = work.findIndex((o) => o.hot);
  if (
    active >= 0 &&
    active < work.length - 1 &&
    ["focus", "highlight"].includes(row.frame.actions[n - 1]?.op)
  )
    work.push(...work.splice(active, 1));
  // Keep a single closing statement. Other lines remain ordinary reasoning.
  if (result.length > 1) work.push(...result.splice(0, result.length - 1));
  return { plot, past, work, result };
}

// Preserve a whole step together where possible. Pixel measurements handle
// stacked fractions, multi-line language and short viewports in addition to count.
export function pageBreak(items, heights, budget) {
  let split = items.length,
    total = 0;
  while (split > 0 && items.length - split < 3) {
    const cost = heights[split - 1] || 0;
    if (split < items.length && total + cost > budget) break;
    total += cost;
    split--;
  }
  if (split && items[split].turn === items[split - 1].turn) {
    const next = items.findIndex(
      (item, i) => i > split && item.turn !== items[split].turn,
    );
    if (next > split) split = next;
  }
  return split;
}

// Use a single similarity transform for a model and its construction marks.
// A moving scene, clip or larger diagram retains the original coordinate system.
export function fitWorld(objects, placed, obstacles) {
  if (
    (!obstacles.length && !placed.length) ||
    !objects.every((o) =>
      [
        "model",
        "text",
        "math",
        "link",
        "dot",
        "line",
        "arrow",
        "polygon",
        "path",
        "curve",
        "trace",
      ].includes(o.op),
    )
  )
    return;
  const bounds = [...obstacles, ...placed];
  for (const o of objects) {
    if (["model", "text", "math", "link"].includes(o.op)) continue;
    if (o.rotate || o.scale) return;
    for (let i = 0; i < o.p.length; i += 2)
      bounds.push({ x: o.p[i] * 10, y: o.p[i + 1] * 6.4, w: 36, h: 36 });
  }
  const x1 = Math.min(...bounds.map((b) => b.x - b.w / 2)),
    x2 = Math.max(...bounds.map((b) => b.x + b.w / 2));
  const y1 = Math.min(...bounds.map((b) => b.y - b.h / 2)),
    y2 = Math.max(...bounds.map((b) => b.y + b.h / 2));
  const k = Math.min(
    obstacles.length ? 2.5 : 1.58,
    912 / (x2 - x1),
    580 / (y2 - y1),
  );
  return {
    flat: (y2 - y1) * k < 188,
    transform:
      "translate(" +
      (50 - (k * (x2 + x1)) / 20) +
      "%," +
      (50 - (k * (y2 + y1)) / 12.8) +
      "%) scale(" +
      k +
      ")",
  };
}

// Trim the ends of a connector against the actual nearest label boxes.
// Anchor points and unrelated lines keep their original coordinates.
export function trimArrow([x, y, u, v], boxes) {
  const dx = u - x,
    dy = v - y;
  let start = 0,
    end = 1;
  for (const b of boxes) {
    const halfW = b.w / 2 + 6,
      halfH = b.h / 2 + 6;
    const leave = (a, d, h) =>
      d === 0 ? Infinity : (a + Math.sign(d) * h) / d;
    const step = (cx, cy, s) => {
      const a = b.x - cx,
        c = b.y - cy;
      if (Math.abs(a) > halfW || Math.abs(c) > halfH) return 0;
      return Math.min(leave(a, s * dx, halfW), leave(c, s * dy, halfH));
    };
    start = Math.max(start, step(x, y, 1));
    end = Math.min(end, 1 - step(u, v, -1));
  }
  if (end <= start) return null;
  return [x + start * dx, y + start * dy, x + end * dx, y + end * dy];
}

// Text, graphs, tables and other native tools share the same teaching roles.
// Retain the board's original row indices for pointing, zoom and review.
// One explanation is one page. Whoever follows a calculation needs the
// formula and every line it came from, so a page never breaks in the middle.
export const lessonOf = (row) =>
  row.lesson ?? String(row.turn ?? "").replace(/\.\d+$/, "");
export function lessonPages(rows) {
  const pages = [];
  rows.forEach((r, i) => {
    const guided = !r.frame && !!r.role;
    const previous = pages.at(-1);
    const continues =
      guided &&
      previous?.guided &&
      (rows[previous.indices.at(-1)].tarefa?.id ?? null) === (r.tarefa?.id ?? null) &&
      (rows[previous.indices.at(-1)].tarefa?.parte ?? "") === (r.tarefa?.parte ?? "") &&
      lessonOf(rows[previous.indices[0]]) === lessonOf(r);
    if (continues) return previous.indices.push(i);
    // Back from a side question: bring the last lines of the lesson along, or
    // the next one would refer to something that is no longer on the screen.
    const before =
      guided &&
      lessonOf(r) &&
      pages.findLast(
        (p) => p.guided && lessonOf(rows[p.indices[0]]) === lessonOf(r),
      );
    // The picture that made the learner understand stays for the way back.
    const helped = before && previous?.indices.findLast((k) => hasPicture(rows[k]));
    pages.push({
      guided,
      indices: [i],
      ...(helped >= 0 ? { helped } : {}),
      ...(before ? { recap: before.indices.slice(-2) } : {}),
    });
  });
  return pages;
}
// The figure that goes with the line being explained: its own, or the last one
// shown in the same explanation. It stays still while the lines advance.
// The pictures that came before stay small beside the new one, as on a real
// board: comparing them is half of understanding.
export const hasPicture = (row) => !!row?.aid && row.aid.kind !== "none";
const drawn = ["graph", "solid", "parts", "pieces", "axis", "geometry", "bars", "line", "pie"];
export function earlierAids(rows, indices, current) {
  const seen = new Set([figureKey(rows[current].aid)]),
    out = [];
  for (const i of indices.filter((k) => k < current).reverse()) {
    const aid = rows[i].aid;
    // What came before the subject changed belongs to another subject.
    if (aid?.kind === "none") break;
    if (!aid || !drawn.includes(aid.kind) || seen.has(figureKey(aid))) continue;
    // The same drawing with fewer points on it is not another drawing.
    if (aid.run !== undefined && aid.run === rows[current].aid?.run) continue;
    seen.add(figureKey(aid));
    out.unshift(i);
    // Two of them had letters nobody could read. One is enough to compare.
    if (out.length === 1) break;
  }
  return out;
}
export function pageAid(rows, indices, selected) {
  if (!indices.every((i) => ["math", "text"].includes(rows[i].kind)))
    return undefined;
  const at = indices.findLast((i) => i <= selected && rows[i].aid);
  // The subject changed and no picture goes with it, not even one kept from
  // another page.
  return at >= 0 && !hasPicture(rows[at]) ? null : at;
}
// The picture of the point where the lesson is: the last one whose line was
// already said, in this same lesson. It stays until the next one, also over a
// page that began after it.
export function sceneAt(rows, scenes, selected) {
  if (!scenes?.size || !(selected >= 0)) return null;
  const lesson = lessonOf(rows[selected]);
  for (let i = selected; i >= 0; i--) {
    if (lessonOf(rows[i]) !== lesson) {
      // A side question in the middle does not hide the picture of the lesson.
      if (!rows.slice(0, i).some((r) => lessonOf(r) === lesson)) break;
      continue;
    }
    const scene = rows[i].album && scenes.get(rows[i].album + ":" + key(rows[i]));
    if (scene) return { ...scene, at: i };
  }
  // A doubt is about the lesson it came from. Until it has a picture of its own
  // the one that was on the board stays, instead of half a page of nothing.
  if (!rows[selected].side) return null;
  let from = selected;
  while (from >= 0 && (rows[from].side || lessonOf(rows[from]) === lesson)) from--;
  return from < 0 ? null : sceneAt(rows.slice(0, from + 1), scenes, from);
}
// Boxes with words say less than a picture that explains, and take its room.
// What is drawn to measure (a graph, a triangle, a table) stays beside it.
export const yields = (scene, aid) =>
  !!scene &&
  ((["flow", "mind"].includes(aid?.kind) && (!!scene.explains || !(aid.labels?.length > 2))) ||
    (aid?.kind === "timeline" && !!scene.explains && !(aid.labels?.length > 2)));
// What the teacher says about the picture on the page, once, when the voice is
// on a line that has it beside. It may have come after its own line was spoken.
export function pointOut(board, row) {
  const at = board.rows?.indexOf(row) ?? -1, scene = sceneAt(board.rows, board.scenes, at);
  if (!scene?.explains || !scene.caption || lessonOf(board.rows[scene.at]) !== lessonOf(row)) return "";
  // Beside a graph or a table it is small, and on a telephone it is not there.
  for (let i = at; i >= 0 && lessonOf(board.rows[i]) === lessonOf(row); i--) {
    const { aid } = board.rows[i];
    if (!aid?.kind || aid.kind === "none") continue;
    if (!yields(scene, aid) && !pictureFirst(scene, board.rows, i)) return "";
    break;
  }
  const told = (board.pointedOut ??= new Set()), id = rowKey(board.rows[scene.at]);
  if (told.has(id)) return "";
  told.add(id);
  // The caption often says what the line just said. Then a glance is enough.
  const said = new Set(content(row.speech || "")), names = content(scene.caption);
  if (names.filter((w) => said.has(w)).length >= names.length * 0.6) return " Veja isso na imagem.";
  return " Repare na imagem: " + scene.caption.replace(/[.!?\s]*$/, ".");
}
const rowKey = (r) => r.album + ":" + key(r);
// With a figure and a picture on the page, the newest has the room. Boxes with
// words do not take it from a picture that came with the same line, and never
// from one that explains: a table that only repeated the lines had pushed the
// drawing of a cell, with its parts named, out of the page.
const wordy = (aid) => ["flow", "mind", "table", "timeline"].includes(aid?.kind);
export const pictureFirst = (scene, rows, figure) =>
  !(figure >= 0) || scene.at > figure || (wordy(rows[figure].aid) && (scene.at === figure || (!!scene.explains && !/\d/.test(rows[figure].aid.variant || ""))));
