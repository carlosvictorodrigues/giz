import { constructionPreview } from "./measure.js";
import { StepCursor } from "./step-feed.js";
import { trail } from "./trail.js";
import { closing, onward } from "./cadence.js";
import { upcoming } from "./path.js";
import {
  patience,
  phase,
  remember,
  contextHistory,
  timing,
  assent,
  resumeRequest,
  pauseRequest,
} from "./turn-state.js";
import { journal, lessonOf, pointOut } from "./composition.js";
import { compileFrame, frameAt, linkMotion } from "./drawing.js";
import { key, record } from "./progress.js";
import { scene, anchor } from "./scene.js";
import { sketch } from "./measure.js";
import { answers, onlySign, quantity, sameLine, sameWords } from "./answers.js";
import { highlights, sameElement } from "./attention.js";
import { preparing } from "./pace.js";
import { maxLesson, maxNotes, validate } from "./teacher.js";
const tokens = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .match(/[a-z0-9]+/g) || [];
// A line of another question is not the line before this one.
const ofTask = (board, row) => (row && (row.tarefa === undefined || (row.tarefa?.id ?? null) === (board.tarefa?.id ?? null)) ? row : undefined);
export function createBoard() {
  return {
    rows: [],
    aside: [],
    pending: [],
    history: [],
    versions: [],
    focus: -1,
    zoom: -1,
    paused: false,
  };
}
function snapshot(b) {
  return {
    rows: [...b.rows],
    pending: [...b.pending],
    aside: [...b.aside],
    focus: b.focus,
    zoom: b.zoom,
  };
}
function save(b) {
  if (!b.rows.length) return;
  b.versions.unshift(snapshot(b));
  b.versions.length = Math.min(8, b.versions.length);
}
export function edit(b, plan) {
  const { mode, target, rows } = plan,
    i = target === -1 ? b.rows.length - 1 : target - 1;
  if (mode === "back") {
    const old = b.versions[Math.max(0, target - 1)];
    if (old) {
      save(b);
      Object.assign(b, {
        ...old,
        rows: [...old.rows],
        pending: [...old.pending],
        aside: [...old.aside],
      });
    }
    return true;
  }
  if (!["zoom", "point", "erase", "replace"].includes(mode)) return false;
  if (target !== 0 && !b.rows[i]) return true;
  if (mode === "point") b.focus = i;
  if (mode === "zoom") b.zoom = i;
  if (mode === "erase" || mode === "replace") {
    save(b);
    b.focus = b.zoom = -1;
    b.pending = [];
    b.aside = [];
    const next = mode === "replace" ? rows : [];
    if (target === 0) b.rows = [...next];
    else b.rows.splice(i, 1, ...next);
  }
  return true;
}
export function splitSteps(rows) {
  const parts = [];
  for (const row of rows) {
    if (row.kind !== "math") {
      parts.push(row);
      continue;
    }
    let depth = 0,
      equals = 0;
    const split = row.ink
      .replace(
        /\\(?:Rightarrow|Longrightarrow|implies|qquad|quad)\b|[{}=]|[,;](?=\s*[a-zA-Z]\\?(?:_\d)?\s*=)/g,
        (token) => {
          if (token === "{") {
            depth++;
            return token;
          }
          if (token === "}") {
            depth--;
            return token;
          }
          if (depth !== 0) return token;
          if (token === "=" && ++equals === 1) return token;
          equals = 0;
          return "\n";
        },
      )
      .split("\n")
      .map((s) => s.trim().replace(/[,;]$/, "").trim())
      .filter(Boolean);
    if (split.length <= 1 || split.some((s) => /^(?:=|\\(?:ne|pm))/.test(s))) {
      parts.push(row);
      continue;
    }
    split.forEach((ink, i) =>
      parts.push({
        ...row,
        ink,
        highlight: i === split.length - 1 && row.highlight,
        speech: i ? ink : row.speech,
      }),
    );
  }
  return parts;
}
export function director(board, paint, send, request, options = {}) {
  // Every line belongs to the question it was written for.
  const update = (...message) => {
    if (board.tarefa) for (const r of board.rows) r.tarefa ??= board.tarefa;
    paint(...message);
  };
  const session = crypto.randomUUID();
  // Future explanations stay local. A detour can resume the interrupted step,
  // but no model sees a planned answer as one the student already heard.
  const way = trail(board);
  let invitedToResume =
    board.phase === "ended" &&
    !!(board.history.length || board.rows.length || way.top());
  phase(board, "listening");
  let beforeInput = "listening";
  // The guess that was just taken. "Quatro", and a second later "centímetros":
  // the rest of it is not another request.
  let taken = null,
    unhurried = false;
  // What was last understood from the learner. A word may come in two pieces,
  // " Ent" and "endi." more than a second later. The second one was taken for
  // another request, and the teacher answered a doubt that nobody had.
  let consumed = null;
  const restOfWord = (delta, word) =>
    consumed &&
    clock() - consumed.at < timing.fragmentWindow &&
    !word.includes(" ") &&
    /^\p{Ll}/u.test(delta) &&
    /\p{L}$/u.test(consumed.said) &&
    !assent(tokens(consumed.said).join(" "));
  const verdictOf = (hit, said, wanted) =>
    hit ? "Isso mesmo!" : onlySign(said, wanted) ? "O tamanho está certo, mas repare no sinal." : "Não é bem isso. Olhe só.";
  const judged = (said, step) => {
    const mine = quantity(said), wanted = quantity(step.guess);
    // "Sobe para quinze" has a word the answer does not, and another number of
    // the same line is never called wrong here.
    const same = mine?.unit && !wanted?.unit ? null : answers(said, step.guess);
    if (same === null && !wanted && sameWords(said, step.guess, step.pause + " " + (board.passage || []).join(" "))) return true;
    return same === false && step.near?.includes(Math.abs(mine.value)) ? null : same;
  };
  const piece = (w) => /^(?:e|virgula|por|ao|cada|cento|quadrad[oa]s?|cubic[oa]s?)$/.test(w) || !!quantity("um " + w)?.unit || !!quantity(w);
  function completes(word, delta = "") {
    if (!taken || clock() - taken.at > timing.fragmentWindow) return false;
    if (/[?]/.test(delta) || !word.split(" ").every(piece)) return false;
    const whole = taken.said + " " + word,
      q = quantity(whole);
    if (!q || q.extra.some((w) => w !== 'por')) return false;
    const hit = judged(whole, taken.step), wanted = quantity(taken.step.guess);
    if (hit === null && q.unit && wanted?.unit && !wanted.unit.startsWith(q.unit)) return false;
    if (board.lead && hit !== null) board.lead = verdictOf(hit, whole, taken.step.guess);
    taken.said = whole;
    return true;
  }
  function suspend() {
    if (
      board.step &&
      ["speaking", "presenting", "delivered", "stalled"].includes(board.phase)
    ) {
      options.onSuspend?.();
      way.leave(board.step);
      phase(board, "suspended");
    } else if (way.has(board.step)) way.leave(board.step);
  }
  let activeRow = null,
    priorTask = null;
  const clock = () => performance.now();
  let marked = "",
    litAt = 0,
    lit = new Set(),
    queue = [],
    nextMark = 0,
    source = null;
  function follow() {
    // The voice went on or ended. The last word does not stay lit on the board.
    if (litAt && performance.now() - litAt > 1600) {
      litAt = 0;
      if (board.pointer?.code.startsWith("word:")) {
        board.pointer = null;
        update();
      }
    }
    if (
      !heard ||
      !spoken ||
      !options.scroll ||
      board.phase === "waiting" ||
      board.phase === "paused"
    )
      return;
    const last = board.rows.at(-1);
    if (source !== last || marked !== spoken) {
      const rows =
        activeRow && board.rows.includes(activeRow)
          ? [activeRow]
          : [...board.aside, ...board.rows.slice(-6).reverse()];
      const now = highlights(spoken, rows);
      const prev = source === last && spoken.startsWith(marked) ? highlights(marked, rows) : [];
      if (source !== last) queue = [];
      // Another line began to be read, or the same one from its beginning.
      if (!spoken.startsWith(marked)) [queue, lit] = [[], new Set()];
      // A word lights once. The list used to be compared place by place, and a
      // word said again changed the order: all the ones after it lit again. The
      // sides of a figure have no written place, and may be pointed at again.
      const same = now.findIndex((m, i) => prev[i]?.row !== m.row || prev[i]?.code !== m.code);
      const extra = now.filter((m, i) => {
        if (m.start === undefined) return same >= 0 && i >= same;
        const id = (m.row.turn ?? m.row.ink) + "|" + m.code;
        const already = board.pointer?.row === m.row && board.pointer.code === m.code;
        return !lit.has(id) && lit.add(id) && !already;
      });
      queue.push(...extra.slice(-4));
      marked = spoken;
      source = last;
    }
    if (queue.length > 4) queue = queue.slice(-4);
    if (!queue.length || performance.now() < nextMark) return;
    const { row, code } = queue.shift();
    board.pointer = { row, code, serial: (board.marks = (board.marks || 0) + 1) };
    litAt = code.startsWith("word:") ? performance.now() : 0;
    options.onAnchor?.();
    nextMark = performance.now() + 520;
    board.paused = false;
    update();
  }
  let nextAt = 0,
    draft = null;
  function showDraft() {
    if (
      !draft ||
      (!options.adaptive &&
        (!heard || (tokens(spoken).length < 3 && !preparing(spoken)))) ||
      board.preview === draft
    )
      return;
    board.preview = draft;
    board.paused = false;
    update();
  }
  function discardDraft() {
    board.preview = draft = null;
  }

  let epoch = 0,
    timer,
    outputStart = Infinity,
    cancel,
    question = "",
    speechBoundary = -Infinity,
    fragments = [],
    lastFragment = -Infinity,
    pending = null,
    transcript = "",
    cutoff = -1,
    latest = -1,
    lastInput = -1,
    spoken = "",
    heard = false,
    played = 0;
  function rememberTeacher() {
    if (!spoken.trim()) return;
    // Store only actual transcript deltas, never a planned but undelivered step.
    board.teacher = [board.teacher, spoken.trim()]
      .filter(Boolean)
      .join("\n")
      .slice(-850);
  }
  let pausedStudy = "";
  function changeMaterial() {
    pausedStudy = "";
    if (!options.studying?.() || board.phase !== "planning") return;
    freeze();
    question = "";
    board.paused = false;
    phase(board, "listening");
    update();
  }
  const seen = new Set();
  function freeze() {
    epoch++;
    marked = "";
    lit = new Set();
    source = null;
    queue = [];
    nextMark = 0;
    discardDraft();
    pending = null;
    transcript = "";
    clearTimeout(timer);
    activeRow = null;
    cancel?.abort();
    board.paused = true;
  }
  function close() {
    rememberTeacher();
    if (question.trim() && !timer) remember(board, question);
    suspend();
    priorTask?.controller.abort();
    priorTask = null;
    freeze();
    heard = false;
    spoken = "";
    phase(board, "ended");
    question = "";
  }
  function renderNext() {
    if (!pending || !heard || !transcript.trim() || performance.now() < nextAt)
      return;
    const words = tokens(transcript),
      row = pending.rows[0];
    if (!row) return;
    const keywords = tokens(row.speech + " " + row.ink).filter(
      (w) => w.length > 2 || /^\d+$/.test(w),
    );
    const anchors = keywords.filter((w) => !pending.previous?.includes(w));
    const hit = words.findIndex((w) => anchors.includes(w));
    const count = tokens(spoken).length;
    if (
      !(row.turn && options.scroll && count >= 2) &&
      !board.preview &&
      !row.media &&
      !preparing(spoken) &&
      hit < 0 &&
      count <
        played +
          Math.max(4, Math.min(10, Math.ceil(tokens(row.speech).length * 0.65)))
    )
      return;
    transcript = words.slice(hit >= 0 ? hit + 1 : words.length).join(" ") + " ";
    played = count;
    if (!pending.started) {
      board.aside = [];
      board.focus = board.zoom = -1;
      if (!pending.aside && !pending.resume) {
        const future = board.pending;
        board.pending = board.before || [];
        save(board);
        board.pending = future;
        board.before = [];
      }
      if (pending.fresh) board.rows = [];
      pending.started = true;
    }
    const target = pending.aside ? board.aside : board.rows;
    pending.previous = keywords;
    if (options.gradual)
      nextAt =
        performance.now() + Math.max(1500, Math.min(3200, row.ink.length * 60));
    discardDraft();
    target.push(pending.rows.shift());

    if (!pending.aside && !pending.preserve) board.pending = [...pending.rows];
    if (!pending.rows.length) pending = null;
    update();
    follow();
  }
  function read(plan) {
    if (!["new", "more", "aside"].includes(plan.mode)) discardDraft();
    if (plan.mode === "pause") return;
    board.paused = false;
    if (plan.mode === "talk") {
      if (
        options.scroll &&
        board.rows.length &&
        /(refa[çcz]|redesenh|recri|repet|desenhe de novo|mostre de novo)/i.test(
          board.history.at(-1) || "",
        )
      ) {
        board.focus = board.rows.length - 1;
        board.redraw = (board.redraw || 0) + 1;
      }
      if (plan.fallback)
        update("O quadro está indisponível. A conversa pode continuar.");
      else update();
      return;
    }
    if (plan.singleStep && !plan.block && plan.rows.length)
      plan.rows = splitSteps(plan.rows).slice(0, 1);
    const figure = plan.rows[0];
    // A validated single step has its own narration. Do not wait for speech to draw it.
    if (
      options.adaptive &&
      plan.singleStep &&
      figure &&
      ["new", "more", "aside"].includes(plan.mode)
    ) {
      const pose = board.preview?.row;
      discardDraft();
      const prior = board.rows.at(-1);
      if (figure.kind === "drawing") {
        const parent = figure.patch
          ? figure.canvasId
            ? board.rows.find((r) => r.canvasId === figure.canvasId)
            : prior
          : null;
        if (figure.patch && !parent?.frame) throw Error("drawing");
        figure.frame = compileFrame(
          figure.actions,
          parent ? frameAt(parent.frame, parent.motion.count) : [],
        );
        if (parent) figure.priorNotes = journal(parent, parent.motion.count);
        const earlier =
          parent?.motion ??
          (pose?.turn === figure.turn && !pose.study ? pose.motion : null);
        const first = figure.actions.findIndex(
          (a) => a.op === "motion" && a.shape !== "param",
        );
        const count = first >= 0 && !parent ? first + 1 : 0;
        const rate = parent?.motion?.rate ?? 1;
        figure.motion = {
          count,
          rate,
          playing: count > 0 || !!parent?.motion?.sim,
          done: false,
          sim: earlier?.sim ? structuredClone(earlier.sim) : undefined,
          observed: !parent && earlier?.observed,
        };
        figure.canvasId = parent?.canvasId || figure.turn;
        save(board);
        board.zoom = board.focus = -1;
        if (
          parent &&
          way.top()?.id === parent.turn &&
          plan.task === "difficulty"
        ) {
          figure.canvasId = figure.turn;
          board.rows.push(figure);
        } else if (parent) board.rows[board.rows.indexOf(parent)] = figure;
        else board.rows.push(figure);
        board.aside = [];
        board.pending = [];
        board.pointer = null;
        activeRow = figure;
        update();
        return;
      }
      const similar =
        prior &&
        !plan.requiresChange &&
        plan.stage === "revisit" &&
        figure.kind === prior.kind &&
        figure.variant === prior.variant &&
        ["geometry", "solid"].includes(figure.kind) &&
        JSON.stringify(figure.labels) === JSON.stringify(prior.labels);
      if (sameElement(figure, ofTask(board, prior)) || similar) {
        activeRow = prior;
        if (
          /refa[çcz]|redesenh|de novo|recri/i.test(board.history.at(-1) || "")
        ) {
          board.focus = board.rows.length - 1;
          board.redraw = (board.redraw || 0) + 1;
        }
      } else {
        save(board);
        board.zoom = board.focus = -1;
        board.rows.push(figure);
        activeRow = figure;
      }
      board.aside = [];
      board.pending = [];
      update();
      follow();
      return;
    }
    if (
      options.scroll &&
      ["new", "more", "aside"].includes(plan.mode) &&
      sameElement(figure, ofTask(board, board.rows.at(-1)))
    ) {
      discardDraft();
      if (
        /refa[çcz]|redesenh|de novo|recri/i.test(board.history.at(-1) || "")
      ) {
        board.focus = board.rows.length - 1;
        board.redraw = (board.redraw || 0) + 1;
      }
      board.aside = [];
      update();
      follow();
      return;
    }
    if (edit(board, plan)) {
      activeRow = ["point", "zoom", "replace"].includes(plan.mode)
        ? board.rows[
            plan.target === -1 ? board.rows.length - 1 : plan.target - 1
          ] || null
        : null;
      if (
        plan.mode === "point" &&
        board.zoom >= 0 &&
        board.focus !== board.zoom
      )
        board.zoom = -1;
      update();
      return;
    }
    const resume = plan.mode === "resume",
      aside = !options.scroll && plan.mode === "aside";
    if (resume) {
      board.aside = [];
      board.zoom = board.focus = -1;
      update();
    }
    const rows = resume ? [...board.pending] : splitSteps(plan.rows);
    if (!rows.length) return;
    pending = {
      rows,
      aside,
      preserve: options.scroll && plan.mode === "aside",
      fresh: !options.scroll && plan.mode === "new",
      resume,
      started: false,
    };
    if (!aside && !pending.preserve) {
      board.before = board.pending;
      board.pending = [...rows];
    }
    renderNext();
  }
  // The next note that the learner has not heard already.
  async function untold(cursor) {
    let part = await cursor.next();
    while (part?.told) part = await part.nextStep.next();
    return part;
  }
  async function present(plan, id, signal, q, changed) {
    if (!options.adaptive || plan.mode === "pause") return;
    // The lesson already began. Go on from the board instead of announcing a
    // problem that the learner cannot solve. A side question is not over yet.
    if (plan.control && plan.retry && !plan.tentou) {
      phase(board, "listening");
      if (
        again(
          onSide ? board.history.at(-1) : "Pode continuar",
          "incomplete",
        )
      )
        return;
      if (!q) plan.say = partial;
    }
    const row = activeRow;
    if (row && onSide) row.side = true;
    // Two lines were written with the same words to be said. The second one is
    // read as it is on the board, which is what it has of new.
    const twice = row && !plan.skipCompleted && plan.mode !== "resume" && row.kind === "text" && board.step?.id !== row.turn && sameLine(plan.rows[0]?.speech || "", board.step?.speech || "") && !sameLine(row.ink, board.step.speech);
    const essential = (twice ? row.ink.replace(/[\s.]*$/, ".") : plan.rows[0]?.speech || plan.say || "").trim(),
      // Not on the line that asks: the learner is about to think of the answer.
      aside = row && plan.rows[0]?.speech && !plan.control && !plan.skipCompleted && !plan.guess ? pointOut(board, row) : "",
      speech = essential + aside;
    // A stop at a key point. The rest of the lesson is ready and waits.
    const pause =
      !plan.skipCompleted && (!plan.check?.trim() || plan.check === plan.pause)
        ? plan.pause?.trim() || ""
        : "";
    const check = plan.skipCompleted ? "" : plan.check?.trim() || pause;
    const text = [speech, check].filter(Boolean).join(" ");
    if (!text) {
      phase(board, "listening");
      options.onQuiet?.(plan);
      return;
    }
    const part = anchor(row, plan.part, speech);
    // A guessed word is lit by the voice, when it gets there. Lit here too, the
    // first word of every line blinked twice.
    if (part && (plan.part || !part.startsWith("word:"))) {
      board.pointer = {
        row,
        code: part,
        serial: (board.marks = (board.marks || 0) + 1),
      };
      update();
    }
    const step = {
      id: row?.turn,
      part,
      stage: plan.stage || "start",
      task: plan.task,
      block: plan.block,
      control: !!plan.control,
      speech,
      ...(aside ? { essential } : {}),
      check,
      expected: plan.expected,
      pending: !!check,
      ...(pause ? { pause, close: !!plan.close, ...(plan.guess ? { guess: String(plan.guess), near: plan.near || [] } : {}) } : {}),
      ...(plan.about ? { about: plan.about } : {}),
      ...(onSide ? { detour: true } : {}),
    };
    // A clue or a correction still serves the question that was asked. A new
    // exercise, or a turn after "entendido até aqui?", does not.
    if (
      step.stage === "revisit" &&
      board.step?.check &&
      !board.step.pause &&
      !plan.exercise
    ) {
      step.originalCheck = board.step.originalCheck || board.step.check;
      step.originalExpected =
        board.step.originalExpected || board.step.expected;
    }
    if (plan.mode === "aside" && board.step && !way.top()) way.leave(board.step);
    // "E se a altura dobrasse?" leans on the question before it, and the height
    // became the base: the numbers were two questions ago.
    const asked = board.step;
    if (check && !pause && asked?.check && !asked.pause && !plan.exercise)
      step.antes = [...(asked.antes || []), (asked.speech + " " + asked.check).slice(-320)].slice(-2);
    const previousStep = board.step;
    // Everything said since the last key point: a doubt may be about any of it.
    if (!plan.skipCompleted && speech && !plan.control) {
      if (board.step?.pause || !board.passage) board.passage = [];
      board.passage.push(speech);
    }
    if (!plan.control && plan.task !== "control") board.step = step;
    if (plan.path !== undefined && !plan.skipCompleted) board.path = plan.path;
    if (check && !pause) update();
    phase(board, "presenting");
    // From here on every turn ends with an open door, never in silence.
    if (plan.close) board.over = true;
    // The closing note is the last one, even if the feed is still open.
    const rest = plan.close
      ? null
      : plan.nextStep || plan.voiceSteps || plan.sequence || plan.tail;
    const incremental = rest instanceof StepCursor;
    const staged = incremental || rest instanceof Promise;
    if ((staged || rest?.length) && (!check || pause)) way.keep(step, rest);
    let ok = true;
    if (row && options.visible && !plan.skipCompleted) {
      if (
        globalThis.document?.hidden ||
        globalThis.document?.visibilityState === "hidden"
      )
        ok = false;
      else {
        let paintDeadline;
        try {
          // Between two steps of the same lesson the voice does not wait for
          // the drawing to finish. It takes about a second to begin anyway.
          const flowing = !q && !plan.control;
          ok = await Promise.race([
            options.visible(row, signal, part, plan),
            new Promise((resolve) => {
              paintDeadline = setTimeout(
                () => resolve(flowing),
                flowing ? timing.flow : timing.present,
              );
            }),
          ]);
        } catch {
          ok = false;
        } finally {
          clearTimeout(paintDeadline);
        }
      }
    }
    if (id !== epoch || signal.aborted) return;
    if (row) options.onVisible?.(ok, row);
    if (q && !plan.control && plan.singleStep) {
      record(board, plan, q, changed, ok, previousStep);
      options.onResult?.(ok ? (changed ? "changed" : "reused") : "offscreen");
    }
    if (
      !ok &&
      !globalThis.document?.hidden &&
      globalThis.document?.visibilityState !== "hidden"
    )
      update("O trecho está pronto. Vou falar enquanto a lousa aparece.");
    if (row?.frame && !plan.control && plan.mode !== "talk") {
      step.drawing = true;
      linkMotion(step, row);
      options.onDrawing?.();
    }
    let done;
    // Something else was dealt with in the middle of a lesson that was asked
    // for. Leave room for another question, then go back to where it stopped.
    const goBack = () => {
      const here = epoch;
      clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (
          here !== epoch ||
          board.paused ||
          board.phase !== "listening" ||
          question.trim()
        )
          return;
        cancel = new AbortController();
        carryOn(null, here);
      }, pause || answered || plan.skipCompleted ? 0 : timing.resume);
    };
    if ((staged || rest?.length) && (!check || pause)) {
      done = async () => {
        if (
          id !== epoch ||
          signal.aborted ||
          board.step !== step ||
          board.paused ||
          !way.has(step)
        )
          return;
        let pending = rest;
        if (staged) {
          phase(board, "presenting");
          let tailTimeout, full;
          try {
            full = await Promise.race([
              incremental ? untold(rest) : rest,
              new Promise((resolve) => {
                tailTimeout = setTimeout(
                  () => resolve(null),
                  incremental ? timing.reviewedTail : timing.tail,
                );
              }),
            ]);
          } catch {
            full = null;
          } finally {
            clearTimeout(tailTimeout);
          }
          if (
            signal.aborted ||
            id !== epoch ||
            board.paused ||
            board.step !== step
          )
            return;
          if (incremental) {
            if (!full) {
              // Only now is it known that this explanation has no more notes.
              way.spend(step);
              phase(board, "listening");
              if (way.next()) goBack();
              else if (plan.skipCompleted ? plan.pause : pause)
                carryOn(null, id);
              return;
            }
            pending = [full];
          } else
            try {
              if (
                !validate(full).sequence?.length ||
                full.block !== plan.block ||
                key(full.rows[0]) !== key(row) ||
                full.rows[0].speech !== speech ||
                full.sequence.length >= maxNotes
              )
                throw Error("drawing");
              for (const part of full.sequence) {
                if (
                  validate(part).rows.length !== 1 ||
                  part.block !== plan.block ||
                  part.rows[0].kind !== "drawing" ||
                  part.mode !== "more" ||
                  !part.singleStep
                )
                  throw Error("drawing");
              }
              pending = full.sequence;
            } catch (e) {
              phase(board, "listening");
              options.onFailure?.(e);
              return;
            }
        }
        if (!way.spend(step)) return;
        while (pending.length > 1 && pending[0].told) pending = pending.slice(1);
        const [item, ...tail] = pending;
        // The last packet may bring only the question or the invitation. It has no
        // line for the board, and "o pedido falhou" was said in its place.
        const oral =
          item.mode === "talk" && (item.task === "oral" || item.control || !item.rows?.length);
        const next = oral
          ? { ...item, nextStep: undefined, voiceSteps: tail }
          : {
              ...item,
              rows: [
                {
                  ...item.rows[0],
                  canvasId: row?.canvasId,
                  ...(row ? { lesson: lessonOf(row) } : {}),
                  turn:
                    session +
                    id +
                    "." +
                    (incremental ? rest.at : pending.length),
                },
              ],
              sequence: tail,
            };
        try {
          rememberTeacher();
          queue = [];
          lit = new Set();
          marked = spoken = transcript = "";
          source = null;
          heard = false;
          board.pointer = null;
          activeRow = null;
          read(next);
          if (!oral && activeRow !== next.rows[0]) throw Error("unchanged");
          await present(next, id, signal, "", true);
        } catch (e) {
          if (id !== epoch || signal.aborted) return;
          phase(board, "listening");
          options.onFailure?.(e);
        }
      };
    }
    // Whatever this turn was (an answer by voice, a zoom, a correction), if it
    // leaves no question open the lesson that is waiting goes on.
    if (!done && (pause || !/\?\s*$/.test(text))) {
      if (way.next()) done = goBack;
      else if (pause ? !plan.close : board.over && !plan.control)
        done = () => carryOn(null, id);
    }
    if (plan.skipCompleted && done) return done();
    if (options.deliver) options.deliver(text, step, done);
    else send(text, "session.commentary.append");
  }
  const partial =
    "Essa parte eu não consegui confirmar. O que está no quadro continua valendo. Por onde você quer seguir?";
  // Preparing a failed lesson again is our job, never the learner's. There is
  // one new attempt per request, and any speech takes over as in a normal turn.
  // onSide: this turn happens in the middle of a lesson that will go on.
  // replying: the note whose question the learner is answering now.
  let onSide = false,
    answered = false,
    replying = null,
    // The last answer taken, and to which question.
    replied = null,
    repeated = false,
    begun = false,
    awaited = "";
  function again(q, reason) {
    if (repeated || !q?.trim() || !options.onAgain?.(reason)) return false;
    repeated = true;
    begun = reason === "incomplete";
    invitedToResume = true;
    board.paused = false;
    if (replying && replying === board.step) replying.owed = true;
    beforeInput = replying?.owed ? "waiting" : "listening";
    question = q;
    finish();
    return true;
  }
  // The teacher already said the question of this key point.
  const asked = () => {
    const q = board.step?.pause && tokens(board.step.pause).join(" ");
    return !!q && (" " + tokens(spoken).join(" ")).endsWith(" " + q);
  };
  // Go on from a note: from what follows it, or from its beginning if the
  // learner did not hear it whole or asked to hear it again.
  function resumeFrom(step, id, skip) {
    const rest = way.take(step);
    onSide = !!step.detour;
    activeRow = board.rows.find((r) => r.turn === step.id) || null;
    if (activeRow) board.focus = board.rows.indexOf(activeRow);
    question = "";
    board.paused = false;
    if (board.phase !== "planning") phase(board, "planning");
    update();
    options.onPlan?.("resume");
    return present(
      { ...step, mode: "resume", rows: [], say: step.speech, skipCompleted: skip, ...rest },
      id,
      cancel.signal,
    );
  }
  // What the lesson still has to say when the learner asks something in the
  // middle of it. Whoever answers leaves that for the lesson, and what the
  // answer told anyway is not told twice.
  let coming = null;
  function upcomingNotes(stop, id) {
    // A doubt about the answer to a doubt: what waits is still the lesson.
    const here = stop && way.has(stop) ? stop : way.next(),
      from = here && !here.detour ? here : way.lesson(),
      cut = from && from !== stop && !from.completed ? from : null,
      after = way.ahead(from).filter((p) => p.rows?.[0]?.ink && p.mode === "more").slice(0, 8);
    coming = null;
    if (!from || (!cut && !after.length)) return undefined;
    coming = { id, parts: [cut, ...after] };
    const note = (n, row, speech, p) => ({ n, quadro: String(row?.ink || "").slice(0, 100), fala: String(speech || "").slice(0, 150), ...(p.guess ? { pergunta: p.pause } : {}) });
    return {
      id,
      linhas: [
        ...(cut ? [note(0, board.rows.find((r) => r.turn === cut.id), cut.speech, cut)] : []),
        ...after.map((p, i) => note(i + 1, p.rows[0], p.rows[0].speech, p)),
      ],
    };
  }
  // This note puts something on the board that is not there yet, and the next
  // one does not bring it along.
  const brings = (parts, n) => {
    const aid = parts[n].rows[0].aid;
    if (!aid || aid.kind === "none") return false;
    const next = parts[n + 1]?.rows?.[0].aid;
    return !next || next.kind !== aid.kind;
  };
  // The answer to a side question was read against those notes. "told" were
  // said whole, "answered" had a question whose answer is out.
  function told(id, whole = [], answered = []) {
    if (coming?.id !== id) return;
    const last = coming.parts.length - 1;
    for (const [n, p] of coming.parts.entries()) {
      if (!p) continue;
      if (p.guess && answered.includes(n)) {
        delete p.guess;
        delete p.near;
        p.pause = "";
        if (!n) p.check = "";
      }
      // Only words are left out. A step of a calculation stays, a result and a
      // figure too, and so does what closes the lesson.
      // The last one known stays whatever it is: a lesson does not end in silence.
      const row = n ? p.rows[0] : board.rows.find((r) => r.turn === p.id);
      if (
        whole.includes(n) && n < last && !p.guess && !p.close && !(n && p.check?.trim()) &&
        (!row || (row.kind === "text" && !["setup", "result", "verify"].includes(row.role) && (!n || !brings(coming.parts, n))))
      )
        p.told = true;
    }
  }
  // Go on from a key point, or from where something else left the lesson.
  async function carryOn(stop, id) {
    const target = way.has(stop) ? stop : way.next();
    // Understood: the attempts on that doubt do not count against the next one.
    if (stop?.detour && board.progress) board.progress.reviews = 0;
    if (target) {
      if ((stop || board.step)?.detour && !target.detour) board.lead ||= "Voltando para a aula.";
      return resumeFrom(target, id, target === stop || !!target.completed || !!target.told);
    }
    // Nothing is left to say. End with an invitation, never in silence.
    question = "";
    board.paused = false;
    activeRow = null;
    onSide = false;
    if (board.phase !== "planning") phase(board, "planning");
    options.onPlan?.("talk");
    await present(
      {
        mode: "talk",
        rows: [],
        noBoard: true,
        stage: "revisit",
        task: "lesson",
        say: stop ? "Que bom!" : "",
        about: stop?.about || stop?.speech || board.step?.about || board.step?.speech,
        pause: upcoming(board.path) ? onward(upcoming(board.path)) : closing,
        close: true,
      },
      id,
      cancel.signal,
    );
  }
  async function finish() {
    timer = null;
    let q = question.trim();
    if (!q) return;
    // A bare number, and the answer has a unit or decimals: the rest of it may be
    // on its way.
    if (!unhurried && beforeInput === "waiting" && board.step?.guess && !board.step.close) {
      const mine = quantity(q), wanted = quantity(board.step.guess);
      if (mine && wanted && !mine.unit && !mine.extra.length && (wanted.unit || wanted.places > mine.places || mine.value !== wanted.value)) {
        unhurried = true;
        return schedule(Math.max(200, 1750 - (clock() - lastFragment)));
      }
    }
    unhurried = false;
    taken = null;
    consumed = { said: q, at: lastFragment };
    // It was about the line that came next. Something else came.
    board.lead = "";
    // The question chosen on the screen is the one of the board, before
    // anything here decides to go on with what was being said.
    if (options.task && (options.task()?.id ?? null) !== (board.tarefa?.id ?? null)) turnTo(options.task());
    if (pausedStudy && (resumeRequest(tokens(q).join(" ")) || patience(tokens(q).join(" ")))) {
      question = q = pausedStudy;
      pausedStudy = "";
    }
    // "Ok" while the lesson is being prepared is not another request.
    if (awaited && patience(tokens(q).join(" "))) question = q = awaited;
    // "Capa B." once more, over the "isso mesmo" that was beginning: nobody told
    // the learner that it had been heard. What was being said goes on.
    if (replied && board.step && board.step !== replied.step && clock() - replied.at < 16000 && tokens(q).join(" ") === tokens(replied.said).join(" ") && beforeInput !== "waiting") question = q = "Pode continuar";
    const expecting = awaited && awaited !== q ? awaited : "";
    awaited = "";
    const id = epoch;
    cancel = new AbortController();
    const simple = tokens(q).join(" ");
    if (!simple || pauseRequest(simple)) {
      // "Espera aí" while the lesson is prepared puts it off. It is not lost.
      if (simple === "cancele" || simple === "cale") pausedStudy = "";
      else if (expecting) pausedStudy = expecting;
      phase(board, "paused");
      board.paused = true;
      question = "";
      options.onPause?.();
      return;
    }
    const invited = invitedToResume;
    invitedToResume = false;
    replying = beforeInput === "waiting" && board.step ? board.step : null;
    if (replying?.check && !replying.pause) replied = { said: q, at: clock(), step: replying };
    if (replying) replying.owed = false;
    // The reply to a question asked while a lesson waits is still part of the
    // way back, whatever name the server gives to it.
    answered = !!replying && (!!replying.detour || (!replying.pause && !!way.next()));
    onSide = false;
    // The learner answered at a key point. A plain yes goes straight on.
    // Anything else is understood by the server, never guessed from words.
    const stop = beforeInput === "waiting" && board.step?.pause ? board.step : null;
    // The question was to risk a guess, and the next line has the answer. Right
    // or wrong the lesson goes on, saying which. Only numbers are compared here.
    if (stop?.guess && !stop.close) {
      const hit = judged(q, stop),
        lost = /^(?:nao (?:sei|faco ideia|tenho ideia)|sei la|nem ideia|nao tenho certeza)(?: professor)?$/.test(simple);
      if (hit !== null || lost) {
        board.lead = lost ? "Tudo bem, vamos descobrir." : verdictOf(hit, q, stop.guess);
        if (!lost) taken = { said: q, at: lastFragment, step: stop };
        remember(board, q);
        return carryOn(stop, id);
      }
    }
    // The rest of a lesson that was put away unfinished has to be written.
    const cut = !!board.cut && !way.has(stop) && !way.next();
    if (stop && !stop.close && !cut && (assent(simple) || resumeRequest(simple)))
      return carryOn(stop, id);
    const courtesy =
      /^(oi|ola|obrigad[oa]|bom dia|valeu|boa tarde|boa noite)$/.test(simple);
    // A thank you in the middle of a lesson does not end the lesson.
    if (beforeInput !== "waiting" && courtesy && way.next())
      return carryOn(null, id);
    if (
      beforeInput !== "waiting" &&
      (courtesy || (assent(simple) && !invited && !way.top()))
    ) {
      options.onPlan?.("talk");
      question = "";
      phase(board, "listening");
      board.paused = false;
      update();
      options.onQuiet?.({ casual: true });
      return;
    }
    try {
      phase(board, "planning");
      // Only playback controls operate locally. A change to the model itself needs a new plan.
      const last = board.rows.at(-1);
      const speed =
        /^(?:por favor )?(?:deixe |faca |coloque |ponha )?(?:(?:a |o )?(?:animacao|desenho|movimento|reproducao) )?(mais (?:devagar|lent[ao]|rapida?|rapido)|em camera lenta|na velocidade normal|velocidade normal|acelere a animacao|desacelere a animacao)$/.exec(
          simple,
        );
      if (speed && last?.motion?.sim) {
        const m = last.motion;
        m.rate = speed[1].includes("normal")
          ? 1
          : Math.min(
              2.5,
              Math.max(
                0.25,
                (m.rate || 1) * (/rap|^acel/.test(speed[1]) ? 1.6 : 0.55),
              ),
            );
        question = "";
        board.paused = false;
        phase(board, "listening");
        m.playing = true;
        update();
        options.onPlan?.("resume");
        options.onQuiet?.({ handled: true });
        return;
      }
      const repeat =
        /^(?:repita|repete|pode repetir|de novo|repita o passo|repita a pergunta)$/.test(
          simple,
        );
      const back =
        resumeRequest(simple) || (assent(simple) && beforeInput !== "waiting");
      const checkpoint = way.open() || way.top();
      const saved = repeat
        ? board.step
        : back &&
            !board.pending.length &&
            (!checkpoint?.completed || way.has(checkpoint))
          ? checkpoint
          : null;
      if (
        options.adaptive &&
        back &&
        beforeInput === "paused" &&
        !saved &&
        last?.motion?.sim &&
        (!checkpoint || checkpoint.id === last.turn)
      ) {
        // A simulation can outlive its narration. Resume its own clock locally,
        // without replaying the completed teaching step or spending a new plan.
        board.paused = false;
        way.clear();
        last.motion.playing = true;
        last.motion.notify?.();
        question = "";
        update();
        options.onPlan?.("resume");
        return await present(
          {
            mode: "resume",
            rows: [],
            task: "control",
            control: true,
            say: "A animação voltou do ponto em que você parou.",
          },
          id,
          cancel.signal,
        );
      }
      if (back && checkpoint?.completed && !saved) {
        // Replan from a completed step, rather than narrate it again.
        way.clear();
        board.unfinished = checkpoint.speech;
      }
      if (options.adaptive && saved) {
        if (!saved.id || board.rows.some((r) => r.turn === saved.id))
          return await resumeFrom(saved, id, !repeat && !!saved.completed);
      }
      const resume =
        (board.pending.length || board.aside.length || board.zoom >= 0) &&
        resumeRequest(simple);
      const context = JSON.stringify({
        history: contextHistory(board),
        teacher: board.teacher || "",
        coordinated: !!options.adaptive,
        blocks: !!options.coordinated,
        canvas: !!options.coordinated,
        dynamic: !!options.coordinated,
        picture: board.rows.at(-1)?.frame
          ? frameAt(board.rows.at(-1).frame, board.rows.at(-1).motion.count)
          : undefined,
        scene: scene(board),
        progress: board.progress,
        // The same formula may open two questions. Only a line of this one is a
        // repetition.
        recentKeys: board.rows
          .filter((r) => (r.tarefa?.id ?? null) === (board.tarefa?.id ?? null))
          .slice(-6)
          .map(key)
          .filter((k) => k.length <= 240),
        step: board.step,
        stop: stop
          ? {
              pergunta: stop.check,
              trecho: stop.about || (board.passage?.join(" ") || stop.speech).slice(-700),
              fecho: !!stop.close,
              ...(stop.guess ? { palpite: stop.guess } : {}),
              vistos: [
                ...new Set(
                  board.rows
                    .slice(-12)
                    .flatMap((r) => [r.aid?.variant, r.aid?.kind, r.variant, r.kind])
                    .filter((k) => typeof k === "string" && k.length < 20),
                ),
              ],
            }
          : undefined,
        interrupted: board.unfinished,
        // A lesson is waiting for this side question to be answered.
        volta: !!way.next(),
        porVir: upcomingNotes(stop, id),
        trecho: way.next() ? (board.passage?.join(" ") || board.step?.speech || "").slice(-500) : undefined,
        currentSpeech: spoken.slice(-240),
        visible: board.rows
          .map((r, i) => [i + 1, r.kind, r.ink.slice(0, 110), r.tarefa?.id ?? null, r.tarefa?.parte ?? ""])
          .slice(-16),
        aside: board.aside.map((r) => r.ink.slice(0, 40)),
        versions: board.versions.map((v) => v.rows[0]?.ink.slice(0, 60)),
        incomplete: !!board.pending.length,
        // The steps of a request that needs more than one lesson.
        path: board.path || undefined,
        // What was being prepared when the learner spoke again.
        aguardando: expecting || undefined,
        // Asked again after part of the lesson was heard: nothing to open. What
        // was said goes too, because a rule may have been told and not written.
        begun: begun || cut || undefined,
        ditas: begun || cut ? board.rows.filter((r) => (r.tarefa?.id ?? null) === (board.tarefa?.id ?? null)).slice(-6).map((r) => String(r.speech || "").slice(0, 220)) : undefined,
      });
      // "Pode continuar" after the last note asks for more, but not for what.
      // Say it, or the planner has to guess and the reviewer refuses the guess.
      const asked =
        (resumeRequest(simple) || (cut && assent(simple))) && board.progress?.goal && board.step && !resume && !(upcoming(board.path) && (board.step.close || !board.step.pause))
          ? (begun || cut || (board.step.pause && !board.step.close)
              ? "Continue exatamente de onde a explicação parou, sem repetir o que já está no quadro. O pedido é: "
              : "Continue esta aula com um caso novo, um pouco diferente do que já está no quadro, resolvido passo a passo. O assunto é: ") +
            board.progress.goal
          : q;
      const local =
        // A long request is about more than the solid it mentions.
        options.adaptive && !resume && !options.hasMaterials?.() && tokens(q).length <= 12
          ? constructionPreview(q, board) || sketch(q, board)
          : null;
      if (local) {
        draft = { mode: "more", row: { ...local.rows[0], turn: session + id } };
        showDraft();
      }
      const localRow = local && draft?.row;
      let plan = resume
        ? { mode: "resume", rows: [] }
        : validate(
            await request(asked.slice(-1200), context, cancel.signal, (preview) => {
              if (
                id !== epoch ||
                !preview ||
                !["new", "more", "aside"].includes(preview.mode)
              )
                return;
              const row = validate({
                mode: preview.mode,
                rows: [preview.row],
              }).rows[0];
              if (row.kind === "drawing") {
                if (row.patch) return;
                row.frame = compileFrame(row.actions);
                const early = row.actions.some(
                  (a) => a.op === "motion" && a.shape !== "param",
                );
                row.motion = {
                  count: early ? row.actions.length : 0,
                  playing: early,
                  done: false,
                };
              } else if (
                !["text", "math", "flow", "mind"].includes(row.kind) &&
                !(
                  preview.orientation &&
                  ["geometry", "solid", "graph"].includes(row.kind)
                )
              )
                return;
              if (preview.orientation && local) return;
              if (board.rows.slice(-6).some((r) => key(r) === key(row))) return;
              draft = {
                mode: options.scroll ? "more" : preview.mode,
                row: { ...row, turn: session + id },
                orientation: !!preview.orientation,
              };
              showDraft();
            }),
          );
      if (id !== epoch) {
        // Archive an already explained figure. Only the next answer can accept it.
        if (
          priorTask?.id === id &&
          plan.singleStep &&
          ["new", "more"].includes(plan.mode)
        ) {
          const row = plan.rows[0];
          if (
            row &&
            !row.media &&
            [
              "flow",
              "mind",
              "geometry",
              "graph",
              "solid",
              "vector",
              "bars",
              "line",
              "timeline",
              "table",
            ].includes(row.kind)
          ) {
            const said = new Set(tokens(priorTask.spoken));
            const matches = new Set(
              tokens([row.ink, ...row.labels].join(" ")).filter(
                (w) => w.length > 2 && said.has(w),
              ),
            );
            if (matches.size >= 2)
              priorTask.row = { ...row, turn: session + id };
          }
        }
        return;
      }
      if (plan.follow) {
        remember(board, q);
        if (plan.say) board.history.push(plan.say);
        board.lead = plan.lead || "";
        return await carryOn(stop, id);
      }
      if (plan.retry || plan.fallback) {
        if (!plan.tentou && again(q, "unavailable")) return;
        if ((repeated || plan.tentou) && plan.retry)
          // In the middle of a lesson, going on helps more than asking the
          // learner to choose where a failed explanation should begin.
          plan.say = way.next()
            ? "Essa parte eu ainda não consegui explicar de um jeito seguro. Vamos seguir, que o próximo passo ajuda a enxergar, e depois a gente volta nela."
            : begun
            ? partial
            : "Tentei duas vezes e não consegui confirmar essa explicação. Por qual parte você quer que eu comece?";
      }
      if (plan.voiceSteps) {
        if (
          !Array.isArray(plan.voiceSteps) ||
          plan.voiceSteps.length >= maxNotes ||
          plan.sequence
        )
          throw Error("plan");
        for (const part of [plan, ...plan.voiceSteps]) {
          validate(part);
          if (
            part.mode !== "talk" ||
            part.task !== "oral" ||
            part.rows.length ||
            !part.singleStep ||
            !part.noBoard ||
            !part.say
          )
            throw Error("plan");
        }
      }
      if (plan.sequence) {
        if (
          !Array.isArray(plan.sequence) ||
          plan.sequence.length >= maxLesson ||
          !plan.block ||
          plan.rows.length !== 1 ||
          plan.check
        )
          throw Error("plan");
        const keys = new Set([key(plan.rows[0])]);
        for (const [index, part] of plan.sequence.entries()) {
          validate(part);
          if (
            part.mode !== "more" ||
            part.block !== plan.block ||
            !part.singleStep ||
            part.rows.length !== 1 ||
            keys.has(key(part.rows[0])) ||
            (part.check && index < plan.sequence.length - 1)
          )
            throw Error("plan");
          keys.add(key(part.rows[0]));
        }
      }
      if (priorTask) {
        const { row, controller } = priorTask;
        priorTask = null;
        controller.abort();
        if (
          row &&
          !plan.fallback &&
          !plan.noBoard &&
          plan.mode === "talk" &&
          !["control", "start"].includes(plan.stage) &&
          !q.includes("?") &&
          tokens(q).length <= 5 &&
          !sameElement(row, ofTask(board, board.rows.at(-1)))
        ) {
          save(board);
          board.rows.push(row);
          options.onArchive?.();
        }
      }
      if (
        local &&
        plan.mode === "talk" &&
        !plan.fallback &&
        !plan.say &&
        !plan.noBoard
      ) {
        plan = validate(local);
      }
      if (
        plan.mode === "talk" &&
        plan.rows.length === 0 &&
        plan.say &&
        board.rows.length &&
        !plan.noBoard
      ) {
        activeRow =
          board.rows[plan.target > 0 ? plan.target - 1 : board.rows.length - 1];
      }
      // Only another lesson gives up the way back: a new subject, or a longer
      // explanation that the learner asked for in place of this one.
      const longer = !!(plan.block || plan.sequence || plan.nextStep || plan.tail || plan.voiceSteps);
      const another =
        !plan.control &&
        !plan.side &&
        plan.task !== "difficulty" &&
        !["aside", "resume"].includes(plan.mode) &&
        (plan.stage === "start"
          ? plan.mode !== "talk" || longer
          : ["advance", "guide"].includes(plan.stage) && longer && !answered);
      if (another) {
        way.clear(plan.nextStep?.feed);
        board.over = board.cut = false;
      }
      onSide = !!way.next();
      board.unfinished = null;
      question = "";
      remember(board, q);
      if (
        back &&
        checkpoint?.completed &&
        !repeat &&
        (!plan.rows[0] ||
          board.rows.some(
            (r) => r.turn === checkpoint.id && key(r) === key(plan.rows[0]),
          )) &&
        tokens(plan.rows[0]?.speech || plan.say || "").join(" ") ===
          tokens(checkpoint.speech).join(" ")
      ) {
        board.paused = false;
        phase(board, "listening");
        discardDraft();
        update("Esse trecho já foi explicado. Não recebi uma nova etapa.");
        options.onPlan?.("talk");
        options.onQuiet?.({ fallback: true, reason: "unchanged" });
        return;
      }
      if (plan.singleStep)
        plan.rows = plan.rows.map((r) => ({ ...r, turn: session + id }));
      if (
        plan.noBoard &&
        plan.control &&
        plan.say &&
        draft &&
        (draft.orientation || draft.row === localRow) &&
        !sameElement(draft.row, ofTask(board, board.rows.at(-1)))
      ) {
        // Only the local figure or a safe extraction of the question.
        save(board);
        board.rows.push(draft.row);
      }
      if (
        draft &&
        (splitSteps(plan.rows)[0]?.ink !== draft.row.ink ||
          (!options.scroll && draft.mode !== plan.mode))
      )
        discardDraft();
      // Compare committed objects, never the presence of a preview or the last visible figure.
      const before = board.rows.filter((r) => ofTask(board, r)).slice(-6);
      // The first line may already be on the board. The lesson goes on from the
      // next one: what is written is not a reason to throw the rest away.
      while (
        plan.requiresChange &&
        plan.sequence?.length &&
        plan.rows[0] &&
        before.some((r) => key(r) === key(plan.rows[0]))
      ) {
        const [following, ...rest] = plan.sequence;
        plan = { ...following, sequence: rest };
        discardDraft();
        draft = null;
        if (plan.rows?.[0] && !plan.rows[0].turn) plan.rows = plan.rows.map((r) => ({ ...r, turn: session + id }));
      }
      const planned = plan.rows[0] && splitSteps(plan.rows)[0];
      if (
        plan.requiresChange &&
        (!planned ||
          !["new", "more", "aside"].includes(plan.mode) ||
          before.some((r) => key(r) === key(planned)))
      ) {
        discardDraft();
        board.paused = false;
        phase(board, "listening");
        record(board, plan, q, false, false);
        options.onPlan?.("talk");
        options.onResult?.("unchanged");
        update(
          "A lousa não recebeu a nova etapa. Mantive a explicação anterior.",
        );
        options.onQuiet?.({ fallback: true, reason: "unchanged" });
        return;
      }
      read(plan);
      options.onPlan?.(plan.mode);
      const changed = !!(
        activeRow &&
        board.rows.includes(activeRow) &&
        !before.includes(activeRow) &&
        !before.some((r) => key(r) === key(activeRow))
      );
      if (plan.requiresChange && !changed) {
        phase(board, "listening");
        record(board, plan, q, false, false);
        options.onResult?.("unchanged");
        options.onQuiet?.({ fallback: true, reason: "unchanged" });
        return;
      }
      if (plan.mode === "pause") {
        // The learner asked for a moment. The question is still open.
        if (replying && replying === board.step) replying.owed = true;
        phase(board, "paused");
        board.paused = true;
        options.onPause?.();
        update();
        return;
      }
      if (board.phase === "planning" && !plan.singleStep && !plan.say)
        phase(board, "listening");
      if (
        options.adaptive &&
        !plan.singleStep &&
        !plan.say &&
        ["point", "zoom", "erase", "back"].includes(plan.mode)
      ) {
        const possible =
          plan.target === 0 ||
          plan.mode === "back" ||
          plan.mode === "erase" ||
          !!activeRow;
        plan.say = possible
          ? {
              point: "Vamos olhar essa parte.",
              zoom:
                plan.target === 0
                  ? "De volta ao tamanho normal."
                  : "Vamos ver de perto.",
              erase: "Pronto.",
              back: "Vamos retomar daqui.",
            }[plan.mode]
          : "Qual parte você quer rever?";
        plan.control = true;
      }
      if (plan.singleStep || plan.say)
        await present(plan, id, cancel.signal, q, changed);
      else if (plan.mode === "talk") options.onQuiet?.(plan);
    } catch (e) {
      if (id !== epoch) return;
      // Refusals such as an expired session or a limit do not improve by
      // repeating. A lost or invalid answer can.
      if (question && !(e.status < 500) && again(q, "api")) return;
      if (question) remember(board, q);
      question = "";
      discardDraft();
      board.paused = false;
      phase(board, "listening");
      options.onFailure?.(e);
      update(
        e.status === 429
          ? e.code === "plan_limit" || e.code === "attempt_limit"
            ? "A sessão chegou ao limite de pedidos. Religue o professor para continuar a aula."
            : "Muitos pedidos no momento. Aguarde antes de tentar novamente."
          : e.status === 403
            ? "Sessão do quadro expirada. Ligue novamente para continuar."
            : e.status === 413
              ? "As imagens desta consulta são grandes demais. Selecione uma página."
              : "A atualização falhou. O conteúdo anterior foi mantido.",
      );
    }
  }
  function schedule(delay) {
    clearTimeout(timer);
    timer = setTimeout(finish, delay);
  }
  // A short statement may introduce the actual question. When the recognizer
  // streams word-sized fragments, give the learner a sentence boundary before
  // charging for a plan, even if Live immediately delegates the opening.
  function leadIn() {
    if (!options.coordinated || fragments.length < 2 || /[?!]/.test(question))
      return false;
    const terms = tokens(question);
    const command = terms.join(" ");
    if (pauseRequest(command) || resumeRequest(command) || assent(command))
      return false;
    // In streamed ASR, whitespace can precede punctuation sent *with* the
    // next word. Delay only this ambiguous first boundary, never a complete
    // question or the closing clause of a multi-sentence request.
    return /\.$/.test(question.trim())
      ? terms.length <= 7
      : !question.includes(".") && /\s$/.test(question);
  }
  let delegatedAt = -Infinity;
  function signalTurn() {
    if (!timer || !question.trim()) return;
    delegatedAt = clock();
    schedule(
      leadIn()
        ? timing.fragmented
        : fragments.length > 1 && !/[.?!]$/.test(question.trim())
          ? timing.delegate
          : timing.complete,
    );
  }
  let held = null;
  function input(e) {
    // Touched, not spoken. It replaces what was being said or prepared, and
    // does not join it.
    if (e.tela) {
      if (seen.has(e.event_id)) return false;
      seen.add(e.event_id);
      held = null;
      clearTimeout(timer);
      priorTask?.controller.abort();
      priorTask = null;
      suspend();
      rememberTeacher();
      freeze();
      repeated = begun = false;
      awaited = "";
      delegatedAt = -Infinity;
      replying = null;
      if (board.step) board.step.owed = false;
      beforeInput = "listening";
      nextAt = played = 0;
      heard = false;
      spoken = "";
      outputStart = Infinity;
      cutoff = Math.max(e.end_ms, latest);
      lastInput = e.end_ms;
      lastFragment = clock();
      fragments = [{ start: e.start_ms, end: e.end_ms, delta: e.delta }];
      question = e.delta;
      phase(board, "listening");
      schedule(timing.complete);
      update();
      return true;
    }
    if (!e.delta || seen.has(e.event_id)) return false;
    if (e.event_id) seen.add(e.event_id);
    if (seen.size > 1800) seen.delete(seen.values().next().value);
    if (e.type === "session.input_transcript.delta" && options.coordinated) {
      // The learner is waiting for a lesson that is being prepared. "Oi?" and
      // "pode continuar" do not take its place, and are not another request.
      const at = clock(),
        words = tokens(e.delta).join(" ");
      if (held && at - held.at > 1700) held = null;
      const preparing = question && !timer && board.phase === "planning" && cancel && !cancel.signal.aborted;
      if (preparing && at - lastFragment > timing.fragmented && (held || words)) {
        const text = [held?.text, words].filter(Boolean).join(" ");
        if (!pauseRequest(words) && patience(text)) {
          held = { at, text, delta: (held?.delta || "") + e.delta, start: held?.start ?? e.start_ms };
          if (words) options.onPatience?.();
          return false;
        }
      }
      // It was the beginning of something else after all.
      // Once the lesson is here, what was said while waiting has its answer.
      if (held && words && (!preparing || pauseRequest(words))) held = null;
      if (held && words) {
        e = { ...e, delta: held.delta + (/^\s/.test(e.delta) || /\s$/.test(held.delta) ? "" : " ") + e.delta, start_ms: held.start ?? e.start_ms };
        held = null;
      }
    }
    const end = e.end_ms ?? 0,
      start = e.start_ms ?? end;
    if (e.type === "session.input_transcript.delta") {
      const now = clock();
      if (!tokens(e.delta).length) {
        if (question && fragments.length) {
          fragments.at(-1).delta += e.delta;
          question = (question + e.delta).slice(-1200);
          if (
            timer &&
            options.coordinated &&
            fragments.length > 1 &&
            (/[.!?]/.test(e.delta) || (!e.delta.trim() && leadIn()))
          ) {
            lastFragment = now;
            lastInput = Math.max(end, lastInput);
            schedule(
              now - delegatedAt < timing.delegate && !leadIn()
                ? timing.complete
                : timing.fragmented,
            );
          }
        }
        return false;
      }
      let word = tokens(e.delta).join(" ");
      if (!question && restOfWord(e.delta, word)) {
        const said = consumed.said + e.delta,
          whole = tokens(said).join(" ");
        if (assent(whole) || resumeRequest(whole)) {
          consumed = { ...consumed, said, at: now };
          // The lesson is already going on: nothing more to do. If the first half
          // stopped it, the whole word is what counts.
          if (["presenting", "delivered", "speaking"].includes(board.phase)) {
            lastInput = Math.max(end, lastInput);
            return false;
          }
          e = { ...e, delta: " " + said };
          word = whole;
        }
      }
      if (!question && taken) {
        if (!pauseRequest(word) && completes(word, e.delta)) {
          taken.tail = (taken.tail || "") + e.delta;
          taken.start ??= start;
          lastInput = Math.max(end, lastInput);
          return false;
        }
        fragments = [];
        if (taken.tail) e = { ...e, delta: taken.tail + e.delta, start_ms: taken.start };
        taken = null;
      }
      const adjoining =
        !!question &&
        !!timer &&
        now - lastFragment < timing.trailing &&
        start <= lastInput + 450;
      // A word inside the pending sentence is not a playback command.
      const stop = !adjoining && pauseRequest(word);
      // A backchannel while audio is playing is not a new student request.
      // If more speech follows, the next non-assent fragment interrupts.
      if (
        !question &&
        (options.speaking?.() ||
          ["presenting", "delivered", "speaking"].includes(board.phase)) &&
        (!board.step?.check || !!board.step.pause) &&
        !asked() &&
        assent(word)
      ) {
        options.onAssent?.();
        return false;
      }
      const late =
        options.adaptive &&
        fragments.length &&
        board.phase !== "paused" &&
        now - lastFragment < timing.trailing &&
        start < outputStart &&
        start <= lastInput + 120 &&
        end <= lastInput + 340;
      // The first few tokens of a reply can coincide with the end of recognition.
      const continuing =
        question &&
        now - lastFragment <
          (options.coordinated && !spoken.trim() ? 2450 : 1450) &&
        end >= speechBoundary &&
        (!spoken.trim() ||
          (options.coordinated &&
            timer &&
            fragments.length > 1 &&
            !spoken.includes("?") &&
            now - lastFragment < timing.fragmented) ||
          (!spoken.includes("?") &&
            tokens(spoken).length <= 2 &&
            now - lastFragment < 840));
      // Punctuation attached to the next delta still belongs to the
      // unfinished question, even if a short Live opening has already begun.
      // A real interruption or a response to a teacher question wins.
      // A sentence boundary is not a turn boundary. While the first
      // multi-fragment request is still being planned, join the start
      // of a second clause. A completed new question remains separate.
      const trailingBoundary =
        fragments.length > 1 &&
        word.split(" ").length <= 2 &&
        !/[.?!]/.test(e.delta) &&
        !assent(word) &&
        now - lastFragment < 2450;
      const continuedClause =
        options.coordinated &&
        !!question &&
        (timer || board.phase === "planning") &&
        now - lastFragment < timing.fragmentWindow &&
        start >= lastInput - 200 &&
        (/^\s*[.?!,:;]/.test(e.delta) || trailingBoundary) &&
        (trailingBoundary || !/[.!?]$/.test(question.trim())) &&
        !spoken.includes("?") &&
        !resumeRequest(word) &&
        !pauseRequest(word);
      const same =
        options.adaptive &&
        fragments.length &&
        !stop &&
        (continuedClause ||
          (options.coordinated &&
            question &&
            board.phase === "planning" &&
            now - lastFragment < timing.fragmentWindow &&
            end >= speechBoundary &&
            !/[.!?]$/.test(question.trim()) &&
            !stop &&
            !resumeRequest(word) &&
            (!spoken.trim() ||
              (!spoken.includes("?") &&
                now - lastFragment < 850 &&
                word.split(" ").length <= 2) ||
              /^(?:mais|e|ou|com|menos|vezes|sobre|por|da|do|de|a|o|em|para|que)\b/.test(
                word,
              ))) ||
          continuing ||
          (timer && late) ||
          (late && end < outputStart + 120));
      if (!same) {
        if (end < lastInput || end < cutoff - 350) return false;
        if (
          stop &&
          options.studying?.() &&
          question &&
          !/^(?:cale|cancele)$/.test(tokens(e.delta).join(" "))
        )
          pausedStudy = question;
        else if (
          !stop &&
          !/^(?:pode|continue|continuar|continua|retome|prossiga|volte|pronto|ok|ta|certo|beleza|vai|vamos|segue)\b/.test(
            tokens(e.delta).join(" "),
          )
        )
          pausedStudy = "";
        priorTask?.controller.abort();
        priorTask = null;
        if (question && !timer) {
          board.unfinished = question.slice(-180);
          if (
            !stop &&
            !options.studying?.() &&
            cancel &&
            heard &&
            /\?\s*$/.test(spoken) &&
            tokens(e.delta).length <= 5
          ) {
            const controller = cancel;
            priorTask = { id: epoch, controller, spoken };
            cancel = null;
            setTimeout(() => controller.abort(), 1350);
          }
        }
        repeated = begun = false;
        awaited = question && !timer ? question : "";
        delegatedAt = -Infinity;
        // The question was heard, even if the passage before it was reworded.
        // Taking back an answer that is still being read reopens it.
        if (
          asked() ||
          (replying && replying === board.step && board.phase === "planning")
        )
          board.step.owed = true;
        beforeInput = board.step?.owed ? "waiting" : board.phase;
        suspend();
        rememberTeacher();
        speechBoundary = lastInput;
        freeze();
        nextAt = 0;
        played = 0;
        heard = false;
        spoken = "";
        outputStart = Infinity;
        cutoff = Math.max(end, latest);
        fragments = [];
        phase(board, "listening");
      } else if (!timer) {
        // An append that overlaps an already delivered turn must never create a second lesson.
        if (!question) return false;
        repeated = false;
        epoch++;
        cancel?.abort();
        discardDraft();
        board.paused = true;
      }
      lastInput = Math.max(lastInput, end);
      lastFragment = now;
      fragments.push({ start, end, delta: e.delta });
      fragments.sort((a, b) => a.start - b.start || a.end - b.end);
      if (fragments.length > 180) fragments.shift();
      question = fragments
        .map((f) => f.delta)
        .join("")
        .replace(/\s+([?.!,;:])/g, "$1")
        .slice(-1200);
      schedule(
        stop
          ? timing.stop
          : !options.adaptive
            ? 740
            : options.coordinated && end - start <= 500 && fragments.length >= 2
              ? timing.fragmented
              : spoken && late
                ? 185
                : timing.input,
      );
      update();
      return !same;
    }
    if (
      e.type === "session.output_transcript.delta" &&
      end >= latest &&
      (start >= cutoff ||
        (options.adaptive && end >= cutoff && start >= cutoff - 350))
    ) {
      latest = end;
      outputStart = Math.min(start, outputStart);
      options.onSpeech?.(e.delta);
      if (
        options.adaptive &&
        question.trim() &&
        timer &&
        !spoken.trim() &&
        e.delta.trim() &&
        (!options.coordinated || tokens(question).length >= 3)
      ) {
        // A short opening is not proof that the learner finished speaking.
        // Never accelerate a fragment lacking sentence-final punctuation.
        if (!leadIn() && /[.!?]$/.test(question.trim())) schedule(135);
      }
      spoken = (spoken + e.delta).slice(-2600);
      transcript = (transcript + e.delta).slice(-2600);
    }
    return false;
  }
  function play() {
    heard = true;
    showDraft();
    renderNext();
    follow();
  }
  function expire() {
    if (board.phase !== "planning") return;
    const q = question;
    freeze();
    if (again(q, "timeout")) return;
    remember(board, q);
    question = "";
    board.paused = false;
    phase(board, "listening");
    update("Não consegui conferir a explicação a tempo. Mantive a lousa.");
    options.onQuiet?.({ fallback: true, reason: "timeout" });
  }
  // Another question: what was being taught stays on the board, with its own
  // name. Its goal, its pending question and its way back do not come along.
  function turnTo(task) {
    for (const r of board.rows) if (r.tarefa === undefined) r.tarefa = board.tarefa || null;
    const from = board.tarefa?.id ?? null,
      to = task?.id ?? null;
    if (from !== to) {
      // Each question keeps where it was, for when the learner comes back.
      const kept = (board.porQuestao ??= {});
      if (from) kept[from] = board.progress;
      board.historyStart = board.history.length;
      way.clear();
      replying = null;
      answered = onSide = false;
      board.step = null;
      board.progress = to ? kept[to] : undefined;
      board.path = null;
      board.passage = null;
      board.unfinished = "";
      board.teacher = "";
      board.over = false;
    }
    board.tarefa = task
      ? { id: task.id, numero: task.numero, rotulo: task.rotulo, foto: task.foto, pagina: task.pagina, index: task.index, parte: task.parte }
      : null;
  }
  return { input, play, close, follow, signalTurn, expire, changeMaterial, turnTo, told };
}
