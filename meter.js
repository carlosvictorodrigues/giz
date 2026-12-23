// What the lesson has cost until now, in reais. The voice is charged by the
// second and tells its seconds from time to time; between one time and the next
// the clock goes on. Text and pictures are summed by the server, call by call.
export function meter(clock = () => performance.now()) {
  const sessions = [],
    unknown = new Set();
  let rate = null;
  // One connection. What arrives late belongs to it, and not to the next one.
  function open({ tarifa, cambio, modelo } = {}) {
    const s = { seconds: 0, at: clock(), running: false, film: 0, filming: null, ended: null, texto: 0, imagens: 0, estimado: 0 };
    sessions.push(s);
    if (cambio?.valor > 0) rate = cambio;
    if (!tarifa && modelo) unknown.add(modelo);
    s.voice = () => {
      const now = s.ended ?? clock(),
        said = s.seconds + (s.running ? Math.max(0, now - s.at) / 1000 : 0),
        shown = (s.film + (s.filming === null ? 0 : now - s.filming)) / 1000;
      return tarifa ? (said * tarifa.minuto + shown * tarifa.video) / 60 : 0;
    };
    const live = {
      // The voice began to be charged.
      began: () => !s.running && s.ended === null && Object.assign(s, { running: true, at: clock() }),
      // Each number replaces the one before it, and is never added. The last
      // one comes after the end, and is the one that is charged.
      used(n) {
        if (Number.isFinite(n) && n >= 0) Object.assign(s, { seconds: n, at: clock(), running: s.ended === null });
      },
      film(on) {
        if ((s.filming !== null) === !!on || s.ended !== null) return;
        if (!on) s.film += clock() - s.filming;
        s.filming = on ? clock() : null;
      },
      server(c) {
        for (const k of ["texto", "imagens", "estimado"]) if (c?.[k] > s[k]) s[k] = c[k];
        for (const m of c?.semPreco || []) unknown.add(m);
      },
      ended() {
        if (s.ended !== null) return;
        live.film(false);
        s.ended = clock();
      },
    };
    return live;
  }
  // null while there is nothing to show, or no rate to turn it into reais.
  function read() {
    if (!sessions.length || !rate) return null;
    const sum = (f) => sessions.reduce((n, s) => n + f(s), 0) * rate.valor,
      parts = { voz: sum((s) => s.voice()), texto: sum((s) => s.texto), imagens: sum((s) => s.imagens), estimado: sum((s) => s.estimado) };
    return { ...parts, total: parts.voz + parts.texto + parts.imagens, cambio: rate, semPreco: [...unknown] };
  }
  return { open, read };
}
export const reais = (n) => "R$ " + n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
