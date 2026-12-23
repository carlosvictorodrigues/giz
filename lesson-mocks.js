// Test helpers: what the readers of a lesson answer, in the shape each call
// asks for. The tests only say what was found and where.
export const names = (body, prefix = "linha") => Object.keys(body.text.format.schema.properties).filter((k) => k.startsWith(prefix));
const has = (body, k) => !!body.text.format.schema.properties[k];
// found: { 3: ["termo", [{ quadro, fala }]] }
export const gaps = (body, found = {}, { fim, pergunta, razao } = {}) => ({
  ...Object.fromEntries(names(body).map((k) => [k, { falta: found[k.slice(5)]?.[0] || "nada", novas: found[k.slice(5)]?.[1] || [] }])),
  fim: fim ? { sentido: "nao", ...fim } : { sentido: "sim", quadro: "", fala: "" },
  ...(has(body, "razao") ? { razao: razao || { ja_dita: "antes", antes_de: "nenhuma" } } : {}),
  ...(has(body, "pergunta") ? { pergunta: pergunta || { serve: "sim", nova: "", resposta: "" } } : {}),
});
// wrong: { 2: { quadro, fala } }
export const facts = (body, wrong = {}) =>
  Object.fromEntries(names(body).map((k) => [k, { verdade: "", veredito: wrong[k.slice(5)] ? "erro" : "ok", quadro: "", fala: "", ...wrong[k.slice(5)] }]));
export const sound = (body, bad = []) => ({
  motivo: "",
  ...Object.fromEntries(Object.keys(body.text.format.schema.properties).filter((k) => k !== "motivo").map((k) => [k, bad.includes(k) ? "erro" : "ok"])),
});
export const figure = (base, o = {}) => ({ base, vista: "whole", rotulos: [], values: [], celulas: "", eixos: "", legenda: "", marcas: [], ...o });
export const figures = (body, list = {}) => ({ manda_ver: [], plano: "", ...Object.fromEntries(names(body).map((k) => [k, list[k.slice(5)] || "igual"])) });
export const opening = (o = {}) => ({
  passos: [],
  cena: "Uma cena real",
  problema: "O que não dá para saber",
  outro_lugar: "Outro lugar",
  quadro: "Uma decisão tomada longe muda a vida de quem está perto",
  fala: "Imagine descobrir que alguém, do outro lado do mar, decidiu quanto você paga por tudo o que compra.",
  ...o,
});
export const script = (o = {}) => ({
  pergunta: "Como saber o que falta?",
  regra: "",
  casos: [{ caso: "Primeiro caso", da: "vale 3" }, { caso: "Segundo caso", da: "vale 6" }, { caso: "Terceiro caso", da: "vale 9" }],
  descoberta: "Cresce sempre a mesma quantia",
  uso: "Dá para prever o próximo",
  desenho: "Uma reta que ganha um ponto por caso",
  ...o,
});
export const plan = (o = {}) => ({ contas: "", casos: "ok", fecho: "concreto", conserto: { regra: "", casos: [], descoberta: "", uso: "", so_agora: "", desenho: "" }, ...o });
