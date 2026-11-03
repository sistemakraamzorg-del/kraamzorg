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

## Auditoria 2 (Camila, 02/11): Isadora e alertas

Branch `r4-isadora-alertas`, de `revisao2-homologacao` (95b22cb). Migration `supabase/migrations/0060_isadora_alertas.sql` (escrita, **não aplicada**) e teste `supabase/tests/060_isadora_alertas.sql` (24 testes). Para a homologação: `~/Downloads/migrations-hml/0060_isadora_alertas.sql`, já com `begin; ... commit;`.

### O que foi feito

- **Item 40 / A-01 (crítico): assumiu, a Isadora não volta.** Decisão de 15/10. Assumir a transferência (gatilho novo em `handoff`) ou tocar em "Assumir conversa" (`api.assumir_conversa`, nova) põe a conversa em `humano_comercial` com `agente_encerrado_motivo = assumida_pela_equipe`: sem prazo, resolver a transferência não devolve, só "Devolver à Isadora". Cadência e retomadas de agenda da Isadora são canceladas. As conversas com transferência assumida hoje (Pimentel e Urquiza na auditoria) entram na regra pela própria 0060, menos as que alguém já devolveu à Isadora depois de assumir. `agente.registrar_handoff`: mensagem nova numa conversa assumida, sem transferência aberta, abre um `outro`, e não mais um `reuniao_realizada` (o grupo receberia "reunião realizada, agora é do Leonardo"). Tela: "Se você assumir, a Isadora sai desta conversa e só volta se alguém da equipe tocar em Devolver à Isadora"; conversa assumida mostra "Alguém da equipe assumiu esta conversa". Base: saiu "a não ser que a equipe devolva". "Pausar a Isadora" segue sendo pausa com prazo. PRD 11.3 e 11.7 atualizados (commit separado).
- **O-02: alerta acionado e sem conduta.** `privado.escalonar_pendencias` sobe também o alerta imediato com acionamento registrado e sem conduta adotada depois de `alerta_clinico_conduta_escalonar_horas` (4 h, `[confirmar: Edilaine]`, PRD K-31), para coordenação e diretoria, máxima, app, push e WhatsApp interno, uma vez por alerta, sem nome de família.
- **Item 32: botão de ligar.** Saiu "Ligar para a supervisão" da lista de alertas e da ficha de visita. Fica um botão só, "Ligar para a coordenação clínica", que liga para `coordenacao_clinica_telefone` e aparece para todo mundo que vê o alerta (enfermeira, coordenação e diretoria; antes sumia para quem tinha papel de coordenação, inclusive diretoria com os dois papéis). A ficha de visita lê o telefone da coordenação no `api.checklist_visita`. Textos do tour e da folha de sinais acompanham. As condutas clínicas das regras ("Acionar supervisão médica") não mudaram: são texto clínico da Edilaine.
- **Item 21: base da Isadora.** "Posso parcelar": 4x sem juros no cartão ou à vista no Pix, taxa de deslocamento cobrada a cada 6 dias. "Atendem a minha região?": taxa proporcional aos dias, a tabela cobre 6 dias, 12 dias conta duas vezes, valor com a equipe (C-17). "Como funciona a reserva": tirado o "até 3"; número limitado de famílias por região, sem número (C-03). Itens voltam a rascunho na 0060 (o Leonardo aprova).
- **Item 36: 34 semanas por WhatsApp interno.** O aviso "Uma família chegou às 34 semanas" sai com os canais app, push e `whatsapp_interno`, e o texto deixou de levar o nome da família ("Gestação com 34s2d. A consulta pré-natal ainda não foi feita."); o link abre a ficha.

### O que ficou de fora

- **O despacho do canal `whatsapp_interno` não existe ainda.** Os avisos internos (este, o escalonamento, o resumo das 7h15, os alertas clínicos) gravam a notificação com o canal, mas nenhum gatilho chama `/api/interno/notificar` (a rota existe e espera o telefone do grupo já resolvido). Sem isso nenhum aviso interno chega ao WhatsApp; é uma frente própria (pg_net ou job, segredo no Vault, telefone do grupo da coordenação).
- **Pix 5% fora do texto da Isadora.** O pedido era "Pix 5%", mas o PRD C-04 diz que o agente não menciona o desconto e o validador (11.11 item 5) barra percentual perto de "Pix": com o número, toda resposta sobre pagamento cairia na reescrita. Registrado como C-40 para o Leonardo.
- O resto do item 36 (urgência do pré-natal com regra errada: 28s5d urgente, 36s4d não) não era deste pedido.
- `api.supervisao_medica_telefone` e o parâmetro `supervisao_medica_telefone` ficam no banco, sem uso pelo app.
- O prompt da Isadora (`n8n/prompts/isadora-system.md`) segue com "a não ser que a equipe devolva o atendimento para você", sobre a fase do Leonardo: mudança de prompt passa pelo Leonardo, e o botão de devolver continua existindo.
- Transferências que já foram assumidas e depois resolvidas antes da 0060 (a Isadora voltou pela regra antiga) não foram reencerradas.

### Decisões

- "Assumida pela equipe" reaproveita `humano_comercial` (mesmo comportamento que a reunião realizada: nada automático, filtro de saúde com texto, só "Devolver à Isadora" desfaz), com motivo próprio para a tela e para o `registrar_handoff`.
- Resolver uma transferência sem ter assumido não tira a Isadora: só assumir conta.
- Prazo da conduta: 4 horas, padrão seguro até a Edilaine dizer outro.

### Como testar

```bash
supabase db reset && supabase test db      # inclui 060_isadora_alertas.sql e 007 com api.assumir_conversa
pnpm vitest run src/modules/agente src/modules/assistencial src/lib/dados --maxWorkers=2
pnpm typecheck && pnpm lint
```

No app: abrir uma transferência, tocar em "Assumir conversa": a conversa mostra "A Isadora saiu desta conversa. Alguém da equipe assumiu" e só "Devolver à Isadora" a traz de volta; resolver a transferência não muda nada. Na lista de alertas, enfermeira e diretoria veem "Ligar para a coordenação clínica" e nenhum botão de supervisão.
