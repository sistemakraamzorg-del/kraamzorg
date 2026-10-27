# Sessão ajustes-revisao1 · ajustes pequenos da reunião de 15/10

Branch `claude/local-ajustes-revisao1-0420c4`, a partir de `drop/redesenho-camila-v2` (2c509f9). Sessão encerrada a pedido do Gabriel no meio do trabalho: o que está aqui é a parte de banco dos itens 1 a 4. Nada foi aplicado, nada foi publicado.

## Pronto (banco, commit WIP)

Migration `supabase/migrations/0050_ajustes_revisao1.sql`, **escrita e testada no Postgres local, não aplicada. Precisa de revisão do Gabriel antes do `supabase db push`.**

1. Taxa de deslocamento proporcional aos dias. `parametro.taxa_deslocamento_dias_base = 6` e `privado.taxa_deslocamento(cidade_id, dias)`: taxa da cidade (ou da região quando a cidade tem zero, mesma regra da cobertura da Isadora) x dias / 6, arredondada ao centavo. 6 dias R$ 350, 12 dias R$ 700, 8 dias R$ 466,67. `api.salvar_proposta` grava o valor proporcional no contrato; `api.proposta` devolve a taxa de cada pacote (`pacotes[].taxa_centavos`) e a base (`familia.cidade.taxa_dias_base`).
2. Pacote fora do padrão: coluna `pacote.sob_medida`. Entra na proposta como qualquer pacote ativo, com taxa proporcional; fica fora de `privado.agente_planos` (a Isadora só oferece os planos da apresentação).
3. Cartão em até 4x sem juros: a migration abre uma versão nova de cada pacote vigente com `parcelas_max_sem_juros < 4` (fecha a atual ontem, abre a nova hoje, mesmo preço). Versão usada em contrato nunca é editada em preço ou parcelas. Texto `mensagem_modelo.link_pagamento` passa de 3x para 4x (só o número). Não existe opção de juros por conta do cliente.
4. Pix 5% automático: condição "Pix à vista" com `requer_aprovacao = false`. `api.salvar_proposta` agora só pede aprovação para desconto manual ou condição marcada com `requer_aprovacao` (antes, todo percentual pedia).

Seed atualizado (pacotes já com 4x, Pix sem aprovação, texto do link). Testes: novo `supabase/tests/050_ajustes_revisao1.sql` (19); `008`, `018`, `019` ajustados (o fluxo de aprovação do 018 usa agora uma condição de teste com `requer_aprovacao`). Rodados no Postgres local: 000, 008, 018, 019 e 050 verdes. A suíte inteira não rodou depois da mudança. Antes da mudança, só o `016_seguranca` falhava (tempo de máquina, não lógica).

## Falta, em ordem

1. Lado do app dos itens 1 a 4 (nada feito ainda):
   - `src/lib/dados/tipos-venda.ts` (`PacoteProposta.taxaCentavos`, `sobMedida`), `src/lib/dados/supabase/venda.ts` (mapear os campos novos), dados de demonstração (`src/lib/dados/demonstracao/venda.ts`, `venda-fixtures.ts`: taxa por pacote, Pix sem aprovação, 4x).
   - `src/modules/crm/proposta/componentes/formulario-proposta.tsx`: `taxaCentavos` vem do pacote escolhido, não da cidade; marcar pacote sob medida na lista.
   - Configurações: formulário "Novo pacote" (nome, dias, horas, preço, parcelas, sob medida). O repositório já tem `criarPacote`; falta a ação, o campo `sobMedida` e a tela. `src/lib/db/types.ts` precisa da coluna nova.
   - Testes Vitest de `calculo.test.ts`, `venda.test.ts`, demonstração.
2. PRD num commit separado: C-04 (Pix 5% automático, sem aprovação), C-05 (4x sem juros), 3.2 (4x, taxa proporcional, pacote sob medida), 6.3 (`pacote.sob_medida`), parâmetro novo no capítulo 22.
3. Item 5: etiquetas de motivo nas Famílias no lugar de "com freio" (`src/modules/crm/ficha/lista-familias.ts`), sem mexer no freio do capítulo 8.
4. Itens 6, 7 e 11: três agentes começaram em worktrees próprias e foram parados no encerramento, sem commit. O trabalho parcial ficou nas worktrees: pipeline em `.claude/worktrees/agent-a5f1693fedf3f7854` (testes do módulo verdes, faltava typecheck), tarefas em `agent-a5e1f026148ea4c42`, painel em `agent-a83458cc1aea24591`. Conferir o `git status` de cada uma antes de refazer.
5. Item 9 (vários papéis por usuário, enfermeira só vê família designada, designação por seleção): mexe em RLS de tabela assistencial; parar e pedir revisão antes.
6. Item 10 (portal da família só para a equipe).
7. Item 8 saiu desta sessão: foi para a kz-visita.

## Decisões

- "Pacote fora do padrão" virou pacote cadastrado pela diretoria com `sob_medida`, não uma duração digitada na proposta: o preço continua vindo de `pacote_versao` (nada de preço proporcional no código) e a geração de visitas já lê `pacote.dias`.
- Taxa base da cidade com zero cai para a da região, igual à cobertura da Isadora; antes a proposta só lia a cidade. No seed todas as regiões têm zero, então nada muda nos dados de teste.
- A condição "3x sem juros no cartão" ficou ativa (desligar quebraria propostas já salvas com ela); com o pacote em 4x ela não limita nada. A diretoria pode desligar pela tela.
- Texto da Isadora não mudou: por C-17 ela não diz valor de taxa (`taxa_visivel_agente` falso). Se um dia ligar, a linha "Taxa de deslocamento" de `agente.ficha_para_agente` (0028) precisa dizer que é a cada 6 dias. Não redefini essa função para não conflitar com a sessão da agenda.
- Pix 5% vale na proposta (a condição escolhida). Desconto automático na hora de pagar, se a família escolher Pix no link, não existe: a cobrança tem um valor só.

## Depende do Gabriel ou da Kraamzorg

- Revisar e aplicar a 0050 (`supabase db push`). Ela redefine `api.proposta`, `api.salvar_proposta` e `privado.agente_planos`; sessão que também mexer nelas (ficha de pedido, contratante x pagador) parte desta versão. Aviso deixado na pasta de notas compartilhada.
- Leonardo: texto do link de pagamento com 4x.

## Como retomar

```bash
cd ~/Desktop/kraamzorg/.claude/worktrees/local-ajustes-revisao1-0420c4
pnpm install --frozen-lockfile
pnpm vitest run src/modules/crm/proposta src/lib/dados --maxWorkers=2
```

Banco local sem Docker nesta máquina: pgTAP e pg_cron foram compilados para o Postgres 17 do Homebrew (o pgvector só existe para o 17). Para subir:

```bash
export PG_BIN=/opt/homebrew/opt/postgresql@17/bin PG_USER_OS=$(id -un) PGDATA=/tmp/kz-pg17-ajustes PGPORT=54351 LC_ALL=en_US.UTF-8
supabase/sem-docker/scripts/iniciar.sh && supabase/sem-docker/scripts/resetar.sh
psql -h 127.0.0.1 -p 54351 -U postgres -d kraamzorg -f supabase/tests/000_harness.sql -f supabase/tests/050_ajustes_revisao1.sql
```

(`pg_prove` não instalou; `testar.sh` espera `/usr/bin/pg_prove`. Rodar cada arquivo com `psql` e procurar `not ok`.)

Primeiro passo ao voltar: item 1 da lista "Falta" (lado do app da proposta).
