# Sessão: auditoria de 14/10, Críticos e Altos

Branch `auditoria-criticos`, a partir de `drop/redesenho-camila-v2` (2c509f9). Resultado achado por achado em `docs/aceite/auditoria-revalidada.md`.

## O que foi feito

- **Isadora (A-01, A-04)**: a pausa não vence enquanto a transferência estiver aberta ou assumida. Banco (`privado.agente_estado_conversa`, `privado.retomar_agente`) e app (`situacaoDaConversa`, filtros de `listarConversas` no Supabase e na demonstração). Saiu a faixa vermelha "a pausa venceu" (função `pausaVenceuComTransferenciaAberta` e o campo `pausaVenceu`). PRD 11.7 atualizado.
- **Isadora (A-02, A-05)**: textos de exemplo em que a IA respondia horário de visita agora encaminham à equipe; no painel, conversa de cliente diz que a Isadora só acolhe e passa para a equipe.
- **Capacidade (O-01)**: ocupação = famílias da semana ÷ limite, em `privado.capacidade_semanal`; o Radar passou a ler dela. PRD 10.2 atualizado.
- **Jobs (S-09, O-02, O-08, 34 semanas)**: `privado.escalonar_pendencias()` de hora em hora e `privado.resumo_coordenacao()` às 7h15, ambos por `pg_cron`. Parâmetro `alerta_clinico_escalonar_minutos` (30).
- **Transições (O-05, K-01)**: `privado.gerar_visitas` ativa o acompanhamento que ficou em "aguardando" com visitas já marcadas.
- **Ligar para a coordenação clínica** no alerta: parâmetro `coordenacao_clinica_telefone`, `api.coordenacao_clinica_telefone()`, `telefoneCoordenacao()` nos repositórios, botão na lista de alertas.
- **Ficha pendente (S-09, retomada de 27/10)**: a etapa `ficha_pendente` do recálculo diário deixa de ser vazia. `privado.recalculo_ficha_pendente()` (seção 6 da 0053): visita concluída sem registro há mais de `gatilho.horas` (6) avisa a profissional; mais `escalar_coordenacao_horas` (6), a coordenação. Uma vez cada por visita, sem nome de família. Os prazos vêm da automação `ficha_pendente`, que segue desligada no seed (Fase 2, PRD 10.1).
- **Matriz de permissões**: `api.coordenacao_clinica_telefone` entrou no ADR 0002 (seções 5 e 6) e na lista do `007_permissoes.sql`.
- Migration `supabase/migrations/0053_auditoria_criticos.sql` (escrita, **não aplicada**) e teste `supabase/tests/053_auditoria_criticos.sql`.

## O que ficou de fora

- **Termos de alerta (A-03, A-06)**: feito em commit separado depois do OK do Gabriel (27/10, "Pode ligar"). A mudança antiga não estava no worktree; foi refeita. Os nove sinônimos (óbito, natimorto, faleceu, não resistiu, sem batimento, desmaiou, desmaio, ficou roxo, não respira) ficam ativos no `seed.sql`; dez flexões entram inativas para a Edilaine (natimorta, nasceu morto, nasceu morta, sem batimentos, desmaiei, ficou roxa, ficou roxinho, não está respirando, parou de respirar, sangrando). Os termos só existem no seed: em homologação valem depois de recarregar o banco ou de um `update termo_alerta set ativo = true where termo in (...)` rodado pelo Gabriel.
- Conferir `pg_cron` em homologação e recarregar o seed: sem acesso ao projeto daqui; consulta no documento de aceite.
- WhatsApp interno e push do resumo e do escalonamento: nenhum gatilho chama `/api/interno/notificar` ainda.
- **K-02** (pré-natal urgente na família errada): o texto do achado não está no repositório. `privado.abrir_prenatal` grava consulta, tarefa e aviso na própria família; sem o caso da auditoria não há defeito a corrigir com segurança. Precisa do print ou da família citada.
- **O-03** (agenda vazia com famílias em execução): a causa de código era a do K-01 (corrigida). O resto é o seed parado em homologação; recarregar depende do OK do Gabriel.
- **O-04** (agenda sem sábado e domingo): frente da agenda (kz-agenda). Não mexido.
- **F-01** (custo assistencial zerado): o custo vem de `pagamento_equipe`, e o valor da hora segue em aberto (PRD 22, C-33, Leonardo e contadora). Não mexido.
- **S-06** (tela do log de auditoria): a leitura existe (`api.log_auditoria`, diretoria, AAL2, ADR 0002), mas o PRD não define a tela (quem vê, filtros, campos). Precisa de decisão antes de codar.
- Fonte única de estado entre P2, P3 e Radar (O-05).
- A etapa `ficha_pendente` roda uma vez por dia, às 7h (PRD 10.2): o aviso sai até um dia depois das 6 horas. Se precisar sair na hora, mover para `escalonar_pendencias`.

## Revisão por subagente (27/10)

Corrigido: o filtro "pausadas" do Supabase vai ao banco antes do limite de 100 (pausa presa à transferência não some da página); `privado.recalculo_ficha_pendente` chama `privado.pode_executar` antes de avisar; o resumo das 34 semanas usa `public.ig()`; comentário velho de `estadoAgentePorConversa`.

Ficou de fora, para decidir:

- `[confirmar: Edilaine]` "óbito" e "faleceu" com `bloqueio_total` pegam qualquer morte citada ("meu pai faleceu") e sobem o freio da família. O lado é o seguro (a equipe assume), mas pode travar uma conversa sem motivo. O PRD 11.11 pede a aprovação dela para os termos; o Gabriel autorizou ligar antes.
- "Devolver à Isadora" limpa a pausa e deixa a transferência aberta; o resumo diário segue contando-a como vencida. É a decisão já registrada abaixo; se o PRD 11.7 quiser que o botão também resolva a transferência, muda a função.
- O aviso de sobrecarga de visitas por dia leva o nome da família no corpo. Vem da 0021 e foi só copiado na 0053; trocar por texto sem nome quando a regra "avisos só com contagens" valer para os antigos também.
- O texto "Família cliente: a Isadora só acolhe" no painel olha só a classificação, não o modo calculado no banco.

## Decisões

- A view `ocupacao_projetada` fica como está (conta em dias) para a disponibilidade do agente e o copiloto; as três telas usam `capacidade_semanal`.
- "Devolver à Isadora" segue sendo a saída manual: limpa a pausa mesmo com a transferência aberta.
- O botão de ligar diz "coordenação clínica", não o nome da pessoa: o número vem do parâmetro.
- Os avisos novos levam só contagens, nunca nome de família, e nunca vão à família.

## Pendências novas

- `[confirmar: Edilaine]` prazo de 30 minutos do escalonamento; telefone da coordenação clínica.
- Ligar o `supabase test db` no CI (hoje é placeholder).

## Como testar

```bash
supabase db reset && supabase test db          # com Docker; inclui 053_auditoria_criticos.sql e 026_gestao.sql
pnpm vitest run src/modules/agente src/modules/assistencial/alertas
pnpm typecheck && pnpm lint
```

No app: abrir uma conversa com transferência aberta e pausa vencida: aparece como pausada, sem faixa vermelha; "Devolver à Isadora" funciona. Capacidade, Radar e Início mostram o mesmo percentual para a mesma praça e semana.

## Invariantes nesta máquina

Retomada de 27/10, no Mac sem Docker:

- pgTAP completo (invariantes 1, 2 e 3) no Postgres 17 do Homebrew com `pg_cron` e pgTAP, depois de reset: 42 arquivos, 4.837 testes, todos passam (inclui `053_auditoria_criticos.sql` com 14 testes, `011_ocupacao.sql` com a etapa `ficha_pendente` em `ok` e os termos no `008` e no `013`). Rodar duas vezes seguidas sem reset fez falhar uma vez o teste 1243 do `007_permissoes.sql` ("comercial vê só a própria tarefa", 8 em vez de 1): sinal de teste anterior que deixa tarefa gravada. Com reset passa.
- `node --test n8n/build.test.mjs`: 407 passam, 1 pulado. Vitest de Configurações: 43 de 43.
- `pnpm typecheck` limpo; `pnpm lint` sem erro (um aviso antigo em `rotina.test.ts`).
- Vitest das áreas mexidas (agente, alertas, dados, operação, gestão, Início, painel): 49 arquivos, 601 testes, todos passam.
- Não rodou: `pnpm e2e:offline` e a suíte Vitest inteira (pedido para poupar a máquina).

Como rodar o pgTAP sem Docker no Mac (o `testar.sh` espera Linux):

```bash
export LC_ALL=C PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(id -un) PGDATA=/tmp/kz-pg-audit PGPORT=54341
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
PERL5LIB=~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0/blib/lib \
  perl ~/.cpan/build/TAP-Parser-SourceHandler-pgTAP-3.37-0/blib/script/pg_prove \
  --host 127.0.0.1 --port 54341 --dbname kraamzorg --username postgres $(ls supabase/tests/*.sql | sort)
```

Sem `LC_ALL=C` o Postgres do Homebrew não sobe ("postmaster became multithreaded during startup").
