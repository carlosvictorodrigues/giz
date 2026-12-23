// Exercício é para tentar, dica não entrega a resposta, e uma dúvida no meio
// da aula termina de volta na aula.
import test from "node:test";
import assert from "node:assert/strict";
import { pose, reveals } from "./exercise.js";
import { guardQuestion } from "./planner.js";
import { decide } from "./routes.js";
import { teachTurn, verifyMaterial } from "./review.js";
import { fallbackRows } from "./claims.js";
import { another, clearer, closing, closingSolved, pace } from "./cadence.js";
import { illustrate } from "./aid.js";
import { listed, mixed, proseCaption, stacked, typeset } from "./notation.js";
import { aloud } from "./aloud.js";
import katex from "katex";
const { sessao, passo } = await import("./test-rig.mjs");

const plan = (kind, ink, speech, check = "") => ({ mode: "aside", check, rows: [{ kind, ink, speech }] });
test("o exercício fica escrito, com pergunta e resposta guardada", () => {
  const p = pose(
    plan("text", "Exercício", "Uma jaqueta custa 200 reais e está com 10% de desconto. Calcule quanto você pagará."),
    { format: "practice" }, {}, { answer: "R$ 180,00" },
  );
  assert.match(p.rows[0].ink, /200 reais.*10%/);
  assert.equal(p.check, "Calcule quanto você pagará.");
  assert.equal(p.expected, "R$ 180,00");
  assert.doesNotMatch(p.rows[0].speech, /Calcule/);
  // Enunciado já completo não é reescrito.
  const ok = pose(plan("text", "Um carro faz 120 km em 2 h", "Um carro faz 120 km em 2 horas.", "Qual é a velocidade média?"), { format: "practice" }, {}, { answer: "60 km/h" });
  assert.equal(ok.rows[0].ink, "Um carro faz 120 km em 2 h");
  assert.equal(ok.check, "Qual é a velocidade média?");
});
test("a dica nunca entrega o resultado, em qualquer matéria, e devolve a vez", () => {
  const cases = [
    ["15\\div 0{,}5=30\\ \\text{g/L}", "Meio litro cabe duas vezes em um litro; por isso são 30 gramas por litro.", "30 g/L", "Dissolva 15 g em 0,5 L.", "Qual é a concentração?"],
    ["t = \\sqrt{4} = 2\\text{ s}", "Falta só tirar a raiz. Ela dá dois segundos.", "2 s", "Uma pedra cai de 20 metros.", "Quanto tempo leva?"],
  ];
  for (const [ink, speech, answer, statement, open] of cases) {
    const p = pose(plan("math", ink, speech), { format: "hint" }, { step: { speech: statement, check: open } }, { answer });
    assert.match(p.rows[0].ink, /= \?$/);
    assert.ok(!reveals(p.rows[0].ink, answer, statement), p.rows[0].ink);
    assert.equal(p.check, open);
    assert.ok(p.rows[0].speech.split(" ").length >= 4);
  }
  // Um primeiro erro também devolve a vez; o segundo mostra a solução.
  const wrong = (reviews) =>
    pose(plan("math", "15 \\div 0{,}5 = 30", "Dividimos a massa pelo volume."), { format: "feedback", assessment: { result: "incorrect" } }, { progress: { reviews }, step: { check: "Qual é a concentração?" } }, { answer: "30" });
  assert.match(wrong(0).rows[0].ink, /\?$/);
  assert.match(wrong(1).rows[0].ink, /30$/);
});
test("dado do enunciado não é resposta entregue", () => {
  assert.equal(reveals("m = 20 g", "20 g/L", "Dissolva 20 g em 1 L"), false);
  assert.equal(reveals("C = 40 g/L", "40 g/L", "Dissolva 20 g em 0,5 L"), true);
  assert.equal(reveals("É a mitocôndria que produz energia", "mitocôndria", "Que organela produz energia?"), true);
});
test("dúvida no meio da aula é conferida e volta, sem virar prova; correção solta termina com convite", () => {
  const doubt = () => ({ mode: "more", block: "explain", check: "O que a tensão representa?", expected: "pressão", rows: [{ role: "concept", kind: "text", ink: "Tensão", speech: "É o empurrão." }] });
  const back = pace(doubt(), { format: "explain", back: true });
  assert.equal(back.pause, clearer);
  assert.equal(back.check, "");
  assert.ok(!("expected" in back) && !back.close);
  assert.equal(pace(doubt(), { format: "explain" }).check, "O que a tensão representa?");
  const right = () => plan("text", "Isso", "Você acertou, porque a massa dobrou.");
  assert.equal(pace(right(), { format: "feedback" }).pause, another);
  assert.equal(pace(right(), { format: "feedback", back: true, right: true }).pause, undefined);
  assert.equal(pace(right(), { format: "feedback", back: true }).pause, clearer, "depois de “não sei”, confere antes de seguir");
  assert.equal(pace(plan("text", "Quase", "Confira a divisão.", "Quanto dá?"), { format: "feedback" }).pause, undefined);
});
test("o desenho mostra como pergunta o que a aula ainda vai descobrir", () => {
  const r = (ink, role = "method") => ({ kind: "math", ink, speech: "Fala.", role, highlight: false });
  const make = (outline, question, ...inks) => {
    const p = { block: "solve", mode: "more", rows: [r(inks[0], "setup")], sequence: inks.slice(1).map((i) => ({ rows: [r(i)] })) };
    illustrate(p, { view: "whole", scope: "lesson", values: [], ...outline }, question);
    return [p, ...p.sequence].map((s) => s.rows[0].aid);
  };
  const bars = make({ kind: "bars", labels: ["Preço", "Desconto", "Total"], values: [240, 36, 204] }, "Um tênis de duzentos e quarenta reais com quinze por cento de desconto", "p = 15\\%", "240 \\times 0{,}15 = 36", "240 - 36 = 204");
  assert.deepEqual(bars.map((a) => a.later), [[1, 2], [2], undefined]);
  const group = make({ kind: "group", labels: ["1 mol: 18 g", "36 g: 2 mol"] }, "Quantos mols há em 36 g de água?", "M = 18", "36 \\div 18 = 2");
  assert.deepEqual(group.map((a) => a.labels[1]), ["36 g: ? mol", "36 g: 2 mol"]);
});
test("responder uma pergunta feita durante a dúvida também volta para a aula", async (t) => {
  const speech = ["A corrente é o fluxo de carga pelo fio.", "Dividimos a potência pela tensão da tomada.", "O chuveiro puxa vinte e cinco amperes."];
  const [head, ...sequence] = speech.map((s, i) => passo("Nota " + (i + 1), s, { stage: i ? "guide" : "start", block: "solve", ...(i === 2 ? { pause: closing, close: true } : {}) }));
  let n = 0;
  const r = await sessao(t, {
    plan: () =>
      [
        () => ({ ...head, sequence }),
        () => ({ ...passo("Empurrão", "Tensão é o empurrão que move as cargas no fio.", { stage: "guide", task: "difficulty", block: "explain" }), check: "Num cano de água, o que faz esse papel?", expected: "a pressão" }),
        () => passo("Pressão", "Isso mesmo, a pressão empurra a água pelo cano.", { stage: "advance", task: "lesson" }),
      ][n++](),
  });
  const cues = () => r.falas().map((e) => e.content.replace(/<\/?say>/g, ""));
  const reply = async (text) => { await r.aluno(text); r.delegar(); await r.clock.advance(2400); };
  await reply("Quantos amperes puxa o chuveiro?");
  await r.professor(speech[0]);
  await r.clock.advance(400);
  await reply("Peraí, o que é tensão mesmo?");
  const doubt = cues().at(-1);
  assert.match(doubt, /empurrão que move/);
  await r.professor(doubt);
  await r.clock.advance(1300);
  await reply("A pressão da água");
  assert.match(cues().at(-1), /Isso mesmo/);
  await r.professor("Isso mesmo, a pressão empurra a água pelo cano.");
  await r.clock.advance(3000);
  assert.equal(r.state.plans.length, 3, "não precisa pedir outra aula");
  assert.ok(speech.slice(1).some((s) => cues().at(-1) === "Voltando para a aula. " + s), cues().at(-1));
  assert.equal(r.state.plans[1].context.volta, true);
  assert.equal(r.state.plans[0].context.volta, false);
});
test("a lista de dados quebra entre um dado e outro, nunca no meio", () => {
  const tex = listed(typeset("h = 12 m; g = 10 m/s²; v_0 = 0"));
  assert.equal(tex.match(/allowbreak/g).length, 2);
  const bases = katex.renderToString(tex, { output: "html" }).match(/class="(?:katex-)?base"/g).length;
  assert.equal(bases, 3);
  assert.equal(listed("a = 1, b = -5, c = 6").match(/allowbreak/g).length, 2);
  for (const same of ["x = 2", "f(x, y) = 2", "P(a, b)", "a\\;b = 3", "\\begin{cases}x;y\\end{cases}"]) assert.equal(listed(same), same);
});
test("um cruzamento vira quadro, e explicar de novo não traz de volta o mesmo sólido", () => {
  const note = (ink) => ({ kind: "text", ink, speech: "Fala.", role: "concept", highlight: false });
  const make = (outline, q, again) => {
    const p = { block: "explain", mode: "more", rows: [note("Uma ideia")], sequence: [{ rows: [note("Outra ideia")] }] };
    illustrate(p, { view: "whole", scope: "lesson", values: [], labels: [], cells: "", ...outline }, q, again);
    return p.rows[0].aid;
  };
  const cross = make({ kind: "table", labels: ["Pai × Mãe", "A", "a"], cells: "A|AA|Aa; a|Aa|aa;" }, "Qual a chance?");
  assert.deepEqual([cross.kind, cross.variant], ["table", "A|AA|Aa;a|Aa|aa"]);
  // Linha com célula faltando não vai para a lousa.
  assert.equal(make({ kind: "table", labels: ["x", "y"], cells: "1|2|3" }, "Tabela"), undefined);
  const group = { kind: "group", labels: ["3 potes de água", "1 caixa cheia"] };
  assert.equal(make(group, "O volume da pirâmide", false).kind, "solid");
  const other = { kind: "bars", labels: ["pirâmide", "caixa"], values: [1, 3] };
  assert.equal(make(other, "de onde sai o um terço da pirâmide", true).kind, "bars");
});
test("quem responde logo depois da pergunta foi ouvido, mesmo se a frase anterior saiu diferente", async (t) => {
  const first = "O volume é um terço da área da base vezes a altura.";
  const [head, ...sequence] = [first, "Agora trocamos as letras pelos números."].map((s, i) => passo("Nota " + i, s, { stage: i ? "guide" : "start", block: "solve", ...(i ? {} : { pause: "Entendido até aqui?" }) }));
  const r = await sessao(t, { plan: (p, e) => (e.context.stop ? { mode: "resume", rows: [], follow: true } : { ...head, sequence }) });
  await r.aluno("Como calculo o volume?");
  r.delegar();
  await r.clock.advance(2400);
  // O Live resumiu a nota, mas a pergunta foi feita.
  await r.professor("Pois é, sai assim. Entendido até aqui?");
  await r.clock.advance(300);
  await r.aluno("Ah, entendi");
  r.delegar();
  await r.clock.advance(2400);
  assert.equal(r.state.plans[1].context.stop.pergunta, "Entendido até aqui?");
  assert.match(r.falas().at(-1).content, /trocamos as letras/);
});
test("um exercício nunca chega sem os dados", () => {
  // O enunciado inteiro numa frase só, com a pergunta também em check.
  const one = plan("text", "Queda de uma bola", "Uma bola é solta de 15 metros, com gravidade 10; qual é o tempo de queda?", "Qual é o tempo de queda?");
  one.answer = "Use h = gt²/2: t = √(2 × 15 ÷ 10) ≈ 1,73 s.";
  const { answer } = one;
  guardQuestion(one, { coordinated: true });
  pose(one, { format: "practice" }, {}, { answer });
  assert.match(one.rows[0].speech, /15 metros, com gravidade 10/);
  assert.match(one.rows[0].ink, /15/);
  assert.equal(one.check, "Qual é o tempo de queda?");
  assert.equal(one.expected, "≈ 1,73 s");
  // Sem dado nenhum, não é apresentado.
  assert.throws(() => pose(plan("text", "Queda", "Vamos praticar.", "Qual é o tempo?"), { format: "practice" }, {}, { answer: "2 s" }), /empty/);
  // Exercício de conceito não precisa de número.
  assert.equal(pose(plan("text", "Célula", "Pense na respiração da célula.", "Que organela produz energia?"), { format: "practice" }, {}, { answer: "mitocôndria" }).expected, "mitocôndria");
});
const decisions = (over) => async (_, b) => ({
  answers: b.questions.map((q) => {
    const choice = { tool: "text", effort: "low", stage: "revisit", direction: "next", format: "explain", participation: "other", evidence: "stable", ...over }[q.name] ?? q.choices[0].value;
    return { name: q.name, choice, confidence: 0.9, probabilities: [{ value: choice, probability: 0.9 }] };
  }),
});
const pendingCheck = { coordinated: true, blocks: true, withReview: true, visible: [[1, "text", "Bola"]], step: { speech: "Uma bola cai de 15 m.", check: "Qual é o tempo de queda?", expected: "1,73 s", pending: false }, progress: { goal: "Queda livre" } };
test("acerto dito por extenso é acerto, mesmo que o turno tenha outro nome", async () => {
  const right = await decide(decisions(), "Um vírgula setenta e três segundos", pendingCheck);
  assert.equal(right.assessment.result, "correct");
  assert.equal(right.format, "feedback");
  const wrong = await decide(decisions(), "Acho que é quatro", pendingCheck);
  assert.equal(wrong.assessment.result, "incorrect");
  // Pedido com número não é resposta.
  const other = await decide(decisions({ participation: "continue" }), "Pode ir para o exemplo dois", pendingCheck);
  assert.equal(other.assessment.result, "unassessed");
  // Pausa de compreensão não é prova.
  const pause = await decide(decisions(), "Entendi as duas", { ...pendingCheck, step: { ...pendingCheck.step, pause: "Entendido até aqui?" } });
  assert.notEqual(pause.assessment.result, "incorrect");
});
test("depois de tentar, o aluno sempre recebe um retorno, mesmo se a explicação cair na conferência", async () => {
  const run = (question) => {
    const route = decisions({ format: "feedback" });
    const call = async (kind, b) => {
      if (kind === "decisions" && b.questions.some((q) => q.name === "tool")) return route(kind, b);
      throw Error("sem revisor");
    };
    return teachTurn(call, question, structuredClone(pendingCheck), {}, new AbortController().signal);
  };
  const right = await run("Um vírgula setenta e três segundos");
  assert.match(right.plan.say, /resposta está certa.*Quer que eu passe mais um exercício/);
  assert.ok(!right.plan.retry);
  assert.match((await run("Acho que é quatro")).plan.say, /Ainda não é essa.*pista/);
});
test("unidade em pé, frase como frase", () => {
  assert.match(typeset("5.500 W ÷ 220 V = 25 A"), /25\\ \\text\{A\}/);
  assert.equal(typeset("M = R$ 1.061,21"), "M = \\text{R\\$}\\ 1.061{,}21");
  assert.ok(proseCaption("Capital: R$ 1.000,00; taxa: 2% ao mês; prazo: 3 meses"));
  assert.match(typeset("I = 25 A"), /25\\ \\text\{A\}/);
  for (const same of ["3 A + 2 B", "2 A = 10"]) assert.doesNotMatch(typeset(same), /text\{A\}/);
  for (const s of ["Aa × Aa: AA, Aa, Aa, aa; 1 de 4 resultados é aa", "A probabilidade é 1/4", "A cada mês, o saldo é multiplicado por 1 + a taxa mensal"]) assert.ok(proseCaption(s), s);
  for (const s of ["5.500 W ÷ 220 V", "mgh", "x é par", "massa = 5 g", "P(aa) = 1/4", "2x + 3"]) assert.ok(!proseCaption(s), s);
});
test("exercício e dica válidos não são recusados por um algarismo parecido", () => {
  const ask = (ink, speech, check, answer) => pose(plan("text", ink, speech, check), { format: "practice" }, {}, { answer });
  for (const [ink, speech, check, answer] of [
    ["Resolva 2x + 3 = 7", "Resolva a equação dois x mais três igual a sete.", "Quanto vale x?", "2"],
    ["9 balas entre 3 amigos", "Nove balas são divididas entre 3 amigos.", "Quantas para cada um?", "3 balas"],
    ["Verdadeiro ou falso: todo quadrado é retângulo", "Pense nos quatro ângulos retos.", "Verdadeiro ou falso?", "Verdadeiro"],
    ["Qual é maior: 3/4 ou 2/3?", "Compare as duas frações.", "Qual é maior?", "3/4"],
    ["5 Ω em 10 V por 2 h", "Um resistor de 5 ohms é ligado em 10 volts por 2 horas.", "Qual é a corrente?", "2 A"],
  ]) {
    const p = ask(ink, speech, check, answer);
    assert.equal(p.rows[0].ink, ink);
    assert.ok(p.check && p.expected);
  }
  assert.match(ask("240 - 36 = 204", "Um tênis de 240 reais tem 36 de desconto.", "Quanto pago?", "R$ 204,00").rows[0].ink, /= \?$/);
  const hint = (ink, speech, answer) => pose(plan("math", ink, speech), { format: "hint" }, { step: { speech: "Uma pedra cai de 20 metros.", check: "Quanto tempo?" } }, { answer }).rows[0];
  for (const ink of ["t^2 = \\frac{2h}{g}", "20 = \\frac{10 \\cdot t^2}{2}", "C = 2 \\pi r"])
    assert.equal(hint(ink, "Isole o tempo ao quadrado nesta relação.", "2 s").ink, ink);
  // Por extenso também é dizer a resposta.
  const said = hint("15 \\div 0{,}5 = 30", "Divida a massa pelo volume. São trinta gramas por litro.", "30 g/L");
  assert.match(said.ink, /\?$/);
  assert.doesNotMatch(said.speech, /trinta/);
});
test("o ponto de interrogação do desenho se resolve quando a aula descobre, e fórmula química fica inteira", () => {
  const r = (ink, role = "method") => ({ kind: "math", ink, speech: "Fala.", role, highlight: false });
  const make = (scope, outline, question, ...inks) => {
    const p = { block: "solve", mode: "more", rows: [r(inks[0], "setup")], sequence: inks.slice(1).map((i) => ({ rows: [r(i)] })) };
    illustrate(p, { view: "whole", values: [], cells: "", ...outline, scope }, question);
    return [p, ...p.sequence].map((s) => s.rows[0].aid?.labels?.join(" | "));
  };
  const mol = { kind: "group", labels: ["1 mol de água: 18 g", "36 g de água: 2 mol"] };
  for (const scope of ["first", "lesson"]) {
    const seen = make(scope, mol, "Quantos mols há em 36 gramas de água?", "m = 36 g", "M = 2 \\cdot 1 + 16", "M = 18", "n = 2");
    assert.match(seen[0], /\? g \| 36 g de água: \? mol/);
    assert.match(seen[1], /36 g de água: \? mol/, "o 2 da conta não é a resposta");
    assert.equal(seen[3], "1 mol de água: 18 g | 36 g de água: 2 mol");
  }
  const photo = make("lesson", { kind: "chain", labels: ["Entra CO2 e H2O", "Sai O2"] }, "Fotossíntese", "Luz", "x = 2");
  assert.equal(photo[0], "Entra CO2 e H2O | Sai O2");
});
test("quantificador da língua não é resposta nem dado trocado", () => {
  const hint = (ink, speech, answer) => pose(plan("text", ink, speech), { format: "hint" }, { step: { speech: "Resolva 2x + 3 = 7.", check: "Quanto vale x?" } }, { answer }).rows[0];
  const kept = hint("Subtraia 3 dos dois lados", "Tire três dos dois lados da equação para deixar o xis sozinho.", "x = 2");
  assert.match(kept.speech, /dois lados/);
  assert.match(kept.ink, /dois lados/);
  // A pergunta pequena da pista não é julgada pelo resultado final.
  const small = pose(plan("math", "t^2 = 45 \\div 5", "Falta só essa divisão.", "Quanto vale o tempo ao quadrado?"), { format: "hint" }, { step: { speech: "Uma pedra cai.", check: "Quanto tempo?", expected: "3 s" } }, { answer: "3 s" });
  assert.equal(small.expected, undefined);
  assert.equal(pose(plan("text", "9 m em 3 s", "Um carrinho anda 9 metros em 3 segundos.", "Qual é a velocidade?"), { format: "practice" }, {}, { answer: "3 m/s" }).exercise, true);
});
test("exercício novo não herda o gabarito do anterior", async (t) => {
  const ex = (n, ink, check, expected) => ({ ...passo(ink, "Uma pedra cai, caso " + n + ".", { mode: "aside", stage: "revisit", task: "lesson" }), check, expected, exercise: true });
  const queue = [ex(1, "Queda de 45 m", "Quanto tempo leva a primeira?", "3 s"), ex(2, "Queda de 20 m", "Quanto tempo leva a segunda?", "2 s")];
  const r = await sessao(t, { plan: () => queue.shift() ?? new Promise(() => {}) });
  const say = async (x) => { await r.aluno(x); r.delegar(); await r.clock.advance(2400); };
  await say("Me dá um exercício");
  await r.professor(r.falas().at(-1).content.replace(/<\/?say>/g, ""));
  await r.clock.advance(1300);
  await say("Não consegui, me dá um mais fácil");
  await r.professor(r.falas().at(-1).content.replace(/<\/?say>/g, ""));
  await r.clock.advance(1300);
  await say("Dois");
  const { step } = r.state.plans.at(-1).context;
  assert.equal(step.expected, "2 s");
  assert.equal(step.originalExpected, undefined);
  assert.equal((await decide(decisions(), "Dois", { ...pendingCheck, step })).assessment.result, "correct");
});
test("na terceira dúvida a aula continua esperando", async () => {
  const doubtful = { ...pendingCheck, volta: true, progress: { goal: "Queda livre", reviews: 2 }, step: { speech: "A altura é metade da gravidade vezes o tempo ao quadrado." } };
  const route = await decide(decisions({ direction: "difficulty", stage: "revisit" }), "Continuo sem entender essa parte", doubtful);
  assert.equal(route.side, true);
});
test("o conferente da foto tem espaço para pensar e responder, e o silêncio dele é perguntado de novo", async () => {
  const bodies = [];
  const answer = { draft: true, alternative: false, missing: false, ask: "" };
  const call = async (_, body) => (bodies.push(body), { output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(answer) }] }] });
  assert.deepEqual(await verifyMaterial(call, "Resolva a questão 2", {}, ["data:image/png;base64,AA"], [], []), answer);
  await verifyMaterial(call, "Resolva a questão 2", {}, ["data:image/png;base64,AA"], [], [], false);
  assert.ok(bodies[0].reasoning.effort === "low" && bodies[0].max_output_tokens >= 2000);
  assert.equal(bodies[1].reasoning.effort, "none");
});
test("o que a lousa consegue desenhar é notação válida, inclusive moeda e texto na fórmula", () => {
  for (const line of ["1º \\text{mês}: R\\$ 1.000{,}00 \\times 1{,}02 = R\\$ 1.020{,}00", "P = V \\cdot I \\quad\\Rightarrow\\quad I = \\frac{P}{V}", "\\int_0^1(1-u)^2\\,du=\\left[u-u^2+\\frac{u^3}{3}\\right]_0^1"])
    assert.ok(fallbackRows([{ line, speech: "Uma passagem da conta.", role: "method" }], "solve").length, line);
  for (const line of ["\\frac{1}{", "\\href{x}{y}", "\\begin{matrix} 1"])
    assert.throws(() => fallbackRows([{ line, speech: "Uma passagem.", role: "method" }], "solve"), /row|unsafe/, line);
});
test("divisão escrita com barra é desenhada como fração; unidade e caso ambíguo ficam em linha", () => {
  const draw = (s) => stacked(typeset(s));
  assert.equal(draw("T² = 4π²D³/[G(M + m)]"), "T^{2} = \\frac{4π^{2}D^{3}}{G(M + m)}");
  assert.equal(draw("ω² = G(M + m)/D³"), "ω^{2} = \\frac{G(M + m)}{D^{3}}");
  assert.equal(draw("2/3 + 1/6 = 5/6"), "\\frac{2}{3} + \\frac{1}{6} = \\frac{5}{6}");
  assert.match(draw("v = 180 km/2,5 h"), /frac\{180.*km.*\}\{2\{,\}5.*h/);
  // "÷" também: em cima e embaixo, nunca numa linha contínua.
  assert.equal(draw("I = P ÷ V"), "I = \\frac{P}{V}");
  assert.match(draw("5.500 W ÷ 220 V = 25 A"), /^\\frac\{5\.500.*W.*\}\{220.*V.*\} = 25/);
  assert.equal(stacked("x_{1} = (5 + 1) \\div 2"), "x_{1} = \\frac{5 + 1}{2}");
  for (const s of ["v = 20 m/s", "a/bc", "d = 18 g/mol", "x = 2"]) assert.equal(draw(s), typeset(s), s);
  for (const s of ["T² = 4π²D³/[G(M + m)]", "x = (5 ± √1)/2", "y = (x-1)(x+1)/x", "v = 180 km/2,5 h"])
    katex.renderToString(draw(s), { throwOnError: true, strict: "ignore" });
});
test("o convite final diz quem faz o quê", () => {
  for (const s of [closing, closingSolved, another]) {
    assert.match(s, /eu passe .*exercício.* para você resolver, ou ficou alguma dúvida\?$/);
    assert.ok(s.length <= 100, s);
  }
  const solved = { mode: "more", block: "solve", check: "", rows: [{ role: "setup", kind: "math", ink: "x = 2", speech: "É dois." }] };
  assert.equal(pace(structuredClone(solved), { format: "solve" }).pause, closingSolved);
  assert.equal(pace({ ...structuredClone(solved), block: "explain" }, { format: "explain" }).pause, closing);
});
test("fração dentro de raiz, de parênteses e de frase também é desenhada, e dita como fração", () => {
  assert.equal(stacked(typeset("t = √(2h/g)")), "t = \\sqrt{\\frac{2h}{g}}");
  const math = (s) => mixed(s).filter((p) => p.math).map((p) => p.math);
  assert.deepEqual(math("Conferência: em 8 s, a velocidade média é (0 + 24) ÷ 2 = 12 m/s; 12 × 8 = 96 m."), ["\\frac{0 + 24}{2} = 12\\ \\text{m/s}"]);
  assert.equal(math("Uma volta corresponde a 2π radianos; assim, T = 2π/ω.").length, 1);
  assert.equal(math("Logo, T²/D³ = 4π²/[G(M+m)]; essa razão é constante.").length, 1);
  for (const s of ["A pedra cai a 9,8 m/s².", "Dom Pedro I ficou em 1822.", "Use e/ou no texto, a 80 km/h.", "Substituímos v₀ = 0 m/s e a = 3 m/s²."]) {
    assert.deepEqual(math(s), [], s);
    assert.equal(mixed(s).map((p) => p.text).join(""), s, "a frase não perde nada");
  }
  assert.match(aloud(typeset("t = √(2h/g)")), /raiz quadrada do resultado de 2 vezes h dividido por g/);
  assert.doesNotMatch(aloud("t_2/t_1 = \\sqrt{2h_2/g}") || "", /\/| a a /);
});
test("a barra só vira fração quando é conta, e leva só o que é dela", () => {
  const drawn = (s) => stacked(typeset(s)).replace(/\\[,;! ]/g, " ").replace(/\s+/g, " ").trim();
  for (const [s, tex] of [
    ["m = 3/4 kg", "m = \\frac{3}{4} \\text{kg}"],
    ["t = 1/2 h", "t = \\frac{1}{2} \\text{h}"],
    ["1 1/2 + 2 = 3 1/2", "1\\frac{1}{2} + 2 = 3\\frac{1}{2}"],
  ]) assert.equal(drawn(s), tex, s);
  assert.match(drawn("v = 180 km/2,5 h"), /\\frac\{180.*km.*\}\{2.*5.*h.*\}/);
  for (const s of ["P(A/B) = 0,25", "Safra 2023/2024", "10/03 + 5 = 15/03", "7/9/1822"]) assert.doesNotMatch(drawn(s), /frac/, s);
  for (const s of ["De 10/03 a 15/03 = 5 dias", "Pressão 12/8 = 120 por 80 mmHg", "Compasso 3/4 = três tempos", "V/F = verdadeiro ou falso", "De 10/3 a 15/3 = 5 dias"]) {
    assert.ok(mixed(s).every((p) => p.text != null), s);
    assert.equal(mixed(s).map((p) => p.text).join(""), s);
  }
  assert.equal(aloud("m = \\frac{3}{4}\\text{ kg}"), "Aqui, m vale 3 quartos de kg.");
  assert.match(aloud("t = 3\\frac{1}{2}\\text{ h}"), /3 e meio/);
});
