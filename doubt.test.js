// A dúvida no meio da aula ganha uma resposta, e não outra aula. O que ela já
// contou não é contado de novo. E quem arrisca uma resposta certa ouve que acertou.
import test from "node:test";
import assert from "node:assert/strict";
import { answers, onlySign, sameWords } from "./answers.js";
import { alreadyTold } from "./told.js";
import { reaction } from "./guess.js";
import { teachTurn } from "./review.js";
const { sessao, passo } = await import("./test-rig.mjs");

const reply = (value) => ({ status: "completed", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }], usage: {} });
const cues = (r) => r.falas().map((e) => e.content.replace(/<\/?say>/g, ""));
const ask = async (r, text, ms = 2200) => {
  await r.aluno(text);
  r.delegar();
  await r.clock.advance(ms);
};

test("sinal trocado é resposta errada, e o aluno ouve que o tamanho está certo", () => {
  for (const [said, wanted] of [["dois graus", "−2 °C"], ["quatro", "-4 m/s"], ["menos 5", "5"]]) {
    assert.equal(answers(said, wanted), false, said);
    assert.equal(onlySign(said, wanted), true, said);
  }
  for (const [said, wanted] of [["menos dois graus", "−2 °C"], ["quatro", "4 m"], ["três", "−5"], ["quatro abaixo de zero", "−4"], ["zero", "0"]]) assert.equal(onlySign(said, wanted), false, said);
  assert.equal(answers("menos dois graus Celsius", "−2 °C"), true);
  assert.equal(answers("quatro abaixo de zero", "−4"), null, "dito com outras palavras, quem entende é que julga");
});
test("resposta em palavras igual à da próxima linha não precisa de juiz", () => {
  const heard = "Um desses ingredientes é a luciferina, dentro das células. Qual outro participante vem do ar?",
    line = "O oxigênio chega às células do vagalume.";
  assert.equal(sameWords("o oxigênio chega às células do vagalume", line, heard), true);
  assert.equal(sameWords("eu acho que o oxigênio chega nas células do vagalume", line, heard), true);
  assert.equal(sameWords("é o oxigênio que chega no vagalume", line, heard), false, "falta uma palavra: quem entende é que julga");
  assert.equal(sameWords("o oxigênio não chega às células do vagalume", line, heard), false);
  assert.equal(sameWords("o oxigênio chega às células do vagalume?", line, heard), false);
  assert.equal(sameWords("a luciferina chega às células do vagalume", line, heard), false);
  assert.equal(sameWords("o dobro da distância em 5 segundos", "O dobro da distância em 4 segundos", ""), false);
  assert.equal(sameWords("oxigênio", line, heard), false, "mais curto: quem entende é que julga");
  assert.equal(sameWords("qualquer coisa", "d = 3 g/cm³", heard), false);
});
test("a conferência do que já foi dito responde por linha e só aceita linha que existe", async () => {
  let body;
  const linhas = [{ n: 0, quadro: "A luciferina é uma substância", fala: "Um desses ingredientes.", pergunta: "Qual outro vem do ar?" }, { n: 1, quadro: "O oxigênio chega às células", fala: "Vem do ar." }, { n: 2, quadro: "A luciferase ajuda", fala: "É uma enzima." }];
  const call = async (_, b) => ((body = b), reply({ linhas: [{ n: 0, ensina: "", ja_dito: "inteiro", pergunta: "respondida" }, { n: 1, ensina: "", ja_dito: "inteiro", pergunta: "respondida" }, { n: 2, ensina: "", ja_dito: "parte", pergunta: "sem_pergunta" }, { n: 9, ensina: "", ja_dito: "inteiro", pergunta: "respondida" }] }));
  const rows = [{ ink: "O oxigênio reage com a luciferina", speech: "Os dois reagem." }];
  assert.deepEqual(await alreadyTold(call, rows, linhas, 100), { whole: [0, 1], answered: [0] });
  assert.equal(JSON.parse(body.input).linhasDaAula.length, 3);
  assert.equal(await alreadyTold(async () => assert.fail("não chama"), rows, [], 100), null);
  assert.equal(await alreadyTold(async () => assert.fail("não chama"), [], linhas, 100), null);
});
test("o juiz do palpite tira a resposta da linha antes de comparar", async () => {
  let body;
  const call = async (_, b) => ((body = b), reply({ esperada: "oxigênio", dita: "oxigênio", veredito: "certo", frase: "" }));
  assert.equal(await reaction(call, { pergunta: "Qual vem do ar?", palpite: "? O oxigênio chega às células", trecho: "", disse: "oxigênio" }, 100), "Isso mesmo!");
  assert.deepEqual(Object.keys(body.text.format.schema.properties), ["esperada", "dita", "veredito", "frase"]);
});

const parts = [
  ["O brilho nasce dentro do inseto", "Essa luz nasce dentro do vagalume."],
  ["A luciferina é uma substância", "Um desses ingredientes é a luciferina.", { pause: "Qual outro participante vem do ar?", guess: "O oxigênio chega às células" }],
  ["O oxigênio chega às células", "O oxigênio, um gás do ar, também participa."],
  ["A luciferase facilita a reação", "A luciferase ajuda os dois a reagirem."],
  ["d = 3", "Aqui está a conta.", {}, "math"],
  ["O vagalume brilha por uma reação", "Por isso ele brilha sem chama.", { pause: "Quer um exercício?", close: true }],
];
const lesson = (list = parts) => {
  const [head, ...sequence] = list.map(([ink, text, extra = {}, kind, more], i) => {
    const p = passo(ink, text, { stage: i ? "guide" : "start", block: "explain", ...extra });
    if (kind) p.rows[0].kind = kind;
    Object.assign(p.rows[0], more);
    return p;
  });
  return { ...head, sequence, emPartes: true };
};
const how = { stage: "guide", task: "difficulty", block: "explain" };
const aside = (contou) => ({
  ...passo("No corpo dele há dois ingredientes", "Dois ingredientes se encontram.", how),
  sequence: [passo("Um deles vem do ar: o oxigênio", "O oxigênio do ar encontra o outro.", { ...how, pause: "Assim ficou mais claro?" })],
  emPartes: true,
  contou,
});
async function interrupted(t, contou, list = parts, then = "Entendi") {
  let n = 0;
  const r = await sessao(t, { plan: () => (n++ ? aside(contou) : lesson(list)) });
  await ask(r, "Por que o vagalume brilha?");
  await r.professor(parts[0][1]);
  await r.clock.advance(1300);
  assert.ok(cues(r).at(-1).startsWith(list[1][1]), cues(r).at(-1));
  r.state.audio = true;
  await r.professor(list[1][1].split(" ").slice(0, 2).join(" "));
  await ask(r, "Peraí, não entendi essa parte. Por que é assim?");
  await r.professor("Dois ingredientes se encontram.");
  await r.clock.advance(1300);
  await r.professor("O oxigênio do ar encontra o outro. Assim ficou mais claro?");
  await r.clock.advance(1300);
  await ask(r, then);
  return r;
}
test("interrompido no meio da linha: o servidor recebe a linha cortada e as que faltam", async (t) => {
  const r = await interrupted(t, { whole: [], answered: [] });
  const { porVir, trecho } = r.state.plans[1].context;
  assert.deepEqual(porVir.linhas.map((l) => l.n), [0, 1, 2, 3, 4]);
  assert.equal(porVir.linhas[0].pergunta, "Qual outro participante vem do ar?");
  assert.match(trecho, /nasce dentro/);
  assert.equal(cues(r).at(-1), "Voltando para a aula. " + parts[1][1] + " " + parts[1][2].pause, "nada foi contado: a linha cortada é dita inteira");
});
test("a pergunta que a dúvida respondeu não é feita, e o que ela contou não volta", async (t) => {
  const r = await interrupted(t, { whole: [0, 1], answered: [0] });
  assert.equal(cues(r).at(-1), "Voltando para a aula. " + parts[3][1]);
});
test("linha com pergunta ainda aberta não é pulada, mesmo já contada", async (t) => {
  const r = await interrupted(t, { whole: [0, 1, 2], answered: [] });
  assert.ok(cues(r).at(-1).endsWith(parts[1][2].pause), cues(r).at(-1));
});
test("conta nunca é pulada", async (t) => {
  const r = await interrupted(t, { whole: [0, 1, 2, 3, 4], answered: [0] });
  assert.equal(cues(r).at(-1), "Voltando para a aula. " + parts[4][1]);
});

const cutLine = "A luciferina é uma substância guardada nas células e reage com o oxigênio que entra pelos tubinhos de ar.";
test("linha cortada depois de “Voltando para a aula.” não conta como dita", async (t) => {
  for (const [spoken, way] of [["Voltando para a aula. A luciferina é uma substância guardada nas células", "cortada"], ["Ótimo. Voltando para a aula. A luciferina é uma substância guardada nas células", "cortada"], ["Voltando para a aula.", "pausa"], ["Voltando para a aula. A luciferina é uma substância guardada nas células", "pausa"]]) {
    const r = await interrupted(t, { whole: [], answered: [] }, [parts[0], ["A luciferina reage", cutLine], ...parts.slice(2)]);
    assert.equal(cues(r).at(-1), "Voltando para a aula. " + cutLine);
    const n = cues(r).length, { step } = r.board;
    await r.professor(spoken);
    if (way === "cortada") await ask(r, "Peraí, o que é célula?");
    else await r.clock.advance(1400);
    assert.ok(!step.completed, spoken);
    if (way === "pausa") assert.equal(cues(r).length, n, "nada é dito por cima da pausa");
  }
});
test("linha inteira depois do prefixo conta como dita, com ou sem o prefixo na voz", async (t) => {
  for (const before of ["Voltando para a aula. ", "", "Ótimo. "]) {
    const r = await interrupted(t, { whole: [], answered: [] }, [parts[0], ["A luciferina reage", cutLine], ...parts.slice(2)]);
    await r.professor(before + cutLine);
    await r.clock.advance(1400);
    assert.equal(cues(r).at(-1), parts[2][1], JSON.stringify(before));
  }
});
test("palpite ao contrário não ouve “isso mesmo”", () => {
  for (const [said, line] of [
    ["o volume aumenta e a pressão diminui", "O volume diminui e a pressão aumenta"],
    ["o calor passa do corpo frio para o corpo quente", "O calor passa do corpo quente para o corpo frio"],
    ["a metrópole pagava impostos à colônia", "A colônia pagava impostos à metrópole"],
    ["forma-se hidróxido gasoso", "Forma-se hidrogênio gasoso"],
    ["a lua gira em torno do sol", "O sol gira em torno da lua"],
    ["o volume diminui ou aumenta e a pressão aumenta", "O volume diminui e a pressão aumenta"],
  ]) assert.equal(sameWords(said, line, ""), false, said);
  assert.equal(sameWords("eu acho que o volume diminui e a pressão aumenta", "O volume diminui e a pressão aumenta", ""), true);
});
test("grau de ângulo e grau Fahrenheit não viram grau Celsius", () => {
  assert.equal(answers("30 graus celsius", "30°"), null);
  assert.equal(answers("36 graus celsius", "36 °F"), null);
  assert.equal(answers("30 graus", "30 °C"), true);
});
test("só o sinal trocado: o juiz decide se vale, e na dúvida aponta o sinal", async () => {
  const stop = { pergunta: "Qual a velocidade?", palpite: "-4 m/s", trecho: "", disse: "quatro metros por segundo" };
  const say = (veredito, frase = "") => reaction(async () => reply({ esperada: "", dita: "", veredito, frase }), stop, 100);
  assert.equal(await say("certo"), "Isso mesmo!", "“caiu quanto?” se responde sem sinal");
  for (const v of ["errado", "parcial", "incerto"]) assert.equal(await say(v, "Falta o menos"), "O tamanho está certo, mas repare no sinal.");
});
const table = { kind: "table", labels: ["Tempo", "Altura"], values: [], variant: "1 s|5 m;2 s|20 m" };
test("linha que traz figura ou resultado não é pulada; figura que a seguinte também traz, sim", async (t) => {
  const build = (extra, next = {}) => [parts[0], parts[1], ["Veja a altura a cada segundo", "A tabela mostra a altura.", {}, "", extra], ["Em 2 s desce 20 m", "Já desceu vinte metros.", {}, "", next], parts[5]];
  const back = async (list) => cues(await interrupted(t, { whole: [0, 1, 2], answered: [0] }, list)).at(-1);
  assert.match(await back(build({ aid: table })), /A tabela mostra/);
  assert.match(await back(build({ role: "result" })), /A tabela mostra/);
  assert.match(await back(build({ aid: table }, { aid: table, role: "result" })), /vinte metros/);
});
test("aula sem fecho não acaba em silêncio, mesmo com tudo já contado", async (t) => {
  const open = [...parts.slice(0, 4)];
  const r = await interrupted(t, { whole: [0, 1, 2], answered: [0] }, open);
  assert.equal(cues(r).at(-1), "Voltando para a aula. " + open[3][1]);
});
test("dúvida dentro da dúvida: o servidor continua sabendo o que a aula ainda vai contar", async (t) => {
  const r = await interrupted(t, { whole: [], answered: [] }, parts, "Ainda não. De onde vem esse oxigênio?");
  const { porVir, volta } = r.state.plans[2].context;
  assert.equal(volta, true);
  assert.deepEqual(porVir.linhas.map((l) => l.n), [0, 1, 2, 3, 4]);
});

async function doubt({ direction = "difficulty", format = "explain", tool = "text", question = "Peraí, não entendi essa parte. Por que é assim?", mocks = {} } = {}) {
  const seen = [], packets = [];
  const call = async (path, body) => {
    if (path === "decisions")
      return { answers: Object.entries({ direction, stage: "revisit", format, tool, effort: "low", side: "yes" }).map(([name, choice]) => ({ name, choice })) };
    seen.push(body);
    const mock = mocks[body.text?.format?.name];
    if (mock) return reply(mock(body));
    throw Object.assign(Error("api"), { status: 400 });
  };
  const context = {
    canvas: true, dynamic: true, volta: true, late: 1, trecho: "Essa luz nasce dentro do vagalume.",
    porVir: { id: 7, linhas: [{ n: 1, quadro: "O oxigênio chega às células", fala: "Vem do ar." }] },
    visible: [[1, "text", "O brilho nasce dentro do inseto"]],
    step: { speech: "Essa luz nasce dentro do vagalume." }, progress: { goal: "por que o vagalume brilha" }, settings: { grade: 8 },
  };
  const result = await teachTurn(call, question, context, {}, new AbortController().signal, [], (x) => packets.push(x), () => {}, true).catch((e) => e);
  return { seen, packets, result };
}
test("dúvida no meio da aula pede resposta curta a quem escreve, e diz o que a aula ainda vai contar", async () => {
  const { seen } = await doubt();
  const authors = seen.filter((b) => /a aula pula o que você contar/.test(b.instructions));
  assert.ok(authors.length >= 2, "os dois autores sabem: " + authors.length);
  assert.ok(authors.every((b) => /por outro caminho/.test(b.instructions) && /oxigênio chega/.test(JSON.stringify(b.input))));
  assert.ok(!seen.some((b) => /quantas a explicação precisar, uma ideia/.test(b.instructions)));
});
test("dúvida que pede uma conta ou uma frase também sabe o que a aula ainda vai contar", async () => {
  for (const format of ["solve", "brief"]) {
    const { seen } = await doubt({ format });
    assert.ok(seen.some((b) => /a aula pula o que você contar/.test(b.instructions)), format);
  }
  const { seen } = await doubt();
  for (const b of seen) {
    const steps = b.text?.format?.schema?.properties?.steps ?? b.text?.format?.schema?.properties?.rows;
    if (steps && /por outro caminho/.test(b.instructions)) assert.equal(steps.maxItems, 4);
    assert.doesNotMatch(b.instructions, /até 12\. Nunca junte/);
  }
});
const razao = { duvida: "Por que o vagalume precisa de oxigênio para brilhar?", pede: "causa", jaDito: "a luz nasce dentro", razao: "O oxigênio reage com a luciferina e a reação solta energia em forma de luz.", caso: "Um vagalume fecha a entrada de ar e a luz apaga.", quadro: "A luz é a energia que sobra de uma reação com o ar", fala: "Dentro do vagalume, o oxigênio do ar se junta a uma substância dele, e essa junção solta energia. Em vez de virar calor, ela sai como luz." };
const doubtMocks = (over = {}) => ({
  doubt_reason: () => razao,
  doubt_check: () => ({ novo: "a reação solta luz", responde: "razao", verdade: "certo" }),
  board: () => ({ mode: "more", target: -1, check: "", answer: "", rows: [{ kind: "text", ink: "Sem ar, a luz do vagalume apaga", speech: "Quando ele fecha a passagem do ar, a reação para e a barriga dele fica escura.", role: "example" }, { kind: "text", ink: "Por isso ele pisca: abre e fecha o ar", speech: "Abrindo e fechando essa passagem, ele acende e apaga quando quer chamar outro vagalume.", role: "example" }] }),
  review: (b) => { const p = b.text.format.schema.properties; return { ...(p.falas ? { falas: Object.fromEntries(Object.keys(p.falas.properties).map((k) => [k, "ok"])) } : {}), conclusion: "", falha: "none", review: p.review.enum[0], consistency: "consistent", coverage: "covered", ...(p.skip ? { skip: "1" } : {}) }; },
  speech_review: () => ({ ok: true }),
  ...over,
});
const written = (plan) => [plan, ...(plan.sequence || [])].flatMap((p) => p.rows || []).map((r) => r.ink);
test("a dúvida ouve primeiro a razão, conferida, e quem escreve o resto não a repete", async () => {
  const { seen, packets, result } = await doubt({ mocks: doubtMocks() });
  const heads = packets.filter((p) => p.head).map((p) => p.head.rows[0]);
  assert.equal(heads[0].ink, razao.quadro);
  assert.equal(heads[0].speech, razao.fala);
  const board = seen.find((b) => b.text?.format?.name === "board");
  assert.match(board.instructions, /A razão já foi dita a ele/);
  assert.match(JSON.stringify(board.input), /energia que sobra de uma reação/);
  assert.equal(written(result.plan)[0], razao.quadro);
  assert.equal(written(result.plan).filter((x) => x === razao.quadro).length, 1);
  // O que ele estava ouvindo vai para quem dá a razão e para quem a confere.
  for (const name of ["doubt_reason", "doubt_check"]) assert.match(JSON.stringify(seen.find((b) => b.text?.format?.name === name).input), /nasce dentro do vagalume/);
});
test("depois da razão, linha que só a repete não é dita; exemplo e conta ficam", async () => {
  const { withoutEcho } = await import("./cause.js");
  const step = (ink, speech, aid) => ({ rows: [{ kind: "text", ink, speech, ...(aid ? { aid } : {}) }] });
  const plan = (...rest) => ({ ...step("O leite alimenta o filhote enquanto ele é pequeno", "A mãe produz leite porque ele alimenta o filhote enquanto ele ainda é pequeno. Assim, o filhote recebe os nutrientes de que precisa sem ter que procurar comida sozinho."), sequence: rest });
  const eco = step("O leite permite que o filhote pequeno receba alimento sem procurá-lo sozinho", "Imagine um filhote ainda pequeno: ele mama na mãe e recebe alimento sem precisar procurá-lo sozinho.", { kind: "flow" });
  const caso = step("O pinguim leva peixe no papo", "Já o pinguim não tem leite: os pais voltam do mar com peixe guardado no papo e devolvem na boca da cria.");
  const conta = step("Um filhote pequeno mama 200 litros por dia", "O filhote pequeno recebe 200 litros de leite da mãe.");
  const out = withoutEcho(plan(eco, caso, conta));
  assert.deepEqual(written(out).slice(1), [caso, conta].map((s) => s.rows[0].ink));
  assert.equal(out.rows[0].aid.kind, "flow", "o desenho dela fica");
  assert.equal(written(withoutEcho(plan(eco))).length, 1);
});
test("razão que repete, foge da pergunta ou é falsa não vai ao ar, e a dúvida segue o caminho de antes", async () => {
  for (const veredito of [{ responde: "repete", verdade: "certo" }, { responde: "outra_coisa", verdade: "certo" }, { responde: "razao", verdade: "errado" }, { responde: "razao", verdade: "incerto" }]) {
    const { seen, packets } = await doubt({ mocks: doubtMocks({ doubt_check: () => ({ novo: "", ...veredito }) }) });
    assert.ok(!packets.some((p) => p.head?.rows?.[0].ink === razao.quadro), JSON.stringify(veredito));
    assert.match(seen.find((b) => b.text?.format?.name === "board").instructions, /A primeira linha já traz o que está em porque/);
  }
});
test("se o resto falha, a razão já dita é a resposta, e ninguém pede para tentar de novo", async () => {
  const { board, review, speech_review, ...only } = doubtMocks();
  const { result } = await doubt({ mocks: only });
  assert.deepEqual(written(result.plan), [razao.quadro]);
  assert.ok(!result.plan.retry);
});
test("assunto novo não recebe o que a aula anterior ia contar", async () => {
  const { seen } = await doubt({ direction: "topic", question: "Me explica fotossíntese do zero" });
  assert.ok(seen.length && !seen.some((b) => /a aula pula o que você contar|porVir/.test(b.instructions + JSON.stringify(b.input))));
});
test("dúvida é respondida com palavras, nunca com animação", async () => {
  for (const tool of ["motion", "drawing", "photo", "graph"]) {
    const { seen } = await doubt({ tool }),
      board = seen.filter((b) => b.text?.format?.schema?.properties?.rows);
    assert.ok(board.length && board.every((b) => b.text.format.schema.properties.rows.maxItems === 4), tool + " " + JSON.stringify(seen.map((b) => Object.keys(b.text?.format?.schema?.properties || {}))));
  }
});
test("a pergunta do exercício é uma pergunta, mesmo quando a resposta é um dos dados", async () => {
  const { pose } = await import("./exercise.js");
  const row = { kind: "text", ink: "Um skate rola a 3 m/s. Durante 4 s, a força resultante é zero. Qual é sua velocidade no fim?", speech: "Imagine um skate rolando a três metros por segundo; durante quatro segundos, a força resultante sobre ele é zero.", labels: [], values: [], variant: "" };
  const plan = { mode: "aside", rows: [structuredClone(row)], check: "" };
  pose(plan, { format: "practice" }, {}, { answer: "3 m/s" });
  assert.equal(plan.check, "Qual é sua velocidade no fim?");
  assert.equal(plan.rows[0].speech, row.speech, "os dados continuam na fala");
  assert.equal(plan.expected, "3 m/s");
  const none = { mode: "aside", rows: [{ ...structuredClone(row), ink: "Um skate rola a 3 m/s por 4 s, sem força resultante" }], check: "" };
  pose(none, { format: "practice" }, {}, { answer: "3 m/s" });
  assert.equal(none.check, "Qual é a sua resposta?");
});
test("quando ninguém entende a fala, a pergunta aberta diz que é uma resposta, e o assunto não muda", async () => {
  const { unread } = await import("./routes.js");
  const step = { check: "Duas de seis fatias equivalem a quantas de três?", expected: "1 de 3 partes", pending: false, speech: "Na torta." };
  const open = unread("Uma de três partes.", { step, visible: [[1]], progress: { goal: "fração equivalente" } });
  assert.deepEqual([open.format, open.stage, open.failed], ["feedback", "revisit", true]);
  const number = { ...step, check: "Quanto deu?", expected: "15 m/s" };
  assert.equal(unread("quinze", { step: number }).assessment.result, "correct");
  assert.equal(unread("doze", { step: number }).assessment.result, "incorrect");
  assert.equal(unread("quinze", { step: { ...number, expected: "-15 m/s" } }).assessment.result, "partial");
  assert.equal(unread("mas e se ele parar?", { volta: true, step: { speech: "x" } }).direction, "difficulty");
  assert.equal(unread("mais um", { step: { speech: "x" }, visible: [[1]] }).stage, "revisit");
  assert.equal(unread("O que é inércia?", {}).stage, "start");
});
test("entender a fala tem segunda tentativa: uma chamada lenta não vira assunto novo", async () => {
  let asked = 0;
  const call = (path, body, timeout) => {
    if (path !== "decisions") return Promise.reject(Object.assign(Error("api"), { status: 400 }));
    if (++asked === 1) return new Promise((_, no) => setTimeout(() => no(Object.assign(Error("lenta"), { name: "TimeoutError" })), 2500));
    return Promise.resolve({ answers: Object.entries({ direction: "control", stage: "control", format: "brief", tool: "none", effort: "none" }).map(([name, choice]) => ({ name, choice })) });
  };
  const began = performance.now();
  await teachTurn(call, "Mais um pouco", { step: { speech: "x" }, visible: [[1, "text", "x"]] }, {}, new AbortController().signal, [], undefined, () => {}, false).catch(() => null);
  assert.equal(asked, 2);
  assert.ok(performance.now() - began < 2400);
});
test("a razão é escrita antes das linhas, pelos dois autores, e não vai para a lousa", async () => {
  const { seen } = await doubt();
  const authors = seen.filter((b) => /por outro caminho/.test(b.instructions) && !b.text.format.schema.properties.lesson);
  assert.ok(authors.length >= 2);
  for (const b of authors) {
    const keys = Object.keys(b.text.format.schema.properties);
    assert.ok(keys.includes("resposta") && keys.indexOf("resposta") < Math.max(keys.indexOf("rows"), keys.indexOf("steps")), keys.join());
    assert.deepEqual(b.text.format.schema.required.slice().sort(), keys.slice().sort());
  }
});
test("a frase sobre a imagem não repete o que a linha acabou de dizer", async () => {
  const { pointOut } = await import("./composition.js"), { key } = await import("./progress.js");
  const at = (speech, caption) => {
    const row = { kind: "text", ink: "A noite cobre a cidade", speech, album: "a", turn: "1" };
    return pointOut({ rows: [row], scenes: new Map([["a:" + key(row), { src: "x", explains: true, caption }]]) }, row);
  };
  assert.equal(at("Ela lembra um manto porque encobre a cidade de modo parecido.", "A noite lembra um manto porque encobre a cidade"), " Veja isso na imagem.");
  assert.equal(at("Ela some aos poucos.", "A seta mostra a luz saindo das ruas"), " Repare na imagem: A seta mostra a luz saindo das ruas.");
});
test("“Ent” e, um segundo depois, “endi.” são uma palavra só, e não uma dúvida nova", async (t) => {
  const start = async (answer) => {
    const nod = parts.map((p, i) => (i === 1 ? [p[0], p[1], { pause: "Entendido até aqui?" }] : p));
    let n = 0;
    const r = await sessao(t, { plan: () => (n++ ? answer() : lesson(nod)) });
    await ask(r, "Por que o vagalume brilha?");
    await r.professor(parts[0][1]);
    await r.clock.advance(1300);
    await r.professor(parts[1][1] + " Entendido até aqui?");
    await r.clock.advance(1300);
    r.delta("input", " Ent");
    r.delegar();
    await r.clock.advance(1360);
    return r;
  };
  const r = await start(() => ({ mode: "resume", rows: [], follow: true }));
  const n = cues(r).length;
  r.delta("input", "endi");
  r.delta("input", ".");
  await r.clock.advance(3000);
  assert.equal(r.state.plans.length, 2, "o resto da palavra não é outro pedido");
  assert.equal(cues(r).length, Math.max(n, 3));
  assert.ok(cues(r).at(-1).startsWith(parts[2][1]), cues(r).at(-1));
  // Uma palavra nova continua sendo uma fala nova.
  const other = await start(() => ({ mode: "resume", rows: [], follow: true }));
  other.delta("input", " Peraí");
  other.delta("input", ", por quê?");
  other.delegar();
  await other.clock.advance(2500);
  assert.equal(other.state.plans.length, 3);
});
test("exercício é conferido por quem o resolve, e não pelas regras de uma aula", async () => {
  const { soundExercise } = await import("./exercise.js"), { judge } = await import("./review.js");
  const bodies = [];
  const call = (veredito) => async (_, b) => (bodies.push(b), reply({ resolucao: "", minha: "", falta: "", veredito }));
  const draft = [{ check: "Quem fica mais lento?", expected: "quem dormiu pouco", rows: [{ kind: "text", ink: "Dois goleiros: um dormiu 4 h, outro 8 h.", speech: "Dois goleiros vão jogar." }] }];
  const missing = { state: "missing", ask: "Qual é o exercício?", steps: [] };
  const go = (v, note = {}) => judge(call(v), "Quero tentar um", { progress: { goal: "sono" }, settings: { grade: 8 } }, { format: "practice" }, draft, missing, {}, null, null, note).then((r) => [r, note.reason]);
  assert.deepEqual(await go("ok"), ["draft", "none"], "o outro autor não ter um enunciado não reprova este");
  assert.deepEqual(await go("dado"), ["hold", "missing"]);
  assert.deepEqual(await go("resposta"), ["hold", "fact"]);
  assert.equal(JSON.parse(bodies[0].input).esperada, "quem dormiu pouco");
  assert.equal(await soundExercise(async () => ({}), { enunciado: "x" }, 100).catch(() => null), null);
});
test("gráfico com número que ninguém deu não vai para a lousa", async () => {
  const { illustrate } = await import("./aid.js");
  const plan = (speech) => ({ mode: "more", block: "explain", rows: [{ kind: "text", ink: "O sono cresce acordada", speech, role: "concept", labels: [], values: [], variant: "", highlight: false }] });
  const line = (values) => ({ kind: "line", labels: ["Acordada", "Com café", "Depois de dormir"], values, view: "whole", cells: "", scope: "lesson" });
  const kind = (p) => p.rows[0].aid?.kind;
  assert.equal(kind(illustrate(plan("A necessidade cresce e depois cai."), line([1, 2, 0]), "Por que sinto sono?", true)), undefined);
  assert.equal(kind(illustrate(plan("Às 2 h ela vale 10, às 4 h vale 20 e às 6 h vale 30."), line([10, 20, 30]), "x", true)), "line");
});
test("imagem de aula não pergunta nada; a de exercício pode", async () => {
  const { planPictures } = await import("./pictures.js");
  let body;
  const call = async (_, b) => ((body = b), reply({ cenas: [{ momento: "meio", tipo: "explicativa", artigo: "", mostra: "Um ônibus freando", titulo: "Freada", rotulos: [{ texto: "Freada", onde: "ônibus" }, { texto: "?", onde: "terceiro quadro" }], assunto: "freada", legenda: "O ônibus freia." }] }));
  const [lesson] = await planPictures(call, { question: "O que é inércia?", lines: ["O ônibus freia."] }, 100);
  assert.deepEqual(lesson.rotulos.map((r) => r.texto), ["Freada"]);
  assert.match(body.instructions, /Nenhum ponto de interrogação/);
  const [exercise] = await planPictures(call, { question: "Quanto?", statement: "Um ônibus freia.", solve: true }, 100);
  assert.equal(exercise.rotulos.length, 2);
  assert.doesNotMatch(body.instructions, /Nenhum ponto de interrogação/);
});
test("o último pacote só com o convite é dito, e não “o pedido falhou”", async (t) => {
  const [head, ...sequence] = parts.slice(0, 3).map(([ink, text], i) => passo(ink, text, { stage: i ? "guide" : "start", block: "explain" }));
  const fecho = { mode: "talk", rows: [], noBoard: true, singleStep: true, say: "", pause: "Quer que eu passe um exercício, ou ficou alguma dúvida?", close: true };
  const r = await sessao(t, { plan: () => ({ ...head, sequence, fecho, emTrechos: [[1, 0], [2, 300], [0, 900]] }) });
  await ask(r, "Por que o vagalume brilha?");
  for (const [, text] of parts.slice(0, 3)) {
    await r.professor(text);
    await r.clock.advance(1300);
  }
  assert.equal(cues(r).at(-1), fecho.pause);
  assert.deepEqual(r.state.failures, []);
  await r.professor(fecho.pause);
  await r.clock.advance(1300);
  assert.equal(r.board.phase, "waiting");
});
test("tabela escrita com barras vira tabela; frase com barra continua frase", async () => {
  const { validate } = await import("./teacher.js");
  const row = (ink) => validate({ mode: "more", rows: [{ kind: "text", ink, speech: "Observe a tabela.", highlight: false }] }).rows[0];
  const t = row("Tampa ampliada|Diâmetro|Contorno\nOriginal|5 cm|15,7 cm\nAmpliada 2 vezes|10 cm|31,4 cm");
  assert.deepEqual([t.kind, t.labels, t.variant, t.ink], ["table", ["Tampa ampliada", "Diâmetro", "Contorno"], "Original|5 cm|15,7 cm;Ampliada 2 vezes|10 cm|31,4 cm", "Tampa ampliada: Diâmetro e Contorno"]);
  assert.equal(row("| x | y |\n|---|---|\n| 1 | 2 |").variant, "1|2");
  for (const ink of ["O módulo |x| é a distância", "Lata usada; separação; material novo", "a|b\nc"]) assert.equal(row(ink).kind, "text", ink);
});
test("pergunta cuja resposta acabou de ser dita não é feita", async () => {
  const { riskedAt } = await import("./cadence.js");
  const row = (ink, speech, more = {}) => ({ kind: "text", ink, speech, role: "example", ...more });
  const rows = (speech) => [row("O papelão vira polpa", "A água solta os fios."), row("A polpa guarda os fios", "Ela é úmida."), row("A fábrica faz embalagens com a polpa", speech), row("Fibras reaproveitadas reduzem as novas", "Menos madeira.", { antes: "De quais fibras a fábrica precisa menos?", resposta: "Fibras novas" })];
  assert.equal(riskedAt(rows("Aproveitar esses fios diminui a necessidade de fibras novas.")), null);
  assert.equal(riskedAt(rows("Os fios já vieram do papelão usado.")).at, 2);
});
test("imagem com contagem errada é recusada pelo número; só o tamanho errado passa como fora de escala", async () => {
  const { look } = await import("./pictures.js");
  const see = (x) => look(async () => reply({ aparece: "", escrito: "", erro: "o diâmetro não é o dobro", errados: [], contagem: [], so_escala: "nao", veredito: "ok", legenda: "Duas massas e seus contornos", ...x }), { src: "x", tipo: "explicativa", mostra: "", titulo: "t", rotulos: [], legenda: "", question: "" }, 100);
  assert.match((await see({ contagem: [{ objeto: "fatias", na_imagem: 11, deveria: 8 }] })).fault, /são 8 fatias, e há 11/);
  assert.equal((await see({ contagem: [{ objeto: "fatias", na_imagem: 8, deveria: 8 }] })).caption, "Duas massas e seus contornos");
  assert.equal((await see({ veredito: "errada", so_escala: "sim" })).caption, "Duas massas e seus contornos (fora de escala)");
  assert.ok((await see({ veredito: "errada" })).fault);
  assert.ok("fault" in (await see({ veredito: "impropria", so_escala: "sim" })));
  // Quadro inventado com o nome de um verdadeiro não vai para a lousa.
  assert.match((await see({ obra_real: "São Paulo, de Tarsila do Amaral" })).fault, /obra verdadeira São Paulo/);
  for (const obra_real of ["nenhuma", "", "Nenhuma.", "não"]) assert.ok((await see({ obra_real })).caption, obra_real);
});
test("a mesma frase com uma palavra trocada é a mesma linha", async () => {
  const { sameLine } = await import("./told.js");
  assert.equal(sameLine("Em volumes iguais, menor massa significa menor densidade.", "Para volumes iguais, menor massa significa menor densidade."), true);
  assert.equal(sameLine("100 mL de gelo têm massa de 92 g", "100 mL de água têm massa de 100 g"), false);
  assert.equal(sameLine("O gelo tem menos massa", "O gelo boia"), false);
  const call = async () => reply({ linhas: [{ n: 1, ensina: "", ja_dito: "parte", pergunta: "sem_pergunta" }] });
  assert.deepEqual(await alreadyTold(call, [{ ink: "Em volumes iguais, menor massa significa menor densidade.", speech: "x" }], [{ n: 1, quadro: "Para volumes iguais, menor massa significa menor densidade.", fala: "y" }], 100), { whole: [1], answered: [] });
});
test("resposta certa dita em palavras é reconhecida, com a resposta guardada à mão", async () => {
  const { grade } = await import("./guess.js");
  const open = { pergunta: "O empurrão sustenta seu peso?", esperada: "Não; a água deslocada tem massa menor que a do bloco.", explicado: "x" };
  const never = async () => assert.fail("não precisa de juiz");
  assert.equal(await grade(never, { ...open, disse: "Não, a água deslocada tem massa menor que a do bloco." }, 100), "correct");
  assert.equal(await grade(never, { pergunta: "Quanto?", esperada: "100 g", disse: "cem gramas" }, 100), "correct");
  assert.equal(await grade(never, { pergunta: "Quanto?", esperada: "100 g", disse: "80 gramas" }, 100), "incorrect");
  assert.equal(await grade(never, { pergunta: "Quanto?", esperada: "-4 °C", disse: "4 graus" }, 100), "partial");
  let body;
  const says = (veredito) => async (_, b) => ((body = b), reply({ dita: "não", falta: "", veredito }));
  assert.equal(await grade(says("certo"), { ...open, disse: "Não sustenta" }, 100), "correct");
  assert.equal(JSON.parse(body.input).esperada, open.esperada);
  for (const [v, r] of [["parcial", "partial"], ["errado", "incorrect"], ["outro", null], ["incerto", null]]) assert.equal(await grade(says(v), { ...open, disse: "Sei lá, sustenta?" }, 100), r);
});
async function answered(disse, { format = "feedback", direction = "lesson", stage = "revisit", veredito = "certo", check = "O empurrão sustenta seu peso?", expected = "Não; desloca menos água", antes, pending = false } = {}) {
  const seen = [];
  const call = async (path, body) => {
    if (path === "decisions") return { answers: Object.entries({ direction, stage, format, tool: "text", effort: "low", participation: "other" }).map(([name, choice]) => ({ name, choice })) };
    if (body.text?.format?.name === "answer_check") return reply({ dita: "", falta: "", veredito });
    seen.push(body);
    throw Object.assign(Error("api"), { status: 400 });
  };
  const context = { canvas: true, dynamic: true, step: { speech: "Um bloco de 120 g.", check, expected, pending, ...(antes ? { antes } : {}) }, visible: [[1, "text", "Bloco"]], progress: { goal: "por que o gelo boia" }, settings: { grade: 9 } };
  const out = await teachTurn(call, disse, context, {}, new AbortController().signal, [], () => {}, () => {}, true).catch((e) => ({ e }));
  return { seen, route: out.route };
}
test("a resposta julgada muda o que o professor faz: certo avança, errado mostra o ponto, dúvida continua dúvida", async () => {
  const right = await answered("Não sustenta não");
  assert.deepEqual([right.route.assessment.result, right.route.stage, right.route.format], ["correct", "advance", "feedback"]);
  // Mesmo se a leitura do turno tomou a resposta por outra coisa.
  assert.equal((await answered("Não sustenta não", { format: "brief" })).route.format, "feedback");
  const wrong = await answered("Sustenta sim", { veredito: "errado" });
  assert.deepEqual([wrong.route.assessment.result, wrong.route.direction], ["incorrect", "difficulty"]);
  const doubt = await answered("Não entendi a pergunta", { veredito: "outro", format: "explain", direction: "difficulty" });
  assert.equal(doubt.route.format, "explain");
});
test("exercício é sempre um enunciado para ler", async () => {
  const { seen } = await answered("Quero tentar um", { format: "practice", veredito: "outro" });
  const board = seen.find((b) => b.text?.format?.schema?.properties?.rows);
  assert.deepEqual(board.text.format.schema.properties.rows.items.properties.kind.enum, ["text"]);
});
test("“não sei” sem nada aberto pede um ponto de partida, e não vira aula", async () => {
  const never = async () => assert.fail("não chama modelo nenhum");
  const go = (q, c = {}, call = never) => teachTurn(call, q, c, {}, new AbortController().signal, [], () => {}, () => {}, true);
  for (const q of ["Não sei.", "sei lá", "Tanto faz"]) assert.match((await go(q)).plan.say, /Me conta a matéria/);
  // Com uma pergunta aberta, é a resposta a ela.
  const open = await go("Não sei.", { step: { check: "Quanto deu?", expected: "2", pending: false, speech: "x" }, visible: [[1, "text", "x"]] }, async () => { throw Object.assign(Error("api"), { status: 400 }); }).catch((e) => e);
  assert.doesNotMatch(open.plan?.say || "", /Me conta a matéria/);
});
test("o exercício não espera por outro autor, e o que o aluno pede chega", async () => {
  const names = [];
  const call = async (path, body) => {
    if (path === "decisions") return { answers: Object.entries({ direction: "lesson", stage: "revisit", format: "practice", tool: "text", effort: "low" }).map(([name, choice]) => ({ name, choice })) };
    names.push(body.text?.format?.name);
    if (body.text?.format?.name === "exercise_check") return reply({ resolucao: "", minha: "", falta: "", veredito: "ok" });
    if (/independent/.test(body.text?.format?.name)) return reply({ state: "missing", ask: "Sobre qual assunto?", steps: [], checks: [], check: "", answer: "", fio: { cena: "", problema: "", outro_lugar: "" }, outline: null });
    if (body.text?.format?.schema?.properties?.rows) return reply({ mode: "aside", target: -1, rows: [{ kind: "text", ink: "Um carro faz 120 km em 2 h.", speech: "Um carro faz 120 quilômetros em 2 horas.", labels: [], values: [], variant: "", highlight: false }], check: "Qual é a velocidade média?", answer: "60 km/h", say: "", part: "", application: "" });
    throw Object.assign(Error("api"), { status: 400 });
  };
  const out = await teachTurn(call, "Quero tentar um", { canvas: true, step: { speech: "x" }, visible: [[1, "text", "x"]], progress: { goal: "velocidade média" } }, {}, new AbortController().signal, [], () => {}, () => {}, true);
  assert.equal(out.plan.check, "Qual é a velocidade média?");
  assert.ok(!names.some((n) => /independent/.test(n)), names.join());
});
test("exercício recusado é escrito de novo na mesma hora, por quem sabe o motivo", async () => {
  const boards = [];
  const ask = async (verdicts) => {
    let checks = 0;
    boards.length = 0;
    const call = async (path, body) => {
      if (path === "decisions") return { answers: Object.entries({ direction: "lesson", stage: "revisit", format: "practice", tool: "text", effort: "low" }).map(([name, choice]) => ({ name, choice })) };
      if (body.text?.format?.name === "exercise_check") return reply({ resolucao: "", minha: "", falta: "a distância", veredito: verdicts[checks++] || "ok" });
      if (body.text?.format?.schema?.properties?.rows) {
        boards.push(body);
        return reply({ mode: "aside", target: -1, rows: [{ kind: "text", ink: `Um carro faz ${boards.length * 60} km em 1 h.`, speech: `Um carro faz ${boards.length * 60} quilômetros em 1 hora.`, labels: [], values: [], variant: "", highlight: false }], say: "", check: "Qual é a velocidade média?", answer: boards.length * 60 + " km/h" });
      }
      throw Object.assign(Error("api"), { status: 400 });
    };
    return teachTurn(call, "Quero tentar um", { canvas: true, step: { speech: "x" }, visible: [[1, "text", "x"]], progress: { goal: "velocidade média" } }, {}, new AbortController().signal, [], () => {}, () => {}, true);
  };
  const out = await ask(["dado"]);
  assert.equal(out.plan.rows[0].ink, "Um carro faz 120 km em 1 h.", JSON.stringify(out.plan));
  assert.ok(!out.plan.retry && boards.length === 2);
  const { recusado } = JSON.parse(boards[1].input).route;
  assert.match(recusado.motivo, /falta um dado.*a distância/);
  assert.match(recusado.versao, /60 km/);
  assert.match(boards[1].instructions, /route\.recusado/);
  assert.ok(!JSON.parse(boards[0].input).route.recusado);
  // Recusado duas vezes, a página é avisada. Não há terceira aqui.
  const never = await ask(["ambiguo", "ambiguo"]);
  assert.ok(never.plan.retry && boards.length === 2);
});
test("módulo, probabilidade condicional e célula com ponto e vírgula não quebram a lousa", async () => {
  const { validate } = await import("./teacher.js"), { readFacts } = await import("./learner.js");
  const row = (ink) => validate({ mode: "more", rows: [{ kind: "text", ink, speech: "Observe.", highlight: false, role: "example" }] }).rows[0];
  for (const ink of ["|−3| = 3; |3| = 3", "P(A|B) = 0,2; P(B|A) = 0,5", "|x| = 3\n|y| = 4", "P(A|B)\nP(B|A)"]) assert.notEqual(row(ink).kind, "table", ink);
  const t = row("Fase|O que acontece\nPrófase|o núcleo se desfaz\nMetáfase|alinham no meio; fuso pronto");
  assert.equal(t.variant, "Prófase|o núcleo se desfaz;Metáfase|alinham no meio, fuso pronto");
  let body;
  await readFacts(async (_, b) => ((body = b), {}), { question: "x", rows: [row("Um"), t, row("Dois")], from: 0 }, 100).catch(() => {});
  assert.match(body.input, /Metáfase \| alinham no meio/, "quem confere os fatos lê as células");
});
test("“Ent” que parou a aula: a palavra inteira a retoma", async (t) => {
  const nod = parts.map((p, i) => (i === 1 ? [p[0], p[1], { pause: "Entendido até aqui?" }] : p));
  let n = 0;
  const r = await sessao(t, { plan: () => (n++ ? { mode: "pause", rows: [] } : lesson(nod)) });
  await ask(r, "Por que o vagalume brilha?");
  await r.professor(parts[0][1]);
  await r.clock.advance(1300);
  await r.professor(parts[1][1] + " Entendido até aqui?");
  await r.clock.advance(1300);
  r.delta("input", " Ent");
  r.delegar();
  await r.clock.advance(1500);
  r.delta("input", "endi.");
  r.delegar();
  await r.clock.advance(4000);
  assert.ok(cues(r).some((c) => c.startsWith(parts[2][1])), r.board.phase + " " + cues(r).at(-1));
});
test("plano corrigido não leva a razão do plano errado", async () => {
  const { soundScript } = await import("./plan-check.js");
  const roteiro = { pergunta: "p", regra: "", casos: [{ caso: "Gelo no copo", da: "afunda", leva: "" }, { caso: "Gelo no lago", da: "afunda", leva: "" }, { caso: "Iceberg", da: "afunda", leva: "" }], descoberta: "afunda", uso: "u", trava: "Por que o gelo afunda?", porque: "é mais pesado", so_agora: "s", desenho: "d" };
  const right = ["Gelo no copo", "Gelo no lago", "Iceberg no mar"].map((caso) => ({ caso, da: "boia", leva: "ocupa mais espaço" }));
  const check = (porque) => soundScript(async () => reply({ contas: "", casos: "errado", fecho: "concreto", conserto: { regra: "", casos: right, descoberta: "", uso: "", trava: "", porque, so_agora: "", desenho: "" } }), { question: "Por que o gelo boia?", roteiro }, 100);
  assert.deepEqual([(await check("")).roteiro.trava, (await check("")).roteiro.porque], ["", ""]);
  assert.equal((await check("a mesma água ocupa mais espaço")).roteiro.porque, "a mesma água ocupa mais espaço");
});
test("dado sem número não vira pergunta do exercício, e pergunta curta de escolha não some", async () => {
  const { pose } = await import("./exercise.js"), { riskedAt } = await import("./cadence.js");
  const speech = "Dois goleiros vão jogar amanhã. Um dormiu mal e o outro dormiu a noite toda.";
  const plan = { mode: "aside", rows: [{ kind: "text", ink: "Dois goleiros jogam amanhã", speech, labels: [], values: [], variant: "" }], check: "" };
  pose(plan, { format: "practice" }, {}, { answer: "o que dormiu mal" });
  assert.deepEqual([plan.check, plan.rows[0].speech], ["Qual é a sua resposta?", speech]);
  const row = (ink, more = {}) => ({ kind: "text", ink, speech: ink, role: "example", ...more });
  assert.ok(riskedAt([row("Um"), row("O bebê dorme muito"), row("O adulto dorme sete horas e o bebê, quinze"), row("O bebê precisa de quinze horas", { antes: "Quem precisa de mais?", resposta: "bebê" })]));
});
test("pergunta que parte de outra leva os dados da primeira, e exercício novo começa do zero", async (t) => {
  const question = (speech, check, expected, extra = {}) => ({ ...passo("Conta", speech, { stage: "revisit", check, expected, ...extra }) });
  const plans = [
    question("O peitoril fica a cinco metros de altura e a base, a doze da parede.", "Quanto mede a escada?", "13 m", { stage: "guide" }),
    question("Isso mesmo, treze metros.", "E se a altura dobrasse?", "15,6 m"),
    question("Certo.", "E se a base também dobrasse?", "26 m"),
    question("Uma rampa de dez metros sobe seis.", "Quanto mede a base?", "8 m", { exercise: true }),
    question("Boa.", "", ""),
  ];
  const r = await sessao(t, { plan: () => plans.shift() });
  const turn = async (disse, fala) => {
    await ask(r, disse);
    await r.professor(fala);
    await r.clock.advance(1300);
  };
  await turn("Me dá uma conta de escada", "O peitoril fica a cinco metros de altura e a base, a doze da parede. Quanto mede a escada?");
  await turn("Treze metros", "Isso mesmo, treze metros. E se a altura dobrasse?");
  await turn("Não sei bem", "Certo. E se a base também dobrasse?");
  await turn("Vinte e seis", "Uma rampa de dez metros sobe seis. Quanto mede a base?");
  await turn("Oito metros", "Boa.");
  const antes = r.state.plans.map((p) => p.context.step?.antes);
  assert.equal(antes[1], undefined, "a primeira pergunta tem os próprios dados");
  assert.match(antes[2].join(" "), /cinco metros de altura.*doze da parede/);
  assert.equal(antes[3].length, 2);
  assert.match(antes[3][0], /cinco metros de altura/);
  assert.equal(antes[4], undefined, "o exercício novo não herda a escada");
});
test("resposta certa vale mesmo antes de a voz acabar a pergunta; a errada só depois", async () => {
  const open = { check: "Qual é a distância horizontal até a parede?", expected: "8 m", pending: true };
  const right = await answered("Oito metros", { ...open, format: "explain", direction: "next" });
  assert.deepEqual([right.route.assessment.result, right.route.format], ["correct", "feedback"]);
  const words = await answered("Não sustenta não", { pending: true });
  assert.equal(words.route.assessment.result, "correct");
  // Pode estar respondendo a outra coisa: ninguém ouve “errado” por isso.
  assert.notEqual((await answered("Seis metros", { ...open, veredito: "errado" })).route.assessment?.result, "incorrect");
  assert.equal((await answered("Seis metros", { ...open, pending: false, veredito: "errado" })).route.assessment.result, "incorrect");
});
test("a pergunta feita com outras palavras foi feita, e a resposta que vem depois é dela", async (t) => {
  const asks = (check) => ({ ...passo("Uma rampa de 10 m sobe 6 m", "Uma rampa mede dez metros e sobe seis metros. Encontre a distância horizontal até a parede.", { stage: "revisit", check, expected: "8 m", exercise: true }) });
  const heard = async (check, fala) => {
    const r = await sessao(t, { plan: () => asks(check) });
    await ask(r, "Quero um exercício");
    await r.professor(fala);
    await r.clock.advance(2600);
    return r.state.board?.step?.pending ?? r.board?.step?.pending;
  };
  const fala = "Uma rampa mede dez metros e sobe seis metros. Encontre a distância horizontal até a parede.";
  assert.equal(await heard("Qual é a distância horizontal até a parede?", fala + " Qual é essa distância?"), false);
  // Uma pergunta que deixa de fora parte do que se quer saber ainda não é ela.
  assert.equal(await heard("Qual é a distância horizontal se a altura dobrar?", fala + " Qual é essa distância?"), true);
  assert.equal(await heard("Qual é a distância horizontal até a parede?", fala + " Vamos lá?"), true);
});
test("o exercício escrito é o exercício falado, e os números não são os que o quadro já resolveu", async () => {
  const { pose, solvedAlready } = await import("./exercise.js");
  const ask = (ink, speech, check, expected) => ({ mode: "aside", rows: [{ kind: "text", ink, speech, labels: [], values: [], variant: "" }], check, expected });
  const written = (p) => (pose(p, { format: "practice" }, {}), p.rows[0].ink);
  const porque = "Por que a destruição da sede de Palmares, em 1694, não encerrou a resistência de Zumbi?";
  assert.equal(written(ask("Quem foi Zumbi dos Palmares?", "Use a ideia central.", porque, "Porque ele continuou lutando")), porque);
  // O enunciado que já traz a pergunta, ou os dados dela, fica.
  for (const [ink, check, certa] of [["Uma foca respira ar e amamenta. É mamífero ou peixe?", "É mamífero ou peixe?", "Mamífero"], ["Uma rampa de 10 m sobe 6 m.", "Qual é a distância horizontal até a parede?", "8 m"]])
    assert.equal(written(ask(ink, "Pense nisso: " + ink, check, certa)), ink);
  const board = [[1, "text", "Num piso de 6 m por 8 m, a diagonal mede 10 m."], [2, "math", "A = 3{,}14 \\cdot 4 = 12{,}56"]];
  assert.equal(solvedAlready(ask("Uma escada alcança 8 m, com a base a 6 m.", "Tente.", "Quanto ela mede?", "10 m"), board), true);
  assert.equal(solvedAlready(ask("Uma rampa de 13 m sobe 5 m.", "Tente.", "Quanto mede a base?", "12 m"), board), false);
  assert.equal(solvedAlready(ask("Uma foca respira ar.", "Tente.", "É peixe?", "Não"), board), false);
});
test("a mesma resposta dita de novo por cima do “isso mesmo” não recomeça a correção", async (t) => {
  const plans = [
    { ...passo("Uma rampa de 10 m sobe 6 m", "Uma rampa de dez metros sobe seis.", { stage: "revisit", check: "Quanto mede a base?", expected: "8 m", exercise: true }) },
    { ...passo("8 m é a base", "Isso mesmo, a base mede oito metros, porque os quadrados dos lados menores somam cem.", { stage: "advance" }) },
    { ...passo("Outra coisa", "Recomecei a explicação.", { stage: "advance" }) },
  ];
  const turns = async (second) => {
    let n = 0;
    const r = await sessao(t, { plan: () => structuredClone(plans[Math.min(n++, 2)]) });
    await ask(r, "Quero um exercício");
    await r.professor("Uma rampa de dez metros sobe seis. Quanto mede a base?");
    await r.clock.advance(1300);
    await ask(r, "Oito metros");
    r.state.audio = true;
    await r.professor("Isso mesmo, a");
    await ask(r, second);
    return r;
  };
  const same = await turns("Oito metros");
  assert.equal(same.state.plans.length, 2, "não pede outra correção");
  assert.match(cues(same).at(-1), /base mede oito metros/);
  assert.equal((await turns("Mas por que somam cem?")).state.plans.length, 3, "pergunta nova continua sendo pergunta");
});
test("duas linhas seguidas com a mesma fala: a segunda é dita como está no quadro", async (t) => {
  const r = await sessao(t, { plan: () => lesson([
    ["A saliva e a escova podem conter células", "A saliva veio da boca, e a escova tocou a boca de alguém; por isso, ambas podem conter células humanas."],
    ["Essas células guardam pistas da mesma pessoa", "Na clínica, a saliva veio da boca e a escova tocou a boca de alguém; por isso, ambas podem conter células humanas."],
    ["Dentro da célula fica o DNA", "O DNA fica dentro de cada célula."],
  ]) });
  await ask(r, "O que é DNA?");
  await r.professor("A saliva veio da boca, e a escova tocou a boca de alguém; por isso, ambas podem conter células humanas.");
  await r.clock.advance(1300);
  assert.equal(cues(r).at(-1), "Essas células guardam pistas da mesma pessoa.");
  await r.professor("Essas células guardam pistas da mesma pessoa.");
  await r.clock.advance(1300);
  assert.match(cues(r).at(-1), /O DNA fica dentro de cada célula/);
});
test("quem corrige recebe os dados da pergunta de onde esta veio", async () => {
  const { seen } = await answered("Treze metros", { check: "E se a altura dobrasse?", expected: "15,6 m", veredito: "errado", antes: ["O peitoril fica a cinco metros de altura."] });
  assert.ok(seen.some((b) => JSON.stringify(b.input).includes("cinco metros de altura")), seen.map((b) => b.text?.format?.name).join());
});
test("a abertura diz, em uma frase, que é do assunto pedido; só se ela o nomeia", async () => {
  const { bridged, openLesson } = await import("./opening.js");
  const cena = "Na mesa de som, o volume sobe dez vezes a cada passo.";
  for (const [fala, ponte, pedido, fica] of [
    [cena, "Contar esses fatores é o trabalho do logaritmo.", "O que é logaritmo?", true],
    ["Uma pessoa fugia para Palmares.", "Zumbi foi um dos líderes que defenderam esse lugar.", "Quem foi Zumbi dos Palmares?", true],
    ["Uma célula guarda instruções.", "Essas instruções ficam no DNA.", "O que é DNA?", true],
    // Não nomeia, pergunta, ou a cena já nomeou.
    [cena, "Vamos aprender muito hoje.", "O que é logaritmo?", false],
    [cena, "Mas o que é logaritmo?", "O que é logaritmo?", false],
    ["O gelo boia na água do copo.", "O gelo boia na água pela densidade.", "Por que o gelo boia na água?", false],
    [cena, "", "O que é logaritmo?", false],
  ]) assert.equal(bridged(fala, ponte, pedido), fica ? fala + " " + ponte : fala, ponte);
  // Nunca passa do que cabe na fala.
  const longa = "Uma pessoa fugia para o alto da serra. ".repeat(7).trim();
  assert.equal(bridged(longa, "Zumbi foi um dos líderes que defenderam esse lugar.", "Quem foi Zumbi?"), longa);
  const made = await openLesson(async () => reply({ serve: "a", cena: "b", imagem: "c", problema: "d", outro_lugar: "e", quadro: "Volume sobe", fala: cena, ponte: "Contar esses fatores é o trabalho do logaritmo." }), { question: "O que é logaritmo?", grade: 10 }, 100);
  assert.match(made.fala, /logaritmo\.$/);
});
test("a abertura não pode depender de outro assunto que o aluno ainda não sabe", async () => {
  const { openLesson, soundOpening } = await import("./opening.js");
  let body;
  const opening = { quadro: "A técnica compara a acidez da água", fala: "No laboratório, uma técnica mede a acidez." };
  assert.equal(await soundOpening(async (_, b) => ((body = b), reply({ detalhe: "técnica", outro_assunto: "nenhum", exige: "pH", motivo: "", veredito: "generica" })), { question: "O que é logaritmo?", opening, grade: 10 }, 100), "generica");
  assert.equal(JSON.parse(body.input).ano, 10);
  assert.ok(body.text.format.schema.required.includes("exige"));
  await openLesson(async (_, b) => ((body = b), {}), { question: "O que é logaritmo?", grade: 10 }, 100).catch(() => {});
  assert.match(body.instructions, /depende de outro assunto escolar/);
});
test("o ponto “3,2.000” do gráfico é dois mil, e a linha não despenca", async () => {
  const { plainPoint } = await import("./geometry.js"), { compileFigures } = await import("./storyboard.js"), { validate } = await import("./teacher.js");
  for (const [label, known, wanted] of [["3,2.000", [2, 2000], "3,2000"], ["1,1.500", [], "1,1500"], ["2,1.414", [], "2,1.414"], ["2,1.414", [1.414, 2], "2,1.414"], ["4,1.250", [1250], "4,1250"], ["1,0.125", [], "1,0.125"], ["5,1.234.567", [], "5,1234567"], ["0,-3.000", [], "0,-3000"], ["2,20", [], "2,20"]]) assert.equal(plainPoint(label, new Set(known)), wanted, label);
  const row = (ink, speech) => ({ kind: "text", ink, speech, role: "example", labels: [], values: [], variant: "", highlight: false });
  const rows = [row("Começa em 2", "No passo 0 são 2 unidades."), row("Depois 20", "No passo 1 são 20."), row("Depois 200", "No passo 2 são 200."), row("Depois 2.000", "No passo 3 são duas mil, 2.000 unidades.")];
  const spec = { linha: 4, base: "segments", vista: "whole", rotulos: ["0,2", "1,20", "2,200", "3,2.000"], values: [], celulas: "", eixos: "passos;intensidade", legenda: "Cada passo multiplica por 10", marcas: [] };
  const made = compileFigures([spec], rows, "O que é logaritmo?");
  assert.deepEqual(made.at(-1).spec.labels, ["0,2", "1,20", "2,200", "3,2000"]);
  assert.deepEqual(validate({ mode: "more", rows: [{ kind: "graph", ink: "Pontos", speech: "Olhe.", variant: "points", labels: ["1,1.000", "2,2.000"], values: [], highlight: false }] }).rows[0].labels, ["1,1000", "2,2000"]);
});
test("a linha que o aluno interrompeu para perguntar não volta depois de explicada", async () => {
  const linhas = [{ n: 0, quadro: "Em 10¹, o 1 conta um fator", fala: "a" }, { n: 1, quadro: "Outro passo, outro fator", fala: "b" }];
  const call = (zero, one) => async () => reply({ linhas: [{ n: 0, ensina: "", ja_dito: zero, pergunta: "sem_pergunta" }, { n: 1, ensina: "", ja_dito: one, pergunta: "sem_pergunta" }] });
  const rows = [{ ink: "O expoente conta os fatores", speech: "x" }];
  assert.deepEqual(await alreadyTold(call("parte", "parte"), rows, linhas, 100), { whole: [0], answered: [] });
  assert.equal(await alreadyTold(call("nao", "parte"), rows, linhas, 100), null);
});
