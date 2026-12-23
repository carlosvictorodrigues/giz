// What belongs to who uses the program and not to the program: the OpenAI key
// and the chosen models. It is kept in the user's folder, away from the code, so
// that it never goes along with a copy of the project. On Windows the key is
// closed with the user's own login: the file is of no use in another computer.
import { chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { execFile } from "node:child_process";
import { homedir } from "node:os";
import path from "node:path";

export const folder = () => process.env.AULA_DADOS || path.join(homedir(), ".giz");
const windows = process.platform === "win32";
// The key goes in by the standard input: a command line can be seen by others.
const shell = (script, input) =>
  new Promise((resolve, reject) => {
    const child = execFile("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", "Add-Type -AssemblyName System.Security; " + script], { windowsHide: true, timeout: 45000 }, (e, out) => (e ? reject(Error("cofre")) : resolve(out.trim())));
    child.stdin.on("error", () => {});
    child.stdin.end(input);
  });
const close = (s) => shell("$b=[Text.Encoding]::UTF8.GetBytes([Console]::In.ReadToEnd()); [Console]::Out.Write([Convert]::ToBase64String([Security.Cryptography.ProtectedData]::Protect($b,$null,'CurrentUser')))", s);
const open = (s) => shell("$b=[Convert]::FromBase64String([Console]::In.ReadToEnd().Trim()); [Console]::Out.Write([Text.Encoding]::UTF8.GetString([Security.Cryptography.ProtectedData]::Unprotect($b,$null,'CurrentUser')))", s);

async function put(name, data) {
  const file = path.join(folder(), name),
    draft = file + "." + process.pid + ".tmp";
  await mkdir(folder(), { recursive: true, mode: 0o700 });
  await writeFile(draft, JSON.stringify(data, null, 1), { mode: 0o600 });
  if (!windows) await chmod(draft, 0o600);
  await rename(draft, file);
}
const get = async (name) => {
  try {
    return JSON.parse(await readFile(path.join(folder(), name), "utf8"));
  } catch {
    return null;
  }
};
// Pasted with a space, a line break or quotes around it, it is still the key.
export const tidyKey = (s) => String(s ?? "").replace(/[\s"'`\u200b]+/g, "");
export const looksLikeKey = (s) => /^sk-[A-Za-z0-9_-]{20,300}$/.test(s);
export const ending = (key) => (key ? key.slice(-4) : "");

export async function saveKey(key) {
  await put("chave.json", windows ? { formato: "windows", chave: await close(key) } : { formato: "texto", chave: key });
}
export const hasKey = async () => typeof (await get("chave.json"))?.chave === "string";
// Opening it takes some seconds on a slow Windows. Nobody should wait for it to
// see the first screen.
export async function savedKey() {
  const kept = await get("chave.json");
  if (typeof kept?.chave !== "string") return "";
  try {
    const key = kept.formato === "windows" ? await open(kept.chave) : kept.chave;
    return looksLikeKey(key) ? key : "";
  } catch {
    return "";
  }
}
export const forgetKey = () => rm(path.join(folder(), "chave.json"), { force: true });

// Asking for the list of models costs nothing, and only a good key gets it.
export async function askOpenAI(key, transport = fetch) {
  let response;
  try {
    response = await transport("https://api.openai.com/v1/models", { headers: { Authorization: "Bearer " + key }, signal: AbortSignal.timeout(12000) });
  } catch {
    return { state: "network", list: [] };
  }
  if (response.status === 401) return { state: "invalid", list: [] };
  // A key made only for some uses may not read the list. It may still teach.
  if (response.status === 403) return { state: "limited", list: [] };
  if (!response.ok) return { state: "network", list: [] };
  const data = await response.json().catch(() => null);
  return { state: "ok", list: (data?.data || []).map((m) => m?.id).filter((id) => typeof id === "string").sort() };
}

export const savedModels = async () => (await get("modelos.json")) || {};
export const saveModels = (chosen) => put("modelos.json", chosen);
