import { maxLesson, validate } from "./teacher.js";
import { key } from "./progress.js";

// The producer may outrun (or lag behind) speech. Only the director can
// advance this cursor, after hearing the current step. A cursor is reusable
// on explicit resume, but never comes from JSON or the model.
export class StepCursor {
  constructor(feed, at) {
    this.feed = feed;
    this.at = at;
  }
  async next() {
    const part = await this.feed.slot(this.at).promise;
    return (
      part && { ...part, nextStep: new StepCursor(this.feed, this.at + 1) }
    );
  }
}
export function stepFeed(cancel) {
  const slots = new Map(),
    keys = new Set();
  // What is already known of the lesson, in order. The slots are promises.
  const parts = [];
  let count = 0,
    closed = false,
    // The question or invitation of the end, and if the lesson got to it.
    ending = null,
    complete = false;
  const fill = (part) => {
    parts[count] = part;
    slot(count++).resolve(part);
  };
  function slot(i) {
    if (!slots.has(i)) slots.set(i, Promise.withResolvers());
    return slots.get(i);
  }
  function checked(step, early, seen) {
    const p = validate(structuredClone(step));
    if (
      !p.singleStep ||
      p.mode !== "more" ||
      p.rows.length !== 1 ||
      p.sequence ||
      p.tail ||
      p.nextStep ||
      !p.block ||
      p.control ||
      (early && (p.check || p.evidence !== "revisao" || p.rows[0].patch))
    )
      throw Error("step");
    const id = key(p.rows[0]);
    if (seen.has(id)) throw Error("unchanged");
    seen.add(id);
    return p;
  }
  const api = {
    slot,
    known: (at) => parts.slice(at).filter(Boolean),
    // The same, for a board that is put away.
    left: (at) => ({ notes: [...parts.slice(at).filter(Boolean), ...(ending && at <= ending.at ? [ending.part] : [])], whole: complete }),
    abandon() {
      if (closed) return;
      closed = true;
      slot(count).resolve(null);
      cancel?.();
    },
    get started() {
      return count > 0;
    },
    accept({ index, head }) {
      if (closed || index !== count || index >= maxLesson) throw Error("step");
      const part = checked(head, true, keys);
      fill(part);
      if (index === 0)
        return { ...structuredClone(part), nextStep: new StepCursor(api, 1) };
    },
    finish(plan) {
      if (closed || count === 0) return;
      try {
        const meta = plan?.continuation;
        if (
          !meta ||
          meta.released !== count ||
          !Number.isInteger(meta.start) ||
          meta.start < 0 ||
          meta.start > count
        )
          throw Error("step");
        const { sequence: all = [] } = plan;
        // The answer to a doubt may end up being the one line that was already
        // said. That was taken for a broken lesson, and all of it was asked for
        // again. What its last line still has to ask is asked.
        const end = plan.fecho || (!plan.control && plan.rows?.length > 0 && Array.isArray(all) && meta.start === count && meta.start === all.length + 1 && [plan, ...all].at(-1));
        if (end) {
          // All the notes were already sent. Only the question, or the
          // invitation, is missing.
          const { check = "", expected, pause, close, path } = end;
          ending = { at: count, part: { ...validate({ mode: "talk", rows: [], check, say: "" }), noBoard: true, singleStep: true, stage: "guide", task: "lesson", ...(expected ? { expected } : {}), ...(pause ? { pause, close } : {}), ...(path !== undefined ? { path } : {}) } };
          // Nothing to ask, and nothing left to say.
          if (check || pause || plan.fecho) slot(count++).resolve(ending.part);
          else ending = null;
          complete = true;
        } else if (plan.mode === "talk" && plan.noBoard && plan.control && plan.say) {
          const { say } = validate(plan);
          slot(count++).resolve({
            mode: "talk",
            rows: [],
            control: true,
            noBoard: true,
            singleStep: true,
            say,
            ...(plan.retry ? { retry: true } : {}),
          });
        } else {
          const { sequence = [], continuation, ...first } = plan;
          if (
            !Array.isArray(sequence) ||
            sequence.length >= maxLesson ||
            meta.start > sequence.length
          )
            throw Error("step");
          // A line that is already on the board is not a reason to lose the rest
          // of the lesson. It is left out, and what was asked after it is asked
          // after the one before.
          const had = new Set(keys),
            remaining = [];
          let asks = null;
          for (const part of [first, ...sequence].slice(meta.start)) {
            const id = part?.rows?.length === 1 && part.rows[0]?.ink ? key(part.rows[0]) : "";
            if (!id || !had.has(id)) {
              if (id) had.add(id);
              remaining.push(part);
            } else if (part.check || part.close) asks = part;
            else if (part.pause && remaining.length && !remaining.at(-1).pause) {
              const { pause, guess, near } = part;
              remaining.push({ ...remaining.pop(), pause, ...(guess ? { guess, near } : {}) });
            }
          }
          const seen = new Set(keys);
          const verified = remaining.map((part, i) => {
            if (
              (part.check && i < remaining.length - 1) ||
              part.block !== first.block
            )
              throw Error("step");
            return checked(part, false, seen);
          });
          for (const part of verified) fill(part);
          if (asks) {
            const { check = "", expected, pause, close } = asks;
            ending = { at: count, part: { ...validate({ mode: "talk", rows: [], check, say: "" }), noBoard: true, singleStep: true, stage: "guide", task: "lesson", ...(expected ? { expected } : {}), ...(pause ? { pause, close } : {}) } };
            slot(count++).resolve(ending.part);
          }
          complete = true;
        }
        closed = true;
        slot(count).resolve(null);
      } catch (e) {
        api.fail();
        throw e;
      }
    },
    fail() {
      if (closed) return;
      closed = true;
      // Never drop a previously confirmed note because a later packet broke.
      slot(count++).resolve({
        mode: "talk",
        rows: [],
        control: true,
        noBoard: true,
        singleStep: true,
        retry: true,
        say: "Não terminei de preparar essa parte a tempo. O que já está no quadro continua valendo.",
      });
      slot(count).resolve(null);
    },
  };
  return api;
}
