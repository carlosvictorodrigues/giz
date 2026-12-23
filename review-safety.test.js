import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { strayNumbers, teachTurn } from "./review.js";

// O que a tolerância a silêncio e lacuna não pode deixar passar. Cada caso é
// uma combinação de respostas dos conferentes. Modelos simulados, sem rede.
const reply = (d) => ({
  output: [
    {
      type: "message",
      content: [{ type: "output_text", text: JSON.stringify(d) }],
    },
  ],
  usage: { input_tokens: 1, output_tokens: 1 },
});
const row = (role, ink, speech, kind = "text") => ({
  role,
  ink,
  speech,
  kind,
  variant: "",
  labels: [],
  values: [],
  highlight: false,
});
const good = [
  row("concept", "Pressão das Cortes", "As Cortes queriam reduzir a autonomia do Brasil."),
  row("example", "Dia do Fico, 1822", "Dom Pedro recusou voltar a Portugal e ficou no Brasil."),
  row("variation", "Setembro de 1822", "Novas ordens de Lisboa levaram ao rompimento político."),
];
const wrong = [
  good[0],
  good[1],
  row("variation", "Independência em 1889", "Dom Pedro rompeu com Lisboa em mil oitocentos e oitenta e nove."),
];
const wait = (ms, signal) =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(resolve, ms);
    const stop = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    if (signal?.aborted) stop();
    else signal?.addEventListener("abort", stop, { once: true });
  });
const silent = (_, __, signal) => wait(60000, signal);
const verdict = (body, change = {}) => {
  const p = body.text.format.schema.properties;
  const { falas = "ok", ...rest } = change;
  return reply({
    ...(p.falas
      ? {
          falas: Object.fromEntries(
            Object.keys(p.falas.properties).map((k) => [k, falas]),
          ),
        }
      : {}),
    conclusion: "",
    falha: "none",
    review: p.review.enum[0],
    consistency: "consistent",
    coverage: "covered",
    ...(p.skip ? { skip: "0" } : {}),
    ...rest,
  });
};
const input = (body) => JSON.parse(body.input);
async function turn(o) {
  const calls = [],
    packets = [];
  const steps = (rows) =>
    rows.map(({ role, ink, speech, kind }) => ({ role, line: ink, speech, kind }));
  const defaults = {
    decisions: () => ({
      answers: Object.entries({
        direction: "lesson",
        stage: "start",
        format: "explain",
        tool: "text",
        effort: "low",
        ...o.route,
      }).map(([name, choice]) => ({ name, choice })),
    }),
    board: () =>
      reply({
        mode: "more",
        target: -1,
        rows: o.rows ?? good,
        check: o.check ?? "",
        answer: o.answer ?? "",
      }),
    independent_solution: () =>
      reply({
        state: o.state ?? "answer",
        checks: [],
        ask: o.ask ?? "",
        check: "",
        answer: "",
        steps: (o.state ?? "answer") === "answer" ? steps(o.other ?? good) : [],
      }),
    speech_review: () => reply({ ok: true }),
    review: (body) => verdict(body),
    step_review: () =>
      reply({ correct: true, supported: true, consistent: true, introductory: true }),
    material_review: () =>
      reply({ draft: true, alternative: true, missing: false, ask: "" }),
    step_recovery: () => reply({ lesson: null }),
  };
  const call = async (path, body, _, delta, signal) => {
    const name = path === "decisions" ? path : body.text.format.name;
    const n = calls.filter((c) => c.name === name).length + 1;
    calls.push({ name, body, signal });
    return (o[name] ?? defaults[name])(body, n, signal);
  };
  const result = await teachTurn(
    call,
    o.question ?? "Como o Brasil ficou independente?",
    o.context ?? {},
    {},
    new AbortController().signal,
    o.photos ?? [],
    (x) => packets.push(x),
    () => {},
    !!o.progressive,
  );
  const parts = [result.plan, ...(result.plan.sequence || [])];
  return {
    result,
    parts,
    calls,
    packets,
    ink: parts.map((p) => p.rows[0]?.ink ?? "").join(" | "),
    status: result.review.status,
    taught:
      !["conflict", "unavailable", "missing", "source"].includes(
        result.review.status,
      ) && parts.some((p) => p.rows.length),
  };
}
const recovered = (rows) => (body) => {
  const names = Object.keys(
    body.text.format.schema.properties.lesson.anyOf[0].properties,
  );
  return reply({
    lesson: Object.fromEntries(
      names.map((name, i) => {
        const r = rows[i % rows.length];
        return [name, { kind: r.kind, ink: r.ink, speech: r.speech }];
      }),
    ),
  });
};
// O trecho inicial vem da outra solução, antes de a proposta ficar pronta.
const early = (o) => ({
  progressive: true,
  independent_solution: async (_, __, signal) => {
    await wait(2050, signal);
    return reply({
      state: "answer",
      checks: [],
      ask: "",
      check: "",
      answer: "",
      steps: o.other.map(({ role, ink, speech, kind }) => ({
        role,
        line: ink,
        speech,
        kind,
      })),
    });
  },
  board: async (_, __, signal) => {
    await wait(2700, signal);
    return reply({
      mode: "more",
      target: -1,
      rows: o.rows,
      check: o.check ?? "",
      answer: o.answer ?? "",
    });
  },
  ...o,
});
const inertia = [
  row("concept", "Força resultante: soma das forças", "Chamamos de força resultante a soma de todas as forças."),
  row("example", "Resultante zero no gelo", "Com resultante zero, o disco mantém a mesma velocidade."),
  row("variation", "Resultante com atrito", "O atrito cria uma resultante contrária e o disco para."),
];
const inertiaOther = [
  row("concept", "Inércia é resistência a mudar", "Um corpo parado tende a ficar parado se nada o empurra."),
  row("example", "Ônibus freia de repente", "O passageiro segue para a frente com a velocidade que tinha."),
  row("variation", "Cinto de segurança", "O cinto aplica a força que freia o passageiro."),
];

describe("aula com erro apontado não é entregue", { concurrency: true }, () => {
  test("erro visto pela leitura reserva vale mesmo se o revisor aprovar depois", async () => {
    const x = await turn({
      rows: wrong,
      review: async (body, n, signal) => {
        if (n === 1) await silent(body, n, signal);
        await wait(300, signal);
        return verdict(body);
      },
      speech_review: () => reply({ ok: false }),
    });
    assert.doesNotMatch(x.ink, /1889/);
    assert.equal(x.status, "alternative");
  });
  test("a recuperação não entrega o texto que o revisor recusou", async () => {
    const x = await turn({
      question: "Por que o Brasil rompeu com Portugal?",
      review: (body) =>
        JSON.stringify(input(body).proposta ?? "").includes("1889")
          ? verdict(body, { review: "alternative", falha: "gap", coverage: "gap" })
          : verdict(body, { review: "hold", falha: "uncertain", consistency: "error" }),
      step_recovery: recovered([
        row("concept", "Ruptura em 1889", "O rompimento ocorreu em mil oitocentos e oitenta e nove."),
        row("example", "Dia do Fico em 1889", "Dom Pedro ficou no Brasil em mil oitocentos e oitenta e nove."),
        row("variation", "Lisboa em 1889", "As ordens de Lisboa chegaram em mil oitocentos e oitenta e nove."),
      ]),
    });
    assert.ok(x.calls.some((c) => c.name === "step_recovery"));
    assert.equal(x.taught, false);
  });
  test("lacuna sem escolha não libera proposta quando o outro autor tem dúvida", async () => {
    for (const state of ["uncertain", "missing"]) {
      const x = await turn({
        state,
        review: (body) =>
          verdict(body, { review: "hold", falha: "gap", coverage: "gap" }),
      });
      assert.equal(x.taught, false, state);
    }
  });
  test("dado que falta é perguntado, nunca inventado", async () => {
    const x = await turn({
      question: "Um triângulo tem base 6 cm. Qual é a área?",
      route: { format: "solve" },
      state: "missing",
      ask: "Qual é a altura do triângulo?",
      rows: [
        row("setup", "Base 6 cm e altura 4 cm", "O triângulo tem base seis e altura quatro."),
        row("method", "A = \\frac{6 \\cdot 4}{2}", "A área é base vezes altura dividida por dois.", "math"),
        row("result", "A = 12", "A área vale doze centímetros quadrados.", "math"),
        row("verify", "12 \\cdot 2 = 24", "O dobro da área é base vezes altura.", "math"),
      ],
      review: (body) => verdict(body, { review: "clarify" }),
    });
    assert.equal(x.status, "missing");
    assert.equal(x.result.plan.say, "Qual é a altura do triângulo?");
    assert.equal(x.result.plan.retry, undefined);
    const options = x.calls.find((c) => c.name === "review").body.text.format
      .schema.properties.review.enum;
    assert.ok(!options.includes("draft"));
  });
  test("revisor mudo: a segunda leitura compara com a outra solução e pode barrar", async () => {
    const seen = [];
    const x = await turn({
      question: "Uma caixa tem massa de 2 quilos. Qual é o peso?",
      route: { format: "solve" },
      rows: [
        row("setup", "m = 2 kg e g = 10 m/s²", "A massa vale dois quilos e g vale dez."),
        row("method", "Peso é a massa", "O peso de um corpo é igual à massa dele."),
        row("result", "P = 2 kg", "O peso da caixa é igual a dois quilos."),
        row("verify", "A balança mostra 2 kg", "A balança confirma que o peso vale dois quilos."),
      ],
      other: [
        row("setup", "m = 2 kg e g = 10 m/s²", "A massa vale dois quilos e g vale dez."),
        row("method", "P = m \\cdot g", "O peso é a massa vezes a gravidade.", "math"),
        row("result", "P = 20 N", "O peso da caixa é igual a vinte newtons."),
        row("verify", "20 N : 10 m/s² = 2 kg", "Dividindo por dez voltamos à massa."),
      ],
      review: silent,
      speech_review: (body) => {
        const compares = /20 N/.test(body.input);
        seen.push(compares);
        return reply({ ok: !compares });
      },
    });
    assert.ok(seen.includes(true));
    assert.equal(x.taught, false);
  });
  test("foto: a leitura dos dados não basta para aprovar a solução", async () => {
    const x = await turn({
      photos: ["data:image/png;base64,iVBORw0KGgo="],
      review: silent,
      speech_review: silent,
    });
    assert.equal(x.taught, false);
  });
  test("revisor mudo: não sai gabarito sem leitura nem exercício para o aluno", async () => {
    const x = await turn({
      check: "Em que ano houve o rompimento?",
      answer: "1500",
      review: silent,
    });
    assert.ok(x.taught);
    assert.ok(x.parts.every((p) => !p.check && !p.expected));
    const practice = await turn({
      route: { format: "practice" },
      rows: [row("concept", "2x + 3 = 11", "Isole o termo com x antes de dividir.", "math")],
      check: "Qual é o valor de x?",
      answer: "7",
      review: silent,
    });
    assert.equal(practice.taught, false);
  });
  test("revisor mudo: não continua uma abertura diferente da que está no quadro", async () => {
    const x = await turn(
      early({ question: "Como funciona a inércia?", rows: inertia, other: inertiaOther, review: silent }),
    );
    assert.equal(x.packets.filter((p) => p.mode === "step").length, 1);
    assert.equal(x.taught, false);
    assert.equal(x.result.plan.retry, true);
  });
});
describe("a aula entregue chega inteira", { concurrency: true }, () => {
  test("lacuna não faz pular uma definição que o aluno não viu", async () => {
    const x = await turn(
      early({
        question: "Como funciona a inércia?",
        rows: inertia,
        other: inertiaOther,
        review: (body) =>
          verdict(body, {
            review: body.text.format.schema.properties.review.enum[0],
            falha: "gap",
            coverage: "gap",
          }),
      }),
    );
    assert.ok(x.taught);
    assert.equal(x.result.plan.continuation.start, 0);
    assert.match(x.ink, /^Força resultante/);
  });
  test("a pergunta final não some com a nota repetida", async () => {
    const x = await turn(
      early({
        question: "Como funciona a independência?",
        rows: good,
        other: [
          row("concept", "Setembro de 1822", "Em setembro houve o rompimento político com Portugal."),
          row("example", "Dom Pedro ficou", "Dom Pedro decidiu ficar no Brasil em janeiro."),
          row("variation", "Cortes de Lisboa", "As ordens de Lisboa tiravam a autonomia do Brasil."),
        ],
        check: "Qual ordem levou ao Dia do Fico?",
        answer: "voltar para Lisboa",
      }),
    );
    assert.ok(x.taught);
    assert.doesNotMatch(x.ink, /Setembro/);
    assert.equal(x.parts.at(-1).check, "Qual ordem levou ao Dia do Fico?");
    assert.equal(x.parts.at(-1).expected, "voltar para Lisboa");
    assert.ok(x.parts.slice(0, -1).every((p) => !p.check));
  });
  test("a leitura reserva é cancelada quando o turno termina", async () => {
    const x = await turn({
      review: async (body, n, signal) => {
        await wait(2100, signal);
        return verdict(body);
      },
      speech_review: silent,
    });
    assert.ok(x.taught);
    const readers = x.calls.filter((c) => c.name === "speech_review");
    assert.ok(readers.length && readers.every((c) => c.signal.aborted));
  });
});
test("imagem recusada por segurança não é pedida de novo", async () => {
  const x = await turn({
    question: "Mostre uma ilustração disso",
    other: [row("concept", "Tema", "O tema tem uma figura que ajuda a entender.")],
    decisions: (body) =>
      body.questions?.[0]?.name === "safe"
        ? { answers: [{ name: "safe", probability: 0.1 }] }
        : {
            answers: Object.entries({
              direction: "visual",
              stage: "start",
              format: "brief",
              tool: "illustration",
              effort: "low",
            }).map(([name, choice]) => ({ name, choice })),
          },
    board: () =>
      reply({
        mode: "more",
        target: -1,
        rows: [
          {
            kind: "illustration",
            ink: "Figura",
            speech: "Esta figura mostra o tema pedido por você.",
            highlight: false,
            labels: ["assunto recusado"],
            values: [],
            variant: "",
          },
        ],
        say: "",
        check: "",
        answer: "",
        application: "",
      }),
  });
  assert.equal(x.status, "unavailable");
  assert.equal(x.calls.filter((c) => c.name === "decisions").length, 2);
  assert.equal(x.result.plan.retry, undefined);
});
test("a aula não troca de números no meio: o exemplo mostrado é o exemplo resolvido", async () => {
  const p = (...rows) => ({ rows: [rows[0]], sequence: rows.slice(1).map((r) => ({ rows: [r] })) });
  const shown = [row("setup", "Um bloco de 180 g ocupa 60 cm³", "Observe o bloco.")];
  const same = p(row("setup", "m = 180 g; V = 60 cm³", "Estes são os dados."), row("result", "d = 3 g/cm³", "É três."));
  const other = p(row("setup", "m = 360 g; V = 120 cm³", "Estes são os dados."), row("result", "d = 3 g/cm³", "É três."));
  assert.deepEqual(strayNumbers(shown, same, "Mais um exemplo"), []);
  assert.deepEqual(strayNumbers(shown, other, "Mais um exemplo"), [180, 60]);
  // O mesmo valor escrito de outro jeito é o mesmo valor.
  const price = p(row("setup", "Preço 240 reais; desconto 15%", "Estes são os dados."), row("result", "240 · 0,15 = 36", "É trinta e seis."));
  assert.deepEqual(strayNumbers([row("setup", "Preço: R$ 240,00; desconto: 15%", "")], price, "Um tênis"), []);
  assert.deepEqual(strayNumbers([row("setup", "V = 0,50 L", "")], p(row("result", "20 ÷ 0,5 = 40", "É quarenta.")), ""), []);
  assert.deepEqual(strayNumbers([row("setup", "m = 180 g", "")], p(row("result", "d = 3", "É três.")), "Um bloco de cento e oitenta gramas"), []);
  assert.deepEqual(strayNumbers([row("setup", "h = 1.250 m", "")], p(row("result", "h = 1250 m", "É isso.")), ""), []);
  assert.deepEqual(strayNumbers([row("setup", "i = 0{,}02", "")], p(row("result", "i = 0,02", "É isso.")), ""), []);
  const draft = [
    row("setup", "m = 360 g; V = 120 cm³", "O bloco novo tem estes dados."),
    row("method", "d = m ÷ V", "A densidade compara a massa com o volume."),
    row("result", "d = 3 g/cm³", "A densidade é três gramas por centímetro cúbico."),
    row("verify", "3 × 120 = 360", "A conferência devolve a massa."),
  ];
  const first = [
    row("setup", "m = 180 g; V = 60 cm³", "Este bloco tem estes dados."),
    row("method", "d = m ÷ V", "Comparamos massa e volume."),
    row("result", "d = 3 g/cm³", "A densidade é três."),
    row("verify", "3 × 60 = 180", "Voltamos à massa."),
  ];
  const x = await turn(early({ question: "Mais um exemplo de densidade", route: { format: "solve" }, rows: draft, other: first }));
  const seen = x.packets.filter((q) => q.mode === "step").map((q) => q.head.rows[0].ink).join();
  if (/180/.test(seen)) assert.doesNotMatch(x.ink, /360/);
});
test("na terceira dúvida o servidor avisa que a aula continua esperando, e não encerra com convite", async () => {
  const x = await turn({
    question: "Continuo sem entender o Dia do Fico",
    route: { format: "explain", direction: "difficulty", stage: "revisit" },
    rows: good,
    context: {
      volta: true,
      visible: [[1, "text", "Pressão das Cortes"]],
      step: { speech: "As Cortes queriam reduzir a autonomia do Brasil." },
      progress: { goal: "Independência do Brasil", reviews: 2 },
    },
  });
  const plan = x.plan ?? x.result?.plan;
  assert.equal(plan.side, true);
  const last = [plan, ...(plan.sequence || [])].at(-1);
  assert.equal(last.pause, "Assim ficou mais claro?");
  assert.ok(!last.close);
});
test("problema com números é resolvido em linhas, não dentro de uma animação", async () => {
  const solved = [
    row("setup", "h = 20 m; g = 10 m/s²", "Estes são os dados da queda."),
    row("method", "h = g t² / 2", "A altura cresce com o tempo ao quadrado.", "math"),
    row("result", "t = 2 s", "A pedra leva dois segundos.", "math"),
    row("verify", "10 · 2² / 2 = 20", "Volta à altura.", "math"),
  ];
  const ask = async (question, photos) => {
    const x = await turn({ question, photos, route: { format: "solve", tool: "motion" }, rows: solved, other: solved, context: { canvas: true, dynamic: true } });
    const body = x.calls.find((c) => c.name === "board").body;
    return "outline" in body.text.format.schema.properties;
  };
  assert.equal(await ask("Uma pedra em movimento cai de 20 metros. Quanto tempo leva?"), true);
  assert.equal(await ask("Resolva essa questão", ["data:image/png;base64,AA"]), true);
  // Quem pede animação continua recebendo.
  assert.equal(await ask("Anima uma pedra caindo de 20 metros e calcula o tempo"), false);
});
