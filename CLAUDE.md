# CLAUDE.md · Kraamzorg OS

Sistema operacional da Kraamzorg Brasil: CRM comercial, operação domiciliar pós-parto, registro assistencial offline e a agente de WhatsApp Isadora. Cliente trata dado de saúde de gestantes e recém-nascidos (LGPD art. 11). Erro aqui machuca família real.

## Fontes de verdade

1. `PRD.md` manda em tudo. Capítulo 4 (decisões travadas), 5 (stack e convenções), 6 (modelo de dados), 8 (freio global), 16 (invariantes).
2. `PROMPTS.md` define a sessão da vez. Cada sessão executa um prompt (P00 a P54) e nada além dele.
3. Este arquivo resume como trabalhar. Se ele e o PRD divergirem, vale o PRD, e você avisa a divergência.

Se a conversa pedir algo que contradiz o PRD, pare e diga isso antes de codar. Mudança de regra se faz editando o PRD primeiro, num commit separado.

## Como começar cada sessão

1. Leia este arquivo, o prompt da vez em `PROMPTS.md` e os capítulos do PRD que ele lista.
2. Rode `git status` e os testes (`pnpm test`, `supabase test db`). Se algo já estiver vermelho, conte antes de começar.
3. Crie o branch `pNN-nome-curto` a partir de `hml`. O pull request volta para `hml`. A `main` é produção e só recebe promoção de `hml` depois do aceite, num passo controlado.
4. Faça um fluxo só. Sessão longa demais: commit, resumo e nova sessão.

## Como terminar cada sessão

1. Rode os quatro invariantes (capítulo 16.1): `supabase test db` (1, 2 e 3), `pnpm test` e `pnpm e2e:offline` (4), mais `node --test n8n/build.test.mjs` quando mexer no n8n. Falha bloqueia o commit.
2. Rode `pnpm lint`, `pnpm typecheck` e `gitleaks detect`.
3. Escreva `docs/sessoes/PNN.md` com: o que foi feito, o que ficou de fora, decisões tomadas, pendências novas e comandos para testar.
4. Atualize os itens `[confirmar]` do capítulo 22 do PRD que a sessão resolveu ou criou.
5. Commit em português, no imperativo, com o ID do prompt: `P07: aplica RLS da matriz de permissões`.

## Regras que não se negociam

Banco e dados
- Migration: você escreve o arquivo em `supabase/migrations/`, mostra o SQL e para. Só aplica (`supabase db push`) depois de revisão humana. Nunca edite migration já aplicada; crie outra.
- Nomes de tabela, coluna, enum e função em português snake_case, iguais ao PRD.
- Todo estado é enum. Mudança de estágio só por `privado.transicionar()`. Update direto de estágio é recusado pelo banco, de propósito.
- Dinheiro em centavos (`integer`). Datas em `date` ou `timestamptz`, fuso `America/Sao_Paulo`. Telefone em E.164.
- Idade gestacional nunca é gravada: calcule com `ig(dpp, data)`.
- As quatro datas (`dpp` estimativa; `data_nascimento`, `data_alta` e `data_inicio_efetivo` fatos) nunca se confundem. **[v4.8]** Nenhuma mensagem à família e nenhuma etapa de operação (estágio dos pipelines 2 e 3, designação, agenda, visita, início do acompanhamento, cobrança) dispara pela DPP. Aviso e tarefa internos calculados pela DPP são permitidos (alerta das 34 semanas, check-in na data da DPP): falam só com a equipe e nunca mudam esses estágios sozinhos. O planejamento comercial do pipeline 1 (régua e reentrada de nutrição pela semana gestacional) continua (PRD 6.10, item 3).
- `registro_atendimento` é append-only. Correção vira `registro_adendo`. Sem UPDATE, sem DELETE.
- RLS em toda tabela. Tabela assistencial não tem `select` direto: leitura por `assistencial.ler_*`, que grava `log_auditoria` antes de devolver.
- Função `security definer` sempre com `set search_path = ''` e nomes qualificados (`public.familia`, `extensions.unaccent`).
- O PostgREST expõe só `public` e `api`. O app chama por RPC apenas funções de `api`, que checam papel e AAL e chamam as internas de `privado` e `assistencial`. O `execute` padrão para `public` é revogado em todo schema; cada papel recebe só o que usa.
- Função que grava log (as `assistencial.ler_*`) é `volatile`. `privado.tem_papel` e `privado.familias_atribuidas` são `security definer`, senão as políticas entram em recursão.
- O gatilho de auditoria grava colunas alteradas com as pessoais e sensíveis (CPF, endereço, fichas clínicas, transcrições, conteúdo de mensagem, resumo de handoff, motivo de estado sensível, entre outras da lista do ADR 0002) trocadas por "[oculto]" e um **HMAC-SHA256 com chave no Supabase Vault** (nunca hash puro, que se reverte). O log prova a mudança sem copiar o prontuário. **[v4.2]**
- Nenhum preço, prazo, texto, limite ou lista de termos no código. Vai para `parametro`, `pacote_versao`, `mensagem_modelo`, `termo_alerta`, `regua_faixa`, `regra_alerta` ou `condicao_comercial`.

Mensagens e automações
- Toda mensagem do app para família sai pelo adaptador de mensageria (`src/lib/messaging`) e passa por `privado.pode_enviar_mensagem()`. Nenhum módulo do app chama WhatsApp, UAZAPI ou e-mail direto. A única exceção é o n8n, que envia pela UAZAPI e chama `agente.pode_enviar()` imediatamente antes de cada resposta ou follow-up à família. **[v4.2]** Essa checagem nunca entra no texto de alerta de saúde ou perda (`agente.mensagem_alerta`, que sai pelo sistema, não pelo modelo) nem nos avisos internos ao grupo ou ao plantão: são caminhos à parte, sem pausa nem janela de horário.
- Toda automação passa por `privado.pode_executar()` e reconsulta o freio no instante do envio.
- O agente só sobe o freio. Nunca baixa.

Segurança e LGPD
- Dado real nunca sai de produção. Desenvolvimento e homologação usam só o seed sintético. Nenhum arquivo do Drive do cliente entra no repositório.
- **[v4.2]** As vinte conversas reais de WhatsApp do treinamento do agente (onboarding, capítulo 10.1) nunca entram no repositório, nem como arquivo nem como trecho colado em documento, prompt ou seed: ficam só no Drive ou no cofre da Kraamzorg, para leitura humana. Só os exemplos fictícios do treinamento de 24/09 (nomes trocados) entram no repositório, na base de conhecimento do agente (P26). **[v4.3]** O mesmo vale para o treinamento v3 (29/09): ele cita primeiros nomes de clientes reais nas linhas "Inspirada em", na coluna "Hoje (texto real)" e em "casos ...". Nenhum nome real, nenhuma frase marcada como texto real e nenhum trecho de conversa real entra no repositório, nem em prompt, seed, teste, documento ou mensagem de commit; entram só simulações com nomes fictícios, sem as linhas "Inspirada em", e os números da auditoria como números.
- Nome de paciente nunca em nome de arquivo, caminho de storage, URL, query string, assunto de e-mail, metadado de PDF ou log.
- `service_role` só no servidor (rotas de API e jobs), nunca no navegador e nunca no n8n.
- Segredos só em variáveis de ambiente e no cofre da Kraamzorg. Nada de segredo em código, teste, fixture ou migration. `n8n/config.*.json` (menos o example) e `n8n/dist/` ficam fora do git. Papel de banco é criado sem senha; a senha é definida à mão a partir do cofre.
- Storage privado com URL assinada curta. A única exceção é o PDF comercial da apresentação.
- Perfis com acesso assistencial ou financeiro exigem MFA (AAL2) nas políticas.

Clínico
- Você não cria, remove nem renomeia campo clínico. Campo clínico vem de `instrumento` (definição JSON aprovada pela Edilaine). Item com `[clínico]` no PRD entra parametrizado e desligado até aprovação.

Agente e n8n
- **[v4.9]** Motor nativo (PRD D-31 a D-34 e 11.15): com `parametro.agente_motor = 'nativo'` a Isadora roda no servidor do app (webhook da UAZAPI em `/api/webhooks/uazapi`, Claude pela API oficial da Anthropic, envio pela UAZAPI do servidor) e as regras abaixo que falam do n8n valem para esse motor nas mesmas condições: banco só pelas funções do schema `agente` com o papel `n8n_agente` (conexão `AGENTE_DATABASE_URL`, só no servidor, nunca `service_role`); filtro de saúde antes de tudo; `conversa_id` vindo de `registrar_mensagem`, nunca do modelo; textos da Isadora em `n8n/prompts/` com aprovação do Leonardo. A credencial do Google passa a morar no servidor do app (`GOOGLE_*`), só no módulo de agenda do agente, nunca no navegador ou no repositório; os limites de agenda abaixo continuam. Com `'n8n'`, tudo segue como está escrito abaixo.
- O n8n acessa o banco só pelo papel `n8n_agente`: funções do schema `agente` e as duas tabelas de `agente_n8n` que os nós LangChain usam (D-14). Nunca lê dado assistencial.
- O filtro de saúde roda antes de qualquer decisão de modo, em todos os modos menos `desligado`. Nenhuma mudança no fluxo 3 pode colocar a checagem de pausa ou de mídia antes dele. **[v4.2]** Isso vale também no modo `humano_comercial`: o filtro de saúde continua rodando ali, com `enviar_texto` verdadeiro.
- **[v4.2]** A chave de toda chamada ao banco é o `conversa_id`, lido do nó "Registrar Msg Família" (ou "Registrar Msg Humana"), nunca de um parâmetro que o modelo preenche. O `jid` vem do webhook e só serve para enviar.
- Os JSON dos fluxos são gerados por `n8n/build.mjs`. Nunca edite JSON à mão nem monte fluxo pela interface.
- Textos da Isadora e dos classificadores moram em `n8n/prompts/`. Mudança de texto passa por aprovação do Leonardo (e da Edilaine no que for clínico).
- **[v4.3]** `humano_comercial`: modo do agente para a conversa cuja reunião online inicial com a Edilaine foi registrada como realizada no CRM (`api.registrar_desfecho_sessao_venda`, D-20; PRD 11.4 e 11.7). A Isadora qualifica até o agendamento e cuida da agenda (consulta o Google Calendar da Edilaine na hora, sugere 2 opções, agenda, lembra na véspera, remarca; PRD 11.14, D-19) e o Leonardo entra somente depois da reunião realizada. Nesse modo a Isadora não volta a responder: nem pela pausa vencer, nem pelo botão "resolver" da fila de transferências. Só o botão específico "Devolver à Isadora" (via `privado.retomar_agente`) reabre a conversa. Antes da reunião ela não transfere desconto, parcelamento, condição especial nem dúvida de contrato: diz que o Leonardo trata depois e anota no resumo. Vão à equipe antes da reunião só as exceções (saúde, cliente que já contratou, bebê já nascido, pedido de falar com a equipe, insatisfação, médico ou parceiro profissional); área não confirmada e dúvida sem resposta viram consulta à equipe sem transferir. Isso substitui a decisão de 24/09 (agendamento só por humano, D-15) e a regra da v4.2 que levava qualquer transferência comercial de lead qualificado para esse modo.
- **[v4.3]** Agenda: a credencial do Google Calendar mora só no n8n, no fluxo 4 (Agenda da Isadora), nunca no app, no navegador ou no repositório. A Isadora só lê ocupado e livre da agenda da Edilaine, só confirma reunião depois de o evento existir, só oferece horário que acabou de consultar (as opções valem só no dia em que foram sugeridas), só move ou apaga o evento da própria conversa (o id vem do banco, nunca do modelo) e só pede o e-mail, no passo do convite. O título do evento não leva o nome da família (assunto de e-mail).

## Texto de interface

- Tom calmo, claro, seguro e acolhedor (PRD 20.3). Frases completas, sem jargão técnico para a família.
- Sem travessão e sem meia-risca em nenhum texto de interface, e-mail ou PDF.
- Nunca "mãezinha", "mamãe", "papai".
- Erro diz o que aconteceu e o que fazer: "Sem sinal agora. O registro está salvo no aparelho e sobe sozinho quando a conexão voltar."
- Formatação brasileira: R$ 4.200, 24/09/2026, 38s2d.

## Design

**[v4.2]** Direção visual e de experiência em `docs/design/DESIGN.md` (tokens, iconografia, componentes, microcopy) e `docs/design/fluxos.md` (fluxos A a E, tela a tela). Protótipo de referência em `docs/prototipo/`. O PRD trava paleta, fontes e regras de acessibilidade; o DESIGN.md e o fluxos.md dizem a direção, a hierarquia e o padrão de componente. Sessão de tela que tenha um grupo correspondente no protótipo lê os dois antes de codar (PROMPTS.md lista qual grupo em cada sessão).

Tokens só em `src/app/globals.css` (`@theme` do Tailwind v4). Nenhuma tela inventa cor, fonte, raio ou sombra. **[v4.7]** O visual segue o HTML de referência da cliente (`Mockup Inicial HTML`), com a paleta da marca misturada a ele (70% guia, 30% HTML); as primitivas do HTML estão em `src/components/mockup/index.tsx`. Detalhes no PRD 20.2.

| Token | Valor | Uso |
| :-- | :-- | :-- |
| `marinho` | #0F1F34 | Texto principal, ação primária, barra lateral **[v4.7]** |
| `dourado` | #B89757 | Destaque, ícones, bordas ativas. Texto sobre dourado sempre marinho **[v4.7]** |
| `areia` | #E7DAC4 | Superfícies secundárias **[v4.7]** |
| `creme` | #FCF8ED | Fundo das telas |
| `branco` | #FFFFFF | Cartões |
| `sucesso` | #4B7358 | Concluído, sincronizado |
| `aviso` | #B5822A | Pendente, prazo perto |
| `alerta` | #9E4438 | Urgente, erro, alerta clínico imediato |
| `sensivel` | #63557A | Estado sensível (perda, intercorrência). Nunca use vermelho para luto |

**[v4.4]** Tons de apoio (PRD 20.2), misturados das cores acima, sem matiz novo. A paleta base não muda. Tom de apoio é superfície (bloco, tile, trilha), nunca estado, e nunca aparece em momento sensível (freio, perda, intercorrência, alerta clínico).

| Token | Valor | Uso |
| :-- | :-- | :-- |
| `dourado-claro` / `dourado-medio` | #E9DCC2 / #D9C59E | Bloco e tile do "agora" (cumprimento, visita em curso, etapa atual) |
| `areia-clara` | #F1E8D7 | Bloco da família, pergunta respondida, coluna do pipeline, lista em blocos |
| `salvia-clara` / `salvia-media` | #DCE0D2 / #B5C3B1 | Bloco e tile de "feito" (checklist completo, tarefa concluída) |
| `lavanda-clara` / `lavanda-media` | #E3E0E7 / #C7C2CF | Bloco e tile de tempo e agenda |
| `argila-clara` / `argila-media` | #EFDFD4 / #E0C2B7 | Bloco e tile de pessoas e conversa |

Sobre tom claro, texto marinho ou `marinho-72`; sobre tom médio, só marinho. Ilustração só as de `src/components/ilustracoes`, só em estado vazio e na comemoração do checklist completo.

Fontes: títulos em Jost (Codec Pro quando a licença web for confirmada), interface em Inter, dados em IBM Plex Mono. Logo só como arquivo de `/public/brand`. Mobile primeiro (D-02): área de toque de 44 px, contraste AA, formulário longo em etapas com salvamento por campo, botão de freio em um toque no cabeçalho da família.

## Comandos

```bash
pnpm dev                          # app local
supabase start                    # banco local (Docker)
supabase db reset                 # recria o banco local com migrations e seed.sql
supabase test db                  # pgTAP: invariantes 1, 2 e 3
supabase gen types typescript --local > src/lib/db/types.ts
pnpm test                         # Vitest (unitários e invariante 4)
pnpm e2e                          # Playwright
pnpm e2e:offline                  # Playwright com a rede desligada (invariante 4)
pnpm lint && pnpm typecheck
node n8n/build.mjs --env hml      # gera n8n/dist/*.json para homologação
node --test n8n/build.test.mjs    # testes estruturais e das funções dos nós
gitleaks detect --no-banner

# [v4.2] sem Docker nesta máquina, alternativa a supabase start/db reset/test db
# (a prova final continua sendo as três linhas acima, com Docker de verdade)
supabase/sem-docker/scripts/iniciar.sh   # sobe o Postgres local
supabase/sem-docker/scripts/resetar.sh   # recria o banco: camada + migrations + seed
supabase/sem-docker/scripts/testar.sh    # reseta e roda pg_prove em supabase/tests
```

## Estrutura

```
supabase/migrations  supabase/seed.sql  supabase/tests
src/app/(auth) (app) (enfermeira) (familia) (publico) api/
src/modules/crm operacao assistencial financeiro agente automacoes mensageria
src/lib/auth db sync messaging pdf regras-alerta auditoria formatacao
src/components/ui shell
n8n/build.mjs  n8n/build.test.mjs  n8n/src  n8n/prompts  n8n/referencia  n8n/dist
tests/  docs/  public/brand/
```

## Pronto quer dizer

- O aceite do prompt foi cumprido e demonstrado (teste automatizado ou roteiro manual escrito em `docs/sessoes/PNN.md`).
- Os quatro invariantes passam.
- Funciona no celular (viewport 390 px) e no computador.
- Nenhum texto, valor ou limite novo ficou no código.
- Nenhum dado real, segredo ou nome de paciente foi parar no repositório.

## Quando parar e perguntar

- A tarefa pede um campo clínico que não está no instrumento aprovado.
- A tarefa contradiz uma decisão do capítulo 4.
- Falta credencial ou conta que só a Kraamzorg pode criar.
- Um teste de invariante falha e a correção exigiria afrouxar a regra.
- Você está prestes a aplicar migration, apagar dado, mexer em RLS de tabela assistencial ou publicar algo em produção.

<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
