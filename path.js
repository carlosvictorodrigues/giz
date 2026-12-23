// "Explica derivada, para eu entender integral e o volume da esfera" is three
// lessons. Squeezed into one, each of them becomes a ready-made formula. A big
// request is split into steps, one lesson teaches one step, and the invitation
// at the end of it says what comes next.
const words = (s) => String(s).match(/[\p{L}\d]+/gu) || [];
export const mayBeLong = (question) => words(question).length >= 7;
const clean = (s, max) => {
  const t = String(s || "").replace(/\s+/g, " ").trim().replace(/[.;:]+$/, "");
  return t && t.length <= max && !/[<>\\{}$?]|https?:/i.test(t) ? t : "";
};
export function readPath(steps) {
  if (!Array.isArray(steps)) return null;
  const good = steps.map((s) => ({ pedido: clean(s?.pedido, 170), nome: clean(s?.nome, 70) }));
  return good.length >= 2 && good.length <= 5 && good.every((s) => s.pedido && s.nome) ? { passos: good, at: 0 } : null;
}
export const wayCaption = "O caminho até onde você quer chegar";
export const upcoming = (path) => path?.passos?.[path.at + 1];
// Said to every reader of the request, so nobody asks for the rest of it now.
// The first one says where the way leads, because that is why it is worth going.
const aside = "(É o passo ";
export const stepRequest = (path) =>
  `${path.passos[path.at].pedido}. ${aside}${path.at + 1} de ${path.passos.length} do que o aluno pediu. A aula de agora é só este passo, completo.` +
  (path.at === path.passos.length - 1 ? "" : ` O destino do caminho todo é ${path.passos.at(-1).nome}: cite isso só na abertura, ${path.at ? "em meia frase" : "como motivo"}, sem ensinar.`) +
  (path.fio ? ` A cena que vem puxando a aula é: ${path.fio}. Continue nela.` : "") +
  ")";
// Only what this lesson teaches, for whoever looks for its subject.
export const thisStep = (question) => String(question).split(" " + aside)[0];
