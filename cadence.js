import { amounts } from "./claims.js";
import { known, quantities } from "./quantities.js";
import { quantity } from "./answers.js";
import { stems } from "./plan-check.js";
// The rhythm of a lesson. A teacher stops at the points that hold the rest up
// (a relation before using it, an example before changing it), checks whether
// the student is following and only then goes on. It works on the approved
// notes of any subject, so it never changes what is taught.
const terms = (row) => {
  const bare = row.ink
    .replace(/\\(?:text|mathrm)\{[^{}]*\}/g, " ")
    .replace(/\\[a-zA-Z]+/g, " ")
    // The m of "180 m" and the R of "R$ 20" are not letters of a relation.
    .replace(/R\\?\$/g, " ")
    .replace(/(\d)\s*(?:[kcm]?[mgLlJWVN]|[sAhK]|min|mol|Pa|Hz)(?:\/(?:[kc]?m|s|h|L|mol|min))?(?:[²³]|\^\{?\d\}?)?(?![a-zA-Z])/g, "$1 ");
  return {
    letters: new Set(bare.match(/[a-zA-Z](?:_\{?\w+\}?)?/g)),
    numbers: (bare.match(/\d+/g) || []).length,
  };
};
// The line where numbers take the place of letters.
function substitutes(a, b) {
  if (a.kind !== "math" || b.kind !== "math") return false;
  const x = terms(a),
    y = terms(b);
  return (
    x.letters.size > 1 &&
    y.letters.size < x.letters.size &&
    y.numbers > x.numbers
  );
}
const phrases = {
  relation: ["Deu para entender o que essa relação diz?", "Essa ideia fez sentido?"],
  numbers: ["Entendido até aqui?", "Até aqui, tudo certo?"],
  example: ["Entendido até aqui?", "Deu para acompanhar até aqui?"],
  middle: ["Tudo certo até aqui?", "Está dando para acompanhar?"],
};
// The invitation says who does what. "Quer tentar um parecido?" left the
// learner asking: try what, similar to what?
export const closing =
  "Quer que eu passe um exercício sobre isso para você resolver, ou ficou alguma dúvida?";
export const closingSolved =
  "Quer que eu passe um exercício parecido com este para você resolver, ou ficou alguma dúvida?";
// A request with several steps. The learner knows what comes next, and says
// whether to go.
export const onward = (step) => `O próximo passo é ${step.nome}. Posso seguir, ou ficou alguma dúvida?`;
export const clearer = "Assim ficou mais claro?";
export const another =
  "Quer que eu passe mais um exercício para você resolver, ou ficou alguma dúvida?";

// Why the boundary after note i is worth a stop, if it is.
function reason(rows, i) {
  const a = rows[i],
    b = rows[i + 1];
  if (["example", "variation"].includes(b.role) && b.role !== a.role)
    return "example";
  if (substitutes(a, b)) return "relation";
  if (b.role === "verify" && a.role !== "verify") return "numbers";
  return null;
}
export function pausePoints(rows, from = 0) {
  const n = rows.length,
    points = new Map();
  // What was already explained counts as heard, even where it is too late to stop.
  let last = -1;
  for (let i = from; i < n - 1; i++) {
    const heard = i - last;
    const why = reason(rows, i);
    // At least two notes since the last stop and one still to come. A long
    // stretch without a natural boundary stops at the fifth note.
    if ((why && heard >= 2) || (heard >= 5 && n - 1 - i >= 2)) {
      points.set(i, why || "middle");
      last = i;
    }
  }
  return points;
}
// "Entendido até aqui?" is answered with "entendi" by who did not. Once in a
// lesson the learner risks what comes next instead, and the next line answers.
// Whoever writes that line writes the question before it ("antes"), so nobody
// has to find out later which line answers which question.
// The answer too is written there ("resposta"). Which number of "faltam dois
// para chegar a 8" answers the question is not in the numbers, and looking for
// it said "isso mesmo" to who was wrong. The code only checks that the answer is
// in the line, with its sign. If it is not, nobody compares numbers: the guess
// goes to who understands it.
const unitWords = { "r$": "reais", mes: "meses", ano: "anos", dia: "dias", semana: "semanas" };
const folded = (t) => String(t).normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^\p{L}\d,]+/gu, " ").trim();
function answerOf(rows, i, end) {
  const { ink, speech = "" } = rows[end],
    own = String(rows[i].resposta || "").trim(),
    bare = ink.replace(/\\pm/g, "±").replace(/\\[a-zA-Z]+|[{}\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 90),
    // Never a number by accident: "x = ±3" without its sign would be 3.
    plain = quantity(bare) ? "? " + bare : bare;
  const mine = own.length <= 60 ? quantity(own) : null;
  if (!mine || /±|\\pm/.test(ink)) return plain;
  const said = [...quantities(ink), ...quantities(speech)],
    same = said.filter((q) => q.value === Math.abs(mine.value)),
    unit = quantities(own)[0]?.unit;
  if (!same.length || (known.has(unit) && same.some((q) => known.has(q.unit)) && !same.some((q) => q.unit === unit))) return plain;
  const number = String(Math.abs(mine.value)).replace(".", "(?:,|\\{,\\}|\\.)"),
    minus = new RegExp("(?:^|[=≈:(\\s])\\s*[-−–]\\s*" + number + "(?![\\d,])").test(ink) || new RegExp("(?:menos|negativ\\p{L}*)\\s+" + number + "(?![\\d,])", "iu").test(speech);
  if (mine.value < 0 !== minus) return plain;
  const sides = ink.split(/=|≈|\\approx/),
    rough = sides.length > 1 ? /(?:≈|\\approx)[^=≈]*$/.test(ink) : /≈|\\approx|aproximad|cerca de|perto de|quase/i.test(ink);
  // An equality ends in its answer. If it ends in another number the line was
  // corrected, or asks for something in the middle.
  if (sides.length > 1) {
    const last = quantity(sides.at(-1).trim());
    if (!last || last.value !== mine.value) return plain;
  }
  const measured = same.find((q) => known.has(q.unit))?.unit;
  return (rough && !mine.rough ? "≈ " : "") + own + (!mine.unit && !mine.extra.length && measured ? " " + (unitWords[measured] || measured) : "");
}
export function riskedAt(rows, from = 0) {
  for (let i = Math.max(2, from + 1); i < rows.length; i++) {
    const ask = String(rows[i].antes || "").trim();
    if (!ask.endsWith("?") || ask.length > 150 || /[<>{}\\]/.test(ask)) continue;
    const end = rows[i].par ? rows.findLastIndex((r) => r.par === rows[i].par) : i,
      answer = answerOf(rows, i, end),
      own = String(rows[i].resposta || "").trim(),
      value = quantity(own)?.value,
      has = (list) => value !== undefined && list.some((q) => q.value === Math.abs(value));
    // Not if the question tells the answer, nor if the line just before does.
    // "Qual derrete antes, o picado ou o inteiro?" has the answer in it, and does
    // not tell which one it is.
    const choice = / ou /i.test(ask);
    if (!choice && folded(own) && ` ${folded(ask)} `.includes(` ${folded(own)} `)) continue;
    if ((!choice && (has(quantities(ask)) || (value !== undefined && amounts(ask).has(Math.abs(value))))) || has(quantities(rows[i - 1].ink))) continue;
    // Nor if it was said a moment ago, or if the line that comes does not bring it:
    // lines come in between, and are put right.
    if (own && value === undefined) {
      const words = stems(own), told = stems(rows[i - 1].ink + " " + rows[i - 1].speech), next = stems(rows.slice(i, end + 1).map((r) => r.ink + " " + r.speech).join(" "));
      // "De quais", "menos" and "precisa" are of any question, and say nothing about this one.
      const about = [...stems(choice ? ask : ask.replace(/(?<!\p{L})(?:qua(?:l|is|ntos?|ntas?|ndo)|onde|como|por ?qu[eê]|quem|precisa\p{L}*|menos|mais)(?!\p{L})/giu, " "))].filter((w) => !words.has(w)), here = about.filter((w) => told.has(w));
      if (words.size && [...words].every((w) => told.has(w)) && about.length && here.length * 2 >= about.length && !(choice && here.length === about.length)) continue;
      if (words.size && ![...words].some((w) => next.has(w))) continue;
    }
    // Any other number of the line may be right for a reason that is not known
    // here. It is never called wrong.
    const near = [...new Set(rows.slice(i, end + 1).flatMap((r) => [...quantities(r.ink), ...quantities(r.speech)]).map((q) => q.value))].slice(0, 24);
    return { at: i - 1, pause: ask, guess: answer, near };
  }
  return null;
}
// It has done its work, and does not go to the page.
export const settled = (plan) => {
  for (const p of [plan, ...(plan?.sequence || [])]) {
    delete p.long;
    for (const r of p?.rows || []) for (const k of ["antes", "resposta", "par", "closed"]) delete r[k];
  }
  return plan;
};
// "review" explains one point again. "back" is a side question in the middle of
// a lesson: it is checked once and the lesson goes on, it never opens a quiz.
export function pace(plan, { format, released = 0, review = false, back = false, right = false, quiet = false, next = null }) {
  if (quiet || plan.control || plan.follow) return plan;
  const end = [plan, ...(plan.sequence || [])].at(-1);
  // A right answer goes straight back to the lesson. "Não sei" does not.
  if (back && format === "feedback" && (right || end.check?.trim())) return plan;
  if (review || back) {
    end.pause = clearer;
    end.check = "";
    delete end.expected;
    return plan;
  }
  if (format === "feedback" && !end.check?.trim() && (end.rows[0] || end.say)) {
    end.pause = next ? onward(next) : another;
    end.close = true;
    return plan;
  }
  if (plan.mode !== "more" || !plan.block) return plan;
  if (!["solve", "explain", "examples"].includes(format)) return plan;
  const steps = [plan, ...(plan.sequence || [])];
  const rows = steps.map((s) => s.rows[0]);
  if (rows.some((r) => !r)) return plan;
  // Real questions first. "Entendido até aqui?" goes only where there is none.
  const risks = [];
  while (risks.length < 2) {
    const risk = riskedAt(rows, risks.length ? risks.at(-1).at + 3 : released);
    if (!risk || risk.at >= rows.length - 2) break;
    risks.push(risk);
  }
  const used = {};
  let nods = 0;
  for (const [i, why] of pausePoints(rows, released)) {
    if (risks.some((r) => Math.abs(r.at - i) <= 2) || (risks.length && nods >= 2)) continue;
    nods++;
    const options = phrases[why];
    used[why] = (used[why] ?? -1) + 1;
    steps[i].pause = options[used[why] % options.length];
  }
  for (const risk of risks) Object.assign(steps[risk.at], { pause: risk.pause, guess: risk.guess, near: risk.near });
  if (!end.check?.trim()) {
    end.pause = next ? onward(next) : format === "solve" ? closingSolved : closing;
    end.close = true;
  }
  return plan;
}
