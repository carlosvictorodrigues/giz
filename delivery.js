import { syncMotion } from "./drawing.js";
import { normalize } from "./attention.js";
import { phase, timing } from "./turn-state.js";

import { numeral } from "./claims.js";
// The board often uses digits while Live spells out numbers. Keep the
// conjunction "e" distinct from the verb "é" until grouping is complete.
const raisedDigits = "⁰¹²³⁴⁵⁶⁷⁸⁹";
function words(value) {
  const parts =
    String(value || "")
      .toLowerCase()
      // 10²³ is said "dez elevado a vinte e três", and 6,02 "vírgula zero dois".
      .replace(/⁻?[⁰¹²³⁴⁵⁶⁷⁸⁹]+/g, (run) => {
        const n = [...run].map((c) => raisedDigits.indexOf(c));
        const power = n.filter((d) => d >= 0).join("");
        return run[0] === "⁻"
          ? " elevado a menos " + power
          : power === "2"
            ? " ao quadrado"
            : power === "3"
              ? " ao cubo"
              : " elevado a " + power;
      })
      .replace(/\bpor cento\b/g, "%")
      // R$ 1.040,40 is said "mil e quarenta reais e quarenta centavos".
      .replace(/r\\?\$\s*(\d[\d.]*)(?:,(\d{2})(?!\d))?/g, (_, whole, cents) =>
        whole + " reais" + (Number(cents) ? " e " + Number(cents) + " centavos" : ""),
      )
      .replace(/(\d),0+(?!\d)/g, "$1")
      .replace(/(\d),(0+)(?=\d)/g, (_, d, zeros) => d + " , " + "0 ".repeat(zeros.length))
      .replace(/(\d)\.(?=\d{3}\b)/g, "$1")
      .replace(/<\/?say>/g, " ")
      .replace(/[×⋅]/g, " vezes ")
      .replace(/÷/g, " dividido por ")
      .match(/\p{L}+|\d+|[^\s]/gu) || [];
  const out = [];
  for (let i = 0; i < parts.length; i++) {
    const number = numeral(parts, i);
    out.push(number ? String(number.value) : parts[i]);
    if (number) i = number.end - 1;
  }
  return normalize(out.join(" ")).split(/\s+/).filter(Boolean);
}
const topics = (terms) =>
  new Set(
    terms
      .filter((w) => w.length >= 4 || /\d/.test(w))
      .map((w) => w.slice(0, 5)),
  );
function fulfilled(step, text) {
  const said = words(text);
  if (!said.length) return false;
  if (
    !step?.speech ||
    step.control ||
    ["control", "casual"].includes(step.task)
  )
    return true;
  const want = words(step.speech);
  if ((" " + said.join(" ") + " ").includes(" " + want.join(" ") + " "))
    return true;
  if (said.length < Math.ceil(want.length * 0.52)) return false;
  // A matching prefix is still unfinished. One missing number can be the result.
  // The voice may have put a word of its own before it, like "ótimo".
  for (let from = 0; from <= 8 && said.length - from >= (from ? 3 : 1); from++)
    if (said.length - from < want.length && said.slice(from).every((w, i) => w === want[i]))
      return false;
  const digits = (values) => values.filter((w) => /^\d+$/.test(w));
  const plannedNumbers = digits(want),
    spokenNumbers = digits(said);
  // "Um/uma" can be an article. All other requested values, including a
  // stated result of one, must survive a paraphrase.
  // "30 e 6" and "trinta e seis" sound the same, so the voice may be written
  // down as 36. Only for a round number, the word "e" and a smaller one.
  const merged = new Set();
  for (let i = 0; i + 2 < want.length; i++) {
    const [a, and, b] = [want[i], want[i + 1], want[i + 2]];
    if (and !== "e" || !/^[1-9]\d*$/.test(a) || !/^[1-9]\d*$/.test(b)) continue;
    if (+a % 10 ** b.length === 0 && spokenNumbers.includes(String(+a + +b)))
      merged.add(a).add(b);
  }
  if (
    plannedNumbers.some(
      (n) =>
        (n !== "1" || want.at(-1) === "1" || /\b1\b/.test(step.speech)) &&
        !spokenNumbers.includes(n) &&
        !merged.has(n),
    )
  )
    return false;
  const expected = topics(want),
    actual = topics(said);
  const hits = [...actual].filter((w) => expected.has(w));
  if (!expected.size) return said.some((w) => want.includes(w));
  return hits.length >= Math.max(1, Math.ceil(expected.size * 0.33));
}
// "Voltando para a aula." and "isso mesmo!" come before the line and are not of
// it. Counted as said, they made half a line look whole.
function withoutLead(text, lead) {
  const said = words(text),
    first = words(lead || "");
  if (!first.length) return text;
  for (let i = 0; i < Math.min(said.length, 8); i++)
    if (first.every((w, k) => i + k >= said.length || said[i + k] === w))
      return (i + first.length <= said.length ? said.slice(i + first.length) : said.slice(0, i)).join(" ");
  return text;
}
// A transcript may cross the only recovery attempt. Only join an exact
// prefix to its exact remaining suffix, never two weak paraphrase matches.
function continuedNarration(item) {
  if (!item.prefix || !item.step?.speech || !item.text.trim()) return false;
  const planned = item.planned;
  const spoken = words(item.text);
  const rest = planned.slice(item.prefix.length);
  if (!rest.length || !rest.every((word, i) => word === spoken[i]))
    return false;
  const after = spoken.slice(rest.length);
  return (
    !after.length ||
    (item.step.check && after.join(" ") === words(item.step.check).join(" "))
  );
}
function askedCheck(step, text) {
  if (!step?.check) return false;
  const q = words(step.check);
  if (!q.length) return false;
  const suffix = words(text).slice(-Math.max(4, q.length + 2));
  if ((" " + suffix.join(" ") + " ").includes(" " + q.join(" ") + " "))
    return true;
  if (!text.includes("?")) return false;
  const questionTopics = (terms) =>
    topics(
      terms.filter(
        (w) =>
          ![
            "como",
            "onde",
            "qual",
            "quais",
            "quando",
            "quanto",
            "quantos",
            "essa",
            "esse",
            "isso",
          ].includes(w),
      ),
    );
  const qwords = questionTopics(q);
  // Do not credit words from the explanation immediately preceding the question.
  const asked = words(
    text
      .trim()
      .replace(/[?\s]+$/, "")
      .split(/[.!?]/)
      .at(-1),
  ).slice(-q.length - 2);
  const heard = questionTopics(asked);
  if (!qwords.size) return false;
  const match = [...qwords].filter((w) => heard.has(w)).length;
  // Accept short paraphrases only when question intent/subject survives.
  if (match >= Math.ceil(qwords.size * 0.5)) return true;
  // "Encontre a distância horizontal até a parede. Qual é essa distância?" asked
  // it: all the question is about was just said, and the turn was given. It was
  // taken for not asked, and the right answer of the learner for nothing.
  const all = questionTopics(words(text));
  if (match && /\?\s*$/.test(text) && [...qwords].every((w) => all.has(w))) return true;
  // A short reformulation can reuse the subject just introduced orally.
  // Demand both the same type of question and a shared subject.
  const intent = (t) =>
    t
      .slice(0, 3)
      .find((w) => /^(?:qual|quais|que|onde|quando|como|quant[oa]s?)$/.test(w))
      ?.replace(/^(?:qual|quais|que)$/, "que");
  const overlap = topics(words(text).slice(0, -asked.length));
  return (
    !!intent(q) &&
    intent(q) === intent(asked) &&
    asked.length <= 6 &&
    q.length <= 6 &&
    [...heard].some((w) => overlap.has(w))
  );
}
export function chunks(value, max = 450) {
  // An utterance is one logical event. Only silent context may be split.
  // The speech/check lengths are bounded by the plan validator.
  if (value.includes("<say>") && value.includes("</say>")) return [value];
  const enc = new TextEncoder(),
    pieces = [];
  let chunk = "",
    size = 0;
  for (const word of value.match(/\s+|\S+/gu) || []) {
    const n = enc.encode(word).length;
    if (size + n > max && chunk) {
      pieces.push(chunk);
      size = 0;
      chunk = "";
    }
    if (n <= max) {
      chunk += word;
      size += n;
      continue;
    }
    for (const c of word) {
      const bytes = enc.encode(c).length;
      if (size + bytes > max && chunk) {
        pieces.push(chunk);
        size = 0;
        chunk = "";
      }
      chunk += c;
      size += bytes;
    }
  }
  if (chunk || !pieces.length) pieces.push(chunk);
  return pieces;
}
export function delivery(
  board,
  send,
  metric,
  notice,
  clock = () => performance.now(),
) {
  let ahead = ""; // said by the voice before it was asked
  let nod; // waiting for a sign from the learner at a key point
  let lost = 0; // passages in a row without a single word from the voice
  let current,
    timeout,
    quiet,
    deadline,
    closed = false;
  // Silence at a key point is not a refusal. Whoever is following may just
  // keep looking at the board, so the lesson goes on after a while.
  // The voice may begin a passage by itself, because the board already tells it
  // what comes. Those words count, or it would be told to say it all again.
  function begun(planned) {
    const heard = ahead,
      said = words(heard);
    ahead = "";
    for (let i = Math.max(0, said.length - planned.length - 4); i < said.length; i++) {
      const rest = said.slice(i, i + planned.length);
      // The last word may still be only its first syllable.
      const whole = i + rest.length < said.length ? rest : rest.slice(0, -1);
      if (whole.length >= 3 && whole.every((w, k) => planned[k] === w))
        return heard;
    }
    return "";
  }
  function awaitNod(step, done, asked) {
    clearTimeout(nod);
    if (!step?.pause || step.close || !done) return;
    nod = setTimeout(
      () => {
        if (closed || current || board.step !== step) return;
        phase(board, "listening");
        done();
      },
      asked ? timing.nod : timing.nod / 2,
    );
  }
  function cancel() {
    clearTimeout(nod);
    if (current)
      syncMotion(current.step, current.text, false, !!current.step?.completed);
    clearTimeout(timeout);
    clearTimeout(quiet);
    clearTimeout(deadline);
    current = null;
  }
  function stall(msg, reason = "stalled") {
    const item = current;
    if (!item || closed) return;
    if (item.step) {
      item.step.pending = !!item.step.check;
      item.step.incomplete = true;
    }
    metric(
      reason,
      clock() - item.start,
      !item.text.trim() ? "missing" : item.justCheck ? "waiting" : "speech",
    );
    cancel();
    phase(board, "stalled");
    notice(msg);
  }
  function showText(item) {
    board.caption = item.justCheck ? item.step.check : item.textToSay;
    notice("");
  }
  // The voice did not deliver this passage, not even when asked again. The
  // learner reads it and the lesson goes on. Nobody has to say "repita".
  function writeOut(reason) {
    const item = current;
    if (!item || closed || item.written) return;
    lost = item.text.trim() ? 0 : lost + 1;
    // One mute passage is an accident. Several in a row are a lost voice.
    if (lost > 3) {
      stall(
        "A voz parou de responder. A aula está guardada. Diga “continue” ou religue o professor.",
        reason,
      );
      return;
    }
    metric(
      reason,
      clock() - item.start,
      !item.text.trim() ? "missing" : item.justCheck ? "waiting" : "speech",
    );
    clearTimeout(timeout);
    clearTimeout(quiet);
    clearTimeout(deadline);
    item.written = true;
    showText(item);
    const reading = Math.min(8000, Math.max(2200, words(board.caption).length * 300));
    let waits = 0;
    const next = () => {
      if (current !== item || closed) return;
      // A late voice may still be reading it. Do not talk over it.
      if (clock() - item.wordAt < timing.quiet && waits++ < 40) {
        timeout = setTimeout(next, 300);
        return;
      }
      const { step, done } = item;
      if (step) {
        step.pending = false;
        step.incomplete = false;
        step.completed = true;
      }
      cancel();
      syncMotion(step, "", false, true);
      phase(board, step?.check ? "waiting" : "listening");
      if (!step?.check) done?.();
      else awaitNod(step, done, true);
    };
    timeout = setTimeout(next, reading);
  }
  function retry() {
    if (!current || closed) return;
    if (current.retried) {
      writeOut("stalled");
      return;
    }
    current.retried = true;
    current.alreadyTalking = false;
    showText(current);
    metric("cue_retry", clock() - current.start);
    send(
      "Diga agora apenas o passo pendente em português. <say>" +
        current.textToSay +
        "</say>",
      "session.instructions.append",
    );
    waitForVoice();
  }
  function waitForVoice() {
    clearTimeout(timeout);
    timeout = setTimeout(() => {
      // Sound without a word does not count as the start of the reading.
      if (!current || closed || (current.audio && current.text.trim())) return;
      if (current.text.trim()) writeOut("stalled");
      else retry();
    }, timing.ack);
  }
  function armDeadline(budget) {
    clearTimeout(deadline);
    deadline = setTimeout(
      () => writeOut("deadline"),
      Math.min(budget, Math.max(1, 65000 - (clock() - current.start))),
    );
  }
  function cue(text, step, alreadyTalking = false, done) {
    cancel();
    if (closed) return;
    phase(board, "delivered");
    // What is said of the learner's guess comes together with the next line.
    const lead = board.lead || "";
    if (lead) text = lead + " " + text;
    board.lead = "";
    // An answer that is only spoken is also written, or the board is blank.
    board.caption =
      step && !step.id && !step.control && step.task !== "casual" ? text : "";
    current = {
      start: clock(),
      wordAt: -Infinity,
      textToSay: text,
      planned: words(step?.speech || text),
      lead: step?.speech ? lead : "",
      step,
      text: begun(words(step?.speech || text)),
      audio: false,
      alreadyTalking,
      done,
    };
    if (step) step.completed = false;
    send(text, "session.commentary.append");
    metric("cue");
    waitForVoice();
    current.budget = Math.min(
      65000,
      Math.max(22000, 10000 + words(text).length * 950),
    );
    armDeadline(current.budget);
  }
  // The whole line, with what it says about the picture beside it.
  const line = () => withoutLead(current.text, current.lead);
  function wholeLine() {
    return fulfilled(current.step, line()) || continuedNarration(current);
  }
  // A voice that skips "repare na imagem" has explained the line all the same.
  function narration() {
    if (!current?.audio) return false;
    const { step } = current;
    return (
      current.justCheck ||
      wholeLine() ||
      (!!step?.essential && fulfilled({ ...step, speech: step.essential }, line()))
    );
  }
  // At a key point any question will do. What matters is that the
  // explanation was given and the learner has room to speak.
  function questioned() {
    return current.step?.pause
      ? /\?/.test(current.text)
      : askedCheck(current.step, current.text);
  }
  function confirmed() {
    return (
      narration() &&
      (!current.step?.check || !!current.step.pause || questioned())
    );
  }
  function finish() {
    if (!current || closed || !current.audio) return;
    const { step } = current;
    const check = step?.check;
    const asked = questioned();
    if (!confirmed()) {
      if (current.retried) {
        writeOut("incomplete");
        return;
      }
      const onlyCheck = narration() && !!check && !asked;
      const previous = words(line());
      if (
        !onlyCheck &&
        previous.length >= 3 &&
        previous.length < current.planned.length &&
        previous.every((word, i) => current.planned[i] === word)
      )
        current.prefix = previous;
      current.justCheck = onlyCheck;
      current.retried = true;
      current.alreadyTalking = false;
      current.audio = false;
      current.text = "";
      current.lastText = undefined;
      current.delegationAt = undefined;
      // If a long narration reaches its initial budget, leave room for the
      // single recovery. The absolute 65 s deadline still applies.
      const remaining = current.budget - (clock() - current.start);
      const recoveryWindow =
        timing.ack +
        timing.recoverySilence +
        Math.min(14500, current.planned.length * 470);
      if (remaining < recoveryWindow) armDeadline(recoveryWindow);
      syncMotion(step, "", false);
      phase(board, "delivered");
      metric(
        "recover",
        clock() - current.start,
        onlyCheck ? "waiting" : current.prefix ? "incomplete" : "speech",
      );
      if (step) {
        step.pending = !!check;
        step.incomplete = true;
      }
      showText(current);
      send(
        (onlyCheck
          ? "A explicação já foi feita. Faça só a pergunta que faltou e aguarde. <say>"
          : "A espera terminou. Leia literalmente apenas o trecho entre as marcas, com todos os valores. Não delegue. <say>") +
          (onlyCheck ? check : current.textToSay) +
          "</say>",
        "session.instructions.append",
      );
      waitForVoice();
      return;
    }
    if (step) {
      step.pending = false;
      step.incomplete = false;
      step.completed = true;
    }
    lost = 0;
    ahead = "";
    const { start, done, text } = current;
    metric(asked ? "asked" : "speech_end", clock() - start);
    if (
      words(text).join(" ") !==
      words(current.justCheck ? check : current.textToSay).join(" ")
    )
      metric("offscript", clock() - start);
    cancel();
    syncMotion(step, text, false, true);
    const waits = asked || !!step?.pause;
    phase(board, waits ? "waiting" : "listening");
    if (!waits) done?.();
    else awaitNod(step, done, asked);
  }
  // The last words of the passage were just said. Hand over now: waiting for
  // silence first leaves a hole before every step of the lesson.
  function lastWordSaid() {
    const { step, done, planned, text } = current;
    if (!done || step?.check || planned.length < 4) return false;
    const spoken = words(text);
    return (
      spoken.length >= planned.length * 0.8 &&
      planned.slice(-3).join(" ") === spoken.slice(-3).join(" ") &&
      confirmed()
    );
  }
  function scheduleQuiet() {
    clearTimeout(quiet);
    // Energy marks activity. Only matching content plus audio completes a
    // step. Keep the longer grace period local to incomplete output so it
    // cannot slow down an ordinary demonstration.
    if (current.lastText !== current.text) {
      current.lastText = current.text;
      const spoken = words(current.text);
      const complete = confirmed();
      const aligned =
        complete &&
        current.done &&
        !current.step?.check &&
        current.planned.length >= 5 &&
        spoken.length >= current.planned.length * 0.8 &&
        current.planned.slice(-3).join(" ") === spoken.slice(-3).join(" ");
      current.silence = aligned
        ? timing.aligned
        : complete
          ? // It may be only taking a breath before talking about the picture.
            current.step?.essential && !current.justCheck && !wholeLine()
            ? timing.breath
            : timing.quiet
          : current.retried
            ? timing.recoverySilence
            : !narration() && spoken.length >= 3
              ? timing.breath
              : timing.quiet;
      current.expecting = !complete;
    }
    let silence = current.silence;
    if (current.expecting) {
      // Once audio has started, a missing ACK is not a second no-audio
      // timeout. Leave room for an in-flight handoff, then recover once.
      if (current.alreadyTalking && !current.acknowledged && !current.retried)
        silence = Math.max(
          silence,
          timing.recoverySilence - (clock() - current.start),
        );
      if (current.delegationAt != null)
        silence = Math.max(
          silence,
          timing.recoverySilence - (clock() - current.delegationAt),
        );
    }
    quiet = setTimeout(finish, silence);
  }
  return {
    cancel,
    cue,
    get pending() {
      return !!current;
    },
    get speaking() {
      return !!current?.audio;
    },
    // Capture the position at interruption without scheduling another step.
    suspend() {
      if (!current?.step) return;
      if (confirmed()) {
        current.step.completed = true;
        current.step.incomplete = false;
        current.step.pending = false;
        syncMotion(current.step, current.text, false, true);
      }
    },
    acknowledge() {
      if (!current || current.retried || current.written || closed) return;
      current.acknowledged = true;
      if (current.audio && current.expecting) {
        metric("audio_drift", clock() - current.start, "speech");
        scheduleQuiet();
      }
    },
    delegated() {
      if (!current?.audio || !current.expecting || current.written || closed)
        return;
      current.delegationAt = clock();
      scheduleQuiet();
    },
    rejected() {
      if (!current || current.audio || closed) return;
      metric("cue_rejected", clock() - current.start);
      retry();
    },
    output(delta) {
      if (!current) {
        ahead = (ahead + delta).slice(-600);
        return;
      }
      current.text = (current.text + delta).slice(-900);
      current.wordAt = clock();
      current.humming = false;
      if (current.written) return;
      if (current.audio) {
        clearTimeout(timeout);
        if (current.step && confirmed()) current.step.pending = false;
        syncMotion(current.step, current.text, true);
        if (lastWordSaid()) {
          clearTimeout(quiet);
          quiet = setTimeout(finish, timing.handover);
          current.humming = true;
          return;
        }
        scheduleQuiet();
      }
    },
    audio() {
      if (!current || current.written) return;
      if (
        !current.audio &&
        current.alreadyTalking &&
        (clock() - current.start < 300 || !current.text.trim())
      )
        return;
      if (!current.audio) {
        if (current.text.trim()) clearTimeout(timeout);
        current.audio = true;
        syncMotion(current.step, current.text, true);
        if (current.step && confirmed()) current.step.pending = false;
        phase(board, "speaking");
        metric("speech_after_cue", clock() - current.start);
      }
      // Breathing or noise after the last word must not hold the lesson. Let
      // the silence already being counted come to its end.
      if (current.humming) return;
      current.humming =
        !!current.text.trim() && clock() - current.wordAt > timing.hum;
      scheduleQuiet();
    },
    close() {
      closed = true;
      cancel();
    },
  };
}
