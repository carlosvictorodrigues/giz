// One teacher. The way of talking is the same for everybody, and what changes is
// how far the explanation goes, which the conversation tells.
export const voice = "bossa";
const guide =
  "Seja natural, claro e entusiasmado com o assunto, sem exagero. Explique usando exemplos concretos da vida do aluno. Pergunte apenas quando a atividade pedir. Fale de forma direta e sóbria, com frases inteiras ligadas entre si: sem frase de efeito, sem contraste do tipo “não é isso, é aquilo”, sem pergunta retórica que você mesmo responde e sem elogio ao assunto no lugar da explicação.";
// What is kept in the browser.
export const preferences = (p) => ({ night: p?.night === true });
// What goes with a request: the year noticed in the conversation, or none.
export const learner = (p) => {
  const grade = Number.isInteger(p?.grade) && p.grade >= 1 && p.grade <= 12 ? p.grade : 0;
  // How sure that reading was, so that a better one may take its place.
  return { grade, sure: grade && p.sure > 0 && p.sure <= 1 ? p.sure : 0 };
};
export function level(n) {
  return n === 0
    ? "Adaptar pela conversa"
    : n <= 9
      ? n + "º ano do fundamental"
      : n - 9 + "ª série do médio";
}
export function profile(p) {
  const { grade } = learner(p);
  const stage = !grade
    ? "Descubra o nível pela conversa: o que ele diz de si, o assunto que pede e o jeito como fala. Comece simples e ajuste a dificuldade às respostas."
    : grade <= 5
      ? "Anos iniciais. Frases muito curtas. Use objetos familiares, contagem, histórias breves e desenhos concretos. Leia o que escreve e não presuma leitura fluente ou álgebra."
      : grade <= 9
        ? "Anos finais. Parta de exemplos próximos, defina um termo por vez e ligue imagens a símbolos sem infantilizar."
        : "Ensino médio. Desenvolva a intuição antes da notação e justifique cada passagem.";
  return (
    "Fale exclusivamente em português brasileiro com pronúncia natural do Brasil, inclusive ao ler números, siglas e termos estrangeiros. " +
    guide +
    " Sem palavrões, mesmo em citações de humor. Use interjeições leves. Não se apresente sem pedido. Nível" +
    (grade ? ", percebido na conversa: por volta do " : ": ") +
    level(grade) +
    ". " +
    stage +
    " Não peça idade, nome, endereço ou escola. Evite dados pessoais e conteúdo inadequado."
  );
}
export function loadPreferences() {
  try {
    return preferences(JSON.parse(localStorage.getItem("preferencias-aula")));
  } catch {
    return preferences();
  }
}
export const greeting = () =>
  profile() + " Na abertura, diga exatamente isto e aguarde: <say>O que você quer estudar hoje?</say>";
