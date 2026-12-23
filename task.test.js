// A questão atual: escolhida, presa, visível, e a única que o professor vê.
import { test } from "node:test";
import assert from "node:assert/strict";
import { borrowed, brief, neighbours, partsOf, questionsOf, scoped, taskOf } from "./task.js";
import { regions } from "./crop.js";
import { consultPages, lessonContext } from "./study.js";
import { locate } from "./pages.js";
import { names, teachTurn } from "./review.js";
import { coaching } from "./pedagogy.js";
import { lessonPages } from "./composition.js";
import * as mock from "./lesson-mocks.js";

const item = (number, text, o = {}) => ({ number: String(number), text, kind: "question", legible: true, related: [], box: [50, 100, 450, 300], ...o });
const page = (order, items, o = {}) => ({ id: "p" + order, order, title: "Lista", printed: String(40 + order), scanned: true, legible: true, image: "foto" + order, items, ...o });
const lists = {
  "física": page(1, [item(7, "Um carro parte do repouso e acelera a 3 m/s². a) Qual é a velocidade depois de 8 s? b) Que distância ele percorre?"), item(8, "Um trem anda a 25 m/s e freia a 5 m/s². a) Em quanto tempo para? b) Que distância percorre?"), item(9, "Uma bola é solta de 45 m. Quanto tempo leva para cair?")]),
  "química": page(1, [item(1, "Quantos mols há em 36 g de água?"), item(2, "Qual a massa de 5 mol de gás carbônico?")]),
  "português": page(1, [item(3, "No trecho lido, o narrador é personagem? Justifique."), item(4, "Reescreva a frase na voz passiva."), item("", "Texto: O menino abriu a janela.", { kind: "passage", related: [3, 4] })]),
};
// O caderno em miniatura: a mesma regra de quem guarda a questão na página.
function desk(pages, answers = {}) {
  const b = { pages, active: 1, selected: [], item: 0, part: "", task: null, asked: [] };
  const select = (n, i = 0, second = 0, zoom = false, part = "", index = null) => Object.assign(b, { active: n, selected: [n], item: i, part }, index != null ? { task: taskOf(pages[n - 1], index, part) } : {});
  b.say = async (q, chosen, step) => {
    const before = b.task;
    const r = await consultPages({ q, step, pages, active: b.active, selected: b.selected, item: b.item, part: b.part, task: b.task, chosen, signal: new AbortController().signal, read: async () => {}, waiting() {}, select, request: async (_, payload) => (b.asked.push(payload), { page: typeof answers === "function" ? answers(q, payload) : (answers[q] ?? 0) }) });
    if (r.left) Object.assign(b, { task: null, item: 0, part: "", selected: [] });
    return Object.assign(r, { mudou: (before?.id ?? null) !== (b.task?.id ?? null) });
  };
  return b;
}
for (const [subject, list] of Object.entries(lists))
  test("a questão escolhida resiste a tudo o que não é um pedido de outra: " + subject, async () => {
    const [first, second] = list.items, b = desk([list], () => ({ intent: "same" }));
    await b.say("Resolve a questão " + first.number);
    assert.equal(b.task.numero, Number(first.number));
    for (const q of ["Entendi.", "Não entendi essa parte.", "Por que você fez isso?", "O que é isso que você falou?", "ok", "Me dá um exercício parecido", "Pode repetir?"]) {
      const r = await b.say(q);
      assert.equal(b.task?.numero, Number(first.number), q);
      assert.equal(r.mudou, false, q);
    }
    const r = await b.say("Agora a questão " + second.number);
    assert.equal(b.task.numero, Number(second.number));
    assert.equal(r.mudou, true);
    await b.say("Volta para a questão " + first.number);
    assert.equal(b.task.numero, Number(first.number));
  });
test("a letra muda dentro da mesma questão, e a busca que falha não solta a questão", async () => {
  const b = desk([lists["física"]], () => { throw Error("fora do ar"); });
  await b.say("Faz a questão 7 letra a");
  assert.deepEqual([b.task.numero, b.task.parte], [7, "a"]);
  await b.say("e a letra b?");
  assert.deepEqual([b.task.numero, b.task.parte], [7, "b"]);
  await b.say("Não sei o que é aceleração, explica melhor");
  assert.equal(b.task.numero, 7);
});
test("só sai da questão quem pede outro assunto", async () => {
  const b = desk([lists["química"]], (q) => (/revolução/.test(q) ? 0 : { intent: "same" }));
  await b.say("Resolve a questão 1");
  assert.equal(b.asked.length, 0);
  await b.say("O que é um mol mesmo?");
  assert.equal(b.task.numero, 1);
  assert.match(b.asked[0].focus.atual, /Questão 1: Quantos mols/);
  const r = await b.say("Me explica a revolução francesa");
  assert.equal(b.task, null);
  assert.equal(r.mudou, true);
});
test("duas fotos com o mesmo número: a que foi tocada é a que vale", async () => {
  const pages = [page(1, [item(3, "Some 12 e 30")]), page(2, [item(3, "Divida 90 por 6")])];
  const b = desk(pages, () => ({ intent: "same" }));
  const r = await b.say("Vamos para a questão 3.", { n: 2, index: 0, part: "" });
  assert.equal(b.task.foto, 2);
  assert.match(r.material, /Divida 90/);
  assert.doesNotMatch(r.material, /Some 12/);
  assert.deepEqual(questionsOf(pages).map((q) => [q.foto, q.numero]), [[1, 3], [2, 3]]);
});
test("a questão leva o texto-base e a continuação dela, e nada das vizinhas", () => {
  const pt = lists["português"], t = taskOf(pt, 0);
  assert.match(t.enunciado, /narrador.*\nTexto: O menino/s);
  assert.doesNotMatch(t.enunciado, /voz passiva/);
  const f = taskOf(lists["física"], 0, "b");
  assert.deepEqual([f.partes, f.parte, brief(f).rotulo], [["a", "b"], "b", "Questão 7, letra b"]);
  assert.deepEqual(neighbours(lists["física"], f).map((o) => o.questao), ["8", "9"]);
  assert.deepEqual(partsOf("Calcule a) 2 + 2 b) 3 + 3 c) 4"), ["a", "b", "c"]);
  for (const s of ["f(a) = 2", "A letra a) sozinha", "O vetor (b) e (a)"]) assert.deepEqual(partsOf(s), [], s);
});
test("o recorte junta pedaços vizinhos e respeita as bordas da página", () => {
  assert.deepEqual(regions([[0, 0, 400, 200], [100, 190, 420, 400]]), [[0, 0, 442, 422]]);
  assert.equal(regions([[50, 700, 450, 950], [550, 50, 950, 200]]).length, 2);
});
test("dado que é de outra questão é reconhecido; conta, conversão e dado do aluno não", () => {
  const p = lists["física"], t = brief(taskOf(p, 0)), o = neighbours(p, taskOf(p, 0));
  const r = (ink, role = "setup") => ({ ink, role });
  assert.deepEqual(borrowed([r("v = 25 m/s; a = 5 m/s²")], t, o), [25, 5]);
  assert.deepEqual(borrowed([r("Bola solta de 45 m")], t, o), [45]);
  assert.deepEqual(borrowed([r("a = 3 m/s²; t = 8 s; g = 10"), r("d = 45")], t, o), [], "um número só, com os dados daqui, é coincidência");
  for (const ok of ["a = 3 m/s²; t = 8 s", "v = 3 × 8 = 24", "t = 8 s = 8000 ms"]) assert.deepEqual(borrowed([r(ok)], t, o), [], ok);
  assert.deepEqual(borrowed([r("v = 25")], t, o, "e se fosse 25?"), []);
  assert.deepEqual(borrowed([r("a = 3"), r("x"), r("F = 45", "result")], t, o), [], "resultado pode coincidir");
});
test("ao trocar, nada da outra questão acompanha o pedido; ao continuar, só as linhas dela", () => {
  const base = { progress: { goal: "Questão 7" }, step: { check: "?" }, stop: { trecho: "x" }, history: ["resolve a 7", "agora a 8"], teacher: "falava da 7", visible: [[1, "math", "v = 24", "p1:0"], [2, "text", "Trem", "p1:1"], [3, "text", "solto", null]] };
  const tarefa = { id: "p1:1", rotulo: "Questão 8" };
  const moved = JSON.parse(lessonContext(JSON.stringify(base), { tarefa, mudou: true, outras: [] }));
  assert.deepEqual(moved.visible, [[2, "text", "Trem"]]);
  assert.deepEqual(moved.history, []);
  for (const k of ["progress", "step", "stop", "teacher"]) assert.equal(moved[k], undefined, k);
  const kept = scoped(structuredClone(base), { tarefa, mudou: false });
  assert.equal(kept.progress.goal, "Questão 7");
  assert.equal(kept.visible.length, 1);
  assert.equal(scoped(structuredClone(base), {}).visible.length, 3, "sem material, tudo como antes");
});
test("na lousa, cada questão e cada letra tem o seu lugar", () => {
  const r = (id, parte) => ({ role: "method", kind: "text", ink: "x", turn: "t1.1", lesson: "t1", tarefa: id ? { id, parte } : null });
  assert.equal(lessonPages([r("7", "a"), r("7", "a"), r("7", "b"), r("8", "")]).length, 3);
  assert.equal(lessonPages([r(), r()]).length, 1);
});
test("quem procura a questão pode responder que continua na mesma", async () => {
  let body;
  const call = async (_, b) => ((body = b), { answers: [{ name: "page", choice: "same" }] });
  const catalog = [{ title: "Lista", items: ["7 question Um carro"] }];
  assert.deepEqual(await locate(call, "não entendi", catalog, 1, { item: 7, atual: "Questão 7: Um carro" }), { intent: "same" });
  assert.ok(body.questions[0].choices.some((c) => c.value === "same" && /Questão 7/.test(c.description)));
  await locate(call, "não entendi", catalog, 1, { item: 0 });
  assert.ok(!body.questions[0].choices.some((c) => c.value === "same"));
});
const reply = (d) => ({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(d) }] }], usage: { input_tokens: 1, output_tokens: 1 } });
test("solução com os dados da questão vizinha não vai ao ar, mesmo com a conta certa", async () => {
  const p = lists["física"], tarefa = brief(taskOf(p, 0)), outras = neighbours(p, taskOf(p, 0));
  const solution = (v, a, t) => [
    { role: "setup", kind: "text", ink: `a = ${a} m/s²; t = ${t} s`, speech: "Estes são os dados." },
    { role: "method", kind: "math", ink: "v = a \\cdot t", speech: "A velocidade cresce com o tempo." },
    { role: "method", kind: "math", ink: `v = ${a} \\cdot ${t}`, speech: "Trocamos as letras." },
    { role: "result", kind: "math", ink: `v = ${v}`, speech: `A velocidade é ${v} metros por segundo.` },
    { role: "verify", kind: "math", ink: `${v} / ${a} = ${t}`, speech: "Voltando, dá o tempo." },
  ].map((r) => ({ ...r, labels: [], values: [], variant: "", highlight: false }));
  const right = solution(24, 3, 8), wrong = solution(225, 5, 45);
  const seen = [];
  const teach = (board, ref) => teachTurn(async (path, b) => {
    if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "math", direction: "lesson", effort: "low", format: "solve", stage: "start", evidence: "internal" }).map(([name, choice]) => ({ name, choice })) };
    const name = b.text.format.name;
    seen.push([name, JSON.stringify(b)]);
    if (name === "board") return reply({ mode: "more", target: -1, rows: board, check: "", answer: "" });
    if (name === "independent_solution") return reply({ state: "answer", checks: [], ask: "", check: "", answer: "", steps: ref.map(({ role, ink, speech, kind }) => ({ role, line: ink, speech, kind })) });
    if (name === "review") return reply({ conclusion: "", falha: "none", review: b.text.format.schema.properties.review.enum[0], consistency: "consistent", coverage: "covered", ...(b.text.format.schema.properties.falas ? { falas: Object.fromEntries(Object.keys(b.text.format.schema.properties.falas.properties).map((k) => [k, "ok"])) } : {}) });
    if (name === "learner_gaps") return reply(mock.gaps(b));
    if (name === "fact_check") return reply(mock.facts(b));
    if (name === "lesson_figures") return reply(mock.figures(b));
    if (name === "step_recovery") return reply({ lesson: null });
    if (name === "material_review") return reply({ motivo: "", sao_deste: /45/.test(b.input) && !/= 24/.test(b.input) ? "nao" : "sim" });
    return reply({ ok: true });
  }, "Resolve a questão 7", { settings: {}, blocks: true, coordinated: true, tarefa, outras }, {}, new AbortController().signal, [], () => {}, () => {}, true);
  const a = await teach(wrong, right);
  // O nome sorteado da galeria pode ter qualquer algarismo.
  const told = (plan) => JSON.stringify(plan, (k, v) => (k === "album" ? undefined : v));
  assert.ok(!told(a.plan).includes("45"), "ficou a versão desta questão: " + a.review.status);
  assert.match([a.plan, ...(a.plan.sequence || [])].map((s) => s.rows[0].ink).join(" "), /24/);
  const b = await teach(wrong, wrong);
  assert.ok(!told(b.plan).includes("225"), b.review.status);
  for (const who of ["board", "independent_solution", "learner_gaps"]) assert.match(seen.find(([n]) => n === who)[1], /Um carro parte do repouso/, who);
  assert.match(coaching({ stage: "start" }, { withReview: true, settings: {}, tarefa }), /só os dados do enunciado dela/);
});
test("ao entrar numa questão, a primeira fala diz qual é", () => {
  const plan = { rows: [{ speech: "O carro sai parado." }] };
  names(plan, { rotulo: "Questão 7, letra b" });
  assert.equal(plan.rows[0].speech, "Questão 7, letra b. O carro sai parado.");
  names(plan, { rotulo: "Questão 7, letra b" });
  assert.equal(plan.rows[0].speech.match(/Questão 7/g).length, 1);
});
test("depois de entendido até aqui, pedir outra questão ou letra navega; responder uma pergunta, não", async () => {
  const pausa = { pause: "Entendido até aqui?", check: "Entendido até aqui?" }, pergunta = { check: "Qual é a aceleração?" };
  for (const [q, n, parte] of [["Agora a 8.", 8, ""], ["Próxima.", 8, ""], ["a 8", 8, ""], ["vamos para a oito", 8, ""], ["Letra b.", 7, "b"], ["agora a b", 7, "b"], ["faz a b", 7, "b"], ["vamos para a b", 7, "b"]]) {
    for (const step of [pausa, undefined]) {
      const b = desk([lists["física"]], () => ({ intent: "same" }));
      await b.say("Faz a questão 7 letra a");
      await b.say(q, null, step);
      assert.deepEqual([b.task.numero, b.task.parte], [n, parte], q + (step ? " com pausa" : ""));
    }
  }
  for (const [q, n] of [["8", 7], ["é 8", 7], ["deu 8", 7], ["3", 7], ["agora faz a questão 8", 8], ["próxima questão", 8]]) {
    const b = desk([lists["física"]], () => ({ intent: "reply" }));
    await b.say("Faz a questão 7 letra a");
    await b.say(q, null, pergunta);
    assert.equal(b.task.numero, n, q + " com pergunta aberta");
  }
});
test("quantidade não é número de questão", async () => {
  for (const q of ["me dá 3 exercícios parecidos", "me dá mais 2 exercícios desses", "faltam 9 questões ainda?", "fiz 8 exercícios ontem", "tenho 9 exercícios pra amanhã"]) {
    const b = desk([lists["física"]], () => ({ intent: "same" }));
    await b.say("Resolve a questão 7");
    await b.say(q);
    assert.equal(b.task.numero, 7, q);
  }
  for (const [q, n] of [["a terceira questão", 3], ["a 3ª questão", 3], ["questão 4", 4], ["a questão quatro", 4]]) {
    const b = desk([lists["português"]]);
    await b.say(q);
    assert.equal(b.task?.numero, n, q);
  }
});
test("outra foto: com uma questão ela é a atual, com várias o professor pergunta qual", async () => {
  const one = page(2, [item(3, "Calcule a área do triângulo de base 6 e altura 4.")]), many = page(2, [item(3, "Some 12 e 30"), item(4, "Divida 90 por 6")]);
  for (const q of ["Faz essa.", "Resolve essa questão aqui da foto que mandei agora"]) {
    const b = desk([lists["física"], one], () => 2);
    await b.say("Resolve a questão 7 letra a");
    b.active = 2; b.selected = [2];
    await b.say(q);
    assert.deepEqual([b.task.foto, b.task.numero], [2, 3], q);
    const d = desk([lists["física"], many], () => 2);
    await d.say("Resolve a questão 7 letra a");
    d.active = 2; d.selected = [2];
    const r = await d.say(q);
    assert.match(r.message, /mais de uma questão/, q);
    assert.equal(r.choose, 2);
  }
});
test("volta para a questão, sem número, é a que foi deixada", async () => {
  const b = desk([lists["química"]], () => 0);
  await b.say("Resolve a questão 2");
  const left = b.task;
  await b.say("Me explica a revolução francesa");
  assert.equal(b.task, null);
  const r = await consultPages({ q: "Volta para a questão", pages: b.pages, active: 1, selected: [], item: 0, part: "", task: null, last: left, signal: new AbortController().signal, read: async () => {}, waiting() {}, request: async () => ({ page: 0 }), select: (n, i, s, z, p, index) => (b.back = index) });
  assert.equal(b.back, 1);
  assert.match(r.material, /5 mol/);
});
test("alternativas não são letras a resolver, itens são, em qualquer ordem de leitura", () => {
  assert.deepEqual(partsOf("Qual é a velocidade média do ônibus? a) 40 km/h b) 50 km/h c) 60 km/h d) 70 km/h e) 80 km/h"), []);
  assert.deepEqual(partsOf("A capital do Brasil é: a) Rio b) Salvador c) Brasília d) Recife"), []);
  assert.deepEqual(partsOf("Calcule: a) 2 + 2 c) 4 + 4 b) 3 + 3 d) 5 + 5"), ["a", "b", "c", "d"]);
  assert.deepEqual(partsOf("Leia o texto. a) Quem narra? b) Explique o título. c) Dê um exemplo. d) Reescreva a frase."), ["a", "b", "c", "d"]);
});
test("o que a folha diz para todas vai com cada questão, e a continuação da outra página também", () => {
  const p = page(1, [item(5, "Uma pedra cai de 45 m. Quanto tempo leva?"), item(6, "Um corpo cai por 4 s. De que altura?"), item("", "Use g = 10 m/s² em todas as questões.", { kind: "other" })]);
  const t = taskOf(p, 0);
  assert.match(t.enunciado, /45 m.*\nUse g = 10/s);
  assert.ok(!neighbours(p, t).some((o) => o.dados.includes(10)));
  const next = page(2, [item("", "O raio mede 3 m.", { kind: "continuation" })]);
  const whole = taskOf(p, 0, "", [{ page: next, items: next.items }]);
  assert.match(whole.enunciado, /raio mede 3 m/);
  assert.equal(whole.outrasFotos[0].foto, 2);
});
test("o alarme só recusa quando se confirma, e a conta certa com números iguais aos da vizinha passa", async () => {
  const p = page(1, [item(1, "Pedro tem 12 figurinhas e ganhou 8. Com quantas ficou?"), item(2, "Divida 20 balas entre 4 crianças.")]);
  const t = brief(taskOf(p, 0)), o = neighbours(p, taskOf(p, 0));
  assert.deepEqual(borrowed([{ role: "setup", ink: "12 + 8" }, { role: "result", ink: "12 + 8 = 20" }], t, o), []);
  assert.deepEqual(borrowed([{ role: "setup", ink: "20 balas; 4 crianças" }], t, o), [20, 4]);
});
