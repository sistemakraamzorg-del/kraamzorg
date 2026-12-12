# Teste da Isadora pelo WhatsApp (12/12/2026)

Teste de ponta a ponta da Isadora (motor nativo) em homologação. Uma instância UAZAPI de teste do Gabriel fez o papel da família, mandando uma mensagem por vez, no ritmo de uma pessoa. A família da rodada 2 é fictícia: Marcos, marido da Patrícia, 24 semanas, segundo filho, Curitiba. As transcrições, os scripts de envio e de escuta e as medidas ficaram fora do repositório.

## O que foi feito

Commits em `r9-webhook-site`, nenhum enviado ao remoto:

- 5403a89: a resposta para quando a família escreve durante o envio.
- b83ae2a: PRD com até seis mensagens curtas, lista dividida e PDF uma vez por dia (D-33, C-18, C-54).
- 4a03b23: lista longa dividida entre tópicos, bolhas equilibradas e apresentação antes da frase que apresenta os valores.
- b2ac3c4: migration 0112 (seis mensagens de cerca de 160 letras, PDF uma vez a cada 24 horas, reset de teste que solta o contato). Aplicada pelo Gabriel no editor SQL de homologação, depois de ver o SQL, e conferida em seguida.
- d91f008 e 4b29d24: prompt 5.1 (convite uma vez, nenhuma frase repetida, mensagens curtas) e a lista de aprovação do Leonardo.
- 578119c: a frase que termina em dois-pontos não sai sozinha quando a família escreve no meio do envio, e segunda tentativa de conserto do "digitando", depois do 997b4e7 das 12:13 (instância online antes de cada bolha, offline no fim de toda resposta).

O 578119c está publicado em homologação. Deploy anterior, para voltar: `kraamzorg-p3b8w41pf`.

## Rodada 2, depois do 578119c

| Turno | Família | O que a Isadora fez |
| :-- | :-- | :-- |
| 1 | Pede informações para a esposa grávida | 2 mensagens. Abriu com "parabéns pela chegada do bebê" (achado 2). |
| 2 | Nome, 24 semanas, segundo filho | 3 mensagens curtas e uma pergunta. Parabenizou de novo. |
| 3 | Curitiba, bairro Batel | Área confirmada, sem taxa (prompt, linha 66). 2 mensagens. |
| 4 | O que a enfermeira faz? | 6 mensagens, o limite: as quatro frentes em tópicos, laserterapia "quando indicada", mesma enfermeira no mesmo período. A primeira e a última juntaram dois parágrafos (achado 6). |
| 5 | "E quanto custa?" e, 37 s depois, "tem desconto à vista?" | Primeira execução: PDF, frase com dois-pontos e os três planos inteiros; o envio parou ali (`resposta_enviada` com 2 mensagens e `mensagem_nova`). Segunda: desconto sem Pix nem percentual, anotado para o Leonardo, 3 mensagens. Nenhum comentário sobre a mensagem anterior. |
| 6 | Ficou claro, vai ver com a esposa | Convite para a reunião com a Edilaine, 4 mensagens. |
| 7 | "Antes disso", quanto fica o Continuado? | Valor certo, sem reenviar o PDF (janela de 24 horas). Repetiu "Quer que eu veja os horários" (achado 7). |
| 8 | "Pode ser daqui a pouco." Atendem à noite? | Texto do prompt para noturno (linha 358) e consulta de mesmo dia à equipe (achado 4). |

Medidas: no máximo 6 mensagens por resposta, maior bolha com 204 letras, uma pergunta por resposta, PDF enviado uma vez, convite nas respostas 6, 7 e 8, nome da pessoa em 6 das 8 respostas. A medida junta as duas execuções do turno 5 numa resposta só, e as frases de preço repetidas nos turnos 5 e 7 são a família perguntando de novo.

Fontes conferidas: preços, parcelas e horas batem com o seed (essencial 420000 com 3 h, imersão 780000 com 6 h, continuado 810000 com 3 h, em 4 parcelas). Área, laserterapia, mesma enfermeira, noturno e "em torno de 20 minutos" têm fonte no prompt. O seed de homologação não foi lido no banco.

## Achados

1. **Lista cortada no meio do envio: corrigido e conferido em homologação.** No turno 5 a família escreveu durante a resposta: a frase com dois-pontos saiu com a lista inteira, o envio parou antes do resto e a resposta seguinte não comentou a mensagem anterior.

2. **"Parabéns pela chegada do bebê" para quem está grávida.** A frase está no próprio prompt, linha 254 ("Que alegria, parabéns pela chegada do bebê!"), na regra de quando quem escreve não é a gestante. A mensagem de nascimento que espera aprovação usa a mesma expressão ("parabéns pela chegada de {bebe}"), então a família lê como bebê já nascido. Saiu igual nas duas rodadas. É texto aprovado: a troca do exemplo, por um que fale do bebê a caminho, é decisão do Leonardo.

3. **"Digitando" continua sem aparecer. Não resolvido.**
   - O envio original e as duas tentativas de conserto não mostraram os pontinhos: o `delay` do `/send/text` sozinho, no teste anterior ao 997b4e7; o `/message/presence` antes de cada bolha (997b4e7), na rodada 2, quando o Gabriel avisou que os pontinhos não apareciam; e a instância online antes de digitar (578119c). Com o 578119c, o Gabriel olhou a resposta do turno 2 com a conversa aberta no celular e não viu os pontinhos. O turno 1 não foi confirmado.
   - Nenhuma falha de presença registrada (`presenca_falhou` zero). Também não há registro de sucesso, então não está provado que as chamadas saíram do servidor.
   - As chamadas de presença e o `delay` dependem de duas condições, e pelo código e pelas migrations as duas valem em homologação: o tempo de digitação vem da 0092 (1,5 a 4,5 s, porque a 0111 não está aplicada) e o envio é real, não simulado. Os intervalos de cerca de 5 a 8 s entre as bolhas batem com esse tempo mais a pausa. O valor do parâmetro em homologação não foi lido no banco.
   - A escuta SSE da instância de teste não registrou evento de presença de ninguém na sessão inteira (contagem da própria escuta, fora do repositório), então ela não mede o "digitando".
   - A frase da documentação da UAZAPI que embasou o 578119c fala da conta que recebe o "digitando", não da que envia. A hipótese veio de uma leitura errada, e o comentário em `src/modules/isadora/uazapi.ts` repete essa leitura.
   - A presença online segue publicada, sem efeito visível e com o efeito colateral documentado: enquanto a instância está online, o celular da Kraamzorg pode não tocar notificações. No código isso dura só o tempo de uma resposta.
   - Pela regra de depuração, sem outro conserto antes de isolar a causa. Próximo passo: uma linha de registro de sucesso por chamada de presença (status HTTP, sem número nem texto); a instância de teste manda "digitando" para outro número do Gabriel; e conferir se a conversa de teste usa o jid do telefone ou o lid. Pendência T-22 no PRD.

4. **Consulta de mesmo dia aberta pelo teste (turno 8).** A frase do roteiro "Pode ser daqui a pouco", escrita por quem testava, levou a Isadora a entender "conversar hoje" e chamar `consultar_equipe` do tipo `mesmo_dia`. Pelo código, isso abre uma tarefa de prioridade alta e, se homologação tiver o telefone da coordenação e o texto `coordenacao_mesmo_dia`, manda WhatsApp para a coordenadora na hora. Não foi confirmado se o aviso saiu. A frase saiu do roteiro de teste, mas uma família de verdade pode dizer "daqui a pouco" do mesmo jeito. Se a Isadora deve confirmar "hoje?" antes de chamar a equipe é pergunta para o Leonardo. A Isadora também disse à família que retornaria por ali.

5. **Duas pausas por "equipe digitou" em outras conversas.** Entre 17:57:15 e 17:57:35 (horário de Brasília), enquanto saía a primeira resposta depois da publicação, duas outras conversas de homologação tiveram dois registros `parada` por `humano_digitou` cada, quatro no total; o primeiro de cada conversa com aviso ao grupo. Não apareceu nas janelas de log conferidas depois (turnos 2 e 8); os outros turnos não foram conferidos. Os quatro registros vieram de chamadas do webhook da UAZAPI (logs guardados fora do repositório). No número de teste, as duas bolhas daquela resposta chegaram às 17:57:23 e às 17:57:29. Nada prova relação com a publicação. Se ninguém digitou pelo celular da Isadora nesse horário, é candidato a bug: mensagem `fromMe` que não foi reconhecida como eco.

6. **Mensagens juntas no limite de seis (turno 4).** Quando o modelo escreve mais ideias do que cabem em seis bolhas, o envio junta parágrafos vizinhos: a primeira bolha ficou com 204 letras e dois parágrafos. A queixa de "blocos de texto juntos" foi resolvida só em parte. Na mesma bolha, "cobre justamente os dias úteis" e "vai todos os dias, inclusive sábado, domingo e feriado" soam contraditórios.

7. **Convite repetido (turnos 6 e 7).** "Quer que eu veja os horários" apareceu em duas respostas seguidas. O prompt 5.1 (linha 80) só deixa o convite voltar com um motivo novo trazido pela família, e no turno 7 a família disse "antes disso", o que pode contar como ela trazendo a reunião de volta. Caso de fronteira: medir de novo na próxima rodada.

8. **Nome da pessoa em quase toda resposta.** "Marcos" apareceu em 6 das 8 respostas. O prompt não tem regra de frequência. Nome em toda mensagem é uma das marcas de atendimento automático: decisão do Leonardo.

## O que ficou de fora

- Turnos do roteiro que não rodaram: bebê antes da DPP, agenda até as duas opções e diferença entre Essencial e Imersão. O teste parou depois do achado 4.
- Experimento do "digitando" com outro número.
- `pnpm e2e:offline`: o navegador do Playwright não está instalado, e instalar pede autorização.

## Decisões tomadas

- Qualquer bloco depois de uma frase que termina em dois-pontos sai junto com ela, mesmo texto corrido. Um teste fixa o caso: a regra mais estreita, só para lista, deixava resposta cortada terminando em dois-pontos.
- A instância volta a offline no fim de toda resposta, mesmo com erro no meio do envio, por causa das notificações do celular.
- Seis mensagens de cerca de 160 letras e PDF uma vez por dia (C-54, C-18), por decisão do Gabriel em nome da Kraamzorg, a confirmar com o Leonardo.

## Pendências novas

1. Gabriel: manter ou tirar a presença online do 578119c (T-22). Se ficar, corrigir o comentário de `uazapi.ts`.
2. Gabriel: alguém digitou pelo celular da Isadora às 17:57 (horário de Brasília) de 12/12? Se não, investigar o eco (achado 5).
3. Leonardo: C-55 a C-57 no capítulo 22 do PRD, com o exemplo da linha 254 do prompt (achado 2), a confirmação de "hoje?" antes da consulta de mesmo dia (achado 4) e o nome em quase toda resposta (achado 8).
4. Gabriel: conferir em homologação o que o teste deixou, sem confirmação até agora: se a coordenadora recebeu o WhatsApp de mesmo dia, se a consulta e a tarefa da família fictícia existem e a nota para o Leonardo sobre desconto (ferramenta chamada no turno 5). Do achado 5 ficaram duas conversas pausadas por `humano_digitou` (a pausa vence sozinha) e dois avisos ao grupo. O número de teste segue ligado à conversa até o próximo reset, então pode receber retomadas.
5. Antes de qualquer push: tirar o número real da Edilaine dos commits locais 3912675 e 997b4e7. Eles estão em três branches locais (`r9-webhook-site`, `r10-d39-contexto-alertas` e `worktree-agent-a2b3e061f1d72fd4b`), e o push de qualquer uma delas vaza o número. O b94296e tira o número do código atual, mas não do histórico.
6. Migration 0111 (tempo do "digitando" e pausa entre mensagens) segue sem aplicar, esperando o Leonardo. Ela só acrescenta as chaves de ritmo ao `agente_envio` (com `||`), então entrar depois da 0112 não desfaz os valores da 0112. Como a 0112 entrou pelo editor SQL, conferir o histórico de migrations antes de um `supabase db push`.

## Comandos para testar

```bash
pnpm vitest run src/modules/isadora
node --test n8n/build.test.mjs
node --test n8n/fluxo-3.test.mjs
```

Reset da conversa de teste, no editor SQL de homologação. Só funciona com `agente_modo` em teste e para número da `agente_whitelist`:

```sql
select privado.resetar_conversa_teste('<número de teste em E.164>');
```
