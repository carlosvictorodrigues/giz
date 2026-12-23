// Who does what. Writing a lesson, finding its opening and knowing whether a
// fact is true ask for knowledge. Choosing a route, comparing two texts and
// drawing ask for speed. The voice costs far more than either.
export const quick = "gpt-6-luna";
export const strong = "gpt-6.1-terra";
let restingUntil = 0,
  tired = 0,
  behind = 0;
// One evening it wrote twenty times slower than usual, for hours, and never
// refused anything. Every picture was drawn and thrown away, because who had to
// look at it did not answer in time. So being late counts as being away: each
// time it happens it is left alone for longer.
const late = () => {
  if (Date.now() >= restingUntil) restingUntil = Date.now() + Math.min(1800000, 300000 * 2 ** tired++);
  behind = 0;
};
// What is usual: an answer in four seconds, and two hundred letters a second
// once it begins to write.
const usual = { answer: 5000, begin: 1500, look: 3000, speed: 90, still: 5000 };
// The lesson never depends on the stronger model. If the account cannot use
// it, it is not asked again for a while. If it is busy or slow, the quick one
// answers, unless part of the answer has already been used.
export const prefer =
  (call, model = strong) =>
  async (path, body, timeout, delta, signal) => {
    if (path !== "responses" || Date.now() < restingUntil) return call(path, body, timeout, delta, signal);
    const start = Date.now(),
      gone = () => Date.now() - start,
      over = new AbortController(),
      spare = new AbortController(),
      joined = (own) => (signal ? AbortSignal.any([signal, own.signal]) : own.signal);
    let begun = false,
      letters = 0,
      heard = start,
      clock;
    const quickly = (listen) => {
      const left = timeout && timeout - gone();
      return left !== undefined && left < 300 ? null : call(path, body, left, listen, joined(spare));
    };
    const strongly = call(
      path,
      { ...body, model },
      timeout,
      delta &&
        ((raw, ...x) => {
          if (over.signal.aborted) return;
          if (String(raw).length !== letters) heard = Date.now();
          letters = String(raw).length;
          begun = true;
          delta(raw, ...x);
        }),
      joined(over),
    ).then(
      (value) => ({ value }),
      (error) => ({ error }),
    );
    try {
      // Someone who writes is watched while writing. Someone who only answers has
      // the usual time, and after it whoever is ready first is heard.
      const first = await Promise.race([
        strongly,
        new Promise((done) => {
          if (!delta) clock = setTimeout(done, Math.min(usual.answer, 0.45 * (timeout || 25000)), { slow: true });
          else
            clock = setInterval(() => {
              if (gone() < usual.look) return;
              if (gone() < usual.look + 3000 ? letters < (usual.speed * (gone() - usual.begin)) / 1000 : Date.now() - heard > usual.still) done({ slow: true });
            }, 250);
        }),
      ]);
      if ("value" in first) {
        tired = behind = 0;
        return first.value;
      }
      if (first.slow && delta) {
        over.abort();
        late();
        // So little was written that nobody used it yet. Later on, whoever is
        // listening goes on from what it has.
        if (letters > 600) throw Error("slow");
        const other = quickly(delta);
        if (other) return await other;
        throw Error("slow");
      }
      if (first.slow) {
        const other = quickly()?.then(
          (value) => ({ value, quick: true }),
          (error) => ({ error }),
        );
        let x = await (other ? Promise.race([strongly, other]) : strongly);
        if (x.error && other) x = await (x === (await strongly) ? other : strongly);
        // Once may be chance. Twice in a row is not.
        if (x.quick && gone() >= usual.answer && ++behind > 1) late();
        if (!x.quick && !x.error) behind = 0;
        if (x.error) throw x.error;
        return x.value;
      }
      const e = first.error,
        status = e?.status;
      if (begun || !(status >= 400) || status === 401) throw e;
      if ([403, 404].includes(status)) restingUntil = Date.now() + 600000;
      else if (status !== 400) restingUntil = Math.max(restingUntil, Date.now() + 15000);
      const other = quickly(delta);
      if (!other) throw e;
      return await other;
    } finally {
      clearTimeout(clock);
      clearInterval(clock);
      over.abort();
      spare.abort();
    }
  };
export const reset = () => (restingUntil = tired = behind = 0);
export const resting = () => Date.now() < restingUntil;

// Every model the lesson uses, by what it does. The code asks for the ones on
// the right, which were tried with whole lessons; who runs it may put another
// in the place of each, and the exchange happens in one place only.
export const roles = {
  voz: { model: "gpt-live-1.2", nome: "Voz", faz: "Escuta o aluno e fala durante a aula. Responde pela maior parte do custo." },
  escrita: { model: strong, nome: "Conteúdo da aula", faz: "Escreve as explicações, revisa o plano da aula e confere fatos e imagens." },
  passos: { model: quick, nome: "Etapas intermediárias", faz: "Interpreta o que o aluno disse, escreve a abertura, revisa as linhas e escolhe as figuras." },
  leitura: { model: quick, nome: "Leitura de fotos", faz: "Transcreve o enunciado das fotos enviadas." },
  imagem: { model: "gpt-image-2.5-flare", nome: "Imagens", faz: "Gera as ilustrações que acompanham a explicação." },
  pesquisa: { model: "gpt-5.4-mini", nome: "Pesquisa na web", faz: "Busca fontes quando o assunto depende de informação atual." },
  protecao: { model: "omni-moderation-latest", nome: "Moderação", faz: "Impede a exibição de imagens impróprias para menores." },
};
export const isModel = (s) => typeof s === "string" && /^[A-Za-z0-9][A-Za-z0-9._:-]{1,99}$/.test(s);
// Only what is different from the default is kept, so that a better default of
// a later version reaches who never touched it.
export const chosenModels = (raw) =>
  Object.fromEntries(Object.entries(roles).flatMap(([id, r]) => { const m = typeof raw?.[id] === "string" ? raw[id].trim() : ""; return isModel(m) && m !== r.model ? [[id, m]] : []; }));
// "reading" is the same model as the quick steps, asked for in another place.
export const exchange = (chosen = {}, reading = false) => (model) => {
  const id = Object.keys(roles).find((k) => roles[k].model === model && k !== (reading ? "passos" : "leitura"));
  return (id && chosen[id]) || model;
};
