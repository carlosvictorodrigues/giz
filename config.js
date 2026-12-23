// The key and the models, as the page sees them. The key goes to the server on
// this computer and never comes back: only its last letters do.
async function post(path, data) {
  const r = await fetch("/api/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
export function attachConfig(b, refresh) {
  // null: not known yet, or a server that was started before this existed.
  b.config = null;
  // This page is the one on the telephone, where nothing is configured.
  b.onPhone = false;
  // The door for a telephone: { aberto, ligado }, or null if the server that is
  // running does not have one. The code to go through it is in "entrada".
  b.celular = b.entrada = null;
  let timer, watch;
  const take = (x) => {
    if (x?.noCelular) {
      b.onPhone = true;
      b.semChave = !x.enabled;
      refresh();
      return true;
    }
    if (x?.celular) {
      b.celular = x.celular;
      if (x.celular.ligado || !x.celular.aberto) b.entrada = null;
    }
    if (!Array.isArray(x?.modelos)) return false;
    b.config = { chave: x.chave || null, voz: x.voz ?? null, modelos: x.modelos };
    clearTimeout(timer);
    // Windows may take some seconds to open what it keeps closed, and to close it.
    if (["abrindo", "salvando"].includes(x.chave?.de)) timer = setTimeout(b.loadConfig, 1500);
    refresh();
    return true;
  };
  b.loadConfig = async () => {
    try {
      take(await (await fetch("/api/status")).json());
    } catch {}
  };
  b.showPhone = () => {
    b.tab = "celular";
    b.panel = true;
    refresh();
  };
  b.openPhone = async () => {
    b.tab = "celular";
    b.panel = true;
    b.entrada = { espera: true };
    refresh();
    clearInterval(watch);
    try {
      const { body } = await post("phone", { abrir: true });
      if (!body.url) b.entrada = { erro: body.erro || "velho" };
      else {
        const qr = await import("qrcode");
        b.entrada = { ...body, src: await qr.default.toDataURL(body.url, { width: 340, margin: 2, errorCorrectionLevel: "M" }) };
        b.celular = { aberto: true, ligado: false };
        // Until somebody comes in, or the code is of no use any more.
        watch = setInterval(async () => {
          await b.loadConfig();
          if (!b.entrada?.url || !b.panel) clearInterval(watch);
        }, 2000);
      }
    } catch {
      b.entrada = { erro: "velho" };
    }
    refresh();
  };
  b.closePhone = async () => {
    clearInterval(watch);
    b.entrada = null;
    try {
      const { status, body } = await post("phone", { fechar: true });
      if (status === 200) b.celular = body;
    } catch {}
    refresh();
  };
  b.saveKey = async (chave) => {
    try {
      const { status, body } = await post("key", { chave });
      if (status === 200 && take(body)) {
        b.keyRefused = false;
        return { ok: true };
      }
      return { code: body.code || (status === 403 || status === 404 ? "old" : "network") };
    } catch {
      return { code: "network" };
    }
  };
  b.forgetKey = async () => {
    try {
      take((await post("key", { esquecer: true })).body);
    } catch {}
  };
  b.saveModels = async (modelos) => {
    try {
      return take((await post("settings", { modelos })).body);
    } catch {
      return false;
    }
  };
  b.listModels = async () => {
    try {
      return (await post("models", {})).body.lista || [];
    } catch {
      return [];
    }
  };
}
