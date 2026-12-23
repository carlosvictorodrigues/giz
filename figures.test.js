// A figura acompanha cada linha, e nada nela é inventado. Casos de matérias
// diferentes: o mecanismo só sabe curvas, pedaços, itens e posições.
import { test } from "node:test";
import assert from "node:assert/strict";
import { curve, facts, frame, inside, marksOf, product, tell, validMark, written } from "./figures.js";
import { besideText, compileFigures, paintFigures, planFigures, soundFigures } from "./storyboard.js";
import * as mock from "./lesson-mocks.js";
import { openLesson, soundOpening } from "./opening.js";
import { prefer, quick, reset, strong } from "./models.js";
import { boardLine } from "./claims.js";
import { patience } from "./turn-state.js";
import { mayBeLong, readPath, stepRequest, thisStep, upcoming } from "./path.js";
import { spatialSubject } from "./measure.js";
import { earlierAids } from "./composition.js";
import { compactPrompt, compactSchema } from "./compact.js";
import { purpose } from "./pedagogy.js";
import { instructions } from "./teacher.js";
import { closedNotes } from "./progressive.js";
import { pace } from "./cadence.js";
import { fillGaps } from "./learner.js";
import { key } from "./progress.js";
import { maxWritten } from "./teacher.js";
import { teachingSchema } from "./teaching.js";
import { independent, teachTurn, verifyMaterial } from "./review.js";

const row = (ink, speech = ink, kind = "text", role = "example") => ({ kind, ink, speech, role, labels: [], values: [], variant: "", highlight: false });
const lesson = (rows) => { const [h, ...t] = rows.map((r) => ({ mode: "more", block: "explain", singleStep: true, check: "", stage: "guide", task: "lesson", rows: [r] })); return { ...h, sequence: t }; };
const fig = (linha, base, o = {}) => ({ linha, base, vista: "whole", rotulos: [], values: [], celulas: "", eixos: "", legenda: "", marcas: [], ...o });
const mark = (tipo, a = 0, b = 0, n = 0, texto = "") => ({ tipo, a, b, n, texto });
const aids = (plan) => [plan, ...plan.sequence].map((p) => p.rows[0].aid);
const graph = (variant, values, labels = []) => ({ kind: "graph", variant, values, labels });
const near = (a, b, tol = 1e-3) => assert.ok(Math.abs(a - b) <= tol, a + " ≠ " + b);

test("inclinação, área e pontos são calculados, em qualquer curva", () => {
  near(facts(graph("poly", [1, 0, 0]), { type: "secante", a: 3, b: 5 }).slope, 8);
  near(facts(graph("poly", [1, 0, 0]), { type: "tangente", a: 3 }).slope, 6);
  near(facts(graph("poly", [-1, 0, 9]), { type: "area", a: -3, b: 3 }).area, 36);
  near(facts(graph("segments", [], ["0,0", "8,24"]), { type: "area", a: 0, b: 8 }).area, 96);
  near(facts(graph("sin", [1, 1, 0]), { type: "area", a: 0, b: Math.PI }).area, 2);
  near(curve(graph("segments", [], ["0,20", "10,50", "20,50"]))(15), 50);
});
test("a janela do gráfico contém tudo de que a aula fala", () => {
  for (const [spec, marks] of [[graph("poly", [1, 0, 0]), [["ponto", 3], ["secante", 3, 5]]], [graph("poly", [2, -8, 1]), [["tangente", -4]]], [graph("exp", [1, 1, 0]), [["ponto", 4]]], [graph("segments", [], ["0,300", "12,20"]), [["area", 0, 12]]]]) {
    const list = marks.map(([t, a, b = 0]) => validMark(spec, mark(t, a, b)));
    const [x0, x1, y0, y1] = frame(spec, list), f = curve(spec);
    for (const m of list) for (const x of m.type === "ponto" || m.type === "tangente" ? [m.a] : [m.a, m.b]) assert.ok(x0 < x && x < x1 && y0 < f(x) && f(x) < y1, JSON.stringify([spec, m]));
  }
});
test("funções escritas na lousa são reconhecidas, e o resto não vira função", () => {
  near(written("s(t) = \\frac{9{,}8}{2} t^2")(3), 44.1);
  near(written("f'(x) = 2x")(3), 6);
  for (const ink of ["A = \\pi r^2", "v = v_0 + at", "x = 4", "Uma frase", "H_2O"]) assert.equal(written(ink), null, ink);
  assert.deepEqual([product("3", "h"), product("h", "h"), product("10", "20"), product("A", "a")], ["3h", "h²", "200", "Aa"]);
});
test("cada tipo de figura aceita só as marcas que sabe desenhar", () => {
  for (const kind of Object.keys(marksOf)) assert.equal(validMark({ kind, variant: kind === "geometry" ? "polygon" : "", values: [], labels: ["a", "b"] }, mark("inventada", 1, 2, 1)), null);
  assert.equal(validMark(graph("log", [1, 1, 0]), mark("ponto", -2)), null, "fora do domínio");
  assert.equal(validMark(graph("poly", [1, 0, 0]), mark("secante", 2, 2)), null);
  assert.equal(validMark({ kind: "solid", variant: "cone", labels: [], values: [] }, mark("fatia", 140)), null);
});
const lessons = {
  "matemática": [[row("Olhe a curva"), row("f(x) = x^{2}", "A altura é x ao quadrado", "math"), row("\\frac{f(5) - f(3)}{5-3} = 8", "A subida média é 8", "math"), row("f'(3) = 6", "No ponto 3, 6", "math")],
    [fig(1, "poly", { values: [1, 0, 0], eixos: "x|altura" }), fig(3, "mesma", { marcas: [mark("secante", 3, 5)] }), fig(4, "mesma", { marcas: [mark("tangente", 3)] })]],
  "física": [[row("A velocidade vai de 0 a 24 m/s em 8 s"), row("A distância é a área"), row("d = 96\\text{ m}", "96 metros", "math")],
    [fig(1, "segments", { rotulos: ["0,0", "8,24"], eixos: "tempo (s)|velocidade (m/s)" }), fig(2, "mesma", { marcas: [mark("area", 0, 8)] })]],
  "biologia": [[row("O pai passa A ou a"), row("Cada casa junta uma letra de cada pai"), row("Uma em quatro é aa")],
    [fig(1, "parts", { rotulos: ["A|a", "A|a"], marcas: [mark("mostrar", 0, 0, 1)] }), fig(2, "mesma", { marcas: [mark("mostrar", 0, 0, 4)] }), fig(3, "mesma", { marcas: [mark("destaque", 2, 2)] })]],
  "história": [[row("1808: a corte chega ao Rio"), row("1820: Revolução do Porto"), row("1822: independência")],
    [fig(1, "timeline", { rotulos: ["1808|A corte chega", "1820|Revolução do Porto", "1822|Independência"], marcas: [mark("mostrar", 0, 0, 1)] }), fig(2, "mesma", { marcas: [mark("mostrar", 0, 0, 2)] }), fig(3, "mesma", { marcas: [mark("mostrar", 0, 0, 3)] })]],
  "geometria espacial": [[row("Uma laranja"), row("A rodela do meio é a maior"), row("Perto da ponta ela encolhe"), row("Todas juntas refazem a esfera")],
    [fig(1, "sphere"), fig(2, "mesma", { marcas: [mark("fatia", 0)] }), fig(3, "mesma", { marcas: [mark("fatia", 85)] }), fig(4, "mesma", { marcas: [mark("camadas", 0, 0, 14)] })]],
};
for (const [subject, [rows, figs]] of Object.entries(lessons))
  test("a mesma figura ganha algo novo a cada passo: " + subject, () => {
    const plan = lesson(structuredClone(rows)), list = [plan, ...plan.sequence].map((p) => p.rows[0]);
    const scenes = compileFigures(figs, list);
    assert.equal(scenes.length, figs.length);
    paintFigures(plan, scenes);
    const shown = aids(plan);
    assert.ok(shown.every(Boolean));
    assert.equal(new Set(shown.map((a) => a.run)).size, 1, "é a mesma figura");
    assert.equal(new Set(shown.map((a) => JSON.stringify(a.window))).size, 1, "a figura não pula");
    assert.ok(new Set(shown.map((a) => JSON.stringify(a.marks))).size >= figs.length, "e muda ao longo da aula");
    for (const s of scenes) assert.ok(tell(s.spec, s.marks).length > 8);
  });
test("o desenho não conta o resultado antes da aula", () => {
  const [rows, figs] = lessons["física"], plan = lesson(structuredClone(rows));
  paintFigures(plan, compileFigures(figs, [plan, ...plan.sequence].map((p) => p.rows[0])));
  const area = (a) => a.marks.find((m) => m.type === "area")?.label;
  assert.equal(area(aids(plan)[1]), "");
  assert.equal(area(aids(plan)[2]), "área = 96");
});
test("figura que não é da aula não entra: outra função, dado ou rótulo inventado", () => {
  const rows = [row("Olhe"), row("f(x) = x^{2}", "x ao quadrado", "math"), row("f(3) = 9", "nove", "math")];
  for (const bad of [fig(2, "poly", { values: [2, 0, 0] }), fig(2, "poly", { values: [1, 0] }), fig(2, "bars", { rotulos: ["A", "B"], values: [17, 42] }), fig(2, "table", { rotulos: ["Ano", "População"], celulas: "2050|700" }), fig(2, "segments", { rotulos: ["0,0", "55,81"] }), fig(9, "sphere"), fig(2, "mesma", { marcas: [mark("ponto", 3)] })])
    assert.deepEqual(compileFigures([bad], rows), [], JSON.stringify(bad));
  const [ok] = compileFigures([fig(2, "poly", { values: [1, 0, 0], legenda: "Cresce 77%" })], rows);
  assert.equal(ok.caption, "", "número que ninguém disse não vai na legenda");
});
test("a linha já falada não muda de figura, e linha nova ou retirada não perde o desenho", () => {
  const [rows, figs] = lessons["matemática"], plan = lesson(structuredClone(rows));
  const list = [plan, ...plan.sequence].map((p) => p.rows[0]);
  const scenes = compileFigures([fig(2, "poly", { values: [1, 0, 0] }), ...figs.slice(1)], list, "", 1);
  const filled = fillGaps(plan, [{ quadro: "Subir em média é dividir a subida pelo passo", fala: "Dividimos a subida pelo passo.", line: key(list[2]) }]);
  paintFigures(filled, scenes, "", 1);
  assert.equal(aids(filled)[0], undefined);
  assert.equal(aids(filled).slice(1).filter(Boolean).length, 4);
  const cut = lesson(structuredClone([rows[0], rows[2], rows[3]]));
  paintFigures(cut, scenes, "", 1);
  assert.equal(aids(cut)[1].variant, "poly", "a base vai para a linha seguinte");
});
const reply = (d) => ({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(d) }] }], usage: { input_tokens: 1, output_tokens: 1 } });
test("figura reprovada sai sozinha, e sem resposta do conferente nenhuma entra", async () => {
  const [rows, figs] = lessons["história"], scenes = compileFigures(figs, rows);
  const some = await soundFigures(async () => reply({ motivo: "", figura1: "ok", figura2: "erro", figura3: "ok" }), { question: "q", rows, scenes }, 100);
  assert.deepEqual(some, [scenes[0], scenes[2]]);
  assert.equal(await soundFigures(async () => reply(null), { question: "q", rows, scenes }, 100), null);
});

// O mesmo limite no pedido, no formato e na leitura da resposta.
test("uma solução do tamanho que se pede ao autor nunca é descartada pelo tamanho", async () => {
  const steps = Array.from({ length: maxWritten }, (_, i) => ({ role: "concept", line: "Passo " + i, speech: "Fala " + i }));
  let body;
  const ref = await independent(async (_, b) => ((body = b), reply({ state: "answer", steps, checks: [], ask: "", check: "", answer: "", outline: { kind: "none" } })), "Explique a fotossíntese", {}, { format: "explain", effort: "low" }, []);
  assert.equal(ref?.steps.length, maxWritten);
  assert.equal(body.text.format.schema.properties.steps.maxItems, maxWritten);
  assert.match(body.instructions, new RegExp("até " + maxWritten));
  assert.equal(teachingSchema("explain").properties.rows.maxItems, maxWritten);
});
test("a conferência da foto julga o que é da foto e diz o que diverge", async () => {
  let body;
  await verifyMaterial(async (_, b) => ((body = b), reply({ draft: true })), "Não entendi por que dividiu por 2", { step: { speech: "A área do triângulo é base vezes altura sobre 2." } }, ["data:image/png;base64,AA"], [], []);
  assert.match(body.input[0].content[0].text, /jaExplicado.*triângulo/);
  assert.ok(body.text.format.schema.properties.problema);
  assert.match(body.instructions, /exemplo próprio/);
});

// Pedido com vários assuntos.
const steps = [{ pedido: "Explique o que é derivada", nome: "a derivada" }, { pedido: "Explique a integral como soma de fatias", nome: "a integral" }, { pedido: "Calcule o volume da esfera com a integral", nome: "o volume da esfera" }];
test("um pedido grande vira passos, um pedido comum não", () => {
  const path = readPath(steps);
  assert.equal(upcoming(path).nome, "a integral");
  assert.match(stepRequest(path), /^Explique o que é derivada\. \(É o passo 1 de 3/);
  assert.equal(thisStep(stepRequest(path)), "Explique o que é derivada.");
  assert.equal(upcoming({ ...path, at: 2 }), undefined);
  assert.equal(readPath([]), null);
  assert.equal(readPath([{ pedido: "", nome: "x" }, steps[0]]), null);
  assert.equal(mayBeLong("O que é derivada?"), false);
  const end = pace(lesson([row("a"), row("b")]), { format: "explain", next: upcoming(path) });
  assert.match(end.sequence.at(-1).pause, /O próximo passo é a integral\. Posso seguir/);
});
const teach = async (question, context, seen) => {
  const rows = [row("O começo", "Uma situação concreta.", "text", "concept"), row("Um caso", "Um caso pequeno.", "text", "example"), row("Outro caso", "Outro caso diferente.", "text", "variation")];
  const call = async (path, b) => {
    if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "text", direction: context.stop ? "next" : "lesson", effort: "low", format: context.stop ? "brief" : "explain", stage: "start", evidence: "internal", sign: context.stop ? "follow" : undefined }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
    const name = b.text.format.name;
    seen.push([name, typeof b.input === "string" ? b.input : JSON.stringify(b.input)]);
    if (name === "lesson_path") return reply({ passos: steps });
    if (name === "lesson_opening") return reply(mock.opening());
    if (name === "opening_check") return reply({ motivo: "", veredito: "ok" });
    if (name === "fact_check") return reply(mock.facts(b));
    if (name === "board") return reply({ mode: "more", target: -1, rows, check: "", answer: "" });
    if (name === "independent_solution") return reply({ state: "answer", checks: [], ask: "", check: "", answer: "", steps: rows.map(({ role, ink, speech, kind }) => ({ role, line: ink, speech, kind })) });
    if (name === "review") return reply({ conclusion: "", falha: "none", review: b.text.format.schema.properties.review.enum[0], consistency: "consistent", coverage: "covered", ...(b.text.format.schema.properties.falas ? { falas: Object.fromEntries(Object.keys(b.text.format.schema.properties.falas.properties).map((k) => [k, "ok"])) } : {}) });
    if (name === "learner_gaps") return reply(mock.gaps(b));
    if (name === "lesson_figures") return reply(mock.figures(b, { 2: mock.figure("group", { rotulos: ["Um caso", "Outro caso"], marcas: [mark("mostrar", 0, 0, 1)] }), 4: mock.figure("mesma", { marcas: [mark("mostrar", 0, 0, 2)] }) }));
    if (name === "figure_check") return reply({ motivo: "", figura1: "ok", figura2: "ok" });
    return reply({ ok: true });
  };
  return teachTurn(call, question, { settings: {}, blocks: true, coordinated: true, ...context }, {}, new AbortController().signal, [], () => {}, () => {}, true);
};
test("a aula dá só o primeiro passo, anuncia o próximo, e o sim leva a ele", async () => {
  const seen = [], big = "Explica derivada para eu entender integral e o volume da esfera";
  const { plan, review } = await teach(big, {}, seen);
  const end = [plan, ...(plan.sequence || [])].at(-1);
  assert.equal(end.path?.at, 0, review.status);
  assert.match(end.pause, /a integral/);
  const inks = [plan, ...plan.sequence].map((p) => p.rows[0].ink);
  assert.equal(inks[0], mock.opening().quadro, "a aula começa pela cena");
  assert.equal(inks.length, 4, "e os autores continuam dela sem repetir");
  assert.deepEqual(plan.rows[0].aid.labels, ["A derivada", "A integral", "O volume da esfera"], "o caminho fica à vista");
  assert.equal(plan.continuation.start, 1);
  for (const who of ["board", "independent_solution"]) assert.match(seen.find(([n]) => n === who)[1], /abertura.*Uma cena real/, who);
  assert.ok(seen.findIndex(([n]) => n === "lesson_opening") < seen.findIndex(([n]) => n === "board"));
  const asked = JSON.parse(seen.find(([n]) => n === "independent_solution")[1]).question;
  assert.match(asked, /^Explique o que é derivada/);
  assert.match(asked, /destino do caminho todo é o volume da esfera: cite isso só na abertura/, "o destino é o motivo, não o assunto");
  assert.equal(spatialSubject(asked), undefined);
  assert.equal(end.path.fio, "Uma cena real", "a história continua no próximo passo");
  assert.ok(review.pictures >= 2, "e as linhas têm figura");
  const more = [];
  const next = await teach("pode", { path: end.path, stop: { pergunta: end.pause, trecho: "x", fecho: true }, step: { check: end.pause, pause: end.pause, close: true } }, more);
  const last = [next.plan, ...(next.plan.sequence || [])].at(-1);
  assert.equal(last.path?.at, 1);
  assert.match(last.pause, /o volume da esfera/);
  assert.match(more.find(([n]) => n === "independent_solution")[1], /soma de fatias.*Uma cena/);
});

// A aula tem um porquê, em qualquer matéria.
test("quem escreve a aula decide a cena, o problema e o outro lugar antes da primeira linha", async () => {
  for (const kind of ["explain", "examples"]) {
    assert.equal(Object.keys(teachingSchema(kind).properties)[0], "fio");
    assert.ok(compactSchema(kind).properties.fio);
    assert.ok(compactPrompt(kind).includes(purpose));
  }
  assert.equal(teachingSchema("solve").properties.fio, undefined, "exercício não vira palestra");
  assert.equal(compactSchema("explain", { again: true }).properties.fio, undefined, "nem uma dúvida pontual");
  let body;
  await independent(async (_, b) => ((body = b), reply(null)), "O que foi a Revolução Industrial?", {}, { format: "explain", effort: "low" }, []);
  assert.ok(body.instructions.includes(purpose) && body.text.format.schema.properties.fio);
  // A regra é da aula, não de uma matéria.
  assert.doesNotMatch(purpose, /derivad|integral|newton|velocidade|infla|célula|revolu/i);
  assert.match(instructions({}), /curiosidade quando surge um problema/);
});
test("a abertura sai assim que é escrita, mesmo com o fio antes dela", () => {
  const fio = { cena: "a", problema: "b", outro_lugar: "c" };
  const text = JSON.stringify({ fio, outline: { kind: "none" }, mode: "more", target: -1, rows: [{ ink: "Um", speech: "s" }, { ink: "Dois", speech: "s" }] });
  assert.equal(closedNotes(text.slice(0, text.indexOf("Dois")))[0]?.row.ink, "Um");
  const guided = JSON.stringify({ fio, opening: { ink: "Um", speech: "s" }, relation: [{ ink: "Dois", speech: "s" }, { ink: "Três", speech: "s" }], integrand: { ink: "x", speech: "s" } });
  assert.deepEqual(closedNotes(guided, true).map((n) => n.row.ink), ["Um", "Dois"]);
});
test("se a aula acaba sem dizer para que serve, a linha que falta fecha a aula, antes da pergunta", () => {
  const plan = lesson([row("Uma cena"), row("Um caso"), row("A regra")]);
  Object.assign(plan.sequence.at(-1), { check: "E neste caso?", expected: "sim" });
  const full = fillGaps(plan, [{ motivo: "sentido", quadro: "Onde isso aparece na rua", fala: "É por isso que o semáforo muda antes.", last: true }]);
  const parts = [full, ...full.sequence];
  assert.equal(parts.at(-1).rows[0].ink, "Onde isso aparece na rua");
  assert.deepEqual(parts.map((p) => p.check), ["", "", "", "E neste caso?"]);
  assert.equal(parts.at(-1).expected, "sim");
});
test("a figura anterior continua à vista quando outra entra, para comparar", () => {
  const aid = (variant, values, marks = []) => ({ kind: "graph", variant, values, labels: [], marks });
  const rows = [aid("poly", [1, 0, 0]), aid("poly", [1, 0, 0], [{ type: "ponto" }]), aid("poly", [0, 2, 0]), { kind: "solid", variant: "sphere" }, aid("sin", [1, 1, 0])].map((a) => ({ aid: a }));
  const all = rows.map((_, i) => i);
  assert.deepEqual(earlierAids(rows, all, 1), [], "marca nova não é outra figura");
  assert.deepEqual(earlierAids(rows, all, 2), [1], "fica a versão mais completa da anterior");
  assert.deepEqual(earlierAids(rows, all, 4), [3], "só a última, grande o bastante para ler");
});

// A abertura.
test("a abertura é uma cena: nem pergunta, nem marcação, e quem confere sabe disso", async () => {
  let body;
  const opening = await openLesson(async (_, b) => ((body = b), reply(mock.opening({ fala: "Você paga na feira um preço que alguém decidiu bem longe daqui. Quem decide isso?" }))), { question: "Por que houve a independência?" }, 100);
  assert.doesNotMatch(opening.fala, /\?/);
  assert.equal(body.text.format.schema.properties.passos, undefined);
  assert.equal((await openLesson(async () => reply(mock.opening({ quadro: "" })), { question: "q" }, 100)), null);
  assert.equal(await soundOpening(async (_, b) => ((body = b), reply({ detalhe: "", outro_assunto: "", motivo: "", veredito: "ok" })), { question: "q", opening }, 100), "ok");
  assert.match(body.instructions, /Não responder ao pedido.*não é erro/);
});
test("quem espera pode dizer oi, cadê ou pode continuar sem cancelar a aula", () => {
  for (const s of ["pode", "pode continuar", "oi", "oi professor", "e ai cade", "ta ai", "hum ok", "continua", "to esperando"]) assert.equal(patience(s), true, s);
  for (const s of ["pode explicar de novo", "nao entendi", "e a integral", "oi professor me explica derivada", "quanto da", "para", ""]) assert.equal(patience(s), false, s);
});
test("se a conta não tem o modelo mais forte, a aula sai com o rápido", async () => {
  reset();
  const used = [];
  const call = async (path, body) => {
    used.push(body.model);
    if (body.model === strong) throw Object.assign(Error("sem acesso"), { status: 404 });
    return "ok";
  };
  assert.equal(await prefer(call)("responses", { model: quick }), "ok");
  assert.equal(await prefer(call)("responses", { model: quick }), "ok");
  assert.deepEqual(used, [strong, quick, quick], "e não insiste a cada pedido");
  reset();
  // Ocupado: o rápido responde desta vez. Resposta já começada não se repete.
  const busy = (status) => async (path, body, timeout, delta) => {
    if (body.model !== strong) return "rápido";
    if (delta) delta("começo");
    throw Object.assign(Error("ocupado"), { status });
  };
  for (const status of [400, 429, 503]) {
    assert.equal(await prefer(busy(status))("responses", { model: quick }, 5000), "rápido", String(status));
    reset();
  }
  await assert.rejects(prefer(busy(503))("responses", { model: quick }, 5000, () => {}));
  reset();
  await assert.rejects(prefer(async () => { throw new DOMException("tempo", "TimeoutError"); })("responses", { model: quick }, 5000));
  reset();
});
const later = (ms, value, signal) => new Promise((ok, no) => { const t = setTimeout(() => ok(value), ms); signal?.addEventListener("abort", () => { clearTimeout(t); no(signal.reason); }, { once: true }); });
test("modelo forte que demora não leva a aula com ele: o rápido também responde, e o lento descansa", { timeout: 20000 }, async () => {
  reset();
  let calls = [];
  // Só responde, como quem confere uma imagem.
  const answers = (slow, quickly = 20) => async (path, body, timeout, delta, signal) => (calls.push(body.model), later(body.model === strong ? slow : quickly, body.model, signal));
  assert.equal(await prefer(answers(60))("responses", { model: quick }, 1000), strong);
  assert.deepEqual(calls, [strong], "no tempo normal, só ele");
  assert.equal(await prefer(answers(5000))("responses", { model: quick }, 1000), quick);
  assert.equal(await prefer(answers(520, 400))("responses", { model: quick }, 1000), strong, "quem chega primeiro");
  // Quem escreve é acompanhado: quase nada em três segundos é lentidão.
  const written = [];
  const writes = async (path, body, timeout, delta, signal) => {
    calls.push(body.model);
    if (body.model !== strong) return delta("texto inteiro do rápido"), "rápido";
    for (let i = 1; i < 100; i++) await later(300, 0, signal), delta("x".repeat(i * 6));
  };
  assert.equal(await prefer(writes)("responses", { model: quick }, 45000, (t) => written.push(t)), "rápido");
  assert.equal(written.at(-1), "texto inteiro do rápido", "nada do lento chega depois");
  calls = [];
  assert.equal(await prefer(answers(10))("responses", { model: quick }, 1000), quick);
  assert.deepEqual(calls, [quick], "não é chamado de novo por um tempo");
  // Quem cancela, cancela os dois.
  reset();
  const stop = new AbortController(), wait = prefer(answers(5000, 5000))("responses", { model: quick }, 1000, undefined, stop.signal);
  setTimeout(() => stop.abort(), 600);
  await assert.rejects(wait);
  reset();
});
// Uma linha com desenho próprio escondia as figuras de todas as outras.
test("linha que traz o próprio desenho fica como as outras: palavras de um lado, figura do outro", () => {
  for (const own of [{ kind: "timeline", labels: ["1808|Corte", "1822|Independência"] }, { kind: "table", labels: ["a", "b"], variant: "1|2" }, { kind: "graph", variant: "poly", values: [1, 0, 0] }]) {
    const plan = lesson([row("Um"), { ...row("Dois"), ...own }, row("Três")]);
    assert.equal(besideText(plan, 1), 1);
    assert.equal(plan.sequence[0].rows[0].kind, "text");
    assert.equal(aids(plan)[1].kind, own.kind);
  }
});
test("a figura é decidida linha por linha, e caixas de palavras não tomam o lugar de um gráfico", async () => {
  const [rows] = structuredClone([lessons["matemática"][0]]);
  let body;
  const raw = await planFigures(async (_, b) => ((body = b), reply(mock.figures(b, { 2: mock.figure("poly", { values: [1, 0, 0] }), 3: mock.figure("chain", { rotulos: ["subir", "dividir"] }) }))), { question: "q", rows, from: 1 }, 100);
  assert.deepEqual(mock.names(body), ["linha2", "linha3", "linha4"]);
  assert.deepEqual(raw.map((r) => r.linha), [2, 3]);
  const scenes = compileFigures(raw, rows, "", 1);
  assert.ok(scenes.length && scenes.every((s) => s.spec.variant === "poly"), "nenhuma caixa de palavras");
});
test("a legenda vale só para a linha dela e não usa nome que a aula não explicou", () => {
  const [rows, figs] = structuredClone(lessons["matemática"]);
  const plan = lesson(rows);
  paintFigures(plan, compileFigures([{ ...figs[0], legenda: "A curva sobe" }, { ...figs[1], legenda: "A secante entre 3 e 5" }], rows));
  assert.deepEqual(aids(plan).map((a) => a.caption), ["A curva sobe", undefined, undefined, undefined]);
  assert.ok(!aids(plan).some((a) => a.marks.some((m) => /inclina/.test(m.label))), "nem no rótulo da marca");
});
test("a lousa fica com a primeira afirmação inteira; o resto é da voz", () => {
  assert.equal(boardLine("A derivada mede a mudança num instante; a integral, que estudaremos depois, acumula mudanças. Juntas, ajudam."), "A derivada mede a mudança num instante");
  const short = "Uma frase curta; e outra.";
  assert.equal(boardLine(short), short);
  const whole = "Uma frase muito comprida que não tem nenhum ponto de parada no meio e por isso precisa ficar exatamente como está";
  assert.equal(boardLine(whole), whole, "nunca corta uma ideia no meio");
});
test("anos, ondas e o encontro de duas retas cabem na janela", () => {
  const years = graph("segments", [], ["1990,150", "2000,170", "2020,212"]), [x0, x1, y0, y1] = frame(years, []);
  assert.ok(x0 > 1970 && x1 < 2040 && y0 > 100 && y1 < 260, JSON.stringify([x0, x1, y0, y1]));
  assert.ok(frame(years, [{ type: "area", a: 1990, b: 2020 }])[2] <= 0, "a área começa no eixo");
  assert.ok(frame(graph("segments", [], ["0,0", "8,24"]), [])[0] <= 0);
  for (const [spec, a] of [[graph("sin", [2, 1, 0]), 0.5], [graph("cos", [5, 1, 0]), 2]]) {
    const w = frame(spec, [{ type: "ponto", a }]);
    assert.ok(w[2] < -spec.values[0] && w[3] > spec.values[0], "a onda inteira");
  }
  const demand = { type: "reta", a: -1, b: 300 }, supply = graph("poly", [0, 2, 0]), w = frame(supply, [demand]);
  assert.ok(w[0] < 100 && w[1] > 100 && w[2] < 200 && w[3] > 200, "o cruzamento (100; 200) à vista");
  assert.ok(inside(demand, w));
  assert.equal(inside(demand, [0, 4, -10, 9]), false);
});
test("texto da marca e legenda também esperam a aula chegar ao número", () => {
  const rows = [row("Barras: 12 e 30"), row("Quantos a mais?", "Compare as duas"), row("30 - 12 = 18", "São dezoito a mais", "math")];
  const plan = lesson(rows);
  paintFigures(plan, compileFigures([fig(2, "bars", { rotulos: ["A", "B"], values: [12, 30], legenda: "B tem 18 a mais", marcas: [mark("diferenca", 1, 2, 0, "18 a mais")] })], rows));
  assert.equal(aids(plan)[1].marks[0].label, "");
  assert.equal(aids(plan)[1].caption, undefined);
  assert.equal(aids(plan)[2].marks[0].label, "18 a mais");
});

// A aula dada enquanto é escrita.
const { closedLines, cut, lecture, longest } = await import("./lecture.js");
test("as linhas prontas são lidas de um texto que ainda está chegando", () => {
  const whole = JSON.stringify({ fio: { cena: "a}", problema: "[", outro_lugar: '"' }, rows: [{ ink: "\\frac{1}{2}", speech: "a" }, { ink: "b ] }", speech: "c" }], check: "", answer: "" });
  const seen = [];
  for (let i = 0; i <= whole.length; i++) seen.push(closedLines(whole.slice(0, i)).length);
  assert.deepEqual([...new Set(seen)], [0, 1, 2]);
  assert.deepEqual(closedLines(whole).map((r) => r.ink), ["\\frac{1}{2}", "b ] }"]);
});
test("o trecho termina antes de uma ideia nova, e o fim da aula não deixa sobra de uma linha", () => {
  const r = (kind, role = "example") => ({ kind, role });
  assert.equal(cut([r("text"), r("math")], 0, false), null, "ainda não se sabe o que vem");
  assert.equal(cut([r("text"), r("math"), r("math"), r("math"), r("text")], 0, false), 4);
  assert.equal(cut([r("text"), r("math"), r("math"), r("text")], 0, false), 3);
  assert.equal(cut([r("text"), r("text"), r("text"), r("text"), r("text")], 0, true), 5);
  assert.equal(cut([r("text")], 1, true), null);
});
const topics = {
  "história": ["Em 1808 a corte portuguesa muda para o Rio", "Os portos se abrem para outros países", "O Rio passa a decidir coisas que eram de Lisboa", "Em 1820 uma revolução no Porto cria as Cortes", "As Cortes querem o poder de volta em Lisboa", "Em 1821 elas chamam Dom Pedro de volta", "Quem ganhou poder no Rio não quer perdê-lo", "Dom Pedro fica em janeiro de 1822", "Em setembro vem o rompimento", "Decidir perto ou longe muda a vida de quem mora"],
  "biologia": ["A folha recebe luz", "A água sobe da raiz", "O gás carbônico entra pela folha", "A luz quebra a água", "O oxigênio sai para o ar", "A energia fica guardada em açúcar", "O açúcar alimenta a planta", "No escuro a planta também respira", "Quem come a planta usa essa energia", "O pão guarda luz do sol"],
};
// Um modelo de mentira que escreve aos poucos, com o relógio de verdade.
function teacherMock(lines, over = {}) {
  const calls = [], times = {};
  const rows = lines.map((ink, i) => ({ role: i < 1 ? "concept" : i > lines.length - 3 ? "variation" : "example", kind: "text", ink, speech: "Explicação número " + (i + 1) + " sobre isto." }));
  const call = async (path, b, timeout, delta, signal) => {
    if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "text", direction: "lesson", effort: "low", format: "explain", stage: "start", evidence: "internal" }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
    const name = b.text.format.name;
    calls.push([name, b]);
    times[name] ??= performance.now();
    if (over[name]) return over[name](b, { delta, signal, calls });
    if (name === "lecture") {
      const text = JSON.stringify({ rows, check: "E se fosse ao contrário?", answer: "Mudaria tudo" });
      for (let i = 60; i < text.length; i += 60) {
        await new Promise((r) => setTimeout(r, 4));
        signal?.throwIfAborted();
        delta(text.slice(0, i));
      }
      times.written = performance.now();
      return reply(JSON.parse(text));
    }
    if (name === "lesson_opening") return reply(mock.opening());
    if (name === "opening_check") return reply({ motivo: "", veredito: "ok" });
    if (name === "fact_check") return reply(mock.facts(b));
    if (name === "learner_gaps") return reply(mock.gaps(b));
    if (name === "lesson_figures") return reply(mock.figures(b));
    if (name === "review") return reply({ conclusion: "", falha: "none", review: "alternative", consistency: "consistent", coverage: "covered", falas: Object.fromEntries(Object.keys(b.text.format.schema.properties.falas?.properties || {}).map((k) => [k, "ok"])), skip: "0" });
    return reply(mock.sound(b));
  };
  return { call, calls, times };
}
async function give(lines, over, question = "Por que o Brasil quis ficar independente?") {
  const m = teacherMock(lines, over), packets = [], sent = [];
  const out = await teachTurn(m.call, question, { settings: { grade: 8 }, blocks: true, coordinated: true }, {}, new AbortController().signal, [], (p) => (packets.push(p), sent.push(performance.now())), () => {}, true);
  // O que a página recebe, pela porta que ela usa.
  const { stepFeed } = await import("./step-feed.js");
  const feed = stepFeed(), steps = packets.filter((p) => p.mode === "step");
  for (const p of structuredClone(steps)) feed.accept(p);
  if (steps.length) feed.finish(structuredClone(out.plan));
  const heard = [];
  for (let i = 0; ; i++) {
    const part = await Promise.race([feed.slot(i).promise, new Promise((r) => setTimeout(r, 20, "nada"))]);
    if (!part || part === "nada") break;
    heard.push(part);
  }
  return { ...m, out, packets: steps, sent, heard };
}
for (const [subject, lines] of Object.entries(topics))
  test("a aula vai ao ar em trechos, inteira, em ordem e uma vez só: " + subject, async () => {
    const x = await give(lines);
    assert.deepEqual(x.heard.map((p) => p.rows[0].ink), [mock.opening().quadro, ...lines]);
    assert.ok(x.out.review.passages >= 3, JSON.stringify(x.out.review));
    assert.ok(x.sent[1] < x.times.written, "o primeiro trecho sai antes de a aula estar escrita");
    const pauses = x.heard.map((p) => !!p.pause);
    assert.ok(pauses.filter(Boolean).length >= 2 && !pauses.at(-1), "com paradas para o aluno");
    assert.equal(x.heard.at(-1).check, "E se fosse ao contrário?");
    assert.ok(x.heard.slice(0, -1).every((p) => !p.check));
    assert.ok(x.heard.every((p) => p.block === "explain" && p.singleStep));
    const [, author] = x.calls.find(([n]) => n === "lecture");
    assert.match(author.input, /abertura.*Uma cena real/);
    assert.equal(author.text.format.schema.properties.rows.maxItems, longest);
  });
test("um fato errado num trecho é corrigido antes de ser dito; sem conserto, a aula para ali com o que já valia", async () => {
  const wrong = 5, line = "Em 1821 elas chamam Dom Pedro de volta";
  const at = (b, give) => { const k = mock.names(b).find((n) => JSON.parse(b.input).linhas[+n.slice(5) - 1].quadro === line); return reply(mock.facts(b, k ? { [k.slice(5)]: give } : {})); };
  const fixed = await give(topics["história"], { fact_check: (b) => at(b, { quadro: "As Cortes de Lisboa chamam Dom Pedro em 1821", fala: "Quem chamou foi a assembleia de Lisboa." }) });
  assert.ok(fixed.heard.some((p) => p.rows[0]?.ink === "As Cortes de Lisboa chamam Dom Pedro em 1821"));
  assert.ok(!fixed.heard.some((p) => p.rows[0]?.ink === line));
  const broken = await give(topics["história"], { fact_check: (b) => at(b, {}), learner_check: (b) => reply(mock.sound(b)) });
  assert.ok(!broken.heard.some((p) => p.rows[0]?.ink === line), "a linha falsa não vai ao ar");
  assert.ok(broken.heard.length > wrong - 2);
});
test("autor melhor atrasado ou fora do ar: o rápido dá a aula, e o que já foi dito não se repete", async () => {
  reset();
  let n = 0;
  const x = await give(topics["biologia"], { lecture: (b, { delta }) => {
    n++;
    if (b.model === strong) throw Object.assign(Error("fora"), { status: 500 });
    const text = JSON.stringify({ rows: topics["biologia"].map((ink, i) => ({ role: i ? "example" : "concept", kind: "text", ink, speech: "Fala " + i + " da aula." })), check: "", answer: "" });
    delta(text);
    return reply(JSON.parse(text));
  } }, "Como a planta faz a própria comida?");
  reset();
  assert.ok(n >= 2);
  assert.deepEqual(x.heard.map((p) => p.rows[0].ink), [mock.opening().quadro, ...topics["biologia"]]);
  assert.equal(new Set(x.heard.map((p) => p.rows[0].ink)).size, x.heard.length);
  assert.ok(x.heard.at(-1).close, "sem pergunta, termina com o convite");
});
test("quem escreve para no meio: o aluno fica com o que valia e a aula continua depois", async () => {
  const x = await give(topics["história"], { lecture: async (b, { delta }) => {
    const text = JSON.stringify({ rows: topics["história"].map((ink, i) => ({ role: "example", kind: "text", ink, speech: "Fala " + i + " da aula." })), check: "", answer: "" });
    const half = text.slice(0, text.indexOf("As Cortes querem"));
    delta(half);
    await new Promise((r) => setTimeout(r, 300));
    throw Error("caiu");
  } });
  assert.ok(x.heard.length >= 4);
  assert.ok(x.heard.slice(0, 4).every((p) => p.rows[0]));
  assert.equal(new Set(x.heard.map((p) => p.rows[0]?.ink)).size, x.heard.length);
});
test("a figura de um trecho continua no seguinte, com as marcas e a mesma janela", async () => {
  const lines = ["A curva sobe cada vez mais", "f(x) = x^{2}", "f(3) = 9", "f(5) = 25", "Do 3 ao 5 ela sobe 16", "Isso é 8 por passo", "Do 3 ao 4 ela sobe 7", "Chegando perto do 3 sobra 6", "Essa é a subida naquele ponto"];
  const x = await give(lines, {
    lecture: async (b, { delta }) => { const d = { rows: lines.map((ink, i) => ({ role: i ? "example" : "concept", kind: /=/.test(ink) ? "math" : "text", ink, speech: "Fala " + i + " da aula." })), check: "", answer: "" }; delta(JSON.stringify(d)); return reply(d); },
    lesson_figures: (b) => { const rows = JSON.parse(b.input).linhas, at = {}; for (const k of mock.names(b)) { const n = +k.slice(5), q = rows[n - 1].quadro; if (/x\^/.test(q)) at[n] = mock.figure("poly", { values: [1, 0, 0] }); if (/f\(3\)/.test(q)) at[n] = mock.figure("mesma", { marcas: [mark("ponto", 3)] }); if (/ao 5/.test(q)) at[n] = mock.figure("mesma", { marcas: [mark("secante", 3, 5)] }); if (/ao 4/.test(q)) at[n] = mock.figure("mesma", { marcas: [mark("secante", 3, 4)] }); } return reply(mock.figures(b, at)); },
  }, "O que é derivada?");
  const shown = x.heard.map((p) => p.rows[0].aid).filter((a) => a?.kind === "graph");
  assert.ok(shown.length >= 6, JSON.stringify(x.out.review));
  assert.equal(new Set(shown.map((a) => a.run)).size, 1);
  assert.ok(shown.at(-1).marks.some((m) => m.type === "ponto") && shown.at(-1).marks.some((m) => m.b === 4));
  const w = shown.map((a) => JSON.stringify(a.window));
  assert.ok(new Set(w.slice(-4)).size <= 2, "a curva não fica pulando: " + [...new Set(w)]);
});
