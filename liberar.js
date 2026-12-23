// Marks the code as ready for a server that changes code without restarting.
import { writeFile } from "node:fs/promises";
const stamp = new Date().toLocaleString("pt-BR");
await writeFile(new URL("logs/versao.txt", import.meta.url), stamp + "\n");
console.log("Liberado: " + stamp);
