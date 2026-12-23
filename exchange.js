// The dollar in reais, by the closing rate that the Central Bank of Brazil
// publishes every working day. Nothing about who asks is sent.
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { folder } from "./vault.js";

const bank = "https://olinda.bcb.gov.br/olinda/servico/PTAX/versao/v1/odata/CotacaoDolarPeriodo(dataInicial=@dataInicial,dataFinalCotacao=@dataFinalCotacao)";
// Without a network and without one kept from before, an old one that is dated.
export const spare = { valor: 5.6635, data: "2026-12-22" };
const good = (x) => x && x.valor > 1 && x.valor < 50 && /^\d{4}-\d{2}-\d{2}$/.test(x.data);
const us = (d) => [d.getMonth() + 1, d.getDate(), d.getFullYear()].map((n) => String(n).padStart(2, "0")).join("-");
export async function askBank(now = new Date(), transport = fetch) {
  // Weekends and holidays have none, so the last of ten days is asked for.
  const from = new Date(now.getTime() - 10 * 86400000);
  const url = `${bank}?@dataInicial='${us(from)}'&@dataFinalCotacao='${us(now)}'&$top=1&$orderby=dataHoraCotacao%20desc&$format=json&$select=cotacaoVenda,dataHoraCotacao`;
  const r = await transport(url, { signal: AbortSignal.timeout(8000) });
  const [last] = (r.ok && (await r.json()).value) || [];
  const found = last && { valor: Number(last.cotacaoVenda), data: String(last.dataHoraCotacao).slice(0, 10) };
  if (!good(found)) throw Error("cambio");
  return found;
}
let now = null,
  until = 0,
  asking = null;
const renew = (file, transport) =>
  (asking ??= askBank(new Date(), transport)
    .then((found) => {
      now = found;
      until = Date.now() + 6 * 3600000;
      return mkdir(folder(), { recursive: true, mode: 0o700 }).then(() => writeFile(file, JSON.stringify(found)));
    })
    // Asked again in some minutes, and not at every lesson.
    .catch(() => void (until = Math.max(until, Date.now() + 600000)))
    .finally(() => (asking = null)));
// No lesson waits for a bank. The one that is known is used, and the new one is
// there for the next time if it takes longer than a moment.
export async function dollar(transport = fetch, patience = 400) {
  const file = path.join(folder(), "cambio.json");
  if (Date.now() < until) return now || spare;
  if (!now) {
    const kept = await readFile(file, "utf8").then(JSON.parse).catch(() => null);
    if (good(kept)) now ??= kept;
  }
  await Promise.race([renew(file, transport), new Promise((done) => setTimeout(done, patience))]);
  return now || spare;
}
