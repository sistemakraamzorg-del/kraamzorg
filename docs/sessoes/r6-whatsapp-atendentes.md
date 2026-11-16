# R6, frente F6: WhatsApp com vários atendentes (ação 12 da Revisão 2)

Branch `r6-whatsapp-atendentes`, a partir de `r6-ata-revisao2` (commit "R6: PRD v4.8"). Uma migration escrita e **não aplicada**: `0076_whatsapp_atendentes.sql`. Nada publicado, nada enviado.

**Desvio na preparação do branch.** O worktree nasceu em `d8bdaa2` (linha antiga, 5 commits que não estão em `r6-ata-revisao2`) e o `git merge refs/heads/r6-ata-revisao2` pedido deu conflito em 12 arquivos de outras frentes (PRD, barra lateral, evolução). Quatro daqueles cinco commits já estão em `r6-ata-revisao2` com outro hash (`git cherry`), e a linha antiga traz a migration `0046_rotina_evolucao.sql`, que em `r6-ata-revisao2` é a `0047`: juntar as duas deixaria a mesma migration duas vezes. Abortei o merge e pus o branch em cima de `r6-ata-revisao2` (`git reset --hard`, com o worktree limpo e o branch recém-criado). Fica de fora só o commit `6610446` ("P10: recorta de novo o símbolo da barra lateral"), que `r6-ata-revisao2` já substituiu pela logo oficial.

PRD que manda: D-29, 6.4 ("Um número, vários atendentes"), 13 (a menção não cria permissão), 6.8 (`comercial_resposta_no_app` verdadeiro) e C-44 (o nome de quem atende aparece só para a equipe).

## O que foi feito (ação 12)

| Pedido | Como ficou |
| :-- | :-- |
| Cada resposta humana identifica quem respondeu, para a equipe | A resposta enviada pelo sistema é gravada com o autor (`mensagem.enviada_por_perfil_id`) e a bolha mostra o nome no lugar de "Equipe" ("Você" para quem está vendo). Mensagem digitada no aparelho chega sem autor e continua "Equipe". O texto que a família recebe sai como foi digitado, sem assinatura. |
| Etiqueta de quem está atendendo | `conversa.atendente_perfil_id`. Aparece no cabeçalho da conversa ("Fulana atende"), numa faixa no topo ("Fulana está atendendo") e na lista ("Com Fulana", "Com você"). Preenchida ao assumir a conversa ou a transferência, e pela menção. Limpa quando a conversa volta à Isadora. Com a Isadora conduzindo, a etiqueta não aparece. |
| Transferência por menção | Botão "Marcar colega" na conversa: escolhe a pessoa (só quem tem papel que lê conversas e está ativo) e, se quiser, deixa um recado. O colega vira a etiqueta, recebe um aviso no sistema com o link da conversa e a troca entra no histórico da conversa e na linha do tempo da família. O recado é interno e vem escrito "a família não vê". Não muda quem conduz nem devolve à Isadora. |
| O marcado vê a conversa na fila dele | Filtro "Comigo" na lista de conversas, com contagem. |
| Os dois veem a mesma conversa e o histórico | Nada trava a leitura: a etiqueta diz quem atende, não quem pode ler. A faixa diz isso na tela. |
| Cabe uma terceira pessoa depois | É só mais um usuário com papel comercial, coordenação ou diretoria. Sem mudança de modelo. |
| A equipe responde pelo sistema | `comercial_resposta_no_app` passa a verdadeiro. O canal da resposta vem de `parametro.conversa_resposta_canal` (ver decisões). |

Também nesta frente:

- A ação de enviar lê o telefone e a família **no servidor**, pelo id da conversa. Antes vinham de campos escondidos do formulário; como agora a resposta pode sair pelo número da Kraamzorg, o destino não pode vir do navegador.
- O comercial e a coordenação passam a receber `comercial_resposta_no_app` por função (`api.atendimento_conversas`). Antes só a diretoria lia o parâmetro, e para os outros o campo de resposta nunca aparecia no banco real.
- Tour de Conversas atualizado (número único, filtro Comigo, Marcar colega).

## Retomada (16/11)

A frente foi pausada com tudo em commit. Na retomada conferi a migration contra o esquema (colunas de `notificacao`, `evento_familia.tipo` em texto, `wa_message_id` único, nome da entidade no log, gatilho da transferência da 0060) e fechei três pontos:

- **Envio conferido no servidor.** Com `comercial_resposta_no_app` desligado e canal `uazapi` ou `cloud_api`, a ação de enviar recusa, mesmo chamada direto. O canal `manual` continua montando só o link do aparelho. Teste novo em `atendimento.test.ts`.
- **`supabase/tests/007_permissoes.sql`:** faltava a linha de `privado.conversa_mencao` na matriz (o teste exige toda tabela do projeto na lista).
- **`supabase/tests/008_seed.sql`:** esperava `comercial_resposta_no_app` falso; o seed agora grava verdadeiro (D-29).

## Migration

`supabase/migrations/0076_whatsapp_atendentes.sql` (idempotente, pode ser colada no SQL Editor):

1. Colunas `mensagem.enviada_por_perfil_id` (com a regra "autor só em mensagem humana") e `conversa.atendente_perfil_id`, com índice.
2. Tabela `privado.conversa_mencao` (de, para, quem marcou, nota), só de inclusão por função, RLS ligada, sem grant, gatilho de auditoria; a nota entra na lista de colunas sensíveis do log.
3. Parâmetros `conversa_resposta_canal` (padrão `"manual"`) e `conversa_mencao` (tamanho da nota, textos do aviso e do evento, canais). `comercial_resposta_no_app` vai para verdadeiro se ainda estiver falso.
4. `privado.pode_atender_conversa(perfil_id)`: ativo e com papel que lê conversas.
5. `api.assumir_conversa` e o gatilho da transferência assumida passam a gravar a etiqueta.
6. Gatilho `conversa_limpar_atendente`: voltou à Isadora (saiu de `humano_comercial` ou a pausa foi tirada), a etiqueta sai. Feito por gatilho para não recopiar `privado.retomar_agente` nem `api.retomar_pausa_conversa`.
7. `api.transferir_conversa(conversa_id, para_perfil_id, nota)`: a menção.
8. `api.registrar_resposta_conversa(conversa_id, texto, wa_message_id)`: grava a resposta humana com o autor, texto mascarado, sem duplicar pelo `wa_message_id`.
9. `api.atendimento_conversas()` e `api.atendimento_conversa(conversa_id)`: o que a tela lê.
10. Grants: `authenticated` executa as quatro funções de `api`; papel e AAL são conferidos dentro (`privado.autorizar`, comercial, coordenação e diretoria, AAL pela regra do perfil).
11. Conversas já assumidas ganham a etiqueta de quem assumiu a transferência.

Teste de banco: `supabase/tests/076_whatsapp_atendentes.sql`, 40 asserções. **Escrito, não rodado** (a etapa de pgTAP roda depois). `supabase/tests/007_permissoes.sql` ganhou as quatro funções na lista exata do que `authenticated` executa.

## Decisões

- **Tabela nova em `privado`, leitura por função.** O comercial não lê o `perfil` dos colegas pela RLS (só coordenação e diretoria leem todos). Por isso nomes, etiquetas, autores e menções saem de duas funções de `api`, e o app não lê as colunas novas direto. Efeito bom: nenhuma mudança em `src/lib/db/types.ts`, nas interfaces de `src/lib/dados` nem nas duas implementações do repositório.
- **Tela não cai sem a 0076.** Se as funções ainda não existirem no banco, as leituras caem no padrão (sem etiqueta, sem menção, resposta pelo aparelho) e as ações avisam "ainda não está disponível".
- **Canal da resposta em parâmetro.** No canal `manual` o app só monta o link e a pessoa envia do aparelho: a mensagem volta pelo número da Kraamzorg sem autor. Para o nome aparecer, a resposta precisa sair por `uazapi` ou `cloud_api`. Padrão da migration: `manual` (não envia nada sozinho). O seed não muda isso: a resposta do app não tem lista de números de teste como a Isadora tem, e em homologação `uazapi` mandaria WhatsApp de verdade para os números sintéticos. Quem liga é a diretoria ou a implantação, em Configurações, sabendo para quem vai.
- **Marcar colega só com a conversa fora da mão da Isadora.** A tela não oferece o botão enquanto a Isadora conduz (primeiro alguém assume). O banco não impõe essa regra, porque o PRD não a traz; ele só garante que a menção não muda o modo.
- **Recado e aviso.** O aviso ao colega não leva o recado nem o nome da família (pode ir para o aviso do aparelho). O recado fica só no histórico da conversa, para quem já pode ler a conversa.
- **Nada de assinatura no texto da família** (C-44, padrão do PRD).
- **Etiqueta sem trava.** Qualquer pessoa com acesso pode marcar um colega, mesmo sem ser quem está na etiqueta (a diretoria redistribui, por exemplo).
- **Demonstração.** Sem provedor, o envio é simulado depois de conferir o freio, e a resposta aparece com o nome de quem escreveu. A conversa que já nasce com a equipe vem com etiqueta e autor.

## O que ficou de fora e por quê

- **Mensagem digitada no aparelho com autor.** O provedor não diz quem digitou. Continua "Equipe" (PRD 6.4).
- **Autor quando o provedor devolve a mensagem antes do registro.** `mensagem` não aceita UPDATE fora da transcrição. Se o webhook gravar a mesma mensagem antes de `api.registrar_resposta_conversa`, vale a linha que chegou primeiro e a bolha fica "Equipe". Não afrouxei a regra de só inclusão.
- **Áudios e imagens na conversa.** A visibilidade é a mesma para todos os atendentes, mas a tela continua sem abrir mídia (aviso "abra com cuidado no WhatsApp"), como antes. Não é desta ação.
- **Segundo número.** Preterido na reunião; nada foi feito.
- **Conferência no navegador.** Não rodei `next dev` nem Playwright (limite desta etapa). O 390 px e o computador foram cuidados no código (faixa que quebra linha, botões de 44 px, folha de diálogo do projeto), mas ninguém olhou a tela ainda.
- **Evento na ficha com nome próprio.** A linha do tempo da família recebe o evento `conversa_transferida` com o título do parâmetro; o módulo da ficha (de outra frente) mostra o título como está.
- **n8n.** Não foi tocado.

## Arquivos compartilhados tocados (menor mudança possível)

- `supabase/seed.sql`: só `comercial_resposta_no_app`, que passa a verdadeiro (o seed regravava falso por cima da migration).
- `src/lib/dados/demonstracao/parametros.json`: `comercial_resposta_no_app` verdadeiro, `conversa_mencao` e `conversa_resposta_canal` (`uazapi`, com envio simulado).
- `supabase/tests/007_permissoes.sql`: quatro funções novas na lista de `authenticated` e `privado.conversa_mencao` na matriz.
- `supabase/tests/008_seed.sql`: `comercial_resposta_no_app` esperado verdadeiro.
- `docs/adr/0002-permissoes.md`: linhas das funções e da tabela novas.
- `src/modules/tour/passos.ts`: texto do verbete `/conversas`.

## Pendências novas

- **Gabriel:** revisar e aplicar a 0076 (depois da 0070 e das outras da R6, na ordem) **antes** de publicar este código; rodar `supabase/tests/076_whatsapp_atendentes.sql`.
- **Gabriel e Leonardo (T-01):** valor de `conversa_resposta_canal` em homologação e em produção. Enquanto for `manual`, a resposta sai pelo aparelho e o nome de quem respondeu não aparece. O caminho com provedor de verdade (`uazapi`, `cloud_api`) não foi exercitado nesta sessão: só o canal manual e o envio simulado da demonstração.
- **Leonardo e Edilaine (regra do freio, PRD 8.2): a resposta humana sai como categoria `conteudo`.** Já era assim; com a resposta saindo pelo sistema isso passa a pesar. `privado.pode_enviar_mensagem` recusa `conteudo` quando: a família está em atenção, bloqueio total ou encerrado sensível (justo quando só o contato humano vale); fora de `agente_janela_envio` (resposta à noite não sai); no dia em que uma automação de conteúdo já foi executada para a família; e, fora da `cloud_api`, quando a conversa não foi iniciada pela família. Nesses casos a tela diz por que não saiu e a pessoa responde pelo aparelho. Não mexi na regra. Falta decidir se a resposta escrita por uma pessoa, dentro da conversa, deve ter categoria própria (mudança do PRD 8.2 e do banco, com o teste do invariante 3).
- **Gabriel:** conferir em homologação se o id que a UAZAPI devolve no envio é o mesmo `wa_message_id` que o webhook do n8n grava. Se não for, a resposta enviada pelo app aparece duas vezes (uma com autor, outra "Equipe"). Conferir também se a resposta enviada pelo app, ao voltar pelo webhook, pausa a Isadora como a digitada no aparelho (comportamento esperado numa conversa assumida).
- **Leonardo e Edilaine (C-44):** confirmar que o nome fica só na tela.
- **Leonardo:** textos do aviso e do evento em `parametro.conversa_mencao` e o limite de 500 caracteres do recado.
- **PRD:** o 6.4 não diz se a menção vale com a Isadora conduzindo. A tela pede para assumir antes. Se a regra for outra, é ajuste de tela.
- **Implantação:** treinar a coordenadora para atender pela tela (ponto de atenção da ata).

## Comandos para testar

```bash
pnpm typecheck && pnpm lint
pnpm vitest run src/modules/agente src/modules/tour/passos.test.ts
# banco (outra etapa): supabase/sem-docker/scripts/testar.sh, que inclui 076_whatsapp_atendentes.sql
```

Roteiro manual, em modo demonstração (`pnpm dev:demo`), no celular (390 px) e no computador:

1. Entre como comercial, abra Conversas e uma conversa com a Isadora. Toque em "Assumir conversa": o cabeçalho passa a dizer "Você atende" e a faixa "Você está atendendo".
2. Escreva uma resposta e envie: a bolha sai com "Você".
3. Toque em "Marcar colega", escolha a coordenação, escreva um recado e passe. O histórico mostra a passagem e o recado, com "a família não vê".
4. Entre como coordenação: o filtro "Comigo" traz a conversa, a etiqueta diz "Você está atendendo" e a resposta anterior aparece com o nome do comercial.
5. Volte como comercial: a conversa continua visível, com "Com Perfil Teste Coordenacao" na lista.
6. Toque em "Devolver à Isadora": a etiqueta some.
