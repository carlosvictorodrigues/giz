// Teaching code that changes without turning the server off. It only happens
// when the server was started for it (npm run aula) and only when someone
// releases a version (npm run liberar): a file half written is never taught
// with. If the new code does not load, the one that was working goes on.
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL(".", import.meta.url));
export const reloading = () => process.argv.includes("--troca-codigo");
let loader, version = null, modules = new Map();
export async function released(file, name, current) {
  if (!reloading()) return current;
  try {
    const stamp = await readFile(new URL("logs/versao.txt", import.meta.url), "utf8").catch(() => "");
    if (!stamp) return modules.get(file)?.[name] ?? current;
    loader ??= import("vite").then(({ createServer }) =>
      createServer({
        root,
        configFile: false,
        appType: "custom",
        logLevel: "silent",
        optimizeDeps: { noDiscovery: true, include: [] },
        server: { middlewareMode: true, hmr: false, ws: false, watch: null },
      }),
    );
    const vite = await loader;
    if (stamp !== version) {
      const environment = vite.environments?.ssr?.moduleGraph ?? vite.moduleGraph;
      environment.invalidateAll();
      const next = new Map();
      for (const each of ["review.js", "teacher.js"]) next.set(each, await vite.ssrLoadModule("/" + each));
      modules = next;
      version = stamp;
      console.log("Código da aula atualizado: " + stamp.trim());
    }
    return modules.get(file)?.[name] ?? current;
  } catch (e) {
    console.log("Código novo não carregou. Continua o anterior.");
    return modules.get(file)?.[name] ?? current;
  }
}
