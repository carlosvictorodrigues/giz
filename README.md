# Giz

Professor ao vivo para o ensino fundamental e médio. O aluno fala a matéria ou a dúvida, e a explicação é falada e escrita na lousa ao mesmo tempo, com figuras, contas passo a passo e exercícios. Também é possível enviar a foto de uma questão.

O programa roda no próprio computador e usa a API da OpenAI com a chave de quem o instala. Está em teste e se destina a adultos ou a alunos acompanhados por um responsável, porque a voz e as fotos são enviadas à OpenAI e o programa não verifica a idade de quem o usa. As explicações passam por conferência antes de chegar à lousa, mas ainda podem conter erros.

## Instalação

É preciso ter o [Node.js](https://nodejs.org) 22.12 ou mais recente e uma [chave da OpenAI](https://platform.openai.com/api-keys) com saldo.

```
npm install
npm run build
npm start
```

Depois, abra http://127.0.0.1:5273/ no Chrome ou no Edge. Na primeira vez a página pede a chave, verifica se ela é aceita pela OpenAI e a salva. O botão Ligar professor inicia uma aula, que é cobrada na conta da chave até o professor ser desligado.

## Chave e modelos

A chave é salva em `.giz`, na pasta do usuário, fora do projeto. No Windows ela é protegida pela conta do usuário e o arquivo não serve em outro computador. No macOS e no Linux o arquivo fica legível apenas para o dono. A página recebe somente os quatro últimos caracteres. Quem prefere não salvar a chave pode informá-la na variável de ambiente `AULA_OPENAI_API_KEY`.

O botão de configurações mostra os modelos usados em cada tarefa e permite trocá-los. Os padrões estão em `models.js`.

| Tarefa | Modelo padrão |
| --- | --- |
| Voz | gpt-live-1.2 |
| Conteúdo da aula | gpt-6.1-terra |
| Etapas intermediárias | gpt-6-luna |
| Leitura de fotos | gpt-6-luna |
| Imagens | gpt-image-2.5-flare |
| Pesquisa na web | gpt-5.4-mini |
| Moderação | omni-moderation-latest |

As aulas foram testadas com esses modelos. Quando um modelo escolhido recusa um pedido, o padrão é usado no lugar dele. Se o modelo de conteúdo demora muito mais do que o normal, o de etapas intermediárias responde no lugar dele por alguns minutos.

## Custo

Ao lado do botão de ligar aparece o valor da aula em reais, atualizado enquanto ela acontece. Um clique mostra quanto veio da voz, dos textos e das imagens. O cálculo usa a duração da voz e a quantidade de texto informadas pela OpenAI em cada resposta, os [preços publicados por ela](https://developers.openai.com/api/docs/pricing), que estão em `prices.js` com a data da consulta, e a cotação do dólar divulgada pelo Banco Central.

O valor é uma estimativa. Ele não inclui o IOF nem a cotação própria do cartão, e a cobrança que vale é a que aparece na [página de uso da OpenAI](https://platform.openai.com/usage). Se um modelo escolhido não tem preço na tabela, a página informa que a parte dele não entrou na conta.

## Uso

O aluno pode interromper a explicação a qualquer momento. “Espere” pausa a aula e “continue” a retoma. O botão Desligar professor e a tecla Esc encerram a sessão e liberam o microfone.

O ano escolar não é pedido. O nível da explicação é ajustado pelo que o aluno diz de si, pelo assunto e pelas respostas dele, e vale para a aula em andamento.

As fotos podem ser escolhidas no computador, tiradas pela câmera, enviadas do celular, arrastadas para a página ou coladas. São aceitas até 12 por aula. Para usar o celular, ele precisa estar na mesma rede do computador e ler o código mostrado na tela. O celular envia fotos e não recebe o som da aula.

A aula também pode ser feita no celular, com o computador ligado. O botão Fazer a aula no celular, na página inicial, mostra um código que vale por 5 minutos e para um único aparelho. O celular dá a aula, mas não vê nem altera a chave e os modelos. Há dois caminhos:

- Pela rede local, sem instalar nada. O celular mostra um aviso de certificado, que é preciso autorizar, e o firewall do computador precisa permitir o Node.js na porta 5275.
- Pelo [Tailscale](https://tailscale.com), instalado nos dois aparelhos com a mesma conta e com HTTPS ativado. Rode uma vez `tailscale serve --bg 5275`. O endereço tem certificado válido e funciona também fora de casa. O programa recusa endereços abertos ao público pelo Funnel.

A lousa é salva no navegador durante a aula. As 40 mais recentes aparecem na página inicial, onde podem ser reabertas, continuadas ou apagadas. O botão PDF abre a impressão do navegador com a aula já arrumada em folha A4, e basta escolher Salvar como PDF.

A tecla P abre as fotos, C abre as configurações e T alterna o modo noturno, que também tem um botão na tela.

## Dados

O servidor atende apenas o próprio computador, em 127.0.0.1. As exceções são o envio de fotos e a aula pelo celular, que abrem outro endereço somente quando o usuário pede, com convite de uso único.

A voz, as fotos e os pedidos de imagem são enviados à OpenAI. Fotografias reais de lugares e obras são buscadas na Wikipédia e no Wikimedia Commons, com o crédito na tela, e o navegador as carrega direto de lá. As aulas salvas e as cópias das fotos ficam no navegador, e as cópias das fotos expiram em duas horas. Os registros em `logs/` guardam tempos e códigos de erro, sem o texto da conversa.

## Como funciona

A conversa usa o GPT-Live por WebRTC. Quando o aluno faz um pedido, o servidor local planeja a aula, escreve as linhas, desenha as figuras e confere fatos, contas e clareza antes de mandar cada trecho para a página. A primeira parte começa a ser dita enquanto as seguintes ainda estão sendo escritas.

| Parte | Arquivos |
| --- | --- |
| Servidor, chave e modelos | `server.js`, `api.js`, `vault.js`, `models.js` |
| Planejamento e conferência | `review.js`, `lecture.js`, `plan-check.js`, `learner.js`, `cause.js`, `evidence.js` |
| Regras de ensino | `pedagogy.js`, `teaching.js`, `progress.js`, `level.js` |
| Figuras | `storyboard.js`, `figures.js`, `pieces.js`, `Figures.jsx`, `Visual.jsx` |
| Voz e andamento da aula | `live.js`, `director.js`, `delivery.js` |
| Página | `main.jsx`, `Materials.jsx`, `Settings.jsx` |
| Celular | `phone-door.js`, `pairing.js`, `small.css` |
| Custo | `prices.js`, `exchange.js`, `meter.js` |
| Aulas salvas e PDF | `packing.js`, `shelf.js`, `print.css` |

`npm run diagnostico` resume a sessão mais recente a partir dos registros. `npm run aula` inicia o servidor em um modo que aceita código novo de ensino sem reinício, aplicado por `npm run liberar` depois que os testes passam.

## Testes

`npm test` roda os testes que não usam a rede, e `npm run check` acrescenta a compilação. Nenhum deles gera custo.

Os testes de tela simulam uma aula no navegador e bloqueiam os serviços pagos. Eles exigem o servidor ligado e Python com `pip install playwright pillow numpy opencv-python pypdf` e `python -m playwright install chromium`. São `smoke.py`, `preferences_test.py`, `materials_test.py`, `photos_test.py`, `cost_test.py`, `lessons_test.py`, `phone_test.py` e `pieces_browser.py`.

## Recursos incluídos

Os modelos 3D e os vídeos de `assets/` foram feitos para este projeto com Blender e Manim, pelos scripts `make_models.py` e `make_clips.py`. Os traçados de `assets/layouts.json` foram gerados com Penrose por `make_layouts.mjs`. Não é preciso instalar esses programas para usar o Giz.

## Licença

[MIT](LICENSE). As bibliotecas usadas mantêm as próprias licenças, e as imagens buscadas durante a aula seguem a licença indicada no crédito.
