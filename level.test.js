// Ninguém preenche o ano: ele é percebido na conversa e acompanha a aula.
import { test } from "node:test";
import assert from "node:assert/strict";
import { levelQuestion, noticed, stepName } from "./level.js";
import { decisionBody } from "./routes.js";
import { teachTurn } from "./review.js";

test("a etapa percebida vira ano, e só uma leitura melhor muda a aula no meio", () => {
  const year = (choice, sure, before) => noticed({ choice, confidence: sure }, before).grade;
  assert.equal(year("medio", 0.9), 11);
  assert.equal(year("medio", 0.3), 0, "fraca demais para começar");
  assert.deepEqual(noticed(undefined, { grade: 9, sure: 0.7 }), { grade: 9, sure: 0.7 });
  assert.equal(year("unknown", 0.99, { grade: 9, sure: 0.7 }), 9);
  assert.equal(year("iniciais", 0.55, { grade: 9, sure: 0.7 }), 9, "insegura");
  assert.equal(year("iniciais", 0.95, { grade: 9, sure: 0.95 }), 4, "ele disse que é do 3º ano");
  // Um primeiro palpite fraco não fica preso para a conversa inteira.
  assert.equal(year("medio", 0.75, { grade: 4, sure: 0.46 }), 11);
  // O ano exato que já se sabia não é trocado pelo do meio da etapa, e a certeza cresce.
  assert.deepEqual(noticed({ choice: "nono", confidence: 0.9 }, { grade: 8, sure: 0.5 }), { grade: 8, sure: 0.9 });
  assert.deepEqual([3, 7, 8, 11, 12, 0].map(stepName), ["iniciais", "sexto", "nono", "medio", "superior", ""]);
});
test("a pergunta sobre a etapa vai junto com as outras e sabe o que já se percebeu", () => {
  const body = decisionBody("Me explica logaritmo", { withReview: true, coordinated: true, settings: { grade: 11 } });
  const q = body.questions.find((x) => x.name === "level");
  assert.match(q.instructions, /Até agora a aula é para medio/);
  assert.match(q.instructions, /não rebaixa/);
  assert.ok(q.choices.some((c) => c.value === "unknown"));
  assert.doesNotMatch(levelQuestion("").instructions, /Até agora/);
});
async function first(level, settings = {}, question = "Como funciona a fotossíntese?") {
  const seen = [];
  const out = await teachTurn(
    async (path, body) => {
      if (path === "decisions") return { answers: Object.entries({ direction: "lesson", stage: "start", format: "explain", tool: "text", effort: "low", ...(level ? { level } : {}) }).map(([name, choice]) => ({ name, choice, confidence: 0.9 })) };
      seen.push([body.text?.format?.name, String(body.instructions), typeof body.input === "string" ? body.input : JSON.stringify(body.input)]);
      throw Object.assign(Error("api"), { status: 400 });
    },
    question, { settings }, {}, new AbortController().signal, [], () => {}, () => {}, true,
  ).catch((e) => ({ e }));
  return { seen, out };
}
test("quem escreve a aula recebe o nível percebido, e a página o guarda", async () => {
  const { seen, out } = await first("medio");
  assert.equal(out.plan.nivel, 11);
  assert.ok(seen.some(([, how]) => /percebido na conversa: por volta do 2ª série do médio/.test(how)), "os autores");
  assert.equal(out.plan.certeza, 0.9);
  const kept = await first("", { grade: 7, sure: 0.8 });
  assert.equal(kept.out.plan.nivel, 7, "sem leitura nova, o de antes continua");
  // Antes da primeira leitura ninguém recebe “ano 0”.
  for (const [, , input] of (await first("")).seen) assert.doesNotMatch(input, /"ano":0/);
});
