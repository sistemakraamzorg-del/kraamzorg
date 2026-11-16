# R6c, ação 12: autor na resposta pelo aparelho (canal manual)

Branch `r6c-autor-resposta-manual`, a partir de `r6-ata-revisao2`. Uma migration escrita e **não aplicada**: `0086_resposta_manual_autor.sql`. Nada publicado, nada enviado.

PRD que manda: D-29, 6.4 ("Um número, vários atendentes"), C-44 (o nome só na tela da equipe). Este trabalho continua o de `r6-whatsapp-atendentes.md`, que deixou o nome de quem respondeu existindo só com o canal `uazapi` ou `cloud_api`.

## O problema

Com `conversa_resposta_canal = manual` (padrão da 0076) o app só monta o link e a pessoa envia pelo aparelho. A mensagem volta pelo número da Kraamzorg e entra por `agente.registrar_mensagem` sem autor, e a bolha diz "Equipe". Leonardo e Edilaine não tinham identificação própria nas respostas.

## O que foi feito

| Peça | Como ficou |
| :-- | :-- |
| Intenção de envio | Ao tocar em "Abrir no WhatsApp" com texto, o app chama `api.registrar_intencao_resposta(conversa_id, texto)`. O banco grava (conversa, pessoa, HMAC do texto, validade) em `privado.conversa_resposta_intencao`. O texto nunca é guardado; o HMAC usa a chave `auditoria_hmac` do Vault, como o log de auditoria. Tocar de novo com o mesmo texto só renova a validade. Linha vencida é apagada na próxima gravação. |
| Validade | `parametro.conversa_resposta_intencao.validade_minutos` (padrão 30). Vale qualquer inteiro maior que zero: nem a migration nem o TypeScript escrevem piso ou teto. Sem o parâmetro, ou com valor que não é inteiro positivo, a função recusa. A leitura é uma só, `privado.intencao_resposta_minutos()`. |
| Casar no webhook | `agente.registrar_mensagem` (mesma assinatura, retorno e grant; o n8n não precisa de novo build): em mensagem de saída, humana, de texto, procura intenção viva da mesma conversa com o mesmo texto. Vale para `tipo` texto ou outro (o n8n manda `outro` quando a UAZAPI traz um tipo que ele não conhece mas há texto; foto e vídeo com legenda nunca casam). Achando **uma pessoa só**, grava `mensagem.enviada_por_perfil_id` e dá a intenção por usada (uma intenção vale uma mensagem). |
| Texto comparado | O n8n corta em 20 mil caracteres e mascara CPF e cartão antes de chamar o banco (`extrair-dados.js`); por isso o HMAC é do texto cortado e mascarado, dos dois lados (a máscara é idempotente), e resposta com documento também casa. Depois, espaço e quebra de linha repetidos viram um espaço e as pontas saem, porque o WhatsApp pode mexer nisso. Acento, maiúscula e pontuação contam. A conta é a mesma no banco (`privado.texto_resposta_hmac`) e na demonstração (`normalizarTextoResposta`, sem a máscara, que só existe no banco). |
| Quando fica "Equipe" | Digitado direto no celular sem passar pelo app; texto mudado; fora da validade; outra conversa; mensagem da Isadora ou da família; duas pessoas com o mesmo texto vivo na mesma conversa (ambíguo, não chuta); a pessoa deixou de atender antes da mensagem chegar. |
| Falha não derruba o registro | A casa roda num bloco com `exception`: qualquer erro (por exemplo sem a chave do Vault) deixa a mensagem entrar sem autor. Reenvio do mesmo evento (`wa_message_id` repetido) não gasta a intenção. |
| App | `acaoRegistrarIntencaoResposta` (melhor esforço, engole erro: o link do WhatsApp abre de qualquer jeito). O compositor chama no toque do link. A ação de enviar no canal manual (link montado) também grava a intenção. |
| Demonstração | `parametros.json` ganhou `conversa_resposta_intencao`; `loja-extra` guarda as intenções; `registrarIntencaoResposta` tem as duas camadas. `receberMensagemDoAparelhoDemonstracao` faz o papel do webhook na demonstração, com a mesma regra, e só os testes a chamam (não existe webhook na demonstração, e simular na tela a chegada da mensagem diria que a família recebeu algo que não saiu). |
| Texto da tela | Antes: "Seu nome aparece só para a equipe" sem condição. Agora, visível também no celular (390 px): "Pelo botão Abrir no WhatsApp, seu nome só aparece aqui, para a equipe, se o texto enviado for igual ao da tela e sair em até N minutos. O que for escrito direto no celular aparece como Equipe." O N vem do parâmetro por `api.intencao_resposta_minutos()` (o comercial não lê `parametro`), passa por `obterConversaTela` até o compositor, com singular para 1 minuto. Sem validade configurada a tela não promete o nome: "As respostas enviadas pelo celular aparecem aqui como Equipe." O texto do tour fala em "dentro do prazo que a tela informa". A frase de quando a resposta sai pelo número da Kraamzorg continua só no computador. Tour de Conversas (`dica`) diz o mesmo. |
| A família | Nada muda no que ela recebe: nenhum nome entra no texto (C-44). |

## Migration

`supabase/migrations/0086_resposta_manual_autor.sql` (idempotente, pode ser colada no SQL Editor):

1. Parâmetro `conversa_resposta_intencao`.
2. Tabela `privado.conversa_resposta_intencao` (RLS ligada, sem política e sem grant; índice único parcial da intenção viva).
3. `privado.texto_resposta_hmac(text)` e `privado.casar_intencao_resposta(uuid, text)`, internas e sem grant.
4. `api.registrar_intencao_resposta(uuid, text)`: `privado.autorizar` (comercial, coordenação, diretoria) antes de olhar argumento; `security definer`, `search_path = ''`; `execute` só para `authenticated`.
5. `api.intencao_resposta_minutos()`: a validade para a tela; mesma autorização, `execute` só para `authenticated`. Função própria, e não uma chave nova em `api.atendimento_conversas`, para a 0086 não redefinir a leitura da 0076.
6. `comment on column public.mensagem.enviada_por_perfil_id` atualizado (agora também a resposta do aparelho casada).
7. `create or replace agente.registrar_mensagem` (cópia da 0027 com o passo 5 em 5a e 5b); `execute` continua só do `n8n_agente`. Ordem: depois da 0076 (coluna `enviada_por_perfil_id`) e da 0027.

## Decisões

- **Empate vira "Equipe".** Dois atendentes com o mesmo texto vivo na mesma conversa é raro, mas atribuir à pessoa errada seria pior do que não atribuir. Registrado no PRD como C-44b.
- **Sem texto no banco.** A intenção guarda HMAC com chave do Vault, não hash puro: o texto pode citar o que a família contou.
- **Sem gatilho de auditoria na tabela de intenções.** É dado transitório que some ao vencer. A mensagem com autor entra no log pelo gatilho de `mensagem`, com o conteúdo oculto.
- **Validade em parâmetro**, não no código; 30 minutos é o padrão conservador.
- **Resposta pelo app (canal `uazapi` ou `cloud_api`) não muda:** continua gravando o autor por `api.registrar_resposta_conversa` (0076), e o eco do envio é descartado no n8n.

## O que ficou de fora

- **Mensagem digitada direto no aparelho, sem tocar no botão, continua "Equipe".** O provedor não diz quem digitou (PRD 6.4).
- **Quem edita o texto no WhatsApp antes de enviar** fica como "Equipe". Casar texto parecido (similaridade) foi evitado: aumentaria o risco de atribuir à pessoa errada.
- **Corrida no celular:** ao tocar no link (`target="_blank"`), o navegador pode ir para segundo plano com a chamada da intenção ainda no ar. Se a chamada cair, ou o webhook chegar antes dela, a bolha fica "Equipe". Não dá para provar aqui; entra no roteiro de homologação como passo próprio.
- **Mensagens que não são texto** (áudio, imagem, documento) não casam.
- **Conferência no navegador:** não rodei `next dev` nem Playwright (limite desta etapa). O 390 px foi cuidado no código (a frase nova usa a mesma linha mini do restante e quebra), mas ninguém olhou a tela ainda. O caminho real (clique, webhook, bolha com nome) só se prova em homologação.

## Correção dos achados da revisão

- **Prazo na tela (procede):** a frase agora diz "e sair em até N minutos", com N lido do parâmetro (`api.intencao_resposta_minutos`), sem número no código. A dica do tour ganhou "dentro do prazo que a tela informa" (o tour é texto fixo, não tem como mostrar o N).
- **Faixa 1 a 1440 (procede):** tirada do SQL, do comentário do parâmetro e de `validadeIntencaoMinutos`. Vale inteiro maior que zero (zero, negativo, decimal e texto recusam). pgTAP e vitest cobrem 2880 minutos valendo.
- **Comentários do autor (procede):** PRD (esquema de `mensagem`, commit separado "R6c: PRD"), `comment on column` na 0086 e os dois comentários de `fio-mensagens.tsx`. O `comment on column` da 0076 não foi mexido (migration de outra frente); a 0086, que roda depois, o substitui.

## Pendências

- **Gabriel:** revisar e aplicar a 0086 depois da 0076 (e das outras da R6, na ordem) **antes** de publicar este código; rodar `supabase/tests/086_resposta_manual_autor.sql`.
- **Leonardo e Edilaine:** confirmar a validade de 30 minutos e a regra de empate (PRD 22.2, C-44b).
- **Gabriel:** em homologação, fazer o caminho real: tocar em Abrir no WhatsApp, enviar do aparelho sem mudar o texto, ver a bolha com o nome. Conferir que o texto que a UAZAPI entrega no webhook é o mesmo que o aparelho enviou (emoji, quebras de linha, link com pré-visualização).
- **ADR 0002:** acrescentei as linhas da tabela e da função; a contagem "cento e trinta e três funções de `api`" na seção 6 não foi mexida (outras frentes mexem na mesma linha); somar uma na junção.

## Resultado dos testes (16/11, máquina com carga alta)

- `pnpm typecheck`: saída 0. `pnpm lint`: saída 0, 0 erros e 2 avisos que já existiam (`rotina.test.ts`, `equipe/acoes.ts`).
- `pnpm vitest run --maxWorkers=2` (suíte inteira, depois da correção da revisão): 3998 testes passaram, 80 pulados, nenhum falhou.
- pgTAP, os 64 arquivos de `supabase/tests` num banco local novo (porta 54363): tudo verde, inclusive `086_resposta_manual_autor.sql` (46 asserções), 076, 003, 004, 007, 013, 014, 025, 027_p47, 028, 053, 060 e 066. Só `016_seguranca.sql` falhou na rodada inteira, nos três testes de tempo ("mascarados em menos de 2 s": 2,1 s, 2,1 s e 3,5 s com a carga da máquina em 30 a 90) e passou sozinho na rodada seguinte. Esses testes chamam `privado.mascarar_documentos`, que a 0086 não toca.

Depois da correção da revisão: typecheck e lint limpos (mesmos 2 avisos); `vitest run src/modules/agente src/modules/tour`: 17 arquivos, 219 testes; pgTAP 000, 086 (46 asserções), 076, 003, 004, 007, 013, 025, 027_p47, 053 e 066 verdes num banco novo (porta 54363); a 0086 reaplicada em cima de si mesma sem erro.

## Comandos para testar

```bash
pnpm typecheck && pnpm lint
pnpm vitest run src/modules/agente src/modules/tour
# banco local próprio (porta 54363):
export PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(whoami) PGDATA=/tmp/kz-pg-54363 PGPORT=54363 LC_ALL=C
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
P=~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0
PERL5LIB=$P/blib/lib $P/blib/script/pg_prove --host 127.0.0.1 --port 54363 --dbname kraamzorg --username postgres \
  supabase/tests/000_harness.sql supabase/tests/086_resposta_manual_autor.sql supabase/tests/076_whatsapp_atendentes.sql \
  supabase/tests/003_operacao_agente.sql supabase/tests/004_estrutura_modelo.sql supabase/tests/007_permissoes.sql \
  supabase/tests/013_agente_parte1.sql supabase/tests/016_seguranca.sql supabase/tests/025_infra.sql \
  supabase/tests/053_auditoria_criticos.sql supabase/tests/066_contadora_log_auditoria.sql
supabase/sem-docker/scripts/parar.sh
```

Roteiro manual em homologação, no celular (390 px) e no computador, com `conversa_resposta_canal` em `manual`:

1. Abra uma conversa, escreva a resposta no campo e leia a frase embaixo: ela diz quando o nome aparece.
2. Toque em "Abrir no WhatsApp", envie do aparelho sem mudar o texto. Quando a mensagem voltar, a bolha mostra o seu nome (e "Você" para quem está vendo a própria).
3. Repita mudando uma palavra no WhatsApp antes de enviar: a bolha mostra "Equipe".
4. Escreva direto no celular, sem o app: "Equipe".
5. No celular: toque em Abrir no WhatsApp e envie logo em seguida, sem demorar; confira se o nome aparece mesmo assim (a corrida acima).
6. O texto que a família recebe não tem nome nem assinatura.
