// The school year is not asked in a form any more. It is noticed: what the
// learner says of himself, and without that, where the subject is studied and
// how he talks about it. Whoever writes the lesson gets a year, as before.
const steps = {
  iniciais: [4, "1º ao 5º ano: contas com números pequenos, leitura, natureza e lugar onde vive, tudo concreto."],
  sexto: [7, "6º e 7º ano: frações, negativos, porcentagem, seres vivos, história antiga e do Brasil colonial."],
  nono: [9, "8º e 9º ano: equações, Pitágoras, potências, corpo humano, átomo e força pela primeira vez, império e república."],
  medio: [11, "Ensino médio: funções, trigonometria, logaritmo, física com fórmulas, química, genética, vestibular e Enem."],
  superior: [12, "Depois do médio: cálculo, assunto de faculdade ou adulto que já domina a base."],
};
export const levelQuestion = (seen) => ({
  name: "level",
  type: "choice",
  instructions:
    "Para qual etapa da escola brasileira a explicação deve ser escrita? Vale primeiro o que o aluno disse de si, nesta fala ou em context.history: série, idade, escola, prova. Sem isso, a etapa em que esse assunto costuma ser estudado e o jeito como ele fala dele." +
    (seen ? " Até agora a aula é para " + seen + ". Mantenha essa etapa. Só mude se ele disser outra, ou se a fala mostrar com clareza que está muito acima ou muito abaixo dela." : "") +
    " Pedir “do zero”, errar ou não entender não rebaixa a etapa. Se nada indica, use unknown.",
  choices: [...Object.entries(steps).map(([value, [, description]]) => ({ value, description })), { value: "unknown", description: "Nada na fala nem no assunto indica a etapa: cumprimento, resposta curta, comando ou assunto que serve a qualquer idade." }],
});
export const stepName = (grade) => (grade ? Object.entries(steps).reduce((a, b) => (Math.abs(b[1][0] - grade) <= Math.abs(a[1][0] - grade) ? b : a))[0] : "");
// One unsure reading does not change the level in the middle of a lesson, but a
// better one does: a first weak guess used to stay for the whole conversation.
export function noticed(answer, { grade: before = 0, sure: was = 0 } = {}) {
  const found = steps[answer?.choice]?.[0] || 0,
    kept = { grade: before, sure: was };
  if (!found) return kept;
  const sure = answer.probabilities?.find((p) => p.value === answer.choice)?.probability ?? answer.confidence ?? 1;
  if (stepName(before) === answer.choice) return { grade: before, sure: Math.max(was, sure) };
  return sure >= (before ? Math.min(0.8, was + 0.15) : 0.45) ? { grade: found, sure } : kept;
}
