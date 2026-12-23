// Toda explicação tem o que ver, de qualquer matéria, e nunca espera por isso.
import test from "node:test";
import assert from "node:assert/strict";
import { teachTurn } from "./review.js";
import { key } from "./progress.js";
import { delivery } from "./delivery.js";
import { earlierAids, pictureFirst, sceneAt, pointOut, yields } from "./composition.js";
import { look, perSession, pictures } from "./pictures.js";
import * as mock from "./lesson-mocks.js";

const reply = (o) => ({ output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(o) }] }] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const cena = (o = {}) => ({ momento: "meio", tipo: "explicativa", titulo: "Como funciona", rotulos: [{ texto: "vapor d'água", onde: "acima da copa" }, { texto: "raiz", onde: "no solo" }], artigo: "", mostra: "Uma cena clara do assunto, vista de perto", assunto: "assunto certo", legenda: "Repare nisto", ...o });
async function lesson({ question = "Por que o céu fica vermelho no fim da tarde?", lines, cenas = [cena(), cena({ momento: "fim" })], format = "explain", direction = "lesson", stage = "start", check = "ok", paint = async () => {}, opening = {}, budget = {}, context = {}, plan = () => mock.plan(), script = {}, facts = (b) => mock.facts(b), wrote = () => lines }) {
  const packets = [], asked = [], planned = [], t0 = performance.now();
  const call = async (path, b, timeout, delta) => {
    if (path === "decisions" || b.questions) return { answers: Object.entries({ tool: "text", direction, effort: "low", format, stage }).map(([name, choice]) => ({ name, choice, probability: 0.99 })) };
    if (path === "moderations") return { results: [{ flagged: false }] };
    if (path === "images/generations") { asked.push(b); await paint(asked.length); return { data: [{ b64_json: Buffer.from("imagem " + asked.length).toString("base64") }] }; }
    const name = b.text.format.name;
    if (name === "board") return { ...reply({ mode: "more", target: -1, check: "", answer: "", rows: lines.slice(0, 4).map((ink, i) => ({ kind: "text", role: ["concept", "example", "example", "variation"][i], ink, speech: "Pense nisto: " + ink.toLowerCase() + ".", labels: [], values: [], variant: "", highlight: false })) }), usage: { input_tokens: 1, output_tokens: 1 } };
    if (name === "independent_solution") return reply({ state: "answer", checks: [], ask: "", check: "", answer: "", steps: lines.slice(0, 4).map((ink, i) => ({ role: ["concept", "example", "example", "variation"][i], line: ink, speech: "Pense nisto: " + ink.toLowerCase() + ".", kind: "text" })) });
    if (name === "lesson_pictures") { planned.push(JSON.parse(b.input)); return reply({ cenas }); }
    if (name === "picture_check") return reply({ aparece: "", escrito: "", erro: "seta ao contrário", errados: ["Raiz."], veredito: typeof check === "function" ? check(b) : check, legenda: "Repare nisto" });
    if (name === "lesson_opening") return reply(mock.opening({ imagem: "Um pescador olha o horizonte vermelho da praia, de costas, com a rede no ombro", ...opening }));
    if (name === "opening_check") return reply({ motivo: "", veredito: "ok" });
    if (name === "lesson_path") return reply({ passos: [] });
    if (name === "script_check") { const d = await plan(); delta?.(JSON.stringify(d)); return reply(d); }
    if (name === "lecture") { const d = { ...(b.text.format.schema.properties.roteiro ? { roteiro: mock.script(script) } : {}), rows: wrote(JSON.parse(b.input)).map((ink) => ({ antes: "", resposta: "", role: "example", kind: "text", ink, speech: "Uma fala sobre " + ink.toLowerCase() + "." })), check: "", answer: "" }; await wait(40); delta(JSON.stringify(d)); return reply(d); }
    if (name === "fact_check") { await wait(30); return reply(facts(b)); }
    if (name === "learner_gaps") return reply(mock.gaps(b));
    if (name === "lesson_figures") return reply(mock.figures(b));
    if (name === "review") return reply({ conclusion: "", falha: "none", review: "alternative", consistency: "consistent", coverage: "covered", falas: Object.fromEntries(Object.keys(b.text.format.schema.properties.falas?.properties || {}).map((k) => [k, "ok"])) });
    return reply(mock.sound(b));
  };
  const out = await teachTurn(call, question, { settings: { grade: 8 }, blocks: true, coordinated: true, ...context }, budget, new AbortController().signal, [], (p) => packets.push(structuredClone(p)), () => {}, true);
  return { out, packets, asked, planned, took: performance.now() - t0, images: packets.filter((p) => p.mode === "image"), steps: packets.filter((p) => p.mode === "step") };
}
const subjects = {
  geografia: ["Por que chove tanto na Amazônia?", ["A floresta solta vapor", "O vento leva o vapor", "O vapor sobe e esfria", "Formam-se nuvens", "A chuva cai na floresta", "Parte vai para o Sudeste", "Os rios voadores existem", "Sem árvore, menos chuva"]],
  literatura: ["O que é o realismo de Machado de Assis?", ["O narrador desconfia", "Bentinho conta a história", "Capitu não se defende", "O leitor vira juiz", "O romance mostra a dúvida", "A sociedade aparece no detalhe", "Isso é o realismo dele", "Você lê a notícia assim"]],
  química: ["Por que o ferro enferruja?", ["O portão fica marrom", "O ferro encontra oxigênio", "A água ajuda a troca", "Surge outro material", "A ferrugem solta", "O sal acelera", "A tinta isola", "O navio leva zinco"]],
};
for (const [name, [question, lines]] of Object.entries(subjects))
  test("qualquer explicação tem imagem do começo ao fim: " + name, async () => {
    const x = await lesson({ question, lines, cenas: [cena({ assunto: lines[4] }), cena({ momento: "fim", assunto: lines[6] })] });
    assert.equal(x.images.length, 3, "abertura, ideia e uso");
    const at = (i) => x.images.findIndex((p) => p.line.endsWith(":" + key({ kind: "text", ink: i })));
    assert.ok(x.steps.every((p) => x.images[0].line.startsWith(p.head.rows[0].album + ":")), "a linha sabe de que aula é");
    assert.ok(at(mock.opening().quadro) >= 0, "a cena da abertura fica na abertura");
    assert.ok(at(lines[4]) >= 0 && at(lines[6]) >= 0, "as outras entram na linha que fala delas: " + x.images.map((p) => p.line));
    for (const p of x.images) assert.match(p.scene.src, /^data:image\/jpeg;base64,/);
    for (const b of x.asked) { assert.equal(b.model, "gpt-image-2.5-flare"); assert.notEqual(b.quality, "low"); }
    const [open, ...rest] = x.asked.map((b) => b.prompt);
    assert.match(open, /Sem nenhum texto/, "a cena de abertura é só cena");
    for (const p of rest) assert.match(p, /“Como funciona”.*“vapor d'água” \(acima da copa\)/, "as outras explicam, com o texto exato");
  });
test("a aula nunca espera pela imagem, e nada quebra se o serviço cai", async () => {
  const base = await lesson({ lines: subjects.química[1] });
  const slow = await lesson({ lines: subjects.química[1], paint: () => wait(20000) });
  assert.ok(slow.took < base.took + 3200, `${Math.round(slow.took)} ms contra ${Math.round(base.took)}`);
  assert.equal(slow.out.review.status, "accepted");
  const down = await lesson({ lines: subjects.química[1], paint: async () => { throw Object.assign(Error("api"), { status: 500 }); } });
  assert.equal(down.out.review.status, "accepted");
  assert.equal(down.images.length, 0);
});
test("imagem errada ou imprópria não chega à lousa", async () => {
  const x = await lesson({ lines: subjects.geografia[1], check: (b) => (/pescador/.test(JSON.stringify(b.input)) ? "ok" : "errada") });
  assert.equal(x.images.length, 1);
  assert.deepEqual(await look(async () => reply({ aparece: "", escrito: "", erro: "", errados: [], veredito: "impropria", legenda: "" }), { src: "x", mostra: "", legenda: "", question: "" }, 100), { fault: "", wrong: [] }, "imprópria não se refaz");
});
test("tem limite por sessão, e quem pede sem imagem não recebe", async () => {
  const budget = { scenes: 1 };
  const x = await lesson({ lines: subjects.geografia[1], budget });
  assert.equal(x.asked.length, 1);
  assert.equal(budget.scenes, 0);
  assert.ok(perSession >= 6);
  assert.equal((await lesson({ question: "Explica a chuva, mas sem imagens, por favor", lines: subjects.geografia[1] })).asked.length, 0);
});
test("foto de verdade para o que existe, com autor; se não acha, ilustra", async () => {
  const real = globalThis.fetch, visited = [];
  const has = (found) => async (url) => {
    const u = String(url);
    if (/summary/.test(u)) visited.push(u);
    if (!found) return new Response("{}", { status: 404 });
    if (/summary/.test(u)) return Response.json({ originalimage: { source: "https://upload.wikimedia.org/wikipedia/commons/a/ab/Forte.jpg" } });
    if (/api\.php/.test(u)) return Response.json({ query: { pages: { 1: { imageinfo: [{ thumburl: "https://upload.wikimedia.org/f.jpg", descriptionurl: "https://commons.wikimedia.org/wiki/File:Forte.jpg", extmetadata: { Artist: { value: "Ana" }, LicenseShortName: { value: "CC BY-SA 4.0" } } }] } } } });
    return new Response(Buffer.from("jpeg"), { headers: { "content-type": "image/jpeg" } });
  };
  try {
    const foto = cena({ tipo: "foto", artigo: "Fortaleza de Nossa Senhora" });
    globalThis.fetch = has(true);
    const x = await lesson({ lines: subjects.geografia[1], cenas: [foto] });
    assert.deepEqual(x.images.find((p) => p.scene.credit)?.scene.credit, { author: "Ana", url: "https://commons.wikimedia.org/wiki/File:Forte.jpg", license: "CC BY-SA 4.0" });
    assert.equal(x.asked.length, 1, "só a abertura foi ilustrada");
    assert.match(visited[0], /^https:\/\/pt\./, "o verbete é em português: Manga é a fruta");
    // Foto que não serve vira ilustração, em vez de sumir.
    const y = await lesson({ lines: subjects.geografia[1], cenas: [foto], check: (b) => (/foto de acervo/.test(b.instructions) ? "errada" : "ok") });
    assert.equal(y.asked.length, 2);
    assert.equal(y.images.length, 2);
    // Dado do aluno não sai para busca nenhuma.
    visited.length = 0;
    await lesson({ lines: subjects.geografia[1], cenas: [{ ...foto, artigo: "João, aluno da escola Santos Dumont" }] });
    assert.equal(visited.length, 0);
    globalThis.fetch = has(false);
    assert.equal((await lesson({ lines: subjects.geografia[1], cenas: [foto] })).asked.length, 2);
  } finally {
    globalThis.fetch = real;
  }
});
test("na lousa, vale a imagem do ponto em que a aula está, e ela divide a página com a figura", () => {
  const row = (ink, turn, aid) => ({ album: turn[0], ink, kind: "text", role: "example", turn, ...(aid ? { aid } : {}) });
  const rows = [row("Um", "a.1"), row("Dois", "a.2"), row("Três", "a.3", { kind: "graph" }), row("Dúvida", "b.1"), row("Quatro", "a.4")];
  const scenes = new Map([["a:" + key(rows[0]), { src: "1" }], ["a:" + key(rows[2]), { src: "3" }]]);
  assert.deepEqual([0, 1, 2, 4].map((i) => sceneAt(rows, scenes, i)?.src), ["1", "1", "3", "3"]);
  assert.equal(sceneAt(rows, scenes, 3), null, "outra aula, outra imagem");
  assert.equal(sceneAt([...rows, row("Um", "c.1")], scenes, 5), null, "nem com uma linha igual");
  assert.equal(pictureFirst({ at: 2 }, rows, 2), false, "o gráfico da própria linha manda");
  assert.equal(pictureFirst({ at: 2 }, rows, -1), true);
  assert.equal(pictureFirst({ at: 0 }, rows, 2), false);
  void earlierAids;
});
test("dúvida e continuação dizem ao desenhista de que assunto se trata", async () => {
  const x = await lesson({ question: "Não entendi essa parte, explica de outro jeito", direction: "difficulty", lines: subjects.química[1], context: { visible: [[1, "text", "O ferro encontra oxigênio"]], progress: { goal: "Por que o ferro enferruja?" }, step: { speech: "O oxigênio do ar se junta ao ferro.", id: "s" } } });
  assert.equal(x.planned[0]?.assuntoDaAula, "Por que o ferro enferruja?");
  assert.match(x.planned[0].acabouDeOuvir, /oxigênio/);
});
test("quem dispensa a imagem é atendido, do jeito que pedir", async () => {
  for (const q of ["Explica a chuva sem imagem, por favor", "Não quero imagem, só explica a chuva", "Explica a chuva sem nenhuma figura", "Me explica a chuva sem ilustração nenhuma"]) assert.equal((await lesson({ question: q, lines: subjects.geografia[1] })).asked.length, 0, q);
  assert.ok((await lesson({ question: "Por que o céu sem nuvens é azul?", lines: subjects.geografia[1] })).asked.length > 0);
});
test("cada imagem tem a sua linha, mesmo em aula curta ou com assuntos parecidos", async () => {
  const short = await lesson({ lines: ["O ferro encontra oxigênio", "A água ajuda a troca", "Surge outro material", "A ferrugem se solta"] });
  assert.equal(new Set(short.images.map((p) => p.line)).size, short.images.length);
  const alike = await lesson({ lines: subjects.química[1], cenas: [cena({ assunto: "a ferrugem solta" }), cena({ momento: "fim", assunto: "ferrugem solta" })] });
  assert.equal(new Set(alike.images.map((p) => p.line)).size, 3);
});
test("nenhuma aula fica sem imagem porque as primeiras gastaram todas", async () => {
  const budget = {}, got = [];
  for (let i = 0; i < 9; i++) got.push((await lesson({ lines: subjects.geografia[1], budget })).images.length);
  assert.ok(got.slice(0, 4).every((n) => n === 3), got.join());
  assert.ok(got.slice(0, 7).every((n) => n >= 1), got.join());
});
test("com foto que ninguém leu ainda, não se desenha às cegas nem se espera", async () => {
  const x = await lesson({ question: "Explica o que aparece aqui", lines: subjects.geografia[1], context: { material: { pages: [1] } } }).catch(() => null);
  assert.equal(x?.asked.length ?? 0, 0);
});
test("imagem com erro é refeita uma vez, dizendo o que estava errado; a segunda errada não entra", async () => {
  const once = { n: 0 };
  const x = await lesson({ lines: subjects.química[1], cenas: [cena()], check: (b) => (/"tipo"|rotulosPedidos/.test(b.input[0].content[0].text) && !once.n++ ? "errada" : "ok") });
  assert.equal(x.asked.length, 3, "abertura, a errada e a refeita");
  assert.equal(x.asked.filter((b) => /Numa versão anterior havia este erro.*seta ao contrário/.test(b.prompt)).length, 1, "só a refeita diz o que estava errado");
  assert.match(x.asked.find((b) => /Numa versão/.test(b.prompt)).prompt, /“vapor d'água”/);
  assert.equal(x.images.length, 2);
  const never = await lesson({ lines: subjects.química[1], cenas: [cena()], check: (b) => (/rotulosPedidos/.test(b.input[0].content[0].text) ? "errada" : "ok") });
  assert.equal(never.images.length, 1);
  assert.equal(never.asked.length, 3, "não insiste para sempre");
});
test("a aula é entregue assim que está escrita, e a imagem demorada ainda chega à lousa", async () => {
  const x = await lesson({ lines: subjects.química[1], paint: (n) => wait(n * 400), context: { late: 1 } });
  const at = x.packets.findIndex((p) => p.mode === "plan");
  assert.ok(at >= 0, "o plano sai antes das imagens");
  assert.ok(x.packets.slice(at).some((p) => p.mode === "image"), "e elas chegam depois");
  assert.equal(x.images.length, 3);
  const planned = x.packets[at].plan;
  for (const p of [planned, ...planned.sequence]) assert.ok(x.images[0].line.startsWith(p.rows[0].album + ":"), "cada linha sai sabendo das suas imagens");
  // A página: recebe a aula no plano e segue ouvindo só as imagens.
  const { consume } = await import("./stream.js");
  const seen = [], lines = ['{"stream":[\n', '{"mode":"plan","plan":{"mode":"new"}},\n', '{"mode":"pulse"},\n', '{"mode":"image","line":"a"},\n', 'null],"plan":{"mode":"outro"}}'];
  let release;
  const gate = new Promise((r) => (release = r));
  const body = new ReadableStream({ async start(c) { for (const [i, l] of lines.entries()) { if (i === 2) await gate; c.enqueue(new TextEncoder().encode(l)); } c.close(); } });
  const plan = await consume(new Response(body, { headers: { "X-Aula-Stream": "1" } }), (p) => seen.push(p.mode), new AbortController().signal);
  assert.equal(plan.mode, "new", "não espera a imagem");
  release();
  await new Promise((r) => setTimeout(r, 60));
  assert.deepEqual(seen, ["image"]);
});
test("conferência que falhou não joga a imagem fora: pergunta de novo", async () => {
  let n = 0;
  const x = await lesson({ lines: subjects.química[1], cenas: [cena()], check: () => { if (!n++) throw Error("caiu"); return "ok"; } });
  assert.equal(x.images.length, 2);
  assert.equal(x.asked.length, 2, "sem desenhar outra vez");
});
test("rótulo que apontou errado sai da próxima versão, e os certos ficam", async () => {
  const three = [{ texto: "Raiz", onde: "no solo" }, { texto: "Folha", onde: "no alto" }, { texto: "Caule", onde: "no meio" }];
  let bad = 0;
  const x = await lesson({ lines: subjects.química[1], cenas: [cena({ rotulos: three })], check: (b) => (/rotulosPedidos/.test(b.input[0].content[0].text) && !bad++ ? "errada" : "ok") });
  const again = x.asked.find((b) => /Numa versão/.test(b.prompt)).prompt;
  assert.doesNotMatch(again, /“Raiz”/);
  assert.match(again, /“Folha”.*“Caule”/);
});
test("a voz aponta a imagem que explica, uma vez, e só quando ela está na tela", () => {
  const row = (ink) => ({ album: "a", ink, kind: "text", speech: "", turn: "t.1" }), rows = [row("Um"), row("Dois"), row("Três")];
  const board = { rows, scenes: new Map() };
  assert.equal(pointOut(board, rows[1]), "", "sem imagem, nada");
  board.scenes.set("a:" + key(rows[1]), { src: "1", caption: "A água sobe pela raiz", explains: true });
  assert.equal(pointOut(board, rows[0]), "", "ela é da linha seguinte");
  assert.equal(pointOut(board, rows[2]), " Repare na imagem: A água sobe pela raiz.", "chegou depois da linha dela");
  assert.equal(pointOut(board, rows[2]), "");
  board.scenes.set("a:" + key(rows[0]), { src: "0", caption: "Uma cena" });
  assert.equal(pointOut({ ...board, pointedOut: undefined }, rows[0]), "", "cena não precisa de explicação");
  assert.ok(yields({ explains: true }, { kind: "flow", labels: ["a"] }));
  assert.ok(yields({}, { kind: "flow", labels: ["a", "b"] }), "duas caixinhas não espremem uma cena");
  assert.ok(!yields(null, { kind: "flow", labels: ["a"] }));
  assert.ok(!yields({ explains: true }, { kind: "graph" }) && !yields({ explains: true }, { kind: "table" }) && !yields({}, { kind: "flow", labels: ["a", "b", "c"] }));
});
test("a imagem que explica fica em cima da tabela de palavras; a tabela de valores continua na frente", () => {
  const rows = (variant) => [{ aid: { kind: "table", variant } }, { aid: { kind: "table", variant } }, { aid: { kind: "table", variant } }];
  assert.ok(pictureFirst({ explains: true, at: 0 }, rows("Núcleo|Guarda instruções;Vacúolo|Guarda água"), 2));
  assert.ok(!pictureFirst({ explains: true, at: 0 }, rows("1 s|3 m;2 s|6 m"), 2));
  assert.ok(!pictureFirst({ at: 0 }, rows("Vou à praia|leva crase;Vou a pé|não leva"), 2), "uma cena não empurra os casos");
  assert.ok(!pictureFirst({ explains: true, at: 0 }, [{ aid: { kind: "graph", variant: "poly" } }], 0));
});
test("a imagem nasce do roteiro desta aula: mesma situação, mesmos números", async () => {
  const x = await lesson({ lines: subjects.geografia[1] });
  assert.equal(x.planned.length, 1);
  assert.deepEqual(x.planned[0].roteiro.casos.map((c) => c.da), ["vale 3", "vale 6", "vale 9"]);
  assert.ok(x.planned[0].abertura.quadro);
});
// A galeria sozinha, com as linhas que se quiser.
async function gallery(scene, lines, { statement = "", question = "Como o carro freia?", before = lines.length } = {}) {
  const out = [], call = async (path, b) => (path === "images/generations" ? { data: [{ b64_json: "aGE=" }] } : reply({ aparece: "", escrito: "", erro: "", errados: [], veredito: "ok", legenda: scene.legenda }));
  const g = pictures({ call, signal: new AbortController().signal, mark() {}, emit: (p) => out.push(p), budget: {}, question, statement, now: () => performance.now() });
  const parts = lines.map(([ink, guess, pause]) => ({ rows: [{ kind: "text", ink, speech: "" }], ...(guess ? { guess } : {}), ...(pause ? { pause } : {}) }));
  parts.slice(0, before).forEach((p) => g.saw(p));
  g.start(cena(scene));
  await wait(20);
  const soon = out.map((p) => p.line);
  await g.finish(parts, 100);
  return { at: out.length ? parts.findIndex((p) => out[0].line.endsWith(":" + key(p.rows[0]))) : -1, soon: soon.length > 0 };
}
test("a imagem não entrega o que o professor ainda vai perguntar", async () => {
  const lines = [["O carro freia"], ["O pneu segura"], ["O freio esquenta"], ["A 20 m/s ele anda 20 m"], ["Compare as marcas"], ["A marca cresce depressa", "45 m"], ["A 30 m/s ele anda 45 m"], ["A distância cresce com o quadrado"]];
  const mark45 = { momento: "meio", titulo: "Marca do freio", rotulos: [{ texto: "20 m", onde: "" }, { texto: "45 m", onde: "" }], legenda: "A marca chega a 45 m", assunto: "" };
  assert.deepEqual(await gallery(mark45, lines), { at: 6, soon: true });
  assert.deepEqual(await gallery(mark45, lines, { before: 5 }), { at: 6, soon: false }, "sem saber o que vem, valor novo espera");
  assert.equal((await gallery({ ...mark45, rotulos: [], titulo: "Freio", legenda: "Duas marcas no chão" }, lines, { before: 5 })).at, 3, "sem segredo, entra na hora");
  // A resposta em palavras.
  const words = [["O café enriquecia fazendeiros"], ["O Império proibiu a entrada pelo mar"], ["O que ainda era permitido?", "tráfico interno"], ["O tráfico interno continuou"], ["Vendiam pessoas entre províncias"], ["Isso durou décadas"]];
  assert.equal((await gallery({ momento: "inicio", titulo: "Tráfico interno", rotulos: [], legenda: "Rotas entre províncias", assunto: "" }, words)).at, 3);
});
test("a conta inteira num rótulo espera a pergunta, mesmo com os dois números já ditos", async () => {
  const lines = [["São 3 passos"], ["10 · 10 · 10 = 1000"], ["O logaritmo procura o expoente", "3", "Qual expoente de dez produz 1000?"], ["log(1000) = 3"], ["O expoente é a resposta"]];
  const scene = (texto) => ({ momento: "inicio", titulo: "Logaritmo é expoente", rotulos: [{ texto, onde: "" }], legenda: "Uma escada de fatores", assunto: "" });
  assert.equal((await gallery(scene("log(1000) = 3"), lines, { question: "O que é logaritmo?" })).at, 3);
  assert.equal((await gallery(scene("3 passos"), lines, { question: "O que é logaritmo?" })).at, 0);
});
test("num exercício, a imagem que mostra a resposta espera por ela", async () => {
  const lines = [["2x + 3 = 11"], ["2x = 8"], ["x = 4"]], o = { question: "Resolva 2x + 3 = 11", statement: "2x + 3 = 11" };
  assert.equal((await gallery({ momento: "inicio", titulo: "Caixas", rotulos: [{ texto: "x = ?", onde: "" }], legenda: "Duas caixas iguais e 3 bolas valem 11", assunto: "" }, lines, o)).at, 0);
  assert.equal((await gallery({ momento: "inicio", titulo: "Caixas", rotulos: [{ texto: "x = 4", onde: "" }], legenda: "Cada caixa vale 4", assunto: "" }, lines, o)).at, 2);
});
test("matéria escolar não é dado pessoal", async () => {
  for (const mostra of ["Corte da célula com a membrana celular em destaque", "A luz viaja a 300000 km/s", "Graham Bell testa o primeiro telefone", "A Lua fica a 384400000 m"]) assert.equal((await gallery({ mostra }, [["Um"], ["Dois"]])).at >= 0, true, mostra);
  for (const mostra of ["Carta para ana@exemplo.com", "Ficha com CPF 123.456.789-00", "Placa com (85) 99999-0000", "A fachada da minha escola"]) assert.equal((await gallery({ mostra }, [["Um"], ["Dois"]])).at, -1, mostra);
});
test("roteiro corrigido com a aula andando: as imagens são do corrigido", async () => {
  const wrong = [{ caso: "a", da: "vale 3" }, { caso: "b", da: "vale 4" }], right = [{ caso: "a", da: "vale 3" }, { caso: "b", da: "vale 6" }, { caso: "c", da: "vale 9" }];
  const conserto = mock.plan({ fecho: "generico", conserto: { ...mock.plan().conserto, casos: right, uso: "Ana mede antes de cortar", descoberta: "Cresce de 3 em 3", regra: "" } });
  const x = await lesson({ lines: subjects.química[1], script: { casos: wrong }, plan: () => conserto, wrote: (i) => (i.roteiro ? [...subjects.química[1]].map((l) => l + " de novo") : subjects.química[1]), context: { late: 1 } });
  const remade = x.out.review.planos?.length;
  assert.equal(x.asked.length, 3, "não pinta duas vezes");
  if (remade) assert.equal(x.planned.at(-1).roteiro.uso, "Ana mede antes de cortar");
});
test("a dúvida é desenhada com as linhas da nova explicação", async () => {
  const x = await lesson({ question: "Não entendi essa parte, explica de outro jeito", direction: "difficulty", stage: "revisit", lines: subjects.química[1], context: { late: 1, visible: [[1, "text", "O ferro encontra oxigênio"]], progress: { goal: "Por que o ferro enferruja?" }, step: { speech: "O oxigênio do ar se junta ao ferro.", id: "s" } } });
  assert.equal(x.out.review.status, "alternative");
  assert.equal(x.planned.length, 1);
  assert.ok(subjects.química[1].some((l) => x.planned[0].aula[0].startsWith(l)));
  assert.equal(x.planned[0].assuntoDaAula, "Por que o ferro enferruja?");
  assert.ok(x.images.length > 0);
});
test("a voz não aponta uma imagem que ficou pequena ao lado de um gráfico", () => {
  const row = (ink, aid) => ({ album: "a", ink, kind: "text", speech: "", turn: "t.1", aid }), rows = [row("Um"), row("Dois", { kind: "graph", labels: [], values: [] }), row("Três", { kind: "flow", labels: ["a"], values: [] })];
  const board = { rows, scenes: new Map([["a:" + key(rows[0]), { src: "1", caption: "O carro para", explains: true }]]) };
  assert.equal(pointOut(board, rows[1]), "");
  assert.equal(pointOut(board, rows[2]), " Repare na imagem: O carro para.", "a caixinha cede o lugar");
});
test("pular o aviso da imagem não faz o professor repetir a explicação", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const line = "O freio aperta o disco, e o carro perde energia aos poucos na avenida.", note = " Repare na imagem: A 30 m/s a marca chega a 45 m.";
  const run = (step, said) => {
    const sent = []; let now = 0, on = 0;
    const s = delivery({}, (x) => sent.push(x), () => {}, () => {}, () => now);
    s.cue(step.speech, step, false, () => on++);
    const tick = (ms) => { for (let k = 0; k < ms; k += 50) { now += 50; t.mock.timers.tick(50); } };
    tick(500);
    for (const w of said.match(/\S+\s*/g)) { s.output(w); s.audio(); tick(350); }
    tick(3000); s.close();
    return [sent.length, on];
  };
  assert.deepEqual(run({ speech: line + note, essential: line }, line), [1, 1], "pulou");
  assert.deepEqual(run({ speech: line + note, essential: line }, line + " Olhe a imagem ao lado."), [1, 1], "resumiu");
  assert.deepEqual(run({ speech: line + note, essential: line }, line + note), [1, 1], "leu tudo");
  assert.deepEqual(run({ speech: line + note, essential: line }, "O freio aperta"), [2, 0], "explicação pela metade ainda se repete");
});
test("durante uma dúvida, a imagem da aula continua na lousa até chegar a da dúvida", () => {
  const row = (ink, turn, o = {}) => ({ album: turn[0], ink, kind: "text", speech: "", turn, role: "example", ...o });
  const rows = [row("Um", "a.1"), row("Dois", "a.2"), row("Tensão é", "b.1", { side: true }), row("Cada carga", "b.2", { side: true }), row("Outra aula", "c.1")];
  const scenes = new Map([["a:" + key(rows[0]), { src: "aula", caption: "Chuveiro", explains: true }]]);
  assert.equal(sceneAt(rows, scenes, 3).src, "aula");
  assert.equal(sceneAt(rows, scenes, 4), null, "aula nova não herda imagem");
  assert.equal(pointOut({ rows, scenes }, rows[3]), "", "nem a voz aponta de novo");
  scenes.set("b:" + key(rows[2]), { src: "dúvida" });
  assert.equal(sceneAt(rows, scenes, 3).src, "dúvida");
});
