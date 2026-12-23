// The student's request, the evidence of learning, and the visible result are separate.
export const directionQuestion = {
  name: "direction",
  type: "choice",
  instructions:
    "Identifique a intenção principal da fala atual na aula, considerando o objetivo, a última explicação e o que está realmente visível. Não julgue domínio nesta pergunta. Priorize falha na lousa e erro conceitual explícito sobre mero assentimento. Mudança de disciplina ou de assunto independente é topic, mesmo se houver pergunta pendente. O pedido de prosseguir na aula em curso SEMPRE prevalece sobre uma manifestação de concordância na mesma fala. Mesmo coloquial, curta ou sem mencionar o assunto, a solicitação de prosseguir é next. Concordância vaga sozinha não é next. Pedido de avançar é diferente de repetir, pausar, encerrar ou apenas confirmar. Uma resposta a exercício é lesson salvo erro ou dúvida evidente.",
  choices: Object.entries({
    repair:
      "O aluno sinaliza que o quadro não acompanhou a fala, algo ficou faltando, incorreto, parado, invisível ou diferente do esperado. É preciso materializar ou corrigir o conteúdo.",
    difficulty:
      "Dúvida, erro de conteúdo explícito ou dificuldade que pede outra abordagem.",
    topic:
      "Pede para estudar outro assunto ou iniciar um conteúdo independente do atual.",
    next: "Quer que a aula prossiga ou que o professor mostre o passo seguinte, sem erro explícito.",
    visual: "Pede uma representação ou material visual novo.",
    oral: "Exige apenas voz, sem modificar a lousa.",
    repeat: "Pede a repetição fiel da mesma etapa ou do mesmo desenho.",
    control:
      "Só navegação, apontar, ajuste, pausa ou edição explícita de objeto.",
    casual: "Conversa social, agradecimento ou despedida sem tarefa.",
    lesson:
      "Pergunta de conteúdo, resposta ou tentativa do aluno sem pedido de prosseguimento. Outros casos sem ação específica.",
  }).map(([value, description]) => ({ value, description })),
};
export function objective(route, c) {
  const fresh = route.direction === "topic";
  const task = fresh ? "lesson" : route.direction || "lesson";
  const p = c.progress || {};
  let stage = fresh ? "start" : route.stage;
  const teaching = !["oral", "casual", "control", "repeat"].includes(task);
  if (task === "next")
    stage = c.step || p.goal || c.visible?.length ? "guide" : "start";
  if (task === "difficulty") stage = "revisit";
  if (task === "repair") stage = "repair";
  const requiresChange = Boolean(
    c.coordinated &&
    teaching &&
    (["next", "repair", "visual", "difficulty"].includes(task) ||
      stage === "advance" ||
      (stage === "start" && !["none", "edit"].includes(route.tool)) ||
      p.unchanged >= 2 ||
      p.visualMissing ||
      (stage === "revisit" && p.reviews >= 1)),
  );
  const prior = c.visible?.at(-1)?.[1];
  // A repeated diagram invites a different view. Consecutive algebra steps can share notation.
  const switchView =
    requiresChange &&
    (task === "repair" || (stage === "revisit" && p.reviews > 0)) &&
    ((prior === "text" && c.visible.at(-2)?.[1] === "text") ||
      [
        "flow",
        "mind",
        "timeline",
        "table",
        "pie",
        "bars",
        "line",
        "solid",
        "simulation",
      ].includes(prior));
  return { task, stage, requiresChange, avoid: switchView ? prior : undefined };
}
const clean = (s) =>
  String(s ?? "")
    .normalize("NFC")
    .replace(/\s+/gu, " ")
    .trim();
// Each sign has a name and a face: "\\le", "\\leq" and "≤" are one sign. It is
// read by name while the spaces are there, or "\\le t" would become "\\let".
const faces = Object.fromEntries(
  (
    "≤ le leq leqslant|≥ ge geq geqslant|≠ ne neq|≈ approx|± pm|∓ mp|→ to rightarrow longrightarrow|⇒ Rightarrow implies|∞ infty|° degree circ|× times cdot ast|/ div|< lt|> gt|" +
    "∫ int|∑ sum|∏ prod|∂ partial|∈ in|… dots ldots cdots|∠ angle|α alpha|β beta|γ gamma|δ delta|ε epsilon varepsilon|η eta|θ theta vartheta|λ lambda|μ mu|ν nu|π pi|ρ rho|σ sigma|" +
    "τ tau|φ phi varphi|ψ psi|ω omega|Γ Gamma|Δ Delta|Θ Theta|Λ Lambda|Σ Sigma|Φ Phi|Ψ Psi|Ω Omega|sen sin|cos cos|tg tan|log log|ln ln|lim lim"
  )
    .split("|")
    .flatMap((line) => line.split(" ").slice(1).map((name) => [name, line.split(" ")[0]])),
);
const faced = (s) =>
  s
    .replace(/\\([a-zA-Z]+)/g, (m, name) => (Object.hasOwn(faces, name) ? faces[name] : m))
    .replace(/<=(?!>)/g, "≤")
    .replace(/>=/g, "≥")
    .replace(/∆/g, "Δ")
    .replace(/µ/g, "μ")
    .replace(/\bsin\b/g, "sen")
    .replace(/\btan\b/g, "tg");
// "\\frac{-25}{-5}" and "(-25) ÷ (-5)" are the same line, written by two people.
export const written = (tex) => {
  let s = faced(clean(tex))
    .replace(/\\(?:text|mathrm|operatorname)\s*\{([^{}]*)\}/g, "$1")
    .replace(/\s|~|\\(?:,|;|!|:| |quad\b|qquad\b|left\b|right\b)/g, "")
    .replace(/\{,\}/g, ",")
    .replace(/([\^_])\{(\w+|[+\-−])\}/g, (_, sign, x) => (sign === "_" || x.length === 1 ? sign + x : sign + "{" + x + "}"))
    .replace(/²/g, "^2")
    .replace(/³/g, "^3")
    .replace(/[−–]/g, "-")
    .replace(/÷/g, "/")
    .replace(/\^\{?°\}?/g, "°")
    .replace(/[·*]/g, "×");
  for (let k = 0; k < 3; k++) s = s.replace(/\\[dt]?frac\{([^{}]*)\}\{([^{}]*)\}/g, "($1)/($2)");
  // Nor does one around other brackets: log([H3O+]) and log[H3O+].
  s = s.replace(/\((\[[^()[\]]*\])\)/g, "$1");
  // A bracket around a single quantity says nothing.
  return s.replace(/(?<![a-zA-Z\d])\((-?\d[\d.,]*[a-zA-Z%°]*(?:\/[a-zA-Z]+(?:\^\d)?)?)\)(?![\^a-zA-Z\d(])/g, "$1").replace(/(?<![a-zA-Z\d])\(([a-zA-Z]\w?)\)(?=\/|$)/g, "$1");
};
// "A Média" and "a média" are one line. "Pai: Aa" and "Pai: aa" are two, and so
// are Co and CO: in a short name the size of the letter is the name.
const unshouted = (s) =>
  s.replace(/\p{L}+/gu, (w, at) =>
    w.length > 2 || (!at && /^(?:a|o|e|as|os|um|de|do|da|em|no|na|se|já|ao|eu|é)$/iu.test(w) && /^\s(?:\p{L}{3,}|\d)/u.test(s.slice(w.length))) ? w.toLowerCase() : w,
  );
export function key(row) {
  const kind = row.kind;
  if (kind === "drawing")
    return JSON.stringify(
      (row.actions || []).map((a) => [
        a.op,
        a.id,
        a.text,
        a.p,
        a.color,
        ...(a.op === "motion" ? [a.shape, a.expr] : []),
      ]),
    );
  if (["math", "text"].includes(kind))
    return (
      kind +
      ":" +
      (kind === "math"
        ? written(row.ink)
        : unshouted(clean(row.ink)).replace(/[.,!…]+$/, ""))
    );
  if (["photo", "illustration"].includes(kind))
    return kind + ":" + clean(row.labels?.[0] || row.ink).toLowerCase();
  const shape = [kind, row.variant || "", row.values || []];
  if (!["solid", "simulation"].includes(kind)) shape.push(row.labels || []);
  return JSON.stringify(shape);
}
export function duplicate(row, c) {
  const k = key(row);
  if (c.recentKeys?.includes(k)) return true;
  if (["flow", "mind", "timeline"].includes(row.kind)) {
    const words = (labels) =>
      new Set(
        (labels || [])
          .join(" ")
          .toLowerCase()
          .match(/[\p{L}\d]{3,}/gu) || [],
      );
    const a = words(row.labels);
    if (
      a.size >= 3 &&
      c.scene?.some((item) => {
        if (item.kind !== row.kind) return false;
        const b = words(item.labels);
        return (
          [...a].filter((w) => b.has(w)).length / Math.max(a.size, b.size) >=
          0.8
        );
      })
    )
      return true;
  }
  return (
    ["math", "text"].includes(row.kind) &&
    c.visible?.some(
      ([, kind, ink]) => kind === row.kind && key({ kind, ink }) === k,
    )
  );
}
export function record(
  b,
  plan,
  question,
  changed,
  seen,
  previousStep = b.step,
) {
  if (
    plan.control ||
    ["repeat", "casual", "control", "oral"].includes(plan.task)
  )
    return;
  const prev = b.progress || {};
  const fresh = plan.stage === "start" && plan.task !== "next";
  const goal = (fresh || !prev.goal ? question : prev.goal).slice(0, 340);
  // A sequence's first slide is marked "guide" even in a review. Count
  // learner attempts here, never the number of rendered slides.
  const result = plan.assessment?.result || "unassessed";
  const move = plan.assessment?.move;
  const revisit =
    plan.stage === "revisit" ||
    plan.task === "difficulty" ||
    ["hint", "reframe"].includes(move) ||
    (!move &&
      plan.block === "explain" &&
      plan.task === "lesson" &&
      plan.stage === "guide" &&
      prev.reviews > 0);
  const reviews =
    fresh || move === "scaffold" || result === "correct"
      ? 0
      : revisit
        ? Math.min(2, (prev.reviews || 0) + 1)
        : plan.task === "next"
          ? prev.reviews || 0
          : 0;
  const previous = fresh ? {} : prev.lesson || {};
  const correct = result === "correct";
  const error = result === "partial" || result === "incorrect";
  const phases = ["demonstrar", "guiar", "praticar", "sintetizar"];
  const position = fresh
    ? 0
    : correct
      ? Math.min(3, Math.max(2, (previous.position || 0) + 1))
      : error || move === "scaffold"
        ? 1
        : plan.task === "next"
          ? Math.min(3, (previous.position || 0) + 1)
          : previous.position || 0;
  const lesson = {
    phase: phases[position],
    position,
    mastery: correct
      ? "demonstrado"
      : error
        ? "praticando"
        : previous.mastery || "em andamento",
    attempts: (previous.attempts || 0) + (correct || error ? 1 : 0),
    ...(move ? { move } : {}),
  };
  const learning = Array.isArray(prev.learning) ? prev.learning.slice(-3) : [];
  if (correct || error) {
    // Keep only a small teaching record. The full student utterance stays
    // out of this summary. Do not turn "continue" into evidence of mastery.
    learning.push({
      topic: goal.slice(0, 55),
      result,
      assisted: !!prev.reviews,
      grade: plan.assessment.grade,
      attempt: lesson.attempts,
    });
  }
  b.progress = {
    goal,
    lesson,
    learning: learning.slice(-3),
    reviews,
    unchanged: changed && seen ? 0 : fresh ? 1 : (prev.unchanged || 0) + 1,
    visualMissing: !!(
      plan.visualMissing ||
      (plan.requiresChange && (!changed || !seen))
    ),
    outcome: !seen ? "missing" : changed ? "changed" : "reused",
    task: plan.task || "lesson",
    checks: fresh
      ? []
      : [...(prev.checks || []), previousStep?.check].filter(Boolean).slice(-3),
    recent: fresh
      ? []
      : [...(prev.recent || []), previousStep?.speech?.slice(0, 145)]
          .filter(Boolean)
          .slice(-3),
  };
}
export function instruction(obj, c) {
  const { task, stage, requiresChange } = obj;
  const prior = c.progress || {};
  const details = [
    "O objetivo duradouro está em context.progress.goal. Distinga a questão principal de uma pista. Considere o que o aluno já ouviu em context.teacher e context.progress.recent. Toda fala de ensino precisa explicar algo, sem limitar-se a confirmar ou pedir desculpas.",
    "Em application dê uma pergunta alternativa bem curta, aberta, de transferência para outro caso, adequada à série e específica desta etapa. Use apenas se houver verificação, senão deixe vazio. Nunca repita context.step.check nem progress.checks. Não peça que o aluno parafraseie. Prefira uma previsão possível com o que ele já sabe.",
    obj.avoid &&
      "Troque o recurso anterior por uma representação de outra natureza. Mostre a relação ausente ou um exemplo concreto. Não faça uma cópia com rótulos diferentes.",
    stage === "guide" &&
      "O pedido para prosseguir autoriza uma etapa guiada, sem atribuir acerto. Modele a ligação com a próxima ideia do objetivo principal, apoiando o aluno onde houver lacuna. Aproxime-se do objetivo principal declarado em progress.goal. Se a grandeza já foi identificada e o objetivo é calcular, mostre a relação para calculá-la explicando um termo. Não volte à introdução nem repita a verificação. Não exija uma resposta a cada etapa.",
    stage === "repair" &&
      "Repare a omissão AGORA. Recupere da fala anterior o detalhe ou relação que faltou no quadro. Represente-o de modo concreto e explique-o. Preserve o ponto da aula. Não basta pedir desculpas ou realçar o que já estava lá.",
    task === "difficulty" &&
      "Trabalhe a dificuldade sem avançar de conceito. Use uma representação diferente para superar o erro.",
    prior.lesson &&
      "A fase de ensino está em progress.lesson.phase e o histórico recente em progress.learning. Use os erros do aluno nas tentativas deste objetivo. Não suponha que ele dominou o tema porque pediu para seguir.",
    prior.reviews >= 2
      ? "Já houve duas tentativas. Modele a solução do ponto difícil e prossiga com apoio, sem fazer a mesma pergunta."
      : (prior.reviews > 0 || prior.unchanged >= 2) &&
        "Mude a representação. Mostre em que passo a tentativa do aluno se desviou e modele essa parte com um exemplo menor. Evite a última pergunta.",
    requiresChange &&
      "É obrigatória UMA linha nova, útil e diferente das anteriores. O recurso sugerido é opcional. Mostre uma relação, não apenas o nome do assunto. Fluxogramas só representam uma sequência em que cada etapa leva à seguinte. Para entradas independentes, apresente-as juntas ou organize-as em tabela ou mapa, sem indicar que uma se transforma na outra. Prefira escrever o detalhe que falta a repetir uma figura. Para uma relação quantitativa use matemática, para um processo um esquema ou exemplo. Sem comandos de edição, promessa ou resposta só oral.",
  ];
  return details.filter(Boolean).join("\n");
}
