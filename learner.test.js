// Verdadeiro não basta: alguém que nunca viu o assunto precisa acompanhar.
// Os casos são de matérias diferentes de propósito. O mecanismo não sabe qual é.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyMend, fillGaps, freshRows, readAsLearner, readFacts, settle } from "./learner.js";
import * as mock from "./lesson-mocks.js";
import { teachTurn } from "./review.js";
import { key } from "./progress.js";
import { maxNotes } from "./teacher.js";
import { stepFeed } from "./step-feed.js";

const row = (role, ink, speech, kind = "math") => ({ role, ink, speech, kind, variant: "", labels: [], values: [], highlight: false });
const lesson = (block, ...rows) => {
  const [head, ...sequence] = rows.map((r) => ({ mode: "more", block, singleStep: true, check: "", stage: "guide", task: "lesson", rows: [r] }));
  return { ...head, sequence };
};
const inks = (p) => [p, ...p.sequence].map((s) => s.rows[0]?.ink);
const subjects = {
  "física": [lesson("explain", row("concept", "Dois corpos giram em torno do centro de massa", "A gravidade mantém os dois em órbita.", "text"), row("method", "\\omega^2 = \\frac{G(M+m)}{D^3}", "Esta é a relação da órbita."), row("variation", "T^2 = \\frac{4\\pi^2 D^3}{G(M+m)}", "O período sai daí.")),
    [2, "termo", "ω: ângulo percorrido por segundo", "Chamamos de ômega a rapidez do giro, o ângulo percorrido a cada segundo."], [3, "passo", "T = \\frac{2\\pi}{\\omega}", "Uma volta inteira, dois pi, dividida pela rapidez do giro, dá o tempo da volta."]],
  "química": [lesson("solve", row("setup", "36 g de água", "Temos trinta e seis gramas.", "text"), row("method", "n = \\frac{m}{M}", "Dividimos as massas."), row("result", "n = 2\\text{ mol}", "São dois mols."), row("verify", "2 \\times 18 = 36", "Volta à massa.")),
    [2, "termo", "Mol é um pacote com um número fixo de partículas", "Mol conta partículas em pacotes sempre do mesmo tamanho."]],
  "história": [lesson("explain", row("concept", "As Cortes queriam limitar o Brasil", "Lisboa queria recuperar o controle.", "text"), row("example", "Dia do Fico, 1822", "Dom Pedro ficou no Brasil.", "text"), row("variation", "Independência, 1822", "O rompimento veio meses depois.", "text")),
    [2, "termo", "Cortes: assembleia que governava em Lisboa", "As Cortes eram a assembleia de deputados que passou a mandar em Portugal."]],
};
for (const [subject, [plan, ...found]] of Object.entries(subjects))
  test("a linha que falta entra no lugar certo, sem mexer nas aprovadas: " + subject, () => {
    const before = inks(plan);
    const gaps = found.map(([n, motivo, quadro, fala]) => ({ antes_da_linha: n, motivo, quadro, fala, line: key([plan, ...plan.sequence][n - 1].rows[0]) }));
    const full = fillGaps(plan, gaps);
    assert.deepEqual(inks(full).filter((x) => before.includes(x)), before);
    assert.equal(inks(full).length, before.length + found.length);
    for (const [n, , quadro] of found) assert.equal(inks(full).indexOf(quadro), inks(full).indexOf(before[n - 1]) - 1);
    assert.deepEqual(inks(plan), before, "a aula original não é alterada");
  });
test("o que não cabe na lousa, repete, pergunta ou passa do limite não entra", () => {
  const [plan] = subjects["física"], at = key(plan.sequence[0].rows[0]);
  const gap = (quadro, fala = "Uma explicação qualquer.") => ({ quadro, fala, line: at });
  for (const bad of [gap("\\href{x}{y}"), gap("Uma linha", "Você sabe o que é isso?"), gap(plan.rows[0].ink), gap(""), { ...gap("Linha"), line: "outra" }])
    assert.equal(fillGaps(plan, [bad]), null, bad.quadro);
  // Nunca antes da abertura, que o aluno já está ouvindo.
  assert.equal(fillGaps(plan, [{ quadro: "Antes", fala: "Antes de tudo.", line: key(plan.rows[0]) }]), null);
  const many = Array.from({ length: 40 }, (_, i) => gap("Passo número " + i));
  assert.ok(inks(fillGaps(plan, many)).length <= maxNotes);
});
const reply = (d) => ({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(d) }] }], usage: { input_tokens: 1, output_tokens: 1 } });
test("o leitor responde por cada linha, seja qual for a matéria", async () => {
  let body;
  const rows = [subjects["química"][0], ...subjects["química"][0].sequence].map((p) => p.rows[0]);
  const gaps = await readAsLearner(async (_, b) => ((body = b), reply(mock.gaps(b, { 2: ["termo", [{ quadro: "Mol", fala: "Um pacote." }]], 4: ["quadro", [{ quadro: "Dois mols pesam 36 g", fala: "" }]] }))), { question: "Quantos mols?", grade: 10, rows });
  assert.deepEqual(mock.names(body), ["linha2", "linha3", "linha4"], "nenhuma linha fica sem resposta");
  assert.deepEqual(gaps.map((g) => [g.motivo, g.line, !!g.replace]), [["termo", key(rows[1]), false], ["quadro", key(rows[3]), true]]);
  assert.equal(JSON.parse(body.input).linhas.length, 4);
  assert.match(body.instructions, /10º ano/);
  for (const why of ["termo", "origem", "caso", "passo", "elo", "quadro"]) assert.match(body.instructions, new RegExp("• " + why));
});
test("quem confere os fatos escreve primeiro quem fez o quê, e devolve a linha certa", async () => {
  let body;
  const rows = [subjects["história"][0], ...subjects["história"][0].sequence].map((p) => p.rows[0]);
  const wrong = await readFacts(async (_, b) => ((body = b), reply(mock.facts(b, { 2: { quadro: "Dia do Fico, janeiro de 1822", fala: "Dom Pedro recusou a ordem das Cortes." } }))), { question: "q", rows });
  const line = body.text.format.schema.properties.linha2;
  assert.equal(Object.keys(line.properties)[0], "verdade", "antes do veredito");
  assert.deepEqual(wrong.map((g) => [g.line, g.wrong, g.replace]), [[key(rows[1]), true, true]]);
});
test("linha errada é trocada; sem conserto confiável ela sai, ou a aula não vai", () => {
  const [plan] = subjects["história"], at = key(plan.sequence[0].rows[0]);
  const fix = { motivo: "fato", quadro: "Dom Pedro fica no Brasil em 1822", fala: "Ele recusou a ordem das Cortes.", line: at, replace: true, wrong: true };
  const whole = fillGaps(plan, [fix]);
  assert.deepEqual(inks(whole), [plan.rows[0].ink, fix.quadro, plan.sequence[1].rows[0].ink]);
  assert.deepEqual(inks(settle(plan, [fix], { rows: freshRows(plan, whole) }).plan), inks(whole));
  assert.equal(settle(plan, [fix], { rows: [] }).refused, true, "três linhas, uma falsa: não sobra aula");
  const long = lesson("explain", row("concept", "A", "Fala um.", "text"), row("example", "B", "Fala dois.", "text"), row("example", "C", "Fala três.", "text"), row("variation", "D", "Fala quatro.", "text"));
  Object.assign(long.sequence.at(-1), { check: "E agora?", expected: "sim" });
  const last = { ...fix, line: key(long.sequence.at(-1).rows[0]) };
  const left = settle(long, [last], null).plan;
  assert.deepEqual(inks(left), ["A", "B", "C"]);
  assert.equal(left.sequence.at(-1).check, "E agora?", "a pergunta não se perde");
});
test("pergunta que só pede eco é trocada, ou sai se a nova não foi conferida", () => {
  const [plan] = structuredClone(subjects["história"]);
  Object.assign(plan.sequence.at(-1), { check: "O que as Cortes queriam?", expected: "limitar o Brasil" });
  const ask = { motivo: "pergunta", ask: true, nova: "E se Dom Pedro tivesse voltado?", resposta: "Lisboa mandaria" };
  const swapped = settle(plan, [ask], { rows: [], ask: true }).plan.sequence.at(-1);
  assert.equal(swapped.check, ask.nova);
  assert.equal(swapped.answer, "Lisboa mandaria");
  assert.equal(settle(plan, [ask], { rows: [], ask: false }).plan.sequence.at(-1).check, "");
});
// A aula inteira, do pedido ao plano, com modelos simulados.
const good = [row("concept", "Pressão das Cortes", "As Cortes queriam reduzir a autonomia do Brasil.", "text"), row("example", "Dia do Fico, 1822", "Dom Pedro recusou voltar a Portugal.", "text"), row("variation", "Setembro de 1822", "Novas ordens levaram ao rompimento.", "text")];
const newLines = (b) => Object.keys(b.text.format.schema.properties).filter((k) => k !== "motivo");
const allSound = (b) => reply({ motivo: "", ...Object.fromEntries(newLines(b).map((k) => [k, "ok"])) });
async function teach(over = {}, packets) {
  const calls = [];
  const verdict = (b) => {
    const p = b.text.format.schema.properties;
    return reply({ ...(p.falas ? { falas: Object.fromEntries(Object.keys(p.falas.properties).map((k) => [k, "ok"])) } : {}), conclusion: "", falha: "none", review: p.review.enum[0], consistency: "consistent", coverage: "covered", ...(p.skip ? { skip: "0" } : {}) });
  };
  const answers = {
    board: () => reply({ mode: "more", target: -1, rows: good, check: "", answer: "" }),
    independent_solution: () => reply({ state: "answer", checks: [], ask: "", check: "", answer: "", steps: good.map(({ role, ink, speech, kind }) => ({ role, line: ink, speech, kind })) }),
    review: verdict,
    learner_gaps: (b) => reply(mock.gaps(b, { 2: ["termo", [{ quadro: "Cortes: assembleia de Lisboa", fala: "As Cortes eram a assembleia que governava Portugal." }]] })),
    fact_check: (b) => reply(mock.facts(b)),
    lesson_figures: (b) => reply(mock.figures(b)),
    lesson_opening: () => reply(null),
    learner_check: allSound,
    speech_review: () => reply({ ok: true }),
    ...over,
  };
  const { plan, review } = await teachTurn(
    async (path, body) => {
      if (path === "decisions") return { answers: Object.entries({ direction: "lesson", stage: "start", format: "explain", tool: "text", effort: "low" }).map(([name, choice]) => ({ name, choice })) };
      const name = body.text.format.name;
      calls.push(name);
      return answers[name](body);
    },
    "Como o Brasil ficou independente?", {}, {}, new AbortController().signal,
    [], packets && ((x) => packets.push(x)), () => {}, !!packets,
  );
  return { ink: inks({ sequence: [], ...plan }), plan, review, calls };
}
test("a aula aprovada ganha a linha que faltava antes de ir ao ar", async () => {
  const x = await teach();
  assert.deepEqual(x.ink, ["Pressão das Cortes", "Cortes: assembleia de Lisboa", "Dia do Fico, 1822", "Setembro de 1822"]);
  assert.equal(x.review.added, 1);
});
test("leitor mudo, linha nova reprovada ou nada a acrescentar: vai a aula aprovada, inteira", async () => {
  const plain = good.map((r) => r.ink);
  const broken = () => { throw Error("fora do ar"); };
  for (const over of [{ learner_gaps: broken }, { learner_check: (b) => reply({ motivo: "", ...Object.fromEntries(newLines(b).map((k) => [k, "erro"])) }) }, { learner_check: broken }, { learner_gaps: (b) => reply(mock.gaps(b)) }, { learner_gaps: (b) => reply(mock.gaps(b, { 2: ["passo", [{ quadro: "2 + 2 = 5", fala: "Somamos dois e dois." }]] })) }]) {
    const x = await teach(over);
    assert.deepEqual(x.ink, plain);
    assert.equal(x.review.added, undefined);
  }
});
test("um dos dois autores fora do ar não derruba a aula, e a que sobrou também é lida", async () => {
  const broken = () => { throw Error("fora do ar"); };
  for (const over of [{ board: broken }, { independent_solution: broken }]) {
    const x = await teach(over);
    assert.ok(x.ink.includes("Cortes: assembleia de Lisboa"), JSON.stringify([Object.keys(over), x.review.status, x.ink]));
  }
  // Os dois fora do ar: recusa comum, nunca uma exceção.
  const none = await teach({ board: broken, independent_solution: broken });
  assert.ok(["unavailable", "conflict"].includes(none.review.status));
});
test("a abertura aprovada sai enquanto o resto é lido, e a aula continua dela sem repetir", async () => {
  const packets = [];
  const x = await teach({}, packets);
  const steps = packets.filter((p) => p.mode === "step");
  assert.equal(steps.length, 1);
  assert.equal(steps[0].head.rows[0].ink, "Pressão das Cortes");
  assert.deepEqual(x.plan.continuation, { released: 1, start: 1 });
  assert.equal(x.ink[1], "Cortes: assembleia de Lisboa");
  // O navegador monta a aula com a mesma regra.
  const feed = stepFeed();
  const head = feed.accept(steps[0]);
  feed.finish(x.plan);
  assert.equal((await head.nextStep.next()).rows[0].ink, "Cortes: assembleia de Lisboa");
});
test("uma linha nova ruim não leva as boas junto", async () => {
  const x = await teach({
    learner_gaps: (b) => reply(mock.gaps(b, { 2: ["termo", [{ quadro: "Cortes: assembleia de Lisboa", fala: "As Cortes eram a assembleia que governava Portugal." }]], 3: ["passo", [{ quadro: "Dom Pedro era rei em 1700", fala: "Uma afirmação falsa." }]] })),
    learner_check: (b) => reply({ motivo: "", nova1: "ok", nova2: "erro" }),
  });
  assert.deepEqual(x.ink, ["Pressão das Cortes", "Cortes: assembleia de Lisboa", "Dia do Fico, 1822", "Setembro de 1822"]);
});
// O revisor recusa uma linha: ela é consertada e ele lê de novo.
const refuse = (reason, wrong) => {
  let n = 0;
  return (b) => {
    n++;
    const p = b.text.format.schema.properties, text = b.input;
    const bad = wrong.test(text);
    return reply({ ...(p.falas ? { falas: Object.fromEntries(Object.keys(p.falas.properties).map((k, i) => [k, bad && i === 1 ? "erro" : "ok"])) } : {}), conclusion: "", falha: bad ? reason : "none", review: bad ? "hold" : p.review.enum[0], consistency: bad ? "error" : "consistent", coverage: "covered", ...(p.skip ? { skip: "0" } : {}) });
  };
};
const cases = {
  "história": [good.map((r, i) => (i === 1 ? { ...r, ink: "Dia do Fico, 1889" } : r)), /1889/, { n: 2, quadro: "Dia do Fico, 1822", fala: "Dom Pedro decidiu ficar no Brasil em janeiro de 1822." }],
  "biologia": [[row("concept", "A célula produz energia", "A célula precisa de energia.", "text"), row("example", "O núcleo faz a respiração", "O núcleo produz a energia.", "text"), row("variation", "Músculo gasta mais", "Um músculo em exercício gasta mais energia.", "text")], /núcleo/, { n: 2, quadro: "A mitocôndria faz a respiração", fala: "A mitocôndria usa oxigênio e glicose para liberar energia." }],
};
for (const [subject, [rows, wrong, line]] of Object.entries(cases)) {
  const over = (fixed) => ({
    board: () => reply({ mode: "more", target: -1, rows, check: "", answer: "" }),
    independent_solution: () => reply({ state: "answer", checks: [], ask: "", check: "", answer: "", steps: rows.map(({ role, ink, speech, kind }) => ({ role, line: ink, speech, kind })) }),
    review: refuse("fact", wrong),
    speech_review: (b) => reply(wrong.test(b.input) ? { ok: false, erro: "uma afirmação está trocada" } : { ok: true, erro: "" }),
    learner_gaps: (b) => reply(mock.gaps(b)),
    lesson_mend: () => reply({ linhas: [fixed] }),
    step_recovery: () => reply({ lesson: null }),
  });
  test("linha recusada pelo revisor é consertada, e a aula não se perde: " + subject, async () => {
    const x = await teach(over(line));
    assert.equal(x.ink[1], line.quadro, x.review.status);
    assert.equal(x.ink.length, 3);
    assert.equal(x.ink[0], rows[0].ink);
  });
  test("se o conserto continua errado, o revisor recusa como antes: " + subject, async () => {
    const x = await teach(over({ ...line, quadro: rows[1].ink + " mesmo", fala: rows[1].speech }));
    assert.equal(x.review.status, "conflict");
    assert.ok(!x.ink.some((i) => wrong.test(i || "")));
  });
}
test("o editor não mexe na abertura já falada nem deixa a aula com linha repetida", () => {
  const [plan] = subjects["química"];
  assert.equal(applyMend(plan, []), null);
  assert.equal(applyMend(plan, [{ n: 2, quadro: plan.rows[0].ink, fala: "Uma fala qualquer." }]), null);
  const longer = applyMend(plan, [{ n: 5, quadro: "36 g são 2 mol de água", fala: "Respondendo ao pedido, trinta e seis gramas são dois mols." }]);
  assert.equal(inks(longer).length, 5);
  assert.deepEqual(inks(longer).slice(0, 4), inks(plan));
});
test("a pergunta ao aluno continua no fim quando o editor acrescenta uma linha, e o teto vale", () => {
  const [plan] = structuredClone(subjects["história"]);
  Object.assign(plan.sequence.at(-1), { check: "O que mudou depois do Fico?", expected: "o rompimento" });
  const longer = applyMend(plan, [{ n: 4, quadro: "Reconhecimento, 1825", fala: "Portugal reconheceu a independência três anos depois." }]);
  const parts = [longer, ...longer.sequence];
  assert.deepEqual(parts.map((p) => !!p.check), [false, false, false, true]);
  assert.equal(parts.at(-1).expected, "o rompimento");
  const full = lesson("explain", ...Array.from({ length: maxNotes }, (_, i) => row("concept", "Nota " + i, "Fala " + i, "text")));
  assert.equal(applyMend(full, [{ n: maxNotes + 1, quadro: "Mais uma", fala: "Outra fala." }]), null);
});
test("dado que falta no enunciado vira pergunta, nunca um valor inventado pelo editor", async () => {
  const x = await teach({
    independent_solution: () => reply({ state: "missing", checks: [], ask: "Qual é a aceleração do bloco?", check: "", answer: "", steps: [] }),
    review: refuse("missing", /./),
    lesson_mend: () => reply({ linhas: [{ n: 2, quadro: "a = 2 m/s²", fala: "A aceleração é dois." }] }),
  });
  assert.equal(x.review.status, "missing");
  assert.ok(!JSON.stringify(x.ink).includes("a = 2"));
});
test("a fala que alguém provou falsa não passa porque outra linha foi consertada", async () => {
  const x = await teach({
    independent_solution: () => reply({ state: "uncertain", checks: [], ask: "", check: "", answer: "", steps: [] }),
    board: () => reply({ mode: "more", target: -1, rows: [row("setup", "36 g de água", "Temos trinta e seis gramas.", "text"), row("method", "n = \\frac{m}{M}", "Dividimos a massa molar pela massa."), row("result", "n = 2\\text{ mol}", "São dois mols."), row("verify", "2 \\times 18 = 36", "Volta à massa.")], check: "", answer: "" }),
    speech_review: () => reply({ ok: false, erro: "linha 2 inverte as massas" }),
    lesson_mend: () => reply({ linhas: [{ n: 4, quadro: "18 \\times 2 = 36", fala: "Dezoito vezes dois volta aos trinta e seis." }] }),
    step_recovery: () => reply({ lesson: null }),
  });
  assert.ok(!JSON.stringify(x).includes("massa molar pela massa"));
});
test("dois autores concordam num fato trocado: quem confere corrige antes de ir ao ar", async () => {
  const mixed = good.map((r, i) => (i === 1 ? { ...r, ink: "A corte do Rio exigiu a volta, 1821", speech: "A corte que veio em 1808 exigiu a volta de Dom Pedro." } : r));
  const x = await teach({
    board: () => reply({ mode: "more", target: -1, rows: mixed, check: "", answer: "" }),
    independent_solution: () => reply({ state: "answer", checks: [], ask: "", check: "", answer: "", steps: mixed.map(({ role, ink, speech, kind }) => ({ role, line: ink, speech, kind })) }),
    learner_gaps: (b) => reply(mock.gaps(b)),
    fact_check: (b) => reply(mock.facts(b, { 2: { quadro: "As Cortes de Lisboa exigem a volta, 1821", fala: "Quem exigiu foi a assembleia reunida em Lisboa." } })),
  });
  assert.equal(x.ink[1], "As Cortes de Lisboa exigem a volta, 1821");
  assert.ok(!JSON.stringify(x.plan).includes("corte que veio em 1808 exigiu"));
});
test("conta errada numa linha nova cai sozinha, e o fato corrigido entra assim mesmo", async () => {
  const wrongDate = good.map((r, i) => (i === 1 ? { ...r, ink: "Dia do Fico, 1889" } : r));
  const authors = {
    board: () => reply({ mode: "more", target: -1, rows: wrongDate, check: "", answer: "" }),
    independent_solution: () => reply({ state: "answer", checks: [], ask: "", check: "", answer: "", steps: wrongDate.map(({ role, ink, speech, kind }) => ({ role, line: ink, speech, kind })) }),
    step_recovery: () => reply({ lesson: null }),
  };
  const fix = (b) => reply(mock.facts(b, { 2: { quadro: "Dia do Fico, 1822", fala: "Dom Pedro decidiu ficar em janeiro de 1822." } }));
  const sum = (b) => reply(mock.gaps(b, { 3: ["passo", [{ quadro: "2 + 2 = 5", fala: "Somamos dois e dois." }]] }));
  const x = await teach({ ...authors, fact_check: fix, learner_gaps: sum });
  assert.deepEqual(x.ink, ["Pressão das Cortes", "Dia do Fico, 1822", "Setembro de 1822"]);
  // Sem conserto, três linhas e uma falsa: melhor não dar.
  const y = await teach({ ...authors, fact_check: (b) => reply(mock.facts(b, { 2: {} })), learner_gaps: sum });
  assert.ok(!JSON.stringify(y.plan).includes("1889"), y.review.status);
  // O outro leitor calado não apaga o que já se sabe.
  const z = await teach({ ...authors, fact_check: fix, learner_gaps: () => { throw Error("fora do ar"); } });
  assert.ok(z.ink.includes("Dia do Fico, 1822"));
});
test("um passo de conta provado errado não some deixando um buraco", () => {
  const plan = lesson("solve", row("setup", "v = 20", "A velocidade é vinte."), row("method", "d = vt", "Distância é velocidade vezes tempo."), row("method", "d = 20 \\cdot 3", "Trocamos as letras."), row("result", "d = 60", "São sessenta metros."), row("verify", "60 / 20 = 3", "Volta aos três segundos."));
  for (const i of [0, 1, 3]) assert.equal(settle(plan, [{ motivo: "fato", quadro: "", fala: "", line: key(plan.sequence[i].rows[0]), replace: true, wrong: true }], null).refused, true, plan.sequence[i].rows[0].ink);
});
test("com a abertura no ar, frase continua frase na aula do segundo autor", async () => {
  const lines = ["30% de 200 é uma parte de 200", "Táxi: R$ 5 fixos mais R$ 2 por km", "A 72 km/h o carro anda 20 m em 1 s"];
  const packets = [];
  const x = await teach({
    lesson_opening: () => reply(mock.opening()),
    opening_check: () => reply({ motivo: "", veredito: "ok" }),
    board: () => { throw Error("fora do ar"); },
    independent_solution: () => reply({ state: "answer", checks: [], ask: "", check: "", answer: "", steps: lines.map((line, i) => ({ role: ["concept", "example", "variation"][i], kind: "text", line, speech: "Fala número " + (i + 1) + " desta aula." })) }),
    learner_gaps: (b) => reply(mock.gaps(b)),
  }, packets);
  assert.deepEqual(x.ink, [mock.opening().quadro, ...lines]);
  assert.equal(packets.find((p) => p.mode === "step").head.rows[0].ink, mock.opening().quadro);
  assert.equal(x.plan.continuation.start, 1);
});
test("abertura que demora ou é recusada não custa a aula", async () => {
  for (const over of [{ lesson_opening: () => new Promise((r) => setTimeout(r, 6000, reply(mock.opening())).unref?.()) }, { opening_check: () => reply({ motivo: "", veredito: "erro" }) }]) {
    const t = performance.now();
    const x = await teach({ lesson_opening: () => reply(mock.opening()), opening_check: () => reply({ motivo: "", veredito: "ok" }), learner_gaps: (b) => reply(mock.gaps(b)), ...over }, []);
    assert.deepEqual(x.ink, good.map((r) => r.ink), x.review.status);
    assert.ok(performance.now() - t < 5200);
  }
});
test("a abertura que está sendo conferida quando o tempo acaba é esperada, e não trocada por silêncio", async () => {
  let checks = 0;
  const packets = [], later = (ms, v) => new Promise((r) => setTimeout(r, ms, v));
  const x = await teach({
    lesson_opening: async () => (checks ? null : later(3600, reply(mock.opening()))),
    // Uma foi reprovada; a outra ainda está sendo lida aos 4,8 s.
    opening_check: () => (checks++ ? later(2000, reply({ motivo: "", veredito: "ok" })) : reply({ motivo: "", veredito: "erro" })),
    learner_gaps: (b) => reply(mock.gaps(b)),
  }, packets);
  assert.equal(checks, 2);
  assert.equal(x.ink[0], mock.opening().quadro);
  assert.equal(packets.find((p) => p.mode === "step").head.rows[0].ink, mock.opening().quadro);
});
test("linha acrescentada que só repete outra não entra; a que corrige uma falsa entra", async () => {
  const { settle, soundLines } = await import("./learner.js");
  const row = (ink, speech) => ({ kind: "text", ink, speech, role: "concept", highlight: false, labels: [], values: [], variant: "" });
  const step = (r) => ({ mode: "more", target: -1, rows: [r], block: "explain", check: "", singleStep: true });
  const lines = [row("A coluna fica abaixo de zero", "A coluna desce."), row("Uma marca abaixo: um grau", "Cada marca vale um grau."), row("Duas marcas abaixo: dois graus", "Descemos mais uma marca."), row("Três marcas abaixo: três graus", "E mais uma.")];
  const plan = { ...step(lines[0]), sequence: lines.slice(1).map(step) };
  const { key } = await import("./progress.js");
  const insert = { motivo: "elo", quadro: "A coluna pode descer mais de uma marca", fala: "Ela ainda pode descer mais.", line: key(lines[2]) },
    mend = { motivo: "fato", quadro: "Duas marcas abaixo de zero: dois graus", fala: "Descemos mais uma marca.", line: key(lines[2]), replace: true, wrong: true };
  const judge = (said) => async (added) => {
    let names;
    const call = async (_, b) => ((names = Object.keys(b.text.format.schema.properties)), { status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(Object.fromEntries(names.map((n) => [n, /^nova/.test(n) ? said : ""]))) }] }] });
    const good = await soundLines(call, { question: "O que é número negativo?", rows: [...lines, ...added], added }, 100);
    assert.deepEqual(names, ["motivo", "traz1", "nova1"], "diz o que a linha traz antes de julgar");
    return good;
  };
  const extra = (g) => row(g.quadro, g.fala),
    inks = (p) => p && [p, ...p.sequence].map((s) => s.rows[0].ink);
  assert.equal(settle(plan, [insert], await judge("repete")([extra(insert)])).plan, null);
  assert.ok(inks(settle(plan, [insert], await judge("ok")([extra(insert)])).plan).includes(insert.quadro));
  const mended = settle(plan, [mend], await judge("repete")([extra(mend)]));
  assert.ok(!mended.refused && inks(mended.plan).includes(mend.quadro) && !inks(mended.plan).includes(lines[2].ink));
});
