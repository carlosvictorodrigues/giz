import { hasKey } from "./vault.js";
import { credential } from "./api.js";
// A key given for this run comes first. Without one, the server opens by itself
// the one written on the screen, and with none the page asks for it.
delete process.env.OPENAI_API_KEY;
const given = credential();
if (given) Object.assign(process.env, { OPENAI_API_KEY: given, AULA_CHAVE_DE: "ambiente" });
else if (await hasKey()) process.env.AULA_CHAVE_DE = "salva";
else console.log("Nenhuma chave da OpenAI foi encontrada. Ela pode ser informada na página e fica salva neste computador.");
await import("./server.js");
