// The way back to a lesson. When a learner asks something in the middle, the
// note where the lesson stopped waits here, the most recent on top. A question
// inside a question is finished first, then the one before it, then the
// lesson. One owner of this, so that no turn can lose the way by itself.
import { StepCursor } from "./step-feed.js";

export function trail(board) {
  // What still follows each note. Kept with the page, not with a connection.
  const rests = (board.continuations ??= new WeakMap());
  const stack = (board.trail ??= []);
  const has = (step) => !!step && rests.has(step);
  const drop = (step) => {
    const i = stack.indexOf(step);
    if (i >= 0) stack.splice(i, 1);
  };
  return {
    has,
    keep: (step, rest) => rests.set(step, rest),
    // This note was said and what follows it is about to be shown.
    spend(step) {
      drop(step);
      return rests.delete(step);
    },
    leave(step) {
      if (!step) return;
      drop(step);
      stack.push(step);
      if (stack.length > 8) stack.shift();
    },
    // The notes after this one that are already written, whoever holds them.
    ahead(step) {
      const rest = step && rests.get(step);
      return rest instanceof StepCursor ? rest.feed.known(rest.at) : Array.isArray(rest) ? rest : [];
    },
    // What a board that is put away takes along: the notes still to be said, and
    // whether they go to the end of the lesson.
    left(step) {
      const rest = step && rests.get(step);
      if (rest instanceof StepCursor) return rest.feed.left(rest.at);
      return { notes: Array.isArray(rest) ? rest : [], whole: !(rest instanceof Promise) };
    },
    top: () => stack.at(-1),
    // The note to go back to by itself: something of it is still to be said.
    next: () => stack.findLast(has),
    // The lesson itself, under any doubt that is still open.
    lesson: () => stack.findLast((s) => has(s) && !s.detour),
    // For "continue": also a note that was cut before its end.
    open: () => stack.findLast((s) => has(s) || !s.completed),
    // Take a note to go on from it. What came after it on the way is over.
    take(step) {
      const i = stack.indexOf(step);
      if (i >= 0) stack.splice(i);
      const rest = rests.get(step);
      rests.delete(step);
      return !rest
        ? {}
        : rest instanceof StepCursor
          ? { nextStep: rest }
          : rest instanceof Promise
            ? { tail: rest }
            : { sequence: rest };
    },
    // Another lesson begins. The old ones will not be asked for any more.
    clear(feed) {
      for (const step of stack) {
        const rest = rests.get(step);
        if (rest instanceof StepCursor && rest.feed !== feed) rest.feed.abandon();
        rests.delete(step);
      }
      stack.length = 0;
    },
  };
}
