// Coincidência de número não é acerto, e pedido com número não é erro.
import test from "node:test";
import assert from "node:assert/strict";
import { answers } from "./answers.js";
const table = (expected, rows) => {
  for (const [said, wanted, question] of rows) assert.equal(answers(said, wanted, question), expected, said + " | " + wanted);
};
test("o valor certo é certo, por extenso ou em algarismos, com a unidade dita de qualquer jeito", () =>
  table(true, [
    ["Um vírgula setenta e três s", "≈ 1,73 s"], ["cento e oitenta reais", "R$ 180,00"], ["vinte e cinco amperes", "25 A"],
    ["menos quatro", "-4"], ["1,7", "≈ 1,73 s"], ["dois mols", "2 mol"], ["trinta gramas por litro", "30 g/L"],
    ["cinco mil e quinhentos", "5.500 W"], ["dois vírgula zero dois", "2,02 s"], ["vinte e cinco por cento", "25%"],
    ["Quatro átomos de oxigênio em cada lado", "4 átomos de oxigênio", "Quantos átomos de oxigênio há em cada lado?"],
    ["x é igual a 3", "x = 3"], ["Acho que é cinquenta", "50 g/L"], ["trinta e dois centímetros cúbicos", "32 cm³"], ["Dois", "2 s"], ["vinte metros por segundo", "20 m/s"],
  ]));
test("só uma quantidade pura e diferente é erro", () =>
  table(false, [["Acho que é sete", "50 g/L"], ["três vírgula dois", "1,73 s"], ["é 12", "x = 9"], ["Nove", "3 s"], ["zero vírgula quarenta e cinco", "0,5"], ["zero vírgula dois", "0,25"], ["0,1", "0,05"]]));
test("operação, sentido, unidade, dúvida e pedido ficam para quem interpreta", () =>
  table(null, [
    ["dois e três", "x = 2 e x = 3"], ["um quarto", "1"], ["cinco e meio", "5"], ["dois mil gramas", "2 kg"], ["trinta e seis quilômetros por hora", "10 m/s"],
    ["trinta metros", "30 m/s"], ["não sei", "3"], ["cinco", "50"], ["ganha dois elétrons", "perde 2 elétrons"], ["x menor que 3", "x > 3"],
    ["dividir por 2", "multiplicar por 2"], ["aumentou 20%", "desconto de 20%"], ["2 gramas", "2 kg"], ["2 metros por segundo", "2 km/h"], ["20 metros", "20 m²"],
    ["3x", "3x²"], ["2⁴", "2⁵"], ["10^4", "10^3"], ["2h15", "2h30"], ["não é 12", "12"], ["não entendi por que deu 12", "12"], ["não sei como chegar nesse 12", "12"],
    ["quero mais 2 exemplos", "12"], ["me dá mais 5 minutos", "12"], ["espera, só 1 minuto", "12"], ["não entendi o passo 2", "12"], ["vamos para o exercício 3", "12"],
    ["raiz de 9", "3"], ["seis ao quadrado", "36"], ["120", "2 horas"], ["Quanto é 12?", "12"], ["", "12"], ["doze", ""], ["doze", undefined],
  ]));
