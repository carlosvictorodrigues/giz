// A board as plain data, and back. The notes that were written and not yet said
// go along, so that the lesson goes on from the same line on another day. What
// was still being written when the window closed is asked for again.
import { trail } from "./trail.js";

const plain = (x) => (x === undefined ? undefined : JSON.parse(JSON.stringify(x)));
export function titleOf(board) {
  const asked = String(board.progress?.goal || board.history?.[0] || "").replace(/\s+/g, " ").trim(),
    text = asked || String(board.rows?.[0]?.ink || "Aula");
  const short = text.length > 80 ? text.slice(0, 80).replace(/\s+\S*$/, "") + "…" : text;
  return short[0].toUpperCase() + short.slice(1);
}
// A note without what hangs from it: the rest of the lesson is kept beside it.
const bare = ({ sequence, nextStep, tail, voiceSteps, ...step }) => plain(step);
// Where the known notes end and the lesson does not.
const more = { mode: "talk", rows: [], check: "", say: "", noBoard: true, singleStep: true, stage: "guide", task: "lesson", pause: "Quer que eu continue daqui?" };
const drawable = (r) => !!r && typeof r === "object" && typeof r.ink === "string" && typeof r.kind === "string";
export function packed(board, now = Date.now()) {
  if (!board.rows?.length) return null;
  board.id ??= crypto.randomUUID();
  board.em ??= now;
  const way = trail(board),
    now_ = board.step,
    // Closed in the middle of a note, nobody left it on the way back.
    open = [...board.trail.filter((s) => s !== now_), ...(now_ && (way.has(now_) || !now_.completed || board.trail.includes(now_)) ? [now_] : [])];
  return {
    versao: 1,
    id: board.id,
    em: board.em,
    titulo: titleOf(board),
    // A drawing is kept as it ended.
    rows: board.rows.map((r) => ({ ...plain(r), ...(r.motion ? { motion: { count: r.actions?.length ?? r.motion.count, playing: false, done: true } } : {}) })),
    scenes: plain([...(board.scenes || new Map())]),
    history: plain((board.history || []).slice(-12)),
    progress: plain(board.progress),
    step: now_ && bare(now_),
    caminho: open.map((s) => {
      const { notes, whole } = way.left(s);
      return { passo: bare(s), segue: notes.map(bare), inteira: whole };
    }),
    path: plain(board.path),
    passage: plain(board.passage),
    tarefa: plain(board.tarefa),
  };
}
export function unpacked(x) {
  if (x?.versao !== 1 || !Array.isArray(x.rows)) return null;
  // It was all written when it was given, and is not written again.
  const rows = x.rows.filter(drawable).map((r) => ({ ...r, labels: r.labels || [], values: r.values || [], written: true }));
  if (!rows.length) return null;
  const { id, em, titulo, history = [], progress, step, tarefa, path, passage } = x;
  const board = {
    id, em, titulo, rows, history,
    ...(progress ? { progress } : {}),
    ...(tarefa ? { tarefa } : {}),
    ...(path ? { path } : {}),
    ...(passage ? { passage } : {}),
    scenes: new Map(x.scenes || []),
    phase: "ended",
  };
  const way = trail(board);
  let cut = false;
  for (const { passo, segue = [], inteira } of Array.isArray(x.caminho) ? x.caminho : []) {
    if (!passo) continue;
    const note = passo.id && passo.id === step?.id ? (board.step = { ...passo, pending: false }) : passo;
    way.leave(note);
    if (!inteira) cut = true;
    const rest = inteira ? segue : [...segue, more];
    if (rest.length) way.keep(note, rest);
  }
  if (step) board.step ??= { ...step, pending: false };
  if (cut) board.cut = true;
  return board;
}
export const dayOf = (ms) => new Date(ms).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });
// The name of the file that the browser suggests.
export const fileName = (nome, titulo, em) => [nome, titulo.replace(/[\\/:*?"<>|…]+/g, "").trim(), dayOf(em).replaceAll("/", "-")].join(" - ");
