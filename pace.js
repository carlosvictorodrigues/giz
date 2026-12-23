// Kept for non-coordinated clients. Coordinated speech is verified against
// the actual step in delivery.js and never gated by this vocabulary.
export function preparing(text) {
  const request = text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .replace(/[.!…\s]*(?:olha so[.!…\s]*)?$/, "")
    .replace(/[, ]+/g, " ");
  if (!request || /[?!.]/.test(request)) return false;
  if (
    /^(?:(?:so|mais|me da|aguarde|espere|espera|segura ai) )?(?:so )?um (?:momento|instante|instantinho|pouquinho|segundo|segundinho|minutinho)$/.test(
      request,
    )
  )
    return true;
  if (
    /^(?:perai|so um pouco|ja (?:vai aparecer|esta quase|aparece)|aguarde)$/.test(
      request,
    )
  )
    return true;
  return /^(?:(?:ja(?: ja)?|calma que|deixa comigo|segura ai que|vou(?: ja)?|(?:ja )?(?:estou|to)|deixa eu) (?:te |eu |aqui |ja )?)(?:refa|redesenh|reorganiz|corrig|desenh|prepar|arrum|resolv|ajust|atualiz|carreg|mostr|volt)\w*(?: (?:aqui|isso|pra voce|para voce|(?:com )?(?:a|o) (?:lousa|quadro|desenho|figura|esquema)))?$/.test(
    request,
  );
}
export function pace(send, metric) {
  let spoken = "",
    ready = false,
    fired = false,
    started = false,
    timer,
    closed = false,
    last = 0;
  function schedule() {
    clearTimeout(timer);
    if (!started || closed || fired || !ready || !preparing(spoken)) return;
    timer = setTimeout(() => {
      if (closed || fired || !started || !ready || !preparing(spoken)) return;
      fired = true;
      metric("recover", performance.now() - last);
      send(
        "A espera terminou. Continue agora a explicação do MESMO ponto usando o estado do quadro disponível. Não anuncie preparação, não diga que está esperando e não avance de etapa. Faça uma pergunta curta de compreensão e ouça.",
      );
    }, 1700);
  }
  return {
    input() {
      clearTimeout(timer);
      started = true;
      spoken = "";
      ready = fired = false;
    },
    output(s) {
      if (!started || closed) return;
      spoken = (spoken + s).slice(-400);
      last = performance.now();
      schedule();
    },
    ready() {
      if (ready) return;
      ready = true;
      if (preparing(spoken)) metric("prepare");
      schedule();
    },
    audio() {
      if (ready && preparing(spoken) && !fired) schedule();
    },
    stop() {
      closed = true;
      clearTimeout(timer);
    },
  };
}
