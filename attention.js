import { dimensions, kindOf } from "./measure.js";
import { cues } from "./geometry.js";
const numeric =
  "zero um dois tres quatro cinco seis sete oito nove dez onze doze treze quatorze quinze dezesseis dezessete dezoito dezenove vinte".split(
    " ",
  );
export const normalize = (s) =>
  String(s)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(
      /\b(?:xis|ipsilon|delta|mais|menos|igual|duas|uma)\b/g,
      (w) =>
        ({
          xis: "x",
          ipsilon: "y",
          delta: "δ",
          mais: "+",
          menos: "−",
          igual: "=",
          duas: "2",
          uma: "1",
        })[w],
    )
    .replace(/\b[a-z]+\b/g, (w) =>
      numeric.includes(w) ? String(numeric.indexOf(w)) : w,
    )
    .replace(/-/g, "−")
    .replace(/[^a-zδ0-9+=−]+/g, " ")
    .trim();
const minor = new Set(
  "para como este esta pelo pela quando pode onde assim sobre esse essa nossa isso vamos agora veja entao mesmo aqui voce dois".split(
    " ",
  ),
);
export function highlights(text, rows) {
  const speech = " " + normalize(text) + " ";
  const matches = [];
  for (const r of rows) {
    const visual = r.aid || r;
    if (visual.kind === "geometry" && visual.variant === "polygon") {
      const codes = cues(text, visual);
      if (codes.length) return codes.map((code) => ({ row: r, code }));
    }
    const dims = dimensions(text, kindOf(visual));
    if (dims.length)
      return dims.map((part) => ({ row: r, code: "measure:" + part }));
    const words =
      r.kind === "math"
        ? r.ink
            .replace(/\\Delta/g, "δ")
            .replace(/\\[a-z]+/gi, " ")
            .match(/[a-zA-Zδ]|\d+|[+−=-]/g) || []
        : r.kind === "text"
          ? r.ink.split(/\s+/)
          : r.kind === "table"
            ? [...r.labels, ...r.variant.split(/[|;]/)]
            : r.kind === "timeline"
              ? r.labels.flatMap((x) => x.split("|"))
              : r.kind === "graph"
                ? ["eixo x", "eixo y", ...r.labels]
                : r.labels || [];
    // How many times each word is written in this line.
    const choices = new Map();
    for (const w of words.map(normalize))
      if (w && !minor.has(w) && (w.length >= 3 || r.kind === "math" || /^\d+$/.test(w))) choices.set(w, (choices.get(w) || 0) + 1);
    for (const [w, written] of choices) {
      if (
        w === "a" &&
        !/(\bcoeficiente|\bletra|\bvalor de|\bvariavel) a\b/.test(speech)
      )
        continue;
      // Said for the second time, it is the second one that is being read. Said
      // more times than it is written, there is nothing new to point at.
      let start = speech.indexOf(" " + w + " ");
      for (let n = 1; start >= 0 && n <= written; n++) {
        matches.push({ row: r, code: "word:" + w + (written > 1 ? "#" + n + "/" + written : ""), start });
        start = speech.indexOf(" " + w + " ", start + w.length + 1);
      }
    }
  }
  const result = [];
  for (const m of matches.sort((a, b) => a.start - b.start))
    if (result.at(-1)?.start !== m.start) result.push(m);
  return result;
}
// "word:luz" is written once. "word:luz#2/3" is the second of three.
export function focusMatch(root, code) {
  if (!code?.startsWith("word:")) return;
  const [word, place] = code.slice(5).split("#"),
    [which, of] = (place || "1/1").split("/").map(Number);
  // Each group is one time that the word is on the screen.
  const written = [],
    drawn = new Map();
  // KaTeX writes one box per digit. A number is the whole run, so saying
  // "three" must not light the 3 inside 30 or 164,3.
  const raised = (el) => !!el.querySelector(":scope > .msupsub");
  const text = (el) =>
    (raised(el) ? el.firstElementChild : el).textContent.replace(/\u200b/g, "");
  const digit = (el) => !el.querySelector(".mfrac") && /^(?:\d+|[.,])$/.test(text(el));
  const read = (list) => {
    let run = [];
    const close = () => {
      const number = run.map(text).join("").replace(/[.,]$/, "");
      if (run.length && number === word) written.push(run);
      run = [];
    };
    for (const el of list) {
      if (digit(el)) {
        run.push(el);
        // An exponent ends the number.
        if (raised(el)) close();
        continue;
      }
      close();
      if (el.matches(".mspace,.katex-strut,.strut")) continue;
      // "x²" is an x, and the x of a fraction is inside it.
      if (normalize(text(el)) === word) written.push([el]);
      else for (const part of fraction(el)) read(part.children);
    }
    close();
  };
  for (const line of root.querySelectorAll(
    ".katex-html > :is(.katex-base,.base)",
  ))
    read(line.children);
  for (const el of root.querySelectorAll(".written-word"))
    if (normalize(el.textContent) === word) written.push([el]);
  // A slice of a pie and its name in the legend are the same thing, twice.
  for (const el of root.querySelectorAll(
    "[data-anchor],td,th,.flow span,.mind b,.mind>div>div,.timeline b,.timeline span",
  )) {
    const own = el.dataset.anchor ?? el.textContent;
    if (normalize(own) !== word) continue;
    const id = el.dataset.anchor === undefined ? drawn.size + ":" : own;
    drawn.set(id, [...(drawn.get(id) || []), el]);
  }
  // What is drawn comes before its title. When the screen has another number of
  // them than the text, the first time lights them all, and the others nothing.
  const groups = drawn.size ? [...drawn.values()] : written,
    nodes = groups.length === of && of > 1 ? groups[which - 1] : which === 1 ? groups.flat() : [];
  for (const el of nodes) el.classList.add("spoken-focus");
  return () => nodes.forEach((el) => el.classList.remove("spoken-focus"));
}
// The parts of a fraction, the upper one first. KaTeX writes the lower one first.
function fraction(el) {
  const inside = el.matches(".mfrac,.mord,.minner") ? el.querySelector(".mfrac") || (el.matches(".mfrac") ? el : null) : null;
  if (!inside) return [];
  return [...inside.querySelectorAll(":scope .mord:has(> .mord), :scope .mord.mathnormal, :scope .mord")]
    .filter((x, k, all) => !all.some((y) => y !== x && y.contains(x)))
    .reverse()
    .map((x) => (x.children.length ? x : { children: [x] }));
}
export function sameElement(a, b) {
  if (!a || !b || a.kind !== b.kind || a.kind==="drawing") return false;
  if (["math", "text"].includes(a.kind)) return a.ink.trim() === b.ink.trim();
  if (["illustration", "photo"].includes(a.kind))
    return a.media?.src === b.media?.src && !!a.media;
  return (
    a.variant === b.variant &&
    JSON.stringify(a.values) === JSON.stringify(b.values) &&
    JSON.stringify(a.labels) === JSON.stringify(b.labels)
  );
}
