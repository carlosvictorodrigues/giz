import { openLesson } from "./opening.js";
import test from "node:test";
import assert from "node:assert/strict";
import * as mock from "./lesson-mocks.js";
import { closedScript, shownCases } from "./lecture.js";
import { faithful, openExercise } from "./opening.js";
import { teachTurn } from "./review.js";
import { voiceResult } from "./claims.js";
import { typeset } from "./notation.js";
import { begins } from "./figures.js";
import { compileFigures, paintFigures } from "./storyboard.js";
import { fillGaps, readAsLearner, settle } from "./learner.js";
import { earlierAids, pageAid } from "./composition.js";

const reply = (d) => ({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(d) }] }], usage: { input_tokens: 1, output_tokens: 1 } });
const row = (ink, speech = "Uma explicação.", kind = /=/.test(ink) ? "math" : "text", role = "example") => ({ ink, speech, kind, role, labels: [], values: [], variant: "", highlight: false });
const lesson = (rows, block = "explain") => {
  const [head, ...sequence] = rows.map((r) => ({ mode: "more", target: -1, check: "", block, singleStep: true, rows: [structuredClone(r)] }));
  return { ...head, sequence };
};
const inks = (p) => [p, ...p.sequence].map((x) => x.rows[0].ink);

test("o roteiro fica pronto antes da primeira linha, e só quando está inteiro", () => {
  const whole = JSON.stringify({ roteiro: mock.script({ desenho: 'reta "}" com }' }), rows: [{ ink: "a" }] });
  const seen = [];
  for (let i = 0; i <= whole.length; i++) seen.push(!!closedScript(whole.slice(0, i)));
  assert.equal(seen.filter((x, i) => i && x !== seen[i - 1]).length, 1);
  assert.ok(seen[whole.indexOf('"rows"')]);
  assert.equal(closedScript(whole).casos.length, 3);
});
test("mede quantos casos prometidos chegaram à lousa, com número ou com palavra", () => {
  const casos = [{ caso: "de 2 a 2,1 s", da: "4,1 m/s" }, { caso: "de 2 a 2,01 s", da: "4,01 m/s" }, { caso: "Abertura dos portos", da: "comerciantes ingleses ganham o mercado" }];
  assert.equal(shownCases({ casos }, [row("v = 4{,}1", "Quatro vírgula um."), row("Comerciantes ingleses entram no mercado", "A abertura dos portos muda tudo.")]), 2);
});

// A primeira linha de um exercício é o enunciado.
const trem = "Um trem anda a 25 m/s e freia com 5 m/s² até parar. a) Em quanto tempo ele para?";
test("a primeira linha do exercício só passa se cada número está na grandeza do enunciado", () => {
  const ok = (o) => faithful({ tipo: "text", quadro: "Trem: 25 m/s, freia com 5 m/s². Tempo até parar", fala: "O trem está a 25 metros por segundo e freia.", ...o }, trem);
  assert.ok(ok({}));
  assert.ok(!ok({ quadro: "Trem: 5 m/s, freia com 25 m/s²" }), "números trocados de grandeza");
  assert.ok(!ok({ fala: "Ele para em 8 segundos." }), "número de fora");
  assert.ok(!ok({ fala: "Em quanto tempo ele para?" }), "pergunta");
  assert.ok(faithful({ tipo: "math", quadro: "2x + 6 = 14", fala: "Queremos o valor de x." }, "Resolva 2x + 6 = 14"));
  assert.ok(!faithful({ tipo: "math", quadro: "2x + 14 = 6", fala: "Queremos o valor de x." }, "Resolva 2x + 6 = 14"), "equação trocada");
});
const tarefa = { id: "f1:1", rotulo: "Questão 8, letra a", enunciado: trem, parte: "a", letras: ["a", "b"] };
const solved = [
  ["setup", "Velocidade 25 m/s e freio de 5 m/s²", "O trem está a 25 m/s e perde 5 m/s a cada segundo.", "text"],
  ["method", "Depois de 1 s ele está a 20 m/s", "Em um segundo ele perde 5 e fica com 20.", "text"],
  ["method", "t = \\frac{25}{5}", "Dividimos 25 por 5 para saber quantas vezes ele perde 5.", "math"],
  ["result", "t = 5\\,\\text{s}", "O trem para em 5 segundos.", "math"],
  ["verify", "5 \\cdot 5 = 25", "Em 5 segundos ele perde os 25.", "math"],
].map(([role, ink, speech, kind]) => ({ role, ink, speech, kind, labels: [], values: [], variant: "", highlight: false }));
async function exercise(over = {}, context = { tarefa }) {
  const calls = [], packets = [], solvedAt = [], t0 = performance.now();
  const call = async (path, b, timeout, delta) => {
    if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "text", direction: "lesson", effort: "low", format: "solve", stage: "start" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
    const name = b.text.format.name;
    calls.push([name, b, performance.now() - t0]);
    if (over[name]) return over[name](b);
    if (name === "exercise_opening") return reply({ tipo: "text", quadro: "Trem a 25 m/s, freia com 5 m/s². Tempo até parar", fala: "O trem vem a 25 metros por segundo e freia, perdendo 5 a cada segundo, até parar." });
    if (name === "exercise_opening_check") return reply({ motivo: "", veredito: "ok" });
    if (["board", "independent_solution"].includes(name)) {
      await new Promise((r) => setTimeout(r, 60));
      solvedAt.push(performance.now() - t0);
    }
    if (name === "board") return reply({ mode: "more", target: -1, rows: solved, check: "", answer: "" });
    if (name === "independent_solution") return reply({ state: "answer", checks: [], ask: "", check: "", answer: "", steps: solved.map(({ ink, ...r }) => ({ ...r, line: ink })) });
    if (name === "review") return reply({ conclusion: "", falha: "none", review: "draft", consistency: "consistent", coverage: "covered", falas: Object.fromEntries(Object.keys(b.text.format.schema.properties.falas?.properties || {}).map((k) => [k, "ok"])) });
    if (name === "speech_review") return reply({ afirmacaoFinal: "", conclusaoEsperada: "", erro: "", ok: true });
    if (name === "material_review") return reply({ draft: true, alternative: true, missing: false, ask: "", problema: "" });
    if (name === "fact_check") return reply(mock.facts(b));
    if (name === "learner_gaps") return reply(mock.gaps(b));
    if (name === "lesson_figures") return reply(mock.figures(b));
    if (name === "step_review") return reply({ correct: true, supported: true, consistent: true, introductory: true });
    return reply(mock.sound(b));
  };
  const out = await teachTurn(call, "Agora faz a questão oito, letra a.", { settings: { grade: 10 }, blocks: true, coordinated: true, ...context }, {}, new AbortController().signal, [], (p) => packets.push([p, calls.map(([n]) => n), performance.now() - t0]), () => {}, true);
  return { calls, solvedAt, packets: packets.filter(([p]) => p.mode === "step"), out };
}
test("o exercício abre pelos dados, uma vez só, e quem resolve continua dali", async () => {
  const x = await exercise();
  const [first] = x.packets[0];
  assert.match(first.head.rows[0].ink, /Trem a 25 m\/s/);
  assert.match(first.head.rows[0].speech, /^Questão 8, letra a\. /);
  assert.ok(x.packets[0][2] < Math.min(...x.solvedAt), "sai antes de alguém terminar de resolver");
  const author = x.calls.find(([n]) => n === "board")[1];
  assert.ok(x.calls.find(([n]) => n === "board")[2] <= x.packets[0][2], "e quem resolve não espera por ela");
  assert.ok(author.text.format.schema.properties.raciocinio, "pensa antes da fórmula");
  assert.ok(x.calls.find(([n]) => n === "independent_solution")[1].text.format.schema.properties.raciocinio);
  const all = [x.out.plan, ...x.out.plan.sequence].map((p) => p.rows[0]);
  assert.equal(all.filter((r) => r.role === "setup").length, 1, "os dados não voltam: " + all.map((r) => r.ink));
  assert.equal(x.out.plan.continuation.start, 1);
});
test("primeira linha infiel ao enunciado não vai ao ar, e o exercício é dado do mesmo jeito", async () => {
  for (const over of [
    { exercise_opening: () => reply({ tipo: "text", quadro: "Trem a 5 m/s, freia com 25 m/s²", fala: "O trem vem a 5 metros por segundo." }) },
    { exercise_opening_check: () => reply({ motivo: "", veredito: "erro" }) },
    { exercise_opening: () => { throw Object.assign(Error("fora"), { status: 500 }); } },
  ]) {
    const x = await exercise(over);
    assert.ok(!x.packets.some(([p]) => /Trem a/.test(p.head.rows[0].ink)));
    assert.equal(x.out.plan.rows[0].role, "setup");
    assert.ok(x.out.plan.sequence.length >= 3, JSON.stringify(x.out.review));
  }
});
test("dúvida, resposta ou duas questões juntas não abrem o exercício de novo", async () => {
  const x = await exercise({}, { tarefa: { ...tarefa, id: "f1:1+f1:2" } });
  assert.ok(!x.calls.some(([n]) => n === "exercise_opening"));
});

// A ferramenta visual escolhida não decide o caminho da aula.
for (const tool of ["illustration", "photo", "drawing"])
  test("explicação marcada como " + tool + " ganha abertura, trechos e roteiro como as outras", async () => {
    const seen = [];
    const lines = ["A corte chega ao Rio", "Os portos se abrem", "Comerciantes ganham", "Lisboa perde", "Uma revolução no Porto", "As Cortes cobram a volta", "Dom Pedro fica", "O Brasil se separa"];
    const call = async (path, b, timeout, delta) => {
      if (path === "decisions" || b.questions) return { answers: Object.entries({ tool, direction: "lesson", effort: "low", format: "explain", stage: "start" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
      const name = b.text.format.name;
      seen.push([name, b]);
      if (name === "lecture") {
        const d = { roteiro: mock.script(), rows: lines.map((ink) => ({ role: "example", kind: "text", ink, speech: "Uma explicação sobre " + ink.toLowerCase() + "." })), check: "", answer: "" };
        delta(JSON.stringify(d));
        return reply(d);
      }
      if (name === "lesson_opening") return reply(mock.opening());
      if (name === "opening_check") return reply({ motivo: "", veredito: "ok" });
      if (name === "fact_check") return reply(mock.facts(b));
      if (name === "learner_gaps") return reply(mock.gaps(b));
      if (name === "lesson_figures") return reply(mock.figures(b));
      if (name === "review") return reply({ conclusion: "", falha: "none", review: "alternative", consistency: "consistent", coverage: "covered", falas: Object.fromEntries(Object.keys(b.text.format.schema.properties.falas?.properties || {}).map((k) => [k, "ok"])) });
      return reply(mock.sound(b));
    };
    const out = await teachTurn(call, "Por que o Brasil quis ficar independente?", { settings: { grade: 8 }, blocks: true, coordinated: true, canvas: true }, {}, new AbortController().signal, [], () => {}, () => {}, true);
    assert.ok(out.review.passages >= 2, JSON.stringify(out.review));
    const last = (n) => seen.filter(([k]) => k === n).at(-1)[1];
    assert.ok(last("lecture").text.format.schema.properties.roteiro);
    assert.equal(JSON.parse(last("lesson_figures").input).roteiroDaAula.casos.length, 3, "o desenhista sabe o que vem");
    assert.equal(JSON.parse(last("learner_gaps").input).casosPrometidos.length, 3, "no fim, o leitor cobra os casos");
    const early = JSON.parse(seen.find(([k]) => k === "learner_gaps")[1].input);
    assert.equal(early.aindaVem.length, 3, "antes disso, sabe o que ainda vem e não se adianta");
    assert.equal(early.casosPrometidos, undefined);
  });

test("a curva principal é o que acontece, e risco em cima do eixo não é figura", () => {
  const rows = [row("O trem freia de 25 m/s, perdendo 5 por segundo", "Ele perde 5 a cada segundo."), row("0 = 25 + (-5)(5)", "A velocidade cai 5 por segundo."), row("t = 5", "Ele para em 5.")];
  const plan = lesson(rows);
  paintFigures(plan, compileFigures([{ linha: 2, ...mock.figure("poly", { values: [0, 0, 25], eixos: "tempo (s)|velocidade (m/s)", marcas: [{ tipo: "reta", a: -5, b: 25, n: 0, texto: "" }, { tipo: "reta", a: 0, b: 0, n: 0, texto: "" }] }) }], rows, "O trem", 0, null));
  const aid = plan.sequence[0].rows[0].aid;
  assert.deepEqual(aid.values, [0, -5, 25]);
  assert.ok(!aid.marks.some((m) => m.type === "reta"));
});
test("quando o assunto muda e nenhuma figura serve, a anterior sai da lousa", () => {
  const rows = [row("Pontos 1 e 4"), row("f(x) = x^{2}"), row("Agora pense em um tanque"), row("O tanque é curvo")];
  const plan = lesson(rows);
  paintFigures(plan, compileFigures([{ linha: 2, ...mock.figure("poly", { values: [1, 0, 0] }) }, { linha: 3, clear: true }], rows, "", 0, null));
  const all = [plan, ...plan.sequence].map((p) => p.rows[0]);
  assert.equal(pageAid(all, [0, 1, 2, 3], 1), 1);
  assert.equal(pageAid(all, [0, 1, 2, 3], 3), null, "nem a figura guardada de outra página volta");
  assert.deepEqual(earlierAids(all, [0, 1, 2, 3], 3), []);
  // O trecho seguinte da aula sabe que a lousa está sem figura.
  const more = lesson([...all, row("A água sobe no tanque")]);
  assert.equal(compileFigures([{ linha: 5, ...mock.figure("mesma", { marcas: [{ tipo: "ponto", a: 2, b: 0, n: 0, texto: "" }] }) }], [more, ...more.sequence].map((p) => p.rows[0]), "", 4, all.at(-1).aid).length, 0);
});
test("tempo e massa começam no zero; temperatura e contas sem unidade seguem para a esquerda", () => {
  const poly = (x) => ({ variant: "poly", labels: [], values: [0, 1, 0], axes: [x, "y"] });
  assert.equal(begins(poly("tempo (s)"), [], -0.4), 0);
  assert.equal(begins(poly("temperatura (°C)"), [], -0.4), -0.4);
  assert.equal(begins(poly("x"), [], -0.4), -0.4);
  assert.equal(begins(poly("tempo (s)"), [{ type: "ponto", a: -1 }], -2), -2);
});

test("linha que só repete sai; passo de conta, resultado e conferência ficam", () => {
  const rows = [row("A"), row("O visor não basta"), row("De novo: o visor não basta"), row("x = 2"), row("x = 2 + 0"), row("Fim da ideia")];
  const plan = lesson(rows), gap = (i) => ({ motivo: "repete", line: rows[i].kind + ":" + rows[i].ink.toLowerCase(), drop: true });
  const key = (r) => ({ ...r });
  return import("./progress.js").then(({ key: id }) => {
    const drop = (...at) => settle(plan, at.map((i) => ({ ...gap(i), line: id(rows[i]) })), null).plan;
    assert.deepEqual(inks(drop(2)), ["A", "O visor não basta", "x = 2", "x = 2 + 0", "Fim da ideia"]);
    assert.equal(drop(3), null, "conta não some");
    assert.equal(drop(5), null, "o fim não some");
    assert.equal(drop(0), null);
    void key;
  });
});
test("o leitor separa a repetição que tem algo novo da que não tem, e recusa pergunta de outra ideia", async () => {
  const rows = [row("Um"), row("Dois"), row("Três")];
  const gaps = await readAsLearner(async (_, b) => reply(mock.gaps(b, { 2: ["repete", []], 3: ["repete", [{ quadro: "outro", fala: "Só a parte nova." }]] }, { pergunta: { serve: "outra_ideia", nova: "E se dobrar?", resposta: "Quatro" } })), { question: "q", rows, check: "Quanto é 1 + 1?", expected: "2" }, 100);
  assert.equal(gaps[0].drop, true);
  assert.deepEqual([gaps[1].replace, gaps[1].quadro, gaps[1].fala], [true, "Três", "Só a parte nova."]);
  assert.equal(gaps.at(-1).nova, "E se dobrar?");
  assert.equal(fillGaps(lesson(rows), gaps.slice(0, 1)), null, "aula curta não encolhe");
});

test("a linha do resultado diz o resultado", () => {
  const say = (ink, speech, before) => { const r = { ...row(ink, speech, "math", "result") }; voiceResult(r, before && row(before, "", "math")); return r.speech; };
  assert.match(say("d = 96\\,\\text{m}", "Multiplicamos 12 metros por segundo por 8 segundos.", "d = 12\\,\\text{m/s}\\,(8\\,\\text{s})"), /96/);
  assert.match(say("\\frac{-25}{-5} = 5\\,\\text{s}", "Dividimos menos 25 por menos 5; os sinais se cancelam."), /O resultado é/);
  for (const s of ["Dividindo 25 por 5, o tempo é 5 segundos.", "O trem para em 5 segundos."]) assert.equal(say("\\frac{25}{5} = 5\\,\\text{s}", s), s);
});
test("palavras dentro da fórmula não se colam, em qualquer frase", () => {
  const plain = (s) => typeset(s).replace(/\\text\{([^{}]*)\}/g, "$1").replace(/\\ /g, " ");
  assert.match(plain("5\\ \\text{s} é o tempo calculado para o trem parar"), /5 s é o tempo calculado para o trem parar/);
  assert.match(plain("d(t)=t^2, com d em metros e t em segundos"), /com d em metros e t em segundos/);
  assert.match(plain("\\text{em} \\text{metros}"), /em metros/);
  assert.equal(typeset("E = m g h"), "E = m g h");
  assert.equal(typeset("a + b = c"), "a + b = c");
});

// O que já começou não abre de novo.
test("dúvida, continuação, conserto e caso novo num exercício não reabrem o enunciado", async () => {
  const going = { tarefa, step: { speech: "O trem para em 5 segundos.", id: "s" }, visible: [[1, "math", "t = \\frac{25}{5}"], [2, "math", "t = 5"]], progress: { goal: "questão 8" } };
  for (const extra of [{}, { step: undefined }, { visible: [] }]) {
    const x = await exercise({}, { ...going, ...extra });
    assert.ok(!x.calls.some(([n]) => n === "exercise_opening"), JSON.stringify(Object.keys(extra)));
  }
});
test("preço fixo ao lado de um que cresce continua sendo o preço fixo", () => {
  const rows = [row("Plano A: 50 reais por mês"), row("Plano B: 2 reais por ligação"), row("Com 25 ligações empatam")];
  const plan = lesson(rows);
  const reta = (texto) => ({ tipo: "reta", a: 2, b: 0, n: 0, texto });
  paintFigures(plan, compileFigures([{ linha: 1, ...mock.figure("poly", { values: [0, 0, 50] }) }, { linha: 2, ...mock.figure("mesma", { marcas: [reta("")] }) }], rows, "50 e 2", 0, null));
  assert.deepEqual(plan.sequence[0].rows[0].aid.values, [0, 0, 50]);
  const named = lesson(rows);
  paintFigures(named, compileFigures([{ linha: 1, ...mock.figure("poly", { values: [0, 0, 50], marcas: [reta("plano B")] }) }], rows, "50 e 2", 0, null));
  assert.deepEqual(named.rows[0].aid.values, [0, 0, 50]);
});
test("posição, carga, saldo e ângulo têm o lado negativo; preço e idade não", () => {
  const at = (x) => begins({ variant: "poly", labels: [], values: [1, 0, 0], axes: [x, "y"] }, [], -3);
  for (const x of ["x (m)", "elongação (cm)", "carga (μC)", "saldo (R$)", "ângulo (°)", "altitude (km)", "profundidade (m)"]) assert.equal(at(x), -3, x);
  for (const x of ["tempo", "tempo de deslocamento (s)", "massa (kg)", "preço (R$)", "número de ligações"]) assert.equal(at(x), 0, x);
});
test("repetição nunca leva embora cabeçalho de letra, passo de conta nem número que alguém usa", async () => {
  const { key } = await import("./progress.js");
  const rows = [row("O carro sai de 0"), row("a) velocidade depois de 2 s"), row("Depois de 1 s: 25 - 5 = 20 m/s", "x", "text"), row("Sobram 20 m/s"), row("Agora a freada termina"), row("Fim")];
  const drop = (i, block) => settle(lesson(rows, block), [{ motivo: "repete", line: key(rows[i]), drop: true }], null).plan;
  assert.equal(drop(1, "solve"), null);
  assert.equal(drop(2, "solve"), null);
  assert.ok(drop(4, "solve"));
});
test("a fala que já afirma um valor não ganha outro", () => {
  const say = (ink, speech, before) => { const r = { ...row(ink, speech, "math", "result") }; voiceResult(r, before && row(before, "", "math")); return r.speech; };
  for (const [ink, s, before] of [["x = -3", "O x vale menos 3.", "x = \\frac{-9}{3}"], ["T = -4", "A temperatura chega a menos 4 graus.", "T = 6 - 10"], ["d = 60\\,\\text{km}", "Em 1 hora, ele percorre 60 quilômetros.", "d = 60 \\cdot 1"], ["x = 2", "O x vale 3.", "x = \\frac{6}{3}"]]) assert.equal(say(ink, s, before), s);
});
test("palavra curta fica em texto; a, e, o seguidos de sinal são letras da conta", () => {
  const plain = (s) => typeset(s).replace(/\\text\{([^{}]*)\}/g, "“$1”").replace(/\\ /g, " ").replace(/\s+/g, " ");
  assert.match(plain("Se x = 2"), /“Se” x = 2/);
  assert.match(plain("lado a = 5 cm"), /“lado” a = 5/);
  assert.match(plain("para a = 2 e b = 3"), /“para” a = 2 “e” b = 3/);
  assert.match(plain("de 0 a 10 s"), /“de” 0 “a” 10/);
  assert.match(plain("i = 5% ao ano"), /5% “ao ano”|5\\% “ao ano”/);
});

// A aula não morre por causa de um trecho.
const history = ["A corte chega ao Rio", "Os portos se abrem", "Comerciantes ganham espaço", "Lisboa perde rendas", "Uma revolução no Porto", "As Cortes cobram a volta", "Dom Pedro fica no Brasil", "O Brasil se separa"];
async function taught({ script = {}, context = {}, question = "Por que o Brasil quis ficar independente?", lecture, fact_check, review, lesson_mend, opening = {}, ...over } = {}) {
  const calls = [], packets = [];
  let written = 0;
  const call = async (path, b, timeout, delta) => {
    if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "text", direction: over.direction || "lesson", effort: "low", format: "explain", stage: "start" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
    const name = b.text.format.name, input = typeof b.input === "string" ? JSON.parse(b.input) : {};
    calls.push([name, b, input]);
    if (name === "lecture") {
      const lines = (lecture || (() => history))(written++, input);
      const d = { ...(b.text.format.schema.properties.roteiro ? { roteiro: mock.script(script) } : {}), rows: lines.map((ink) => ({ role: ink === over.key ? "result" : "example", kind: over.math && /=/.test(ink) ? "math" : "text", ink, speech: over.math && /=/.test(ink) ? "Fazemos mais esta conta com cuidado." : "Uma explicação sobre " + ink.toLowerCase() + ".", antes: [over.before?.[ink] || ""].flat()[0], resposta: [over.before?.[ink]].flat()[1] || "" })), check: "", answer: "" };
      delta(JSON.stringify(d));
      return reply(d);
    }
    if (name === "lesson_path") return reply({ passos: opening.passos || [] });
    if (name === "lesson_opening") return reply(mock.opening(opening));
    if (name === "script_check") { const d = over.plan ? over.plan(input, calls) : mock.plan(); delta?.(JSON.stringify(d)); return reply(d); }
    if (name === "opening_check") return reply({ motivo: "", veredito: "ok" });
    if (name === "fact_check") return reply(fact_check ? fact_check(b, input) : mock.facts(b));
    if (name === "learner_gaps") return reply(mock.gaps(b, {}, { razao: over.where?.(input, b) }));
    if (name === "lesson_reason") return reply(over.reason || {});
    if (name === "reason_check") return reply({ sei: "", responde: (Array.isArray(over.answers) ? over.answers.shift() : over.answers) || "causa", verdade: "certo" });
    if (name === "lesson_figures") return reply(mock.figures(b));
    if (name === "lesson_mend") return reply({ linhas: lesson_mend ? lesson_mend(input) : [] });
    if (name === "review") {
      const falas = Object.fromEntries(Object.keys(b.text.format.schema.properties.falas?.properties || {}).map((k) => [k, "ok"]));
      const bad = review?.(input, falas);
      return reply({ conclusion: "", falha: bad ? "speech" : "none", review: bad ? "hold" : "alternative", consistency: bad ? "error" : "consistent", coverage: "covered", falas });
    }
    return reply(mock.sound(b));
  };
  const out = await teachTurn(call, question, { settings: { grade: 8 }, blocks: true, coordinated: true, ...context }, {}, new AbortController().signal, [], (p) => p.mode === "step" && packets.push(structuredClone(p)), () => {}, true);
  return { out, calls, packets, inks: packets.map((p) => p.head.rows[0].ink) };
}
test("trecho com fato falso é escrito de novo, por outro, e a aula chega ao fim", async () => {
  const wrong = "Lisboa perde rendas";
  const x = await taught({
    key: wrong, // uma linha de que as seguintes dependem não pode só sumir
    lecture: (n, input) => (n ? ["Lisboa deixa de cobrar sozinha", "Uma revolução no Porto", "As Cortes cobram a volta", "O Brasil se separa"] : history),
    fact_check: (b, input) => mock.facts(b, Object.fromEntries(mock.names(b).filter((k) => input.linhas[+k.slice(5) - 1].quadro === wrong).map((k) => [k.slice(5), { quadro: "", fala: "" }]))),
  });
  assert.equal(x.out.review.status, "accepted", JSON.stringify(x.out.review));
  const all = [...x.inks, ...[x.out.plan, ...x.out.plan.sequence].map((p) => p.rows[0]?.ink)];
  assert.ok(!all.includes(wrong));
  assert.ok(all.includes("O Brasil se separa"));
  const second = x.calls.filter(([n]) => n === "lecture")[1][2];
  assert.ok(second.jaDito.length >= 2 && second.recusado.linhas.some((l) => l.quadro === wrong), "quem reescreve sabe o que foi dito e o que foi recusado");
});
test("o que foi aprovado antes da linha duvidosa vai ao ar, e a aula continua dali", async () => {
  // A linha recusada é a quarta: as de antes não têm culpa.
  const wrong = "As Cortes cobram a volta";
  const x = await taught({
    key: wrong,
    lecture: (n) => (n ? ["As Cortes querem Dom Pedro em Lisboa", "Dom Pedro fica no Brasil", "O Brasil se separa", "O imperador é coroado"] : history),
    fact_check: (b, input) => mock.facts(b, Object.fromEntries(mock.names(b).filter((k) => input.linhas[+k.slice(5) - 1].quadro === wrong).map((k) => [k.slice(5), { quadro: "", fala: "" }]))),
  });
  assert.equal(x.out.review.status, "accepted");
  const all = [...new Set([...x.inks, ...[x.out.plan, ...x.out.plan.sequence].map((p) => p.rows[0]?.ink)])];
  assert.ok(!all.includes(wrong) && all.includes("Uma revolução no Porto") && all.includes("O Brasil se separa"), all.join(" | "));
  const second = x.calls.filter(([n]) => n === "lecture")[1][2];
  assert.equal(second.jaDito.at(-1).quadro, "Uma revolução no Porto", "quem continua sabe até onde a aula foi");
  assert.equal(second.recusado.linhas[0].quadro, wrong);
  assert.equal(new Set(all).size, all.length);
});
test("a conta recusada recomeça do princípio, e não do meio", async () => {
  const rows = ["O carro anda 60 km em cada hora", "São três horas de estrada", "Cada hora soma outros 60 km", "d = 60 \\cdot 3", "d = 190", "Então a viagem tem 190 km", "Isso vale para qualquer tempo", "O tempo muda e a distância acompanha"];
  const x = await taught({
    question: "Como se calcula a distância de uma viagem?", math: true,
    lecture: (n) => (n ? ["d = 60 \\cdot 3 = 180", "A viagem tem 180 km", "Com mais tempo a distância cresce", "Quem dirige calcula a chegada assim"] : rows),
    fact_check: (b, input) => mock.facts(b, Object.fromEntries(mock.names(b).filter((k) => /190/.test(input.linhas[+k.slice(5) - 1].quadro)).map((k) => [k.slice(5), { quadro: "", fala: "" }]))),
  });
  const all = [...x.inks, ...[x.out.plan, ...x.out.plan.sequence].map((p) => p.rows[0]?.ink || "")];
  assert.ok(!all.some((t) => /190/.test(t)), all.join(" | "));
  const second = x.calls.filter(([n]) => n === "lecture")[1]?.[2];
  assert.equal(second?.jaDito.at(-1).quadro, "Cada hora soma outros 60 km");
});
test("a aula que caiu antes da primeira linha recomeça com o plano que já tinha sido lido", async () => {
  const over = { question: "Por que o Brasil virou um império?" };
  const first = await taught({ ...over, lecture: () => ["Uma frase falsa", "Outra frase falsa", "Mais uma frase falsa", "A última frase falsa"], fact_check: (b) => mock.facts(b, Object.fromEntries(mock.names(b).map((k) => [k.slice(5), { quadro: "", fala: "" }]))) });
  assert.ok(first.inks.length < 2);
  const again = await taught(over), writes = again.calls.filter(([n]) => n === "lecture");
  assert.ok(writes[0][2].roteiro?.casos.length >= 3 && !again.calls.some(([n]) => n === "script_check"), "não pensa tudo de novo");
  assert.equal(again.out.review.status, "accepted");
  const third = await taught(over);
  assert.ok(!third.calls.filter(([n]) => n === "lecture")[0][2].roteiro, "vale uma vez");
});
test("a causa da aula é escrita à parte, conferida, e entra uma vez, onde o leitor sente falta dela", async () => {
  const reason = { duvida: "Por que o Brasil não aceitou voltar a ser colônia?", razao: "", caso: "", quadro: "Quem lucrava com os portos abertos perderia tudo", fala: "Se o Brasil voltasse a ser colônia, só Lisboa poderia comprar daqui, e os comerciantes do Rio perderiam os fregueses que tinham ganhado." };
  const where = (input) => { const at = input.linhas.find((l) => l.quadro === "As Cortes cobram a volta"); return at ? { ja_dita: "nao", antes_de: "linha" + at.n } : { ja_dita: "nao", antes_de: "nenhuma" }; };
  const told = (x) => { const all = [...x.inks, ...[x.out.plan, ...x.out.plan.sequence].map((p) => p.rows[0]?.ink)]; return [...new Set(all)]; };
  const x = await taught({ reason, where });
  const lines = told(x), at = lines.indexOf(reason.quadro);
  assert.ok(at > 0 && lines[at + 1] === "As Cortes cobram a volta", lines.join(" | "));
  const reads = x.calls.filter(([n]) => n === "learner_gaps").map(([, , i]) => i);
  assert.ok(reads.some((i) => i.razaoPronta?.quadro === reason.quadro));
  // Dita uma vez, ninguém mais pergunta por ela.
  assert.ok(reads.slice(reads.findIndex((i) => i.razaoPronta && i.linhas.some((l) => l.quadro === "As Cortes cobram a volta")) + 1).every((i) => !i.razaoPronta));
  // Se não responde à causa, ou se a aula já a disse, nada entra.
  assert.ok(!told(await taught({ reason, where, answers: "repete" })).includes(reason.quadro));
  // Recusada uma vez, é escrita de novo por quem sabe o que faltou.
  const again = await taught({ reason, where, answers: ["repete", "causa"] }), asks = again.calls.filter(([n]) => n === "lesson_reason").map(([, , i]) => i);
  assert.ok(told(again).includes(reason.quadro) && asks.length === 2 && !asks[0].recusada && asks[1].recusada.quadro === reason.quadro);
  // Só vale como dita se a linha tem mesmo as palavras dela. A que só dá o nome não tem, e a causa entra antes.
  const names = await taught({ reason, where: (input) => { const at = input.linhas.find((l) => l.quadro === "Uma revolução no Porto"); return { ja_dita: at ? "linha" + at.n : "nao", antes_de: "nenhuma" }; } });
  assert.equal(told(names)[told(names).indexOf(reason.quadro) + 1], "Uma revolução no Porto", told(names).join(" | "));
  const said = { ...reason, quadro: "Comerciantes ganham espaço e temem perder" };
  const already = await taught({ reason: said, where: (input) => { const at = input.linhas.find((l) => l.quadro === "Comerciantes ganham espaço"); return { ja_dita: at ? "linha" + at.n : "nao", antes_de: "nenhuma" }; } });
  assert.ok(!told(already).includes(said.quadro));
  // A linha que dizia a causa era falsa e saiu. A causa certa ainda falta.
  const wrong = "Comerciantes ganham espaço";
  const y = await taught({
    reason,
    where: (input) => { const at = input.linhas.find((l) => l.quadro === wrong); return at ? { ja_dita: "linha" + at.n, antes_de: "nenhuma" } : where(input); },
    fact_check: (b, input) => mock.facts(b, Object.fromEntries(mock.names(b).filter((k) => input.linhas[+k.slice(5) - 1].quadro === wrong).map((k) => [k.slice(5), { quadro: "", fala: "" }]))),
  });
  assert.ok(!told(y).includes(wrong) && told(y).includes(reason.quadro), told(y).join(" | "));
});
test("alarme falso do revisor rápido não derruba o trecho que o leitor melhor confirmou", async () => {
  const x = await taught({ review: (input, falas) => { const k = Object.keys(falas)[0]; if (JSON.stringify(input.controle).includes("Uma revolução no Porto")) return (falas[k] = "erro"); } });
  assert.equal(x.out.review.status, "accepted");
  assert.equal(x.calls.filter(([n]) => n === "lecture").length, 1, "nem precisa escrever de novo");
});
test("o caminho em degraus é conhecido desde a primeira linha", async () => {
  const passos = [{ pedido: "Explique derivada", nome: "a derivada" }, { pedido: "Explique integral", nome: "a integral" }];
  const x = await taught({ question: "Me explica derivada para eu entender integral do zero", opening: { passos } });
  assert.equal(x.packets[0].head.path.passos.length, 2);
  assert.equal(x.packets[0].head.path.at, 0);
});
test("aula interrompida pela metade continua do ponto em que parou, no mesmo degrau, em trechos", async () => {
  const passos = [{ pedido: "Explique derivada", nome: "a derivada" }, { pedido: "Explique integral", nome: "a integral" }];
  const x = await taught({ direction: "next", question: "Continue exatamente de onde a explicação parou, sem repetir o que já está no quadro. O pedido é: derivada", context: { begun: true, path: { passos, at: 0 }, step: { speech: "a", id: "s" }, visible: [[1, "text", "A corte chega ao Rio"], [2, "text", "Os portos se abrem"]] } });
  assert.equal(x.out.review.status, "accepted", JSON.stringify(x.out.review));
  assert.ok(!x.calls.some(([n]) => ["lesson_opening", "board", "independent_solution"].includes(n)));
  const author = x.calls.find(([n]) => n === "lecture")[2];
  assert.deepEqual(author.jaDito.map((l) => l.quadro), ["A corte chega ao Rio", "Os portos se abrem"]);
  assert.ok(!x.inks.includes("A corte chega ao Rio"), "o que já está na lousa não volta");
  assert.equal([x.out.plan, ...x.out.plan.sequence].at(-1).path.at, 0);
});
test("outra letra da mesma questão abre pelo que ela pede; dúvida nela não", async () => {
  const { scoped } = await import("./task.js");
  const seen = (parte) => scoped({ visible: [[1, "math", "t = 5", tarefa.id, "a"]], step: { speech: "x" }, progress: { goal: "g" } }, { tarefa: { ...tarefa, parte } });
  assert.equal(seen("b").outraLetra, true);
  assert.equal(seen("a").outraLetra, undefined);
  assert.deepEqual(seen("b").visible, [[1, "math", "t = 5"]], "o que se achou na letra anterior continua à vista");
  const x = await exercise({}, seen("b"));
  assert.ok(x.calls.some(([n]) => n === "exercise_opening"));
});
test("a mesma conta em outra grafia é a mesma linha; contas parecidas não são", async () => {
  const { key } = await import("./progress.js");
  const k = (ink) => key(row(ink, "x", "math"));
  assert.equal(k("t = \\frac{-25\\ \\text{m/s}}{-5\\ \\text{m/s}^{2}}"), k("t = (-25 m/s) \\div (-5 m/s^{2})"));
  assert.equal(k("2 \\cdot 3 = 6"), k("2 \\times 3 = 6"));
  assert.equal(k("v = 2{,}5\\,\\text{m/s}"), k("v = 2,5 m/s"));
  for (const [a, b] of [["(-2)^2 = 4", "-2^2 = -4"], ["\\frac{a + b}{c}", "a + b/c"], ["f(2) = 4", "f2 = 4"], ["2(3 + 4)", "23 + 4"], ["\\frac{1}{2} x", "\\frac{1}{2x}"]]) assert.notEqual(k(a), k(b), a);
});
const raciocinio = {
  ideia: "perde 5 a cada segundo",
  passos: [["Depois de 1 s: 20 m/s", "Em um segundo ele perde 5 e fica com 20."], ["Depois de 2 s: 15 m/s; depois de 3 s: 10 m/s", "A cada segundo saem mais 5."], ["Depois de 5 s ele para", "Seguindo assim, em 5 segundos não sobra velocidade."]].map(([quadro, fala], i) => ({ antes: i === 1 ? "Quanto ele terá depois de 2 segundos?" : "", quadro, fala })),
};
const formula = [solved[0], ...solved.slice(2)];
const both = {
  board: () => reply({ mode: "more", target: -1, raciocinio, rows: formula, check: "", answer: "" }),
  independent_solution: () => reply({ state: "answer", raciocinio, checks: [], ask: "", check: "", answer: "", steps: formula.map(({ ink, ...r }) => ({ ...r, line: ink })) }),
};
for (const choice of ["draft", "alternative"])
  test("o exercício é pensado até a resposta antes da fórmula, seja de quem for a versão: " + choice, async () => {
    const x = await exercise({ ...both, review: (b) => reply({ conclusion: "", falha: "none", review: b.text.format.schema.properties.review.enum.includes(choice) ? choice : "alternative", consistency: "consistent", coverage: "covered", falas: Object.fromEntries(Object.keys(b.text.format.schema.properties.falas?.properties || {}).map((k) => [k, "ok"])) }) });
    const steps = [x.out.plan, ...x.out.plan.sequence], ink = steps.map((p) => p.rows[0].ink);
    assert.deepEqual(ink.slice(1, 4), raciocinio.passos.map((p) => p.quadro), ink.join(" | "));
    assert.ok(ink.findIndex((s) => /frac/.test(s)) > 3, "a fórmula resume o que já foi feito");
    // Antes da linha que mostra 15, ele arrisca.
    const at = ink.indexOf(raciocinio.passos[1].quadro);
    assert.equal(steps[at - 1].pause, raciocinio.passos[1].antes);
    assert.match(steps[at - 1].guess, /15|Depois de 2 s/);
    assert.ok(!steps[at].pause, "sem duas perguntas seguidas");
    assert.ok(!JSON.stringify(x.out.plan).includes("raciocinio") && !/"antes"/.test(JSON.stringify([x.out.plan, x.packets])), "a página não recebe o bastidor");
  });
test("sem passos, ou com um só, a resolução continua como o autor escreveu", async () => {
  for (const passos of [[], raciocinio.passos.slice(0, 1), [{ quadro: "", fala: "" }, { quadro: "Quanto sobra?", fala: "Quanto sobra?" }]]) {
    const x = await exercise({ board: () => reply({ mode: "more", target: -1, raciocinio: { ...raciocinio, passos }, rows: solved, check: "", answer: "" }) });
    assert.ok(!JSON.stringify(x.out.plan).includes("Depois de 2 s"));
  }
});
test("a pergunta nasce com a linha que a responde, nunca entrega a resposta e não chega tarde", async () => {
  const { riskedAt } = await import("./cadence.js");
  const rows = (antes, at = 3) => ["Bicicleta", "5 m/s entre 2 e 3 s", "4,5 m/s entre 2 e 2,5 s", "4,1 m/s entre 2 e 2,1 s", "Chega a 4"].map((ink, i) => ({ ...row(ink), ...(i === at ? { antes } : {}) }));
  const r = riskedAt(rows("Qual vai ser a próxima média?"));
  assert.equal(r.at, 2);
  assert.equal(riskedAt(rows("Qual vai ser a próxima média?"), 3), null, "a linha já foi dita");
  assert.equal(riskedAt(rows("Qual vai ser?", 1)), null, "ainda não há com que arriscar");
  assert.equal(riskedAt(rows("Entendeu")), null);
  const one = [row("Trem a 25 m/s"), row("Depois de 1 s: 20 m/s"), { ...row("Agora são 15 m/s"), antes: "Quanto ele tem agora?", resposta: "15 m/s" }];
  assert.equal(riskedAt(one).guess, "15 m/s");
  assert.equal(riskedAt([...one.slice(0, 2), { ...one[2], antes: "Serão 15 m/s?", resposta: "15 m/s" }]), null, "a pergunta diz a resposta");
  const fact = [row("Lisboa exige a volta"), row("Os comerciantes temem perder os portos"), { ...row("Dom Pedro decide ficar no Rio"), antes: "Pedro obedeceu à ordem de voltar?" }];
  assert.deepEqual([riskedAt(fact).at, riskedAt(fact).guess], [1, "Dom Pedro decide ficar no Rio"]);
});
test("na explicação em trechos o palpite aparece uma vez, na linha antes do caso", async () => {
  const lines = ["A bicicleta acelera", "De 2 a 3 s a média é 5", "De 2 a 2,5 s a média é 4,5", "De 2 a 2,1 s a média é 4,1", "Vai chegando a um valor", "Esse valor é a velocidade no instante", "Ele tem nome", "Isso aparece no carro"];
  const calls = [];
  void calls;
  const x = await taught({ lecture: () => lines, question: "O que é derivada?", before: { [lines[3]]: "Se eu encurtar mais, a média vai para quanto?" } });
  assert.ok(!/"antes"/.test(JSON.stringify([x.packets, x.out.plan])));
  const all = [...x.packets.map((p) => p.head), ...(x.out.plan.continuation.released === x.packets.length ? [x.out.plan, ...x.out.plan.sequence].slice(x.packets.length) : [])];
  const with_ = all.filter((p) => p.guess);
  assert.equal(with_.length, 1);
  assert.equal(with_[0].rows[0].ink, lines[2]);
});
test("a tabela do tempo recebe cada fato na linha em que ele é contado", async () => {
  const { ownEvent } = await import("./storyboard.js");
  assert.equal(ownEvent("Em setembro de 1822, D. Pedro declarou o Brasil independente."), "set 1822|D. Pedro declarou o Brasil independente");
  assert.equal(ownEvent("Em 7 de setembro de 1822, a separação foi declarada"), "7 set 1822|A separação foi declarada");
  assert.equal(ownEvent("Em 5 s, a redução total é 25 m/s"), "");
  assert.equal(ownEvent("A corte chegou em 1808"), "");
  assert.equal(ownEvent("Em 1914-1918, a Primeira Guerra muda a Europa"), "1914-1918|A Primeira Guerra muda a Europa");
  assert.equal(ownEvent("Após 1822, decisões brasileiras continuaram em disputa"), "após 1822|Decisões brasileiras continuaram em disputa");
  for (const x of ["1822 - 1808 = 14 anos de diferença", "Em 1821, deputados portugueses exigiram a volta de D. Pedro para retomar o comando"]) assert.equal(ownEvent(x), "", "conta não é fato, e fato não se corta: " + x);
  const rows = [row("Em 1808, a corte portuguesa chegou ao Rio"), row("Em 1821, Lisboa exigiu a volta de D. Pedro"), row("Os comerciantes não queriam perder os portos"), row("Em setembro de 1822, D. Pedro declarou a independência")];
  const plan = lesson(rows);
  paintFigures(plan, compileFigures([{ linha: 1, ...mock.figure("timeline", { rotulos: ["1808|Corte no Rio", "1821|Exigências de Lisboa"], marcas: [{ tipo: "mostrar", a: 0, b: 0, n: 1, texto: "" }] }) }], rows, "", 0, null));
  assert.deepEqual([plan, ...plan.sequence].map((p) => p.rows[0].aid.labels), [["1808|Corte no Rio"], ["1808|Corte no Rio", "1821|Exigências de Lisboa"], ["1808|Corte no Rio", "1821|Exigências de Lisboa"], ["1808|Corte no Rio", "1821|Exigências de Lisboa", "set 1822|D. Pedro declarou a independência"]]);
});
test("o gráfico alcança o valor que a questão pede", () => {
  const rows = [row("O carro sai do repouso"), row("v(t) = 3t")];
  const plan = lesson(rows);
  paintFigures(plan, compileFigures([{ linha: 2, ...mock.figure("poly", { values: [0, 3, 0], eixos: "tempo (s)|velocidade (m/s)", marcas: [{ tipo: "ponto", a: 1, b: 0, n: 0, texto: "" }] }) }], rows, "Qual é a velocidade depois de 8 s?", 0, null));
  assert.ok(plan.sequence[0].rows[0].aid.window[1] >= 8);
  // Uma pedra não continua caindo abaixo do chão porque a questão cita 20 s.
  const fall = [row("A pedra cai"), row("h(t) = 45 - 5t^{2}")], p = lesson(fall);
  paintFigures(p, compileFigures([{ linha: 2, ...mock.figure("poly", { values: [-5, 0, 45], eixos: "tempo (s)|altura (m)" }) }], fall, "O relógio marcou 20 s", 0, null));
  assert.ok(p.sequence[0].rows[0].aid.window[1] < 8);
});
test("fecho que o aluno já sabia é trocado; resultado nunca é", async () => {
  const rows = [row("Um"), row("Dois"), row("Três"), row("Hoje os dois países têm governos separados")];
  const ask = (r) => readAsLearner(async (_, b) => reply({ ...mock.gaps(b), fim: { ja_sabia: "isso", sentido: "obvio", quadro: "O 7 de setembro é feriado por essa decisão", fala: "É o dia em que ele rompeu com Lisboa." } }), { question: "q", rows: r }, 100);
  const [gap] = await ask(rows);
  assert.equal(gap.replace, true);
  assert.equal(inks(fillGaps(lesson(rows), [gap])).at(-1), "O 7 de setembro é feriado por essa decisão");
  const result = [...rows.slice(0, 3), row("t = 5", "São 5.", "math", "result")];
  assert.equal((await ask(result))[0].last, true);
  assert.equal((await ask([...rows.slice(0, 3), row("O trem para depois de 5 s")]))[0].last, true, "a linha que traz a resposta fica");
});
test("a tabela inteira não entrega a resposta antes da linha dela", async () => {
  const { unspoiled } = await import("./aid.js");
  const rows = [row("Trem a 25 m/s"), row("Depois de 1 s: 20 m/s", "Fica com vinte."), row("Depois de 2 s: 15 m/s", "Fica com quinze."), row("Depois de 5 s: 0 m/s", "Não sobra nada.")];
  const at = (i) => unspoiled({ kind: "table", labels: ["t", "v"], values: [], variant: "0|25;1|20;2|15;5|0" }, rows, i, "Um trem a 25 m/s perde 5 por segundo").spec.variant;
  assert.deepEqual([0, 1, 2, 3].map(at), ["0|25;1|?;2|?;5|?", "0|25;1|20;2|?;5|?", "0|25;1|20;2|15;5|?", "0|25;1|20;2|15;5|0"]);
});
test("conta dentro de frase é conferida como as outras", async () => {
  const { inspectSteps } = await import("./claims.js");
  const ok = (ink) => inspectSteps(lesson([row("Dados"), row(ink, "Fala.", "text")])).every((x) => x.ok);
  const alert = (ink) => inspectSteps(lesson([row("Dados"), row(ink, "Fala.", "text")])).some((x) => x.conferir);
  for (const x of ["Depois de 1 s: 25 - 5 = 19 m/s", "Cada um recebe 12 ÷ 4 = 4 balas"]) assert.ok(alert(x), x);
  // Só um aviso: a frase pode mudar o sentido da conta.
  for (const x of ["17 balas: 17 ÷ 5 = 3 e sobram 2", "O dobro de 3 + 1 = 7"]) assert.ok(ok(x), x);
  for (const x of ["Depois de 1 s: 25 - 5 = 20 m/s", "Cada um recebe 12 ÷ 4 = 3 balas", "De 15 a 20 = 5 dias", "A soma x + 3 + 2 = 5"]) assert.ok(ok(x) && !alert(x), x);
});
test("se a linha da resposta é corrigida, o palpite vale pelo valor corrigido", async () => {
  const lines = ["A bicicleta acelera", "De 2 a 3 s a média é 5", "De 2 a 2,5 s a média é 4,5", "No último trecho a média é 4,1", "Vai chegando a um valor", "Esse valor é a velocidade no instante", "Ele tem nome", "Isso aparece no carro"];
  const x = await taught({ lecture: () => lines, question: "O que é derivada?", before: { [lines[3]]: ["Se eu encurtar mais, a média vai para quanto?", "4,1"] }, fact_check: (b, input) => mock.facts(b, Object.fromEntries(mock.names(b).filter((k) => /4,1/.test(input.linhas[+k.slice(5) - 1].quadro)).map((k) => [k.slice(5), { quadro: "No último trecho a média é 4,3", fala: "A conta certa dá isto." }]))) });
  const all = [...x.packets.map((p) => p.head), ...[x.out.plan, ...x.out.plan.sequence].slice(x.packets.length)];
  const i = all.findIndex((p) => p.guess);
  // A resposta escrita era a do valor antigo. Ninguém é julgado por ela.
  const { answers } = await import("./answers.js");
  for (const s of ["4,1", "4,3", "5"]) assert.equal(answers(s, all[i].guess), null, s);
  assert.match(all[i + 1].rows[0].ink, /4,3/);
});
test("aula com muitas contas vai até o fim do professor: abre a primeira de cada tipo e as outras cabem numa linha", async () => {
  const at = [1, 2, 1.5, 1.1, 1.01], br = (n) => String(Number(n.toFixed(4))).replace(".", "{,}");
  const lines = ["A bola sobe e perde velocidade", ...at.map((t) => `h(${br(t)}) = 4 \\cdot ${br(t)} - ${br(t)}^{2} = ${br(4 * t)} - ${br(t * t)} = ${br(4 * t - t * t)}`), ...at.slice(1).map((t) => `\\frac{${br(4 * t - t * t)} - 3}{${br(t)} - 1} = ${br((4 * t - t * t - 3) / (t - 1))}`), "As médias chegam perto de 2", "Esse valor é a velocidade no instante", "A derivada é o nome dele", "O velocímetro mostra isso"];
  const x = await taught({ lecture: () => lines, question: "O que é derivada?", math: true });
  assert.equal(x.out.review.status, "accepted", JSON.stringify(x.out.review));
  const released = x.out.plan.continuation.released, all = [...x.packets.map((p) => p.head), ...[x.out.plan, ...x.out.plan.sequence].slice(released)];
  const seen = all.map((p) => p.rows[0]?.ink || "");
  assert.ok(seen.includes("O velocímetro mostra isso"), "a última linha do professor está na aula: " + seen.length);
  const opened = (t) => seen.filter((s) => s.includes(`4 \\cdot ${br(t)}`)).length;
  assert.ok(opened(1) >= 1 && seen.some((s) => /4 - 1/.test(s)), "a primeira é aberta");
  assert.equal(seen.filter((s) => s.startsWith("h(1{,}1)")).length, 1, "as outras, numa linha só");
  assert.ok(seen.find((s) => s.startsWith("h(1{,}1)")).endsWith("3{,}19"));
  assert.ok(!/"(?:closed|vale|antes|long)"/.test(JSON.stringify([x.packets, x.out.plan])));
});
test("a página aceita uma aula com mais de vinte linhas", async () => {
  const { stepFeed } = await import("./step-feed.js");
  const feed = stepFeed(), parts = [lesson(Array.from({ length: 30 }, (_, i) => row("Linha número " + i, "Fala " + i + ".")))].flatMap((p) => [p, ...p.sequence]).map(({ sequence, ...p }) => ({ ...p, evidence: "revisao" }));
  parts.forEach((head, index) => feed.accept({ index, head: structuredClone(head) }));
  assert.ok(await feed.slot(29).promise);
});
test("fórmula sem número é fórmula; frase com igual não é", async () => {
  const { typed } = await import("./claims.js");
  for (const s of ["v_f = v_i + at", "V = P − D", "h(t) = vt - g/a"]) assert.equal(typed(s).kind, "math", s);
  for (const s of ["Valor pago = preço − desconto", "densidade = massa/volume", "A área é igual ao lado", "go = ir", "I = eu", "é = ê", "N + V = SN"]) assert.equal(typed(s).kind, "text", s);
});
test("a resposta do palpite é o resultado que a lousa mostra, com sinal, mesmo repetido, e não um pedaço da conta", async () => {
  const { riskedAt } = await import("./cadence.js"), { answers } = await import("./answers.js"), { quantity } = await import("./answers.js");
  const ask = (rows) => riskedAt([row("Um"), row("Ana juntou 60 reais"), row("Beto guarda toda semana"), ...rows]);
  const q = "Quanto dá agora?";
  assert.equal(quantity(ask([{ ...row("V = 15 \\cdot 4 = 60"), antes: q, resposta: "60" }]).guess).value, 60);
  assert.equal(quantity(ask([{ ...row("T = 5 - 8 = -3"), antes: q, resposta: "-3" }]).guess).value, -3);
  assert.notEqual(answers("três", ask([{ ...row("T = 5 - 8 = -3"), antes: q, resposta: "-3" }]).guess), true);
  assert.equal(answers("três", ask([{ ...row("T = 5 - 8 = -3"), antes: q, resposta: "3" }]).guess), null, "sem o sinal não vale");
  for (const ink of ["x = \\pm 3", "p = \\frac{10}{20} = \\frac{1}{2}", "h = 5, b = 2"]) assert.equal(answers("três", ask([{ ...row(ink), antes: q, resposta: "3" }]).guess), null, ink);
  // Conta aberta em duas linhas: vale o fim da última, inclusive se ela foi corrigida.
  const two = (end) => [{ ...row("v = 10 \\cdot 3"), antes: q, resposta: "30 m/s", par: "a" }, { ...row("10 \\cdot 3 = " + end), par: "a" }];
  assert.equal(quantity(ask(two("30\\,\\text{m/s}")).guess).value, 30);
  assert.equal(quantity(ask(two("31\\,\\text{m/s}")).guess), null, "foi corrigida: ninguém julga");
  assert.equal(ask([row("10 + 10 + 10 = 30"), ...two("30")]), null, "a linha de antes já mostrou");
});
test("linha com dois dados ou com passo errado não é encurtada; conta recusada não conta como já aberta", async () => {
  const seq = async (ink) => (await import("./teaching.js")).sequence({ mode: "more", target: -1, check: "", answer: "", rows: [row("Dados"), { ...row(ink, "Uma explicação desta linha.", "math"), closed: true }] }, "evidence", { task: "lesson", stage: "start" }, {}, () => {});
  for (const ink of ["b = 3, h = 4 \\Rightarrow A = 12", "m = 2, v = 3, E = 9", "A = 2 \\cdot 3 + 4 = 5 + 4 = 10"]) assert.equal(inks(await seq(ink)).at(-1).replace(/\s/g, ""), ink.replace(/\s/g, ""), ink);
  assert.equal(inks(await seq("h = 4 \\cdot 2 - 1 = 8 - 1 = 7")).at(-1).replace(/\s/g, ""), "h=4\\cdot2-1=7");
  const conta = (n) => `h = 4 \\cdot ${n} - ${n}^{2} = ${4 * n} - ${n * n} = ${4 * n - n * n}`;
  const x = await taught({ math: true, question: "O que é altura?", key: conta(3), lecture: (n) => ["A bola sobe", conta(n ? 2 : 3), "Ela perde velocidade", "Depois ela para", "E começa a cair"], fact_check: (b, input) => mock.facts(b, Object.fromEntries(mock.names(b).filter((k) => /4 \\cdot 3|12 - 9|= 3$/.test(input.linhas[+k.slice(5) - 1].quadro)).map((k) => [k.slice(5), { quadro: "", fala: "" }]))) });
  const all = [...x.inks, ...inks(x.out.plan)];
  assert.ok(all.some((s) => /8 - 4/.test(s)), "a primeira que ele vê é aberta: " + all.join(" | "));
});
test("a cena e o caminho são pedidos ao mesmo tempo; se um falha, o outro ainda vale", async () => {
  const passos = [{ pedido: "Explique derivada", nome: "a derivada" }, { pedido: "Explique integral", nome: "a integral" }];
  const question = "Me explica derivada para eu entender integral do zero";
  const both = await taught({ question, opening: { passos } });
  assert.ok(both.calls.some(([n]) => n === "lesson_path") && !both.calls.find(([n]) => n === "lesson_opening")[1].text.format.schema.properties.passos);
  const noScene = await taught({ question, opening: { passos, quadro: "", fala: "" } });
  assert.equal(noScene.packets[0].head.path?.passos.length, 2, "sem cena, o caminho continua");
  assert.equal(noScene.out.review.status, "accepted");
});
test("a mesma fórmula com índice escrito de dois jeitos é uma linha só, e é fórmula", async () => {
  const { typed } = await import("./claims.js"), { key } = await import("./progress.js");
  for (const s of ["v=v_0+at", "v-v_0=at", "t=(v-v_0)/a", "A = πr²"]) assert.equal(typed(s).kind, "math", s);
  const k = (ink) => key(row(ink, "x", "math"));
  assert.equal(k("v=v_0+at"), k("v = v_{0} + at"));
  assert.equal(k("t=\\frac{v-v_0}{a}"), k("t = (v - v_{0}) / a"));
  // Fala que é só fórmula não vira "observe com calma": a linha não entra.
  const base = lesson([row("Um"), row("v = v_{0} + at", "Somamos o que ele ganha.", "math"), row("Três")]);
  assert.equal(fillGaps(base, [{ motivo: "passo", quadro: "v-v_0=at", fala: "v-v_0=at", line: key(base.sequence[0].rows[0]) }]), null);
});
test("voltar a uma questão marcada como animação resolve na lousa, passo a passo", async () => {
  const seen = [];
  const call = async (path, b) => {
    if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "motion", direction: "control", effort: "low", format: "brief", stage: "control" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
    seen.push([b.text.format.name, b]);
    throw Error("fim");
  };
  await teachTurn(call, "Volta para a questão oito, letra a.", { settings: { grade: 10 }, blocks: true, coordinated: true, canvas: true, dynamic: true, tarefa, chegou: true }, {}, new AbortController().signal, [], () => {}, () => {}, true).catch(() => {});
  assert.ok(seen.find(([n]) => n === "board")[1].text.format.schema.properties.raciocinio, "pensa antes da fórmula, como os outros");
});
test("cena recusada não deixa silêncio: a outra, pedida ao mesmo tempo, abre a aula", async () => {
  const seen = [];
  const call = async (path, b, timeout, delta) => {
    if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "text", direction: "lesson", effort: "low", format: "explain", stage: "start" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
    const name = b.text.format.name;
    seen.push([name, b]);
    if (name === "lesson_opening") return reply(mock.opening(/oficina/.test(b.instructions) ? { quadro: "O ciclista não sabe a velocidade de agora" } : { quadro: "Uma cena falsa" }));
    if (name === "opening_check") return reply({ motivo: "", veredito: /falsa/.test(b.input) ? "erro" : "ok" });
    throw Error("fim");
  };
  const packets = [];
  await teachTurn(call, "O que é derivada na prática?", { settings: { grade: 12 }, blocks: true, coordinated: true }, {}, new AbortController().signal, [], (p) => packets.push(p), () => {}, true).catch(() => {});
  assert.equal(packets.find((p) => p.mode === "step").head.rows[0].ink, "O ciclista não sabe a velocidade de agora");
});
test("com as duas cenas recusadas, uma terceira é escrita por quem sabe o motivo", async () => {
  const asked = [], go = async (third) => {
    asked.length = 0;
    const call = async (path, b) => {
      if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "text", direction: "lesson", effort: "low", format: "explain", stage: "start" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
      const name = b.text.format.name;
      if (name === "lesson_opening") return asked.push(JSON.parse(b.input)), reply(mock.opening({ quadro: asked.length > 2 ? third : "Uma cena falsa" }));
      if (name === "opening_check") return reply({ motivo: "a data não existe", veredito: /falsa/.test(b.input) ? "erro" : "ok" });
      throw Error("fim");
    };
    const packets = [];
    await teachTurn(call, "O que foi o modernismo no Brasil?", { settings: {}, blocks: true, coordinated: true }, {}, new AbortController().signal, [], (p) => packets.push(p), () => {}, true).catch(() => {});
    return packets.find((p) => p.mode === "step")?.head.rows[0].ink;
  };
  assert.equal(await go("O bonde passa em frente ao teatro"), "O bonde passa em frente ao teatro");
  assert.equal(asked.length, 3);
  assert.ok(!asked[0].recusadas && asked[2].recusadas.length === 2 && asked[2].recusadas[0].motivo === "a data não existe");
  assert.notEqual(await go("Outra cena falsa"), "Outra cena falsa");
  assert.equal(asked.length, 3, "não há quarta");
});
test("título entre asteriscos chega à lousa sem eles; multiplicação continua", async () => {
  const { tidy } = await import("./notation.js");
  assert.equal(tidy("Em *A Gare*, de Tarsila, e **Abaporu**."), "Em A Gare, de Tarsila, e Abaporu.");
  assert.equal(tidy("*Pauliceia Desvairada* saiu em 1922"), "Pauliceia Desvairada saiu em 1922");
  for (const same of ["2*3*4 = 24", "a*b*c", "2 * 3 * 4", "x^{*}", "5 * (2 + 3) * 4"]) assert.equal(tidy(same), same);
});
test("na tabela, o que vem depois da linha que ainda espera também espera", async () => {
  const { unspoiled } = await import("./aid.js");
  const rows = [row("Trem a 25 m/s"), row("Depois de 1 s: 20 m/s", "Fica com vinte."), row("Depois de 2 s: 15 m/s", "Fica com quinze."), row("Em 5 s ele para", "Não sobra velocidade.")];
  const at = (i) => unspoiled({ kind: "table", labels: ["t", "v"], values: [], variant: "0|25;1|20;2|15;3|10;5|0" }, rows, i, "Um trem a 25 m/s perde 5 por segundo").spec.variant;
  assert.deepEqual([0, 1, 2].map(at), ["0|25;1|?;2|?;3|?;5|?", "0|25;1|20;2|?;3|?;5|?", "0|25;1|20;2|15;3|?;5|?"]);
  assert.equal(at(3), "0|25;1|20;2|15;3|10;5|0", "no fim, inteira");
});
test("o que já estava na pergunta não é a resposta dela", async () => {
  const { riskedAt } = await import("./cadence.js");
  const ask = (ink, antes, resposta) => riskedAt([row("Um"), row("Repouso: 0 m/s"), { ...row(ink, "Fala.", "text"), antes, resposta }]).guess;
  assert.equal(ask("Em 1 s: +3 m/s", "Quanto a velocidade aumenta em um segundo?", "3"), "3 m/s");
  assert.equal(ask("Depois de 2 s: 15 m/s", "Quanto ele terá depois de 2 segundos?", "15 m/s"), "15 m/s");
  assert.match(ask("Depois de 2 s: 15 m/s", "E agora?", ""), /Depois de 2 s/, "sem resposta escrita, quem entende decide");
  assert.equal(riskedAt([row("Um"), row("Dois"), { ...row("Depois de 2 s: 15 m/s"), antes: "Depois de 2 s, serão 15 m/s?", resposta: "15 m/s" }]), null, "a pergunta diz tudo");
});
test("quem retoma a aula recebe também o que só foi dito em voz", async () => {
  const x = await taught({ direction: "next", question: "Continue exatamente de onde a explicação parou. O pedido é: derivada", context: { begun: true, step: { speech: "a", id: "s" }, visible: [[1, "text", "A bicicleta acelera"], [2, "math", "v(2) = 4"]], ditas: ["Ela pedala.", "Suponha que a velocidade seja o quadrado do tempo."] } });
  assert.deepEqual(x.calls.find(([n]) => n === "lecture")[2].jaDito.map((l) => l.fala), ["Ela pedala.", "Suponha que a velocidade seja o quadrado do tempo."]);
  assert.match(x.calls.find(([n]) => n === "fact_check")[1].input, /quadrado do tempo/, "e quem confere também");
});
test("o mesmo sinal, pelo nome ou pelo símbolo, é a mesma linha", async () => {
  const { key } = await import("./progress.js"), k = (ink) => key(row(ink, "x", "math"));
  for (const same of [
    ["v(t)=2t,\\ 0\\le t\\le 1", "v(t) = 2t, 0\\leq t\\leq 1", "v(t)=2t, 0 ≤ t ≤ 1", "v(t)=2t, 0 <= t <= 1"],
    ["A=\\pi r^2", "A = π r²", "A=\\pi\\cdot r^{2}".replace("\\cdot", "")],
    ["2\\cdot x=6", "2·x = 6", "2 \\times x = 6"],
    ["\\lim_{h\\to 0}(4+h)=4", "\\lim_{h \\rightarrow 0} (4 + h) = 4"],
    ["\\Delta v=5", "Δv = 5"], ["\\sin 30^\\circ=0{,}5", "sen 30° = 0,5"], ["x\\neq 0", "x ≠ 0"],
  ]) assert.equal(new Set(same.map(k)).size, 1, same.map(k).join("  |  "));
  // E o que é diferente continua diferente.
  for (const [a, b] of [["x\\le 3", "x\\ge 3"], ["x<3", "x\\le 3"], ["x=\\pm 3", "x=3"], ["\\sin x", "\\cos x"], ["\\alpha=2", "\\beta=2"], ["x\\to 0", "x=0"], ["\\sqrt{2}", "2"], ["\\bar{x}=2", "x=2"], ["2^{10}", "210"], ["\\sigma=1", "\\Sigma=1"]]) assert.notEqual(k(a), k(b), a + " e " + b);
});
test("quem ainda trabalha avisa, só depois da primeira linha e por tempo limitado", async () => {
  const { pulsing } = await import("./stream.js");
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const seen = [];
  const out = await pulsing((x) => seen.push(x.mode), async (emit) => {
    await wait(60);
    assert.deepEqual(seen, [], "antes da primeira linha a página espera do jeito dela");
    emit({ mode: "step" });
    await wait(300);
    return "fim";
  }, { every: 20, limit: 120 });
  assert.equal(out, "fim");
  const n = seen.length;
  assert.ok(n >= 3 && n <= 8, "avisa, mas não para sempre: " + n);
  await wait(60);
  assert.equal(seen.length, n, "terminou, calou");
  await assert.rejects(pulsing(() => {}, async () => { throw Error("x"); }), /x/);
});
test("o palpite é julgado pela resposta de quem perguntou, nunca por um número achado na linha", async () => {
  const { riskedAt } = await import("./cadence.js"), { answers, quantity } = await import("./answers.js");
  // Como na página: outro número da mesma linha nunca é chamado de errado.
  const judge = (said, { ink, fala = "Fala.", antes, resposta, kind = "text" }) => {
    const r = riskedAt([row("Começo"), row("Meio"), { ...row(ink, fala, kind), antes, resposta }]);
    if (!r) return "sem pergunta";
    const hit = quantity(said)?.unit && !quantity(r.guess)?.unit ? null : answers(said, r.guess);
    return hit === false && r.near.includes(Math.abs(quantity(said).value)) ? null : hit;
  };
  const eletrons = { ink: "Faltam dois para chegar a 8", antes: "Quantos elétrons faltam para completar a camada?", resposta: "dois" };
  assert.deepEqual(["Dois", "Oito", "Cinco"].map((s) => judge(s, eletrons)), [true, null, false]);
  const parou = { ink: "Depois de 5 s ele para", antes: "Que velocidade ele tem no fim?", resposta: "zero" };
  assert.deepEqual(["Zero", "Cinco"].map((s) => judge(s, parou)), [null, null], "o zero não está escrito: quem entende decide");
  const celula = { ink: "De 46 cromossomos, metade em cada célula", antes: "Quantos vão para cada célula?", resposta: "metade" };
  assert.deepEqual(["23", "46"].map((s) => judge(s, celula)), [null, null]);
  const queda = { ink: "Depois de 1 s: 10 m/s, a 15 m do chão", antes: "Com 10 m/s, a que altura ele está?", resposta: "15 m" };
  assert.deepEqual(["Quinze metros", "Dez", "Trinta metros"].map((s) => judge(s, queda)), [true, null, false]);
  const raizes = { ink: "x = 2 \\text{ ou } x = 3", kind: "math", antes: "Que números servem?", resposta: "2 ou 3" };
  assert.deepEqual(["Dois", "Três"].map((s) => judge(s, raizes)), [null, null]);
  // Mesmo que ele escreva só uma das duas.
  assert.equal(judge("Dois", { ...raizes, resposta: "3" }), null);
  const falta = { ink: "7 + 3 = 10", kind: "math", antes: "Que número somado completa a conta?", resposta: "3" };
  assert.deepEqual(["Três", "Sete"].map((s) => judge(s, falta)), [null, null], "a resposta está no meio: quem entende decide");
  const raiz = { ink: "\\sqrt{3} \\approx 1{,}7", kind: "math", antes: "Quanto dá essa raiz?", resposta: "1,7" };
  assert.deepEqual(["É 1,73", "1,7"].map((s) => judge(s, raiz)), [true, true]);
  assert.notEqual(judge("1,8", raiz), true);
  assert.equal(judge("três", { ink: "Faz -3 °C à noite", antes: "E à noite?", resposta: "3 °C" }), null, "sem o sinal não vale");
  assert.equal(judge("dez metros", { ink: "Em 10 s ele chega", antes: "Quanto falta?", resposta: "10 m" }), null, "outra unidade");
});
test("a tabela abre uma linha quando nome e valor são ditos juntos, não por um número igual do enunciado", async () => {
  const { unspoiled } = await import("./aid.js");
  const see = (variant, rows, q) => rows.map((_, i) => unspoiled({ kind: "table", labels: ["t", "v"], values: [], variant }, rows, i, q).spec.variant);
  const trem = [row("Trem a 25 m/s"), row("Depois de 1 s: 20 m/s"), row("Depois de 2 s: 15 m/s"), row("Seguindo assim, em 5 s chega a 0 m/s")];
  const a = see("0|25;1|20;2|15;3|10;4|5;5|0", trem, "Um trem a 25 m/s perde 5 m/s por segundo até a velocidade ser 0. Em quanto tempo para?");
  assert.deepEqual(a, ["0|25;1|?;2|?;3|?;4|?;5|?", "0|25;1|20;2|?;3|?;4|?;5|?", "0|25;1|20;2|15;3|?;4|?;5|?", "0|25;1|20;2|15;3|10;4|5;5|0"]);
  const bola = [row("A bola sobe a 20 m/s"), row("Em 1 s ela está a 15 m"), row("Em 2 s ela está a 20 m"), row("Em 3 s volta a 15 m"), row("Em 4 s chega a 0 m")];
  const b = see("1|15;2|20;3|15;4|0", bola, "Uma bola é lançada a 20 m/s");
  assert.deepEqual(b.slice(0, 3), ["1|?;2|?;3|?;4|?", "1|15;2|?;3|?;4|?", "1|15;2|20;3|?;4|?"]);
  // Dados do enunciado não se escondem, e tabela de palavras não muda.
  const vendas = [row("Vamos somar os dois dias"), row("Na segunda foram 12"), row("Na terça foram 15")];
  assert.equal(see("Segunda|12;Terça|15", vendas, "Vendeu 12 pães na segunda e 15 na terça. Quantos ao todo?")[0], "Segunda|12;Terça|15");
  assert.equal(see("Meiose|quatro células;Mitose|duas", [row("Duas divisões"), row("A meiose forma quatro")], "O que é meiose?")[0], "Meiose|quatro células;Mitose|duas");
});
test("no trecho, a tabela que vai até a resposta perde só as linhas que ainda não foram ditas", async () => {
  const { compileFigures } = await import("./storyboard.js");
  const rows = [row("O celular tem 88% de carga"), row("Depois de 1 h: 88%"), row("Depois de 2 h: 76%")];
  const table = (celulas) => [{ linha: 2, base: "table", vista: "whole", rotulos: ["hora", "carga"], values: [], celulas, eixos: "", legenda: "", marcas: [] }];
  const variant = (celulas) => compileFigures(table(celulas), rows, "Quanto dura a bateria?", 0, undefined)?.[0]?.spec?.variant;
  assert.equal(variant("1|88;2|76;3|64;4|52;5|40"), "1|88;2|76");
  assert.equal(variant("1|88;2|76"), "1|88;2|76");
});
test("índice de palavra é escrito inteiro, e palavra com hífen não é fórmula", async () => {
  const { typed } = await import("./claims.js"), { renders } = await import("./school-notation.js");
  for (const s of ["v_max = a · t", "T_min = Q/c", "F_res = m · a", "V_CD = R · i", "a_cp = v²/r"]) {
    const t = typed(s);
    assert.equal(t.kind, "math", s);
    assert.ok(renders(t.ink), t.ink);
    assert.match(t.ink, /_\{\\text\{[a-zA-Z]{2,3}\}\}/, t.ink);
  }
  for (const s of ["bem-te-vi = ave", "dia-a-dia = uso", "s/n = sem"]) assert.equal(typed(s).kind, "text", s);
  for (const s of ["v-v_0=at", "p-q = mgh", "d = m/v"]) assert.equal(typed(s).kind, "math", s);
});
test("a cena aprovada não se perde porque o caminho atrasou", async () => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const call = async (path, b) => {
    if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "text", direction: "lesson", effort: "low", format: "explain", stage: "start" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
    const name = b.text.format.name;
    if (name === "lesson_path") { await wait(9000); return reply({ passos: [] }); }
    if (name === "lesson_opening") return reply(mock.opening({ quadro: "O ciclista não sabe a velocidade de agora" }));
    if (name === "opening_check") return reply({ motivo: "", veredito: "ok" });
    throw Error("fim");
  };
  const packets = [], t0 = performance.now();
  let at = 0;
  await teachTurn(call, "Me explica derivada para eu entender integral e o volume da esfera", { settings: { grade: 12 }, blocks: true, coordinated: true }, {}, new AbortController().signal, [], (p) => { at ||= performance.now() - t0; packets.push(p); }, () => {}, true).catch(() => {});
  assert.equal(packets.find((p) => p.mode === "step").head.rows[0].ink, "O ciclista não sabe a velocidade de agora");
  assert.ok(at < 3600, "espera pelo caminho tem limite curto: " + at);
});
test("com uma questão escolhida, quem pede para ver o movimento recebe a animação", async () => {
  const tool = async (question, answersOf) => {
    let route;
    const call = async (path, b) => {
      if (path === "decisions" || b.questions) return { answers: Object.entries(answersOf).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
      throw Error("fim");
    };
    const marks = [];
    await teachTurn(call, question, { settings: { grade: 10 }, blocks: true, coordinated: true, canvas: true, dynamic: true, tarefa, visible: [[1, "text", "A bola sobe a 20 m/s", tarefa.id]] }, {}, new AbortController().signal, [], () => {}, (event, ms, reason) => { if (event === "draft_budget") route = ms ? event : event; marks.push([event, ms, reason]); }, true).then((x) => (route = x.route), () => {});
    return { route, marks };
  };
  const seen = await tool("Me mostra a bola subindo e descendo", { tool: "motion", direction: "visual", effort: "low", format: "explain", stage: "guide" });
  const used = JSON.stringify([seen.route, seen.marks]);
  assert.ok(/motion/.test(used) && !/"draft_budget","?\d*"?,"?math/.test(used), used.slice(0, 600));
});
test("a fala guardada vai só com as linhas da mesma questão", async () => {
  const { scoped } = await import("./task.js");
  const c = scoped({ ditas: ["O trem vem a 25 m/s"], begun: true, visible: [[1, "text", "Trem", "a", ""], [2, "text", "Carro", "b", ""]] }, { tarefa: { id: "b" }, mudou: true });
  assert.equal(c.ditas, undefined);
});
test("o próximo degrau é dado em trechos, seja qual for a figura sugerida para ele", async () => {
  const passos = ["a taxa de variação", "a derivada", "a integral"].map((nome) => ({ pedido: "Explique " + nome, nome }));
  for (const tool of ["motion", "drawing", "math", "illustration"]) {
    const seen = [];
    const call = async (path, b) => {
      if (path === "decisions" || b.questions) return { answers: Object.entries({ tool, direction: "next", effort: "low", format: "explain", stage: "guide" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
      seen.push(b.text.format.name);
      if (b.text.format.name === "lesson_opening") return reply(mock.opening());
      if (b.text.format.name === "opening_check") return reply({ motivo: "", veredito: "ok" });
      throw Error("fim");
    };
    await teachTurn(call, "Pode seguir.", { settings: { grade: 12 }, blocks: true, coordinated: true, canvas: true, dynamic: true, path: { passos, at: 0, fio: "um ciclista" }, step: { speech: "Fim.", id: "s" }, visible: [[1, "text", "A média é uma taxa"]] }, {}, new AbortController().signal, [], () => {}, () => {}, true).catch(() => {});
    assert.ok(seen.includes("lecture"), tool + ": " + [...new Set(seen)]);
  }
});
test("nenhuma linha chega à lousa como código: sinal invisível e notação em linha de texto", async () => {
  const { validate } = await import("./teacher.js"), { renders } = await import("./school-notation.js");
  const line = (ink, kind) => validate({ mode: "more", rows: [{ ...row(ink, "Olhe."), kind }] }).rows[0];
  const seen = line("\u00008\\ \\text{m/s}\\ \\text{dividido por}\\ 4 s\\ \\text{dá}\\ 2\\ \\text{m/s}^{2}", "math");
  assert.ok(renders(seen.ink) && !/[\u0000-\u001f]/.test(seen.ink), JSON.stringify(seen.ink));
  assert.equal(line("t = \frac{25}{5} \times 1", "math").ink, "t = \\frac{25}{5} \\times 1", "barra perdida no caminho");
  for (const ink of ["2{,}01^2=4{,}0401", "V(R)=\\frac{4}{3}\\pi R^3;\\quad R=2\\text{ cm}"]) assert.equal(line(ink, "text").kind, "math", ink);
  assert.deepEqual([line("A média é 4{,}1 m/s", "text").kind, line("A média é 4{,}1 m/s", "text").ink], ["text", "A média é 4,1 m/s"]);
  assert.equal(line("Pai: Aa; mãe: Aa", "text").kind, "text");
});
test("a tabela aberta aos poucos mostra o que a voz já disse e o que está em destaque", async () => {
  const { revealed } = await import("./storyboard.js");
  const spec = { kind: "table", labels: ["Pai × Mãe", "A", "a"], values: [], variant: "A|AA|Aa;a|Aa|aa" }, one = { type: "mostrar", a: 0, b: 0, n: 1 };
  const n = (marks, said) => revealed(spec, marks, said).find((m) => m.type === "mostrar").n;
  assert.equal(n([one], "Cada pai Aa pode passar A ou a. Na primeira linha, o pai passa A, formando AA ou Aa."), 1);
  assert.equal(n([one], "A com A dá AA; A com a dá Aa; a com A dá aA; a com a dá aa."), 2);
  assert.equal(n([{ ...one, old: true }, { type: "destaque", a: 2, b: 2, n: 0 }], "Uma delas é a que procuramos"), 2);
  const chain = { kind: "flow", labels: ["Portos abertos", "Cortes exigem a volta", "Dom Pedro fica"], values: [], variant: "chain" };
  assert.equal(revealed(chain, [one], "Os portos foram abertos em 1808").find((m) => m.type === "mostrar").n, 1);
  assert.equal(revealed(chain, [one], "Portos abertos. As Cortes exigem a volta dele").find((m) => m.type === "mostrar").n, 2);
});
test("o gráfico da frenagem avança com a conta até onde o trem para", async () => {
  const { compileFigures } = await import("./storyboard.js"), math = (ink, fala, role = "method") => row(ink, fala, "math", role);
  const rows = [row("v = 25 m/s; a = 5 m/s²", "Estes são os dados.", "text", "setup"), math("25 - 5 = 20\\ \\text{m/s}", "Depois de um segundo freando, a velocidade cai para vinte."), math("20 - 5 = 15\\ \\text{m/s}", "Depois de dois segundos ele fica a quinze metros por segundo."), math("25 \\div 5 = 5\\ \\text{s}", "São cinco segundos para perder os vinte e cinco.", "result"), math("25 - 5 \\cdot 5 = 0\\ \\text{m/s}", "Conferindo, sobra zero.", "verify")];
  const asked = [{ linha: 2, base: "segments", vista: "whole", rotulos: ["0,25", "1,20"], values: [], celulas: "", eixos: "tempo (s)|velocidade (m/s)", legenda: "", marcas: [] }];
  const drawn = compileFigures(asked, rows, "Um trem a 25 m/s freia a 5 m/s². Em quanto tempo para?");
  assert.deepEqual(drawn.map((s) => s.spec.labels), [["0,25", "1,20"], ["0,25", "1,20", "2,15"], ["0,25", "1,20", "2,15", "5,0"]]);
  assert.ok(drawn[0].spec.window[1] >= 5 && drawn[0].spec.window[2] <= 0, "o eixo já cabe a parada: " + drawn[0].spec.window);
  // Ponto fora da reta não é desenhado, nem tempo que passa do chão.
  const odd = [rows[0], rows[1], math("5 \\cdot 2 = 10\\ \\text{m/s}", "Em dois segundos ele perde dez."), math("60 \\div 1 = 60\\ \\text{s}", "Um minuto tem sessenta segundos.")];
  assert.equal(compileFigures(asked, odd, "Um trem a 25 m/s").length, 1);
});
test("a conta já feita com os números não é reaberta quando vira fórmula", async () => {
  const x = await exercise(both);
  const ink = [x.out.plan, ...x.out.plan.sequence].map((p) => p.rows[0].ink);
  const after = ink.slice(ink.findIndex((s) => /frac/.test(s)));
  assert.ok(after.length <= 4, ink.join(" | "));
  const { readAsLearner } = await import("./learner.js");
  const rows = [row("Trem a 25 m/s", "x", "text", "setup"), row("25 \\div 5 = 5\\ \\text{s}", "São cinco segundos.", "math", "method"), row("t = \\frac{v_i - v_f}{a}", "A relação.", "math", "method"), row("t = \\frac{25 - 0}{5}", "Os números.", "math", "method"), row("t = 5\\ \\text{s}", "Cinco segundos.", "math", "result")];
  const call = async (_, b) => reply(Object.fromEntries(Object.keys(b.text.format.schema.properties).map((k) => [k, /^linha/.test(k) ? { falta: "passo", novas: [{ quadro: "5t = 25", fala: "Passamos o cinco." }] } : { ja_sabia: "", sentido: "sim", serve: "sim", quadro: "", fala: "", nova: "", resposta: "" }])));
  const gaps = await readAsLearner(call, { question: "Em quanto tempo para?", rows, from: 0, final: true, grade: 10 }, 100);
  assert.ok(gaps.every((g) => !/frac|t = 5/.test(g.line)), JSON.stringify(gaps.map((g) => g.line)));
});
test("quem arriscou ouve o que a resposta dele é, sem que a certa seja dita", async () => {
  const { reaction, unsure } = await import("./guess.js");
  const stop = { pergunta: "E a velocidade média no intervalo de um décimo?", palpite: "? s(2,1) = 4,41 m", trecho: "", disse: "4,41 metros" };
  const say = (veredito, frase = "") => reaction(async () => reply({ motivo: "", veredito, frase }), stop, 100);
  assert.equal(await say("certo", "Muito bem"), "Isso mesmo!");
  assert.equal(await say("outra_coisa", "4,41 é a posição, e falta comparar com o começo"), "4,41 é a posição, e falta comparar com o começo. Veja só.");
  // Um número que ninguém disse é a resposta ou invenção.
  assert.equal(await say("outra_coisa", "4,41 é a posição, a média é 4,1"), unsure);
  assert.equal(await say("errado", "Será que é isso?"), "Não é bem isso. Olhe só.");
  assert.equal(await say("incerto"), null);
  assert.equal(await reaction(async () => { throw Error("não chama"); }, { ...stop, palpite: "" }, 100), null);
});
test("letra maiúscula muda a linha quando ela é o nome, não quando só começa a frase", async () => {
  const { key } = await import("./progress.js"), k = (ink) => key(row(ink, "x", "text"));
  for (const [a, b] of [["Pai passa A: o filho sai AA ou Aa", "Pai passa a: o filho sai Aa ou aa"], ["CO é um gás", "Co é um metal"], ["Pais: AA × aa", "Pais: Aa × Aa"]]) assert.notEqual(k(a), k(b), a);
  for (const [a, b] of [["A média é 4", "a média é 4."], ["O Trem Para", "o trem para"], ["De onde vem o sal", "de onde vem o sal!"]]) assert.equal(k(a), k(b), a);
});
test("o destaque cai na casa que a linha cita, e o gráfico que cresce não aparece duas vezes", async () => {
  const { compileFigures } = await import("./storyboard.js"), { earlierAids } = await import("./composition.js");
  const rows = [row("Pai Aa e mãe Aa"), row("Saem AA, Aa, Aa e aa"), row("Das 4 casas, 1 é aa")];
  const spec = { base: "table", vista: "whole", rotulos: ["Pai × Mãe", "A", "a"], values: [], celulas: "A|AA|Aa;a|Aa|aa", eixos: "", legenda: "", marcas: [] };
  const mark = (b) => compileFigures([{ linha: 1, ...spec }, { linha: 3, ...spec, base: "mesma", marcas: [{ tipo: "destaque", a: 2, b, n: 0, texto: "" }] }], rows, "Qual a chance de aa?").at(-1).marks[0].b;
  assert.deepEqual([mark(2), mark(3)], [3, 3]);
  const graph = (run, ...labels) => ({ ink: "x", kind: "math", aid: { kind: "graph", variant: "segments", labels, values: [], run } });
  assert.deepEqual(earlierAids([graph(1, "0,25", "1,20"), graph(1, "0,25", "1,20", "2,15")], [0, 1], 1), []);
  assert.deepEqual(earlierAids([graph(1, "0,25", "1,20"), graph(2, "0,0", "8,24")], [0, 1], 1), [0]);
});
test("só a conta que o raciocínio já fez cabe numa linha; a da outra letra é aberta passo a passo", async () => {
  const passos = [["Depois de 1 s: 3 m/s", "A cada segundo ele ganha três."], ["Depois de 8 s: 24 m/s", "Em oito segundos, vinte e quatro."]].map(([quadro, fala]) => ({ antes: "", resposta: "", quadro, fala }));
  const m = (ink, role, speech) => row(ink, speech, "math", role);
  const rows = [row("a = 3 m/s²; t = 8 s", "Estes são os dados do carro.", "text", "setup"), m("v = 3 \\cdot 8 = 24", "method", "A velocidade é a aceleração vezes o tempo."), m("d = \\frac{a \\cdot t^{2}}{2}", "method", "A distância usa o tempo ao quadrado."), m("d = \\frac{3 \\cdot 8^{2}}{2} = 96", "result", "A distância é noventa e seis metros."), m("12 \\cdot 8 = 96", "verify", "A média doze, em oito segundos, confirma.")];
  const x = await exercise({ board: () => reply({ mode: "more", target: -1, raciocinio: { ideia: "ganha 3 por segundo", passos }, rows, check: "", answer: "" }), independent_solution: () => reply({ state: "answer", raciocinio: { ideia: "ganha 3 por segundo", passos }, checks: [], ask: "", check: "", answer: "", steps: rows.map(({ ink, ...r }) => ({ ...r, line: ink })) }) });
  const ink = [x.out.plan, ...(x.out.plan.sequence || [])].map((p) => p.rows[0]?.ink || "");
  assert.ok(ink.some((s) => /64|192/.test(s)), "a conta da letra b foi aberta: " + ink.join(" | "));
});
test("o desenho da reta não inventa ponto, cresce em trechos e continua um só", async () => {
  const { compileFigures, paintFigures } = await import("./storyboard.js"), math = (ink, fala = "Olhe.") => row(ink, fala, "math", "method");
  const seg = (linha, rotulos, eixos) => ({ linha, base: "segments", vista: "whole", rotulos, values: [], celulas: "", eixos, legenda: "", marcas: [] });
  const last = (first, line, axes, q) => compileFigures([seg(1, first, axes)], [row(q), line], q).at(-1).spec.labels.length;
  assert.equal(last(["0,100", "6,50"], math("2 \\cdot 6 = 12\\ \\text{h}"), "tempo (h)|massa (mg)", "Cai de 100 mg para 50 mg em 6 h"), 2, "meia-vida não é reta");
  assert.equal(last(["0,80", "2,60"], math("t = \\sqrt{16} = 4\\ \\text{s}"), "tempo (s)|altura (m)", "Cai de 80 m; em 2 s está a 60 m, e a 40 m depois"), 2, "queda livre não é reta");
  assert.equal(last(["0,90", "5,70"], row("Depois de 15 min ele esfria mais devagar"), "tempo (min)|temperatura (°C)", "O café vai de 90 °C a 70 °C em 5 min, e a 30 depois"), 2, "o café também não");
  // Em trechos: a janela acompanha o que chega.
  const axes = "tempo (s)|velocidade (m/s)", q = "Um trem a 25 m/s perde 5 por segundo";
  const rows = [row("O trem vem a 25 m/s"), row("Depois de 1 s: 20 m/s"), row("Depois de 2 s: 15 m/s"), row("Depois de 3 s: 10 m/s"), row("Em 5 s ele para")];
  const one = lesson(rows.slice(0, 2)); paintFigures(one, compileFigures([seg(2, ["0,25", "1,20"], axes)], rows.slice(0, 2), q), q);
  const whole = lesson(rows); [whole, ...whole.sequence].slice(0, 2).forEach((p, i) => (p.rows[0].aid = [one, ...one.sequence][i].rows[0].aid));
  const all = [whole, ...whole.sequence].map((p) => p.rows[0]), scenes = compileFigures([], all, q, 2, all[1].aid);
  assert.deepEqual(scenes.at(-1).spec.labels, ["0,25", "1,20", "2,15", "3,10", "5,0"]);
  const w = scenes.at(-1).spec.window;
  assert.ok(w[1] >= 5 && w[2] <= 0, "cabe até a parada: " + w);
  // Redeclarado com mais pontos, ou com menos, é o mesmo gráfico.
  const again = compileFigures([seg(2, ["0,25", "1,20"], axes), seg(3, ["0,25", "1,20", "2,15"], axes), seg(4, ["0,25", "1,20"], axes)], rows, q);
  assert.equal(new Set(again.map((s) => s.run)).size, 1);
  assert.deepEqual(again.map((s) => s.spec.labels.length), again.map((s) => s.spec.labels.length).toSorted((a, b) => a - b), "nunca perde ponto");
});
test("o assunto do porquê, dito na primeira frase, não abre a cadeia inteira", async () => {
  const { revealed } = await import("./storyboard.js");
  const spec = { kind: "flow", labels: ["Corte da mata", "Solo sem raízes", "Enxurrada", "Erosão"], values: [], variant: "chain" }, one = [{ type: "mostrar", a: 0, b: 0, n: 1 }];
  const n = (said) => revealed(spec, one, said)[0].n;
  assert.equal(n("Por que acontece a erosão?"), 1);
  assert.equal(n("O corte da mata deixa o solo sem raízes. E a erosão?"), 2);
});
test("frase continua frase: fórmula química, expoente e sinal perdido no caminho", async () => {
  const { validate } = await import("./teacher.js");
  const line = (ink, kind = "text") => validate({ mode: "more", rows: [{ ...row(ink, "Olhe."), kind }] }).rows[0];
  for (const [a, b] of [["O CO_{2} sai do escapamento e vai para o ar", "O CO₂ sai do escapamento e vai para o ar"], ["A molécula de H_{2}O tem dois hidrogênios", "A molécula de H₂O tem dois hidrogênios"], ["O íon Ca^{2+} entra na célula do osso", "O íon Ca²⁺ entra na célula do osso"], ["São 10^{3} metros até a escola nova", "São 10³ metros até a escola nova"]]) assert.deepEqual([line(a).kind, line(a).ink], ["text", b]);
  assert.equal(line("x \neq 0", "math").ink, "x \\neq 0");
  assert.equal(line("\triangle ABC", "math").ink, "\\triangle ABC");
});
test("a equação em que um número da conta é igual à resposta continua gradual", async () => {
  const { readAsLearner } = await import("./learner.js"), m = (ink, role = "method") => row(ink, "Fazemos a conta.", "math", role);
  const rows = [row("Resolver 2x + 4 = 12", "x", "text", "setup"), m("2x + 4 = 12"), m("2x = 12 - 4"), m("2x = 8"), m("x = 4", "result")];
  const call = async (_, b) => reply(Object.fromEntries(Object.keys(b.text.format.schema.properties).map((k) => [k, /^linha/.test(k) ? { falta: "passo", novas: [{ quadro: "x = \\frac{8}{2}", fala: "Dividimos por dois." }] } : { ja_sabia: "", sentido: "sim", serve: "sim", quadro: "", fala: "", nova: "", resposta: "" }])));
  const gaps = await readAsLearner(call, { question: "Resolva 2x + 4 = 12", rows, from: 0, final: true, grade: 7 }, 100);
  assert.ok(gaps.some((g) => /x=4/.test(g.line)), JSON.stringify(gaps.map((g) => g.line)));
});
test("a frase sobre o palpite nunca traz a resposta, nem por extenso", async () => {
  const { reaction, unsure } = await import("./guess.js");
  const say = (frase, palpite, pergunta, disse) => reaction(async () => reply({ motivo: "", veredito: "parcial", frase }), { pergunta, palpite, disse }, 100);
  for (const [frase, palpite, pergunta, disse] of [
    ["Quem ficou foi Dom Pedro", "Dom Pedro decide ficar no Rio", "Quem ficou no Brasil?", "O rei"],
    ["A de aa é um quarto", "P(aa) = 1/4", "Qual a chance de aa?", "Metade"],
    ["Você contou bem, falta só um", "Falta 1 elétron", "Quantos faltam?", "Dois"],
    ["Quase, é menos 3", "x = -3", "Quanto vale x?", "2"],
    ["O que sai é CO2", "Sai gás carbônico", "Que gás sai?", "Oxigênio"],
    ["Ele derrete e vira água", "O gelo derrete", "O que acontece com o gelo?", "Some"],
  ]) assert.equal(await say(frase, palpite, pergunta, disse), unsure, frase);
  assert.equal(await say("Quase, é menos 3", "x = -3", "Quanto vale x?", "3"), "O tamanho está certo, mas repare no sinal.");
  assert.equal(await say("Isso é a posição, falta comparar com o começo", "4,1 m/s", "Qual a velocidade média?", "4,41 metros"), "Isso é a posição, falta comparar com o começo. Veja só.");
});
test("o destaque reconhece o número escrito de outro jeito", async () => {
  const { compileFigures } = await import("./storyboard.js");
  const rows = [row("Mês 1: juros de 100 e saldo de 1100"), row("1000 + 100 = 1100", "Olhe.", "math", "method")];
  const spec = { base: "table", vista: "whole", rotulos: ["Mês", "Saldo", "Juros"], values: [], celulas: "1|1.100|100", eixos: "", legenda: "", marcas: [] };
  const s = compileFigures([{ linha: 1, ...spec }, { linha: 2, ...spec, base: "mesma", marcas: [{ tipo: "destaque", a: 1, b: 2, n: 0, texto: "" }] }], rows, "Saldo de 1000 com juros de 100");
  assert.equal(s.at(-1).marks[0].b, 2);
});
test("de duas cenas, abre a concreta; a que serviria para qualquer aula só entra se não houver outra", async () => {
  const run = async (verdicts) => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const call = async (path, b) => {
      if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "text", direction: "lesson", effort: "low", format: "explain", stage: "start" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
      const name = b.text.format.name;
      if (name === "lesson_opening") { const late = /oficina/.test(b.instructions); await wait(late ? 80 : 5); return reply(mock.opening({ quadro: late ? "O maquinista freia antes da curva" : "Uma notícia fala de poder" })); }
      if (name === "opening_check") return reply({ detalhe: "", outro_assunto: "", motivo: "", veredito: verdicts[/maquinista/.test(b.input) ? 1 : 0] });
      throw Error("fim");
    };
    const packets = [];
    await teachTurn(call, "O que é derivada na prática?", { settings: { grade: 12 }, blocks: true, coordinated: true }, {}, new AbortController().signal, [], (p) => packets.push(p), () => {}, true).catch(() => {});
    return packets.find((p) => p.mode === "step")?.head.rows[0].ink;
  };
  assert.equal(await run(["generica", "ok"]), "O maquinista freia antes da curva", "espera pela concreta");
  assert.equal(await run(["generica", "generica"]), "Uma notícia fala de poder", "nunca silêncio");
  assert.equal(await run(["generica", "erro"]), "Uma notícia fala de poder");
  assert.equal(await run(["erro", "erro"]), undefined, "falsa nunca entra");
});
test("plano que não mostra a ideia é trocado antes da primeira linha, e a aula sai do plano corrigido", async () => {
  const flat = { casos: [{ caso: "De 0 a 4 s", da: "3 m/s²", leva: "" }, { caso: "De 1 a 3 s", da: "3 m/s²", leva: "" }, { caso: "De 1,9 a 2,1 s", da: "3 m/s²", leva: "" }] };
  const conserto = { regra: "s = t²", casos: [{ caso: "De 2 a 3 s", da: "5 m/s", leva: "" }, { caso: "De 2 a 2,5 s", da: "4,5 m/s", leva: "" }, { caso: "De 2 a 2,1 s", da: "4,1 m/s", leva: "" }], descoberta: "chega a 4", uso: "", so_agora: "", desenho: "" };
  const good = ["De 2 a 3 s a média é 5", "De 2 a 2,5 s a média é 4,5", "De 2 a 2,1 s a média é 4,1", "Vai chegando a um valor", "Esse valor é a velocidade no instante", "Ele tem nome", "Isso aparece no radar"];
  const x = await taught({ question: "O que é derivada?", script: flat, plan: () => mock.plan({ casos: "nao_mostra", conserto }), lecture: (n) => (n ? good : ["A média é 3", "A média ainda é 3", "A média continua 3", "Sempre 3", "O valor é 3", "Ele tem nome", "Isso aparece no radar"]) });
  const all = [...x.inks, ...[x.out.plan, ...x.out.plan.sequence].map((p) => p.rows[0]?.ink)];
  assert.ok(!all.some((s) => /é 3$|ainda é 3|Sempre 3/.test(s)), "nada do plano ruim foi dito: " + all.join(" | "));
  assert.ok(all.includes(good[2]));
  const second = x.calls.filter(([n]) => n === "lecture")[1];
  assert.equal(second[2].roteiro.casos[0].da, "5 m/s");
  assert.match(second[1].instructions, /antes: em duas ou três linhas/, "quem reescreve também sabe perguntar");
  assert.equal(x.calls.filter(([n]) => n === "script_check").length, 1, "um conserto basta");
  assert.equal(x.out.review.planos[0].motivo, "nao_mostra");
});
test("conferência do plano que falha ou demora não segura a aula", async () => {
  const x = await taught({ plan: () => { throw Error("fora do ar"); } });
  assert.equal(x.out.review.status, "accepted", JSON.stringify(x.out.review));
  assert.equal(x.calls.filter(([n]) => n === "lecture").length, 1);
  // Plano ruim sem conserto: outro autor planeja de novo.
  const y = await taught({ plan: () => mock.plan({ casos: "errado" }) });
  const [, again] = y.calls.filter(([n]) => n === "lecture");
  assert.ok(again[1].text.format.schema.properties.roteiro, "escreve um plano novo");
  assert.equal(y.out.review.status, "accepted");
});
test("até três perguntas de verdade na aula, com linhas entre elas, e o 'entendido?' só onde não há nenhuma", async () => {
  const lines = ["A bicicleta acelera", "De 2 a 3 s a média é 5", "De 2 a 2,5 s a média é 4,5", "De 2 a 2,1 s a média é 4,1", "De 2 a 2,01 s a média é 4,01", "Vai chegando a um valor", "Esse valor é a velocidade no instante", "O radar lê esse valor", "A multa sai por ele", "O freio muda esse valor"];
  const before = { [lines[3]]: ["E se eu encurtar mais?", "4,1"], [lines[4]]: ["E mais ainda?", "4,01"], [lines[6]]: ["Que velocidade é essa?", ""], [lines[9]]: ["O que muda esse valor?", ""] };
  const x = await taught({ lecture: () => lines, question: "O que é derivada?", before });
  const all = [...x.packets.map((p) => p.head), ...[x.out.plan, ...x.out.plan.sequence].slice(x.packets.length)];
  const at = all.flatMap((p, i) => (p.guess ? [i] : []));
  assert.ok(at.length >= 2 && at.length <= 3, "perguntas em " + at);
  assert.ok(at.every((n, i) => !i || n - at[i - 1] >= 3), "nunca em seguida: " + at);
  for (const [i, p] of all.entries()) if (p.pause && !p.guess && !p.close) assert.ok(at.every((n) => Math.abs(n - i) >= 2), "pausa " + i + " colada em " + at);
});
test("o exercício termina dizendo o que o resultado muda, e uma equação pura não", async () => {
  const importa = { comparado: "sinal amarelo", quadro: "5 s parando: o maquinista freia bem antes da estação", fala: "Cinco segundos é mais do que um sinal amarelo dura, então ele começa a frear bem antes da estação." };
  const of = (r) => ({ board: () => reply({ mode: "more", target: -1, raciocinio: r, rows: formula, check: "", answer: "" }), independent_solution: () => reply({ state: "answer", raciocinio: r, checks: [], ask: "", check: "", answer: "", steps: formula.map(({ ink, ...x }) => ({ ...x, line: ink })) }) });
  const last = async (r) => { const x = await exercise(of(r)); return [x.out.plan, ...x.out.plan.sequence].at(-1).rows[0].ink; };
  assert.equal(await last({ ...raciocinio, importa }), importa.quadro);
  assert.notEqual(await last({ ...raciocinio, importa: { comparado: "", quadro: "", fala: "" } }), "");
});
test("o esquema do caminho sai quando a aula começa", async () => {
  const passos = [{ pedido: "Explique derivada", nome: "a derivada" }, { pedido: "Explique integral", nome: "a integral" }];
  const x = await taught({ question: "Me explica derivada para eu entender integral do zero", opening: { passos } });
  assert.equal(x.packets[0].head.rows[0].aid.kind, "flow");
  assert.equal(x.packets[1].head.rows[0].aid?.kind, "none", "sem outra figura, a lousa fica com as linhas");
});
// Um relógio próprio: cada pedido demora o que se quer, para ver o que a espera faz.
async function timed({ plan, times = {}, lecture, question = "O que é derivada?", noOpening = false }) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), calls = [], packets = [], t0 = performance.now();
  let n = 0;
  const call = async (path, b, timeout, delta, signal) => {
    if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "text", direction: "lesson", effort: "low", format: "explain", stage: "start" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
    const name = b.text.format.name, input = typeof b.input === "string" ? JSON.parse(b.input) : {};
    calls.push([name, input, performance.now() - t0]);
    const nap = async (ms) => { for (let k = 0; k < ms; k += 10) { await wait(10); if (signal?.aborted) throw new DOMException("x", "AbortError"); } };
    if (name === "lecture") {
      const k = n++, d = { ...(b.text.format.schema.properties.roteiro ? { roteiro: mock.script() } : {}), rows: lecture(k, input).map((ink) => ({ antes: "", resposta: "", role: "example", kind: "text", ink, speech: "Uma explicação sobre " + ink.toLowerCase() + "." })), check: "", answer: "" };
      await nap(times.script ?? 20);
      delta(JSON.stringify(d).slice(0, JSON.stringify(d).indexOf('"rows"')));
      await nap(times.rows ?? 20);
      if (times.fails === k) throw Error("caiu");
      delta(JSON.stringify(d));
      return reply(d);
    }
    if (name === "script_check") return plan(delta, nap);
    if (name === "lesson_path") return reply({ passos: [] });
    if (name === "lesson_opening") { if (noOpening) throw Error("sem cena"); return reply(mock.opening()); }
    if (name === "opening_check") return reply({ motivo: "", veredito: "ok" });
    if (name === "fact_check") return reply(mock.facts(b));
    if (name === "learner_gaps") return reply(mock.gaps(b));
    if (name === "lesson_figures") return reply(mock.figures(b));
    if (name === "review") return reply({ conclusion: "", falha: "none", review: "alternative", consistency: "consistent", coverage: "covered", falas: Object.fromEntries(Object.keys(b.text.format.schema.properties.falas?.properties || {}).map((k) => [k, "ok"])) });
    return reply(mock.sound(b));
  };
  const out = await teachTurn(call, question, { settings: { grade: 12 }, blocks: true, coordinated: true }, {}, new AbortController().signal, [], (p) => p.mode === "step" && packets.push(structuredClone(p)), () => {}, true);
  const inks = [...packets.map((p) => p.head.rows[0].ink), ...[out.plan, ...(out.plan.sequence || [])].slice(packets.length).map((p) => p.rows[0]?.ink)];
  return { out, calls, inks };
}
const poorLines = ["A média é três", "Ainda é três", "Continua três", "Outra vez três", "O valor é três", "Tem nome", "Está no radar"], richLines = ["De 2 a 3 dá cinco", "De 2 a 2,5 dá quatro e meio", "De 2 a 2,1 dá quatro e um", "Vai para um valor", "É a do instante", "Tem um nome novo", "O radar lê isso"];
const three = { regra: "", casos: [5, 4.5, 4.1].map((n) => ({ caso: "Caso " + n, da: "vale " + n, leva: "" })), descoberta: "", uso: "", so_agora: "", desenho: "" };
test("veredito ruim já lido vale mesmo que a correção não chegue", async () => {
  const x = await timed({ lecture: (k) => (k ? richLines : poorLines), plan: async (delta, nap) => { delta('{"contas":"","casos":"errado",'); await nap(60); throw Error("caiu"); } });
  assert.equal(x.out.review.status, "accepted", JSON.stringify(x.out.review));
  assert.ok(!x.inks.some((s) => poorLines.includes(s)), x.inks.join(" | "));
});
test("se só o fecho é genérico, os casos bons ficam no plano corrigido", async () => {
  const x = await timed({ lecture: () => richLines, plan: async () => reply(mock.plan({ fecho: "generico", conserto: { regra: "", casos: [], descoberta: "", uso: "O radar multa", so_agora: "Bia freia antes do radar da avenida", desenho: "" } })) });
  const again = x.calls.filter(([n]) => n === "lecture")[1][1].roteiro;
  assert.equal(again.casos.length, 3);
  assert.equal(again.so_agora, "Bia freia antes do radar da avenida");
});
test("quem reescreve falha: a reserva recebe o plano corrigido, não inventa outro sem conferência", async () => {
  const x = await timed({ lecture: (k) => (k ? richLines : poorLines), times: { fails: 1 }, plan: async () => reply(mock.plan({ casos: "nao_mostra", conserto: three })) });
  const last = x.calls.filter(([n]) => n === "lecture").at(-1)[1];
  assert.equal(last.roteiro.casos[0].da, "vale 5");
  assert.ok(!x.inks.some((s) => poorLines.includes(s)), x.inks.join(" | "));
});
test("sem tempo para reescrever, a aula sai do plano que há", { timeout: 40000 }, async () => {
  const t0 = performance.now();
  const x = await timed({ noOpening: true, lecture: () => richLines, plan: async (delta, nap) => { await nap(300); delta('{"contas":"","casos":"errado",'); await nap(30000); } });
  assert.equal(x.out.review.status, "accepted", JSON.stringify(x.out.review));
  assert.ok(performance.now() - t0 < 24000);
});
test("a pergunta de escolha vale, e o fecho opcional inválido não derruba o exercício", async () => {
  const { riskedAt } = await import("./cadence.js");
  const r = riskedAt([row("Dois blocos de gelo"), row("Um está picado"), { ...row("O picado derrete antes"), antes: "Qual derrete antes, o picado ou o inteiro?", resposta: "o picado" }]);
  assert.equal(r?.at, 1);
  const of = (importa) => { const q = { ...raciocinio, importa }; return { board: () => reply({ mode: "more", target: -1, raciocinio: q, rows: formula, check: "", answer: "" }), independent_solution: () => reply({ state: "answer", raciocinio: q, checks: [], ask: "", check: "", answer: "", steps: formula.map(({ ink, ...x }) => ({ ...x, line: ink })) }) }; };
  for (const importa of [{ quadro: "Freia bem antes", fala: "a".repeat(20) + " palavra".repeat(40) }, { quadro: "Freia bem antes ".repeat(15), fala: "Ele começa a frear bem antes da estação." }, { quadro: "Freia antes", fala: "O tempo é > que o do sinal." }]) {
    const x = await exercise(of(importa));
    assert.ok([x.out.plan, ...(x.out.plan.sequence || [])].length >= 4, JSON.stringify(x.out.review));
  }
});
test("o primeiro pedido é uma aula nova, mesmo que venha com um palpite errado", async () => {
  for (const direction of ["difficulty", "repair", "next"]) {
    const x = await taught({ direction, question: "Por que existe verão e inverno? Não é porque a Terra chega mais perto do Sol?" });
    assert.ok(x.calls.some(([n]) => n === "lecture"), direction);
    assert.equal(x.inks[0], mock.opening().quadro);
  }
  // Com aula na lousa, a dúvida continua sendo sobre ela.
  const y = await taught({ direction: "difficulty", question: "Não entendi essa parte", context: { visible: [[1, "text", "A Terra gira inclinada"]], step: { speech: "A Terra gira inclinada.", id: "s" } } });
  assert.ok(!y.inks.includes(mock.opening().quadro), "não abre outra cena: " + y.inks.join(" | "));
});
test("conferir o plano não custa uma aula: redação diferente não reescreve, e fecho genérico não atrasa o começo", async () => {
  const { soundScript } = await import("./plan-check.js");
  const roteiro = { casos: [{ caso: "Sul inclinado na direção do Sol", da: "Estufa recebe luz por mais horas, verão", leva: "" }, { caso: "Sul inclinado para longe", da: "Estufa recebe luz por menos horas, inverno", leva: "" }, { caso: "Lei de 1871", da: "Filhos nascem livres", leva: "" }] };
  const ask = (casos) => soundScript(async () => reply(mock.plan({ casos: "errado", conserto: { ...three, casos } })), { question: "q", roteiro }, 100);
  assert.deepEqual(await ask([{ caso: "O Sul inclinado na direção do Sol", da: "Verão: a estufa recebe luz por mais horas", leva: "" }, { caso: "O Sul inclinado para longe do Sol", da: "Inverno: luz por menos horas na estufa", leva: "" }, { caso: "Lei de 1871", da: "Os filhos nascem livres", leva: "" }]), { ok: true });
  assert.equal((await ask([...roteiro.casos.slice(0, 2), { caso: "Lei de 1885", da: "Filhos nascem livres", leva: "" }])).why, "errado", "número diferente é outro caso");
  // Fecho genérico: a primeira linha sai logo, e o resto vem do plano corrigido.
  const x = await timed({ lecture: (k) => richLines, times: { script: 20, rows: 40 }, plan: async (delta, nap) => { delta('{"contas":"","casos":"ok","fecho":"generico",'); await nap(700); return reply(mock.plan({ fecho: "generico", conserto: { ...three, casos: [], so_agora: "Bia freia antes do radar" } })); } });
  assert.equal(x.out.review.status, "accepted", JSON.stringify(x.out.review));
  assert.equal(new Set(x.inks).size, x.inks.length, "nada se repete: " + x.inks.join(" | "));
});
test("sem figura aprovada, os casos da aula aparecem lado a lado, cada um só depois de contado", async () => {
  const { caseTable } = await import("./storyboard.js");
  const casos = [{ caso: "Vou à reunião.", da: "a + a = à" }, { caso: "Vou ao encontro.", da: "a + o = ao" }, { caso: "Vou a pé.", da: "só preposição, sem crase" }];
  const plan = lesson([row("Bilhete: “Vou ___ reunião”"), row("Vou à reunião"), row("Vou ao encontro"), row("Vou a pé", "Aqui há só a preposição, sem crase."), row("O teste com ao ajuda")]);
  caseTable(plan, casos, 1);
  const aids = [plan, ...plan.sequence].map((p) => p.rows[0].aid?.variant?.split(";").length || 0);
  assert.deepEqual(aids, [0, 0, 2, 3, 3]);
  // Número que a aula não disse não aparece; figura de verdade não é trocada.
  const wrong = lesson([row("Um"), row("De 2 a 3 s a média é 5"), row("De 2 a 2,5 s a média é 4,4")]);
  assert.equal(caseTable(wrong, [{ caso: "De 2 a 3 s", da: "média 5" }, { caso: "De 2 a 2,5 s", da: "média 4,5" }], 0), 0);
  const drawn = lesson([row("Um"), row("Vou à reunião"), row("Vou ao encontro")]);
  drawn.rows[0].aid = { kind: "graph", labels: [], values: [1, 0, 0], variant: "poly", run: 1 };
  assert.equal(caseTable(drawn, casos, 1), 0);
});
test("linha sem palavra própria não entra; a que contrasta com outra entra", () => {
  const base = (ink) => lesson([row("Começo da aula"), row(ink), row("O eixo da Terra é inclinado"), row("Fim")]);
  const add = (before, quadro) => fillGaps(base(before), [{ motivo: "termo", quadro, fala: "Uma frase para dizer.", line: "text:o eixo da terra é inclinado" }]);
  assert.equal(add("A distância ao Sol não explica as estações opostas", "A distância ao Sol não explica estações"), null);
  for (const [a, b] of [["A palavra feminina leva crase", "A palavra masculina não leva crase"], ["Quando a demanda aumenta, o preço sobe", "Quando a demanda diminui, o preço desce"], ["O vírus entra na célula do corpo", "O vírus não entra na célula do corpo"]]) assert.ok(add(a, b), b);
});
test("a abertura não deixa pergunta no ar, nem com ponto no lugar da interrogação", async () => {
  const open = (fala) => openLesson(async () => reply(mock.opening({ fala })), { question: "Como a vacina funciona?" }, 100);
  const ok = await open("No posto de saúde da rua dela, uma estudante toma uma vacina antes da viagem da escola. Como isso pode ajudar depois?");
  assert.equal(ok.fala, "No posto de saúde da rua dela, uma estudante toma uma vacina antes da viagem da escola.");
  assert.equal(await open("Bia toma vacina. Como isso ajuda se um vírus entrar no corpo dela mais tarde?"), null, "sobrou pouco: a outra cena abre");
});
test("a mesma fórmula com colchetes dentro de parênteses é uma linha só", async () => {
  const { key } = await import("./progress.js"), k = (ink) => key(row(ink, "x", "math"));
  assert.equal(k("pH = -\\log _{10}([H_{3}O^{+}])"), k("\\mathrm{pH}=-\\log_{10}[\\mathrm{H_3O^+}]"));
  assert.notEqual(k("2(a+b)"), k("2a+b"));
});
test("não se pergunta o que acabou de ser dito, nem o que a linha seguinte não responde", async () => {
  const { riskedAt } = await import("./cadence.js");
  const rows = (antes, resposta, prior, next) => [row("Rio, 1821"), row(prior), { ...row(next), antes, resposta }, row("Fim")];
  assert.equal(riskedAt(rows("Quem queria recuperar o controle?", "as Cortes", "As Cortes queriam recuperar o controle", "As Cortes criaram governos ligados a Lisboa")), null, "já foi dito");
  assert.equal(riskedAt(rows("Quem reagiu a isso?", "os comerciantes", "Lisboa exige a volta do príncipe", "Em janeiro, D. Pedro fica no Rio")), null, "a linha não responde");
  assert.ok(riskedAt(rows("Quem reagiu a isso?", "os comerciantes", "Lisboa exige a volta do príncipe", "Os comerciantes do Rio pedem que ele fique")));
});
test("o fecho que só repete a resposta não entra", async () => {
  const of = (importa) => { const r = { ...raciocinio, importa }; return { board: () => reply({ mode: "more", target: -1, raciocinio: r, rows: formula, check: "", answer: "" }), independent_solution: () => reply({ state: "answer", raciocinio: r, checks: [], ask: "", check: "", answer: "", steps: formula.map(({ ink, ...x }) => ({ ...x, line: ink })) }) }; };
  for (const comparado of ["", "sinal amarelo"]) {
    const x = await exercise(of({ comparado, quadro: "Tempo para o trem parar: 5 s", fala: "Assim, contando desde o início, o trem para em cinco segundos." }));
    assert.ok(!JSON.stringify(x.out.plan).includes("Tempo para o trem parar"), comparado);
  }
});
test("a fórmula depois da conta pronta cabe em duas linhas: a relação e os números com o valor", async () => {
  const { thought } = await import("./progressive.js"), m = (ink, role) => ({ ink, kind: "math", role, speech: "Fala." });
  const passos = [["10% de R$ 240 = R$ 24", "Dez por cento valem vinte e quatro."], ["240 − 36 = 204", "Sobram duzentos e quatro."]].map(([quadro, fala]) => ({ antes: "", resposta: "", quadro, fala }));
  const make = (ink, speech) => ({ ink, kind: "text", role: "method", speech });
  const inks = (rows) => thought([{ ink: "Tênis: R$ 240", kind: "text", role: "setup", speech: "x" }, ...rows], { passos }, make).slice(3).map((r) => r.ink);
  assert.deepEqual(inks([m("P = V(1 - \\frac{d}{100})", "method"), m("P = 240(1 - \\frac{15}{100})", "method"), m("P = 240 \\cdot 0{,}85", "method"), m("P = 204", "result"), m("204 + 36 = 240", "verify")]), ["P = V(1 - \\frac{d}{100})", "P = 240(1 - \\frac{15}{100}) = 204", "204 + 36 = 240"]);
  // Se a conta não prova o valor, nada é juntado.
  assert.equal(inks([m("P = V - D", "method"), m("P = 240 - 30", "method"), m("P = 204", "result")]).length, 3);
});
test("comando sem a barra antes da chave volta a ser fração, e palavra comum não muda", async () => {
  const { tidy } = await import("./notation.js");
  assert.equal(tidy("frac{25}{5} = 5"), "\\frac{25}{5} = 5");
  assert.equal(tidy("\\frac{25}{5} = 5"), "\\frac{25}{5} = 5");
  assert.equal(tidy("a fração vale 5"), "a fração vale 5");
});
test("só cabe numa linha a conta que o raciocínio fez, com a mesma grandeza e a mesma unidade", async () => {
  const { thought } = await import("./progressive.js"), m = (ink, role = "method") => ({ ink, kind: "math", role, speech: "Fala." });
  const run = (passos, rows) => thought([{ ink: "Dados", kind: "text", role: "setup", speech: "x" }, ...rows], { passos: passos.map(([quadro, fala]) => ({ antes: "", resposta: "", quadro, fala })) }, (ink, speech) => ({ ink, kind: "text", role: "method", speech })).slice(1 + passos.length);
  // O 10 já dito era a velocidade; os 10 m ainda não tinham sido achados.
  const moto = run([["Começa a 10 m/s e perde 5 m/s por segundo", "Ela perde cinco a cada segundo."], ["Depois de 2 s ele para", "Em dois segundos não sobra velocidade."]], [m("d = vt - \\frac{at^2}{2}"), m("d = 10 \\cdot 2 - \\frac{5 \\cdot 2^2}{2}"), m("d = 20 - 10"), m("d = 10\\,\\text{m}", "result")]);
  assert.equal(moto.length, 4);
  assert.ok(!moto.at(-1).closed, "a conta nova é aberta");
  // Grandezas diferentes não se juntam: aceleração não vira velocidade.
  const forca = run([["A força muda a velocidade", "Ela acelera."], ["Em 1 s chega a 2 m/s", "Chega a dois metros por segundo."]], [m("a = \\frac{10}{5}"), m("v = a \\cdot t"), m("v = 2\\,\\text{m/s}", "result")]);
  assert.deepEqual(forca.map((r) => r.ink), ["a = \\frac{10}{5}", "v = a \\cdot t", "v = 2\\,\\text{m/s}"]);
  const raizes = run([["Somam 5 e multiplicam 6", "Dois números."], ["São 3 e 2", "Três e dois."]], [m("x = \\frac{5 \\pm 1}{2}"), m("x_2 = \\frac{5 - 1}{2}"), m("x_1 = 3, x_2 = 2", "result")]);
  assert.equal(raizes.at(-1).ink, "x_1 = 3, x_2 = 2", "nenhuma raiz some");
  const letra = run([["25 cai 5 por segundo", "Cai cinco."], ["Para em 5 s", "Cinco segundos."]], [m("t = \\frac{25}{5}"), m("a) t = 5\\,\\text{s}", "result")]);
  assert.equal(letra.at(-1).ink, "a) t = 5\\,\\text{s}");
});
test("o quadro de casos: um caso por linha contada, sem trocar números, e cresce em trechos", async () => {
  const { caseTable } = await import("./storyboard.js");
  const lines = (plan) => [plan, ...plan.sequence].map((p) => p.rows[0].aid?.variant?.split(";").length || 0);
  const vida = [{ caso: "Depois de 2 h", da: "restam 4 mg" }, { caso: "Depois de 4 h", da: "restam 2 mg" }, { caso: "Depois de 6 h", da: "resta 1 mg" }];
  const a = lesson([row("Remédio de 8 mg"), row("Depois de 2 h restam 4 mg"), row("Depois de 4 h restam 2 mg"), row("Depois de 6 h resta 1 mg")]);
  caseTable(a, vida, 0);
  assert.deepEqual(lines(a), [0, 0, 2, 3]);
  const ph = lesson([row("O pH mede a acidez"), row("pH menor que 7: ácido"), row("pH igual a 7: neutro"), row("pH maior que 7: básico")]);
  caseTable(ph, [{ caso: "pH < 7", da: "ácido" }, { caso: "pH = 7", da: "neutro" }, { caso: "pH > 7", da: "básico" }], 0);
  assert.match([ph, ...ph.sequence].at(-1).rows[0].aid.variant, /pH menor que 7\|ácido;pH = 7\|neutro;pH maior que 7\|básico/);
  // Segundo trecho: a tabela que veio do primeiro continua crescendo.
  const b = lesson([row("Remédio de 8 mg"), row("Depois de 2 h restam 4 mg"), row("Depois de 4 h restam 2 mg"), row("Depois de 6 h resta 1 mg")]), all = [b, ...b.sequence];
  caseTable(lesson([b.rows[0], all[1].rows[0], all[2].rows[0]]), vida, 0);
  all[3].rows[0].aid = structuredClone(all[2].rows[0].aid);
  caseTable(b, vida, 3);
  assert.equal(lines(b).at(-1), 3);
});
test("correção de verdade no plano nunca é tratada como mudança de redação", async () => {
  const { soundScript } = await import("./plan-check.js");
  const plan = (da, regra = "") => ({ regra, casos: [{ caso: "Primeiro caso da aula", da, leva: "" }, { caso: "Segundo caso da aula", da: "fica igual", leva: "" }, { caso: "Terceiro caso da aula", da: "fica igual", leva: "" }] });
  const ask = (before, after, r1 = "", r2 = "") => soundScript(async () => reply(mock.plan({ casos: "errado", conserto: { ...three, ...plan(after, r2) } })), { question: "q", roteiro: plan(before, r1) }, 100);
  for (const [a, b] of [["marca 5 °C no freezer", "marca −5 °C no freezer"], ["a palavra leva crase", "a palavra não leva crase"], ["Dom João decide ficar no Rio", "Dom Pedro decide ficar no Rio"], ["a pressão diminui na panela", "a pressão aumenta na panela"]]) assert.equal((await ask(a, b)).why, "errado", b);
  assert.equal((await ask("vale quatro metros", "vale quatro metros", "s = 2t", "s = t²")).why, "errado", "a regra mudou");
  assert.deepEqual(await ask("a estufa recebe luz", "a estufa recebe luz, então"), { ok: true });
});
test("sinal e pontuação perdidos no caminho voltam sem estragar o que está ao lado", async () => {
  const { tidy } = await import("./notation.js");
  assert.equal(tidy("\tfrac{1}{2}"), "\\tfrac{1}{2}");
  assert.equal(tidy("frac{10}{2} = 5\\,\text{m/s}"), "\\frac{10}{2} = 5\\,\\text{m/s}");
  const open = async (fala) => (await openLesson(async () => reply(mock.opening({ fala })), { question: "q" }, 100))?.fala;
  assert.equal(await open("Em janeiro de 1822, uma multidão espera na porta do palácio do Rio. Por que D. Pedro resolveu ficar?"), "Em janeiro de 1822, uma multidão espera na porta do palácio do Rio.");
});
test("a mesma palavra dita por outro motivo não impede a pergunta; a escolha já respondida impede", async () => {
  const { riskedAt } = await import("./cadence.js");
  const at = (prior, antes, resposta, next) => riskedAt([row("Começo"), row(prior), { ...row(next), antes, resposta }, row("Fim")]);
  assert.ok(at("A temperatura aumenta dentro da panela", "O que acontece com a pressão?", "aumenta", "A pressão aumenta junto"));
  assert.equal(at("O gelo picado derrete antes do inteiro", "Qual derrete antes, o picado ou o inteiro?", "o picado", "O picado derrete antes"), null);
});
test("quem não ouviu a voz não ganha uma aula sobre a própria frase", async () => {
  const x = await taught({ direction: "repeat", question: "Pode repetir, por favor? Não ouvi direito.", context: { history: ["Oi, professor"] } });
  assert.ok(!x.calls.some(([n]) => n === "lecture"));
});
test("duas igualdades na mesma linha se separam sem deixar barra solta", async () => {
  const { sequence } = await import("./teaching.js");
  const p = sequence({ mode: "more", target: -1, check: "", answer: "", say: "", part: "", rows: [row("Dados", "Olhe os dados.", "text", "setup"), row("2 + 3 = 5\\ \\text{e}\\ 2 · 3 = 6", "Somam cinco e multiplicam seis.", "math", "method"), row("x = 3", "Um deles é três.", "math", "result")] }, "solve", { task: "lesson", stage: "start" }, {}, () => {});
  assert.deepEqual([p, ...p.sequence].map((s) => s.rows[0].ink), ["Dados", "2 + 3 = 5", "2 · 3 = 6", "x = 3"]);
});
test("o desenho que o aluno citou chega a quem desenha o exercício", async () => {
  const figures = [];
  const r = { ...raciocinio, desenho: "quadro de Punnett completo, casa por casa" };
  await exercise({ ...both, board: () => reply({ mode: "more", target: -1, raciocinio: r, rows: formula, check: "", answer: "" }), lesson_figures: (b) => (figures.push(JSON.parse(b.input)), reply(mock.figures(b))) });
  assert.ok(figures.some((f) => /Punnett/.test(f.roteiroDaAula?.desenho || "")), JSON.stringify(figures.map((f) => f.roteiroDaAula)));
});
test("um desenho com uma peça torta é consertado, não jogado fora", async () => {
  const { compileFigures } = await import("./storyboard.js");
  const f = (linha, base, o = {}) => ({ linha, base, vista: "whole", rotulos: [], values: [], celulas: "", eixos: "", legenda: "", marcas: [], ...o });
  const one = (asked, rows) => compileFigures([asked], rows, "Pedido").at(0)?.spec;
  const h = [row("Rio, 1808"), row("Em 1821, as Cortes exigem a volta"), row("Em 9 de janeiro de 1822, ele fica")];
  assert.deepEqual(one(f(3, "timeline", { rotulos: ["1808|Corte portuguesa no Brasil; portos abertos ao comércio com nações amigas", "1821: as Cortes exigem a volta", "9 de janeiro de 1822|Pedro decide ficar"] }), h).labels, ["1808|Corte portuguesa no Brasil", "1821|as Cortes exigem a volta", "9 jan. 1822|Pedro decide ficar"]);
  // O quadrado de cruzamento, de todos os jeitos em que ele vem pedido.
  for (const [rotulos, celulas] of [[["Pai × Mãe", "A", "a"], "A|AA|Aa;a|aA|aa"], [["", "A", "a"], "A|AA|Aa;a|aA|aa"], [["A", "a"], "A|AA|Aa;a|aA|aa"], [["Pai", "A", "a", "Mãe", "A", "a"], "|A|a;A|AA|Aa;a|aA|aa"]]) {
    const spec = one(f(1, "table", { rotulos, celulas }), [row("Pai Aa e mãe Aa")]);
    assert.equal(spec?.variant, "A|AA|Aa;a|aA|aa", rotulos.join());
    assert.deepEqual(spec.labels.slice(1), ["A", "a"]);
  }
  assert.equal(one(f(1, "chain", { rotulos: ["A pressão da água empurra a parede do vaso para fora, com muita força", "O vaso racha"] }), [row("O vaso racha")]).labels.length, 2);
  // O que a aula não disse continua fora, sem levar o resto junto.
  assert.deepEqual(one(f(1, "bars", { rotulos: ["Antes", "Depois", "Outro"], values: [240, 204, 999] }), [row("De 240 para 204")]).values, [240, 204]);
  assert.equal(one(f(1, "bars", { rotulos: ["Um", "Dois"], values: [77, 88] }), [row("De 240 para 204")]), undefined);
});
