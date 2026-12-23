// The key and the models, as the page sees them. The key goes to the server on
// this computer and never comes back: only its last letters do.
async function post(path, data) {
  const r = await fetch("/api/" + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(data) });
  return { status: r.status, body: await r.json().catch(() => ({})) };
}
export function attachConfig(b, refresh) {
  // null: not known yet, or a server that was started before this existed.
  b.config = null;
  let timer;
  const take = (x) => {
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
