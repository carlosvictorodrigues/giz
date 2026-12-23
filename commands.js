const fold = (s) =>
  s
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
export function intent(question, context) {
  const q = fold(question)
    .replace(
      /^(?:por favor[, ]+|(?:voce )?pode (?:me )?|professor[a]?,? )+/,
      "",
    )
    .replace(/(?:,? por favor)?[.!?\s]*$/, "");
  // A phrase about an action, a negative or a second task requires the planner.
  if (
    /\b(?:nao|sem|nem|mas|depois|porque|explique|explica|ensine|ensina|resolva|resolve|calcule|como|qual|onde)\b|[.?!;]|\be (?:me |a )?\w+/.test(
      q,
    )
  )
    return null;
  let mode;
  if (
    /^(?:(?:volte ao |voltar ao |retorne ao )?tamanho normal|tir(?:ar|e) o zoom|diminu(?:a|ir) o zoom|reduz(?:a|ir) o zoom|desfaca o zoom)$/.test(
      q,
    )
  )
    return { mode: "zoom", target: 0 };
  if (
    /^(recuper[ea]|recuperar|restaure|desfaca|desfazer|rever|volte (ao quadro|a explicacao)|mostre de novo)\b/.test(
      q,
    )
  ) {
    const match =
      context.versions?.findIndex((s) =>
        fold(s)
          .split(/[^a-z]+/)
          .some((w) => w.length >= 5 && q.includes(w)),
      ) ?? -1;
    if (
      match < 0 &&
      (!context.versions?.length ||
        !/^(?:restaure|desfaca|desfazer|volte ao quadro|volte a explicacao|mostre de novo)(?: (?:o quadro|a ultima acao|a lousa))?$/.test(
          q,
        ))
    )
      return null;
    return { mode: "back", target: match >= 0 ? match + 1 : 1 };
  }
  if (/^(amplie|amplia|ampliar|zoom|aumente o tamanho|aproxime)\b/.test(q))
    mode = "zoom";
  if (/^(apague|apagar|apaga|limpe|remova)\b/.test(q)) mode = "erase";
  if (/^(aponte|destaque|sublinhe|realce)\b/.test(q)) mode = "point";
  if (!mode || !context.visible?.length) return null;
  // Only a direct request to erase the whole board may resolve to index zero.
  // If the object is ambiguous, the semantic planner can ask for clarification.
  if (
    mode === "erase" &&
    !/\b(?:linha|desenho|ultima|ultimo|etapa|parte|quadro|lousa|grafico|figura|objeto|imagem|tudo|texto|animacao|formula|conta|equacao)\b/.test(
      q,
    )
  )
    return null;
  const pos = [
    "primeir",
    "segund",
    "terceir",
    "quart",
    "quint",
    "sext",
    "setim",
    "oitav",
    "non",
    "decim",
  ].findIndex((x) => q.includes(x + "a") || q.includes(x + "o"));
  const n = q.match(/linha\s*(\d{1,2})\b/);
  if (n && Number(n[1]) === 0) return null;
  const target =
    pos >= 0
      ? pos + 1
      : n
        ? Number(n[1])
        : q.includes("ultim")
          ? -1
          : mode === "erase" &&
              /tudo|todo|quadro inteiro|limpe o quadro/.test(q)
            ? 0
            : context.visible.length === 1
              ? 1
              : null;
  if (target > 0 && !context.visible.some(([index]) => index === target))
    return null;
  return { mode, target };
}
