# Auditoria de 14/10 revalidada

A auditoria da Drop Agency (Camila, 14/10/2026, 56 achados) foi feita de fora: sem código, sem banco e antes do deploy de 15/10. Este documento confere cada achado **Crítico** e **Alto** contra o código do branch `auditoria-criticos` (base `drop/redesenho-camila-v2`, 2c509f9) em 27/10/2026 e diz o que foi feito.

Legenda:

- **Corrigido agora**: mudou neste branch (migration `0053_auditoria_criticos.sql`, ainda não aplicada, e código do app).
- **Já resolvido**: o código já atende; o que a auditoria viu era ambiente ou dado de exemplo.
- **Ainda vale**: continua aberto; diz de quem depende.
- **Pronto, aguardando OK**: mudança escrita e não commitada, por mexer em regra clínica.

## Causa comum: o banco de homologação parou em ~02/10

O seed de demonstração (`supabase/dados/demo_telas_seed.sql`) já é relativo à data (`now()` e `current_date` com intervalos), mas foi carregado **uma vez**, por volta de 02/10. A partir daí o relógio andou e os dados ficaram parados: alertas "abertos há 12 dias", alta prevista "há 11 dias", 34 famílias em "Atendimento liberado". O seed insere estágios direto (oportunidade, contrato, cobrança, pós-venda), sem passar pelas transições, então nenhuma automação foi disparada por ele.

Os jobs do banco existem e estão agendados por `pg_cron` nas migrations (PRD 10.2; nenhum cron da Vercel, de propósito): `recalculo_diario` (7h), `processar_automacoes` e `processar_designacoes` (a cada 5 min), `ocorrencia_sla` (de hora em hora), `retencao_diaria`, `conferir_agente_n8n` e, novos na 0053, `escalonar_pendencias` e `resumo_coordenacao`. **Não deu para conferir se estão rodando no Supabase de homologação** (a CLI desta máquina não está logada na organização da Kraamzorg). Consulta só de leitura para o Gabriel rodar no SQL Editor de homologação:

```sql
select jobname, schedule, active from cron.job order by jobname;
select j.jobname, d.status, d.start_time, left(d.return_message, 120) as msg
from cron.job_run_details d join cron.job j using (jobid)
where d.start_time > now() - interval '3 days'
order by d.start_time desc limit 40;
select e.iniciado_em, s.etapa, s.status, left(s.erro, 120) as erro
from privado.recalculo_execucao e join privado.recalculo_etapa s on s.execucao_id = e.id
order by e.iniciado_em desc, s.ordem limit 30;
```

Sem linhas em `cron.job`, as migrations foram aplicadas sem o `pg_cron` habilitado no projeto (Database > Extensions). Com jobs falhando, a terceira consulta diz qual etapa.

Para a demonstração voltar a fazer sentido: recarregar o banco de homologação do zero (migrations + `seed.sql` + `supabase/dados/*.sql`) no dia da revisão. Isso apaga o que foi digitado em homologação; precisa do OK do Gabriel e não foi feito.

## Críticos (9)

| ID | Achado | Situação | Evidência |
| :-- | :-- | :-- | :-- |
| A-01 | Isadora segue ativa depois de relato clínico assumido | **Corrigido agora** | A transferência já pausava a Isadora (`agente.registrar_handoff`), mas a pausa vencia em 48 h e ela voltava a responder com a transferência ainda aberta (PRD 11.7 dizia isso). Agora `privado.agente_estado_conversa` mantém a pausa enquanto houver transferência aberta ou assumida; só sai quando a equipe resolve (com o prazo já vencido) ou pelo "Devolver à Isadora", que passou a aceitar esse caso (`privado.retomar_agente`). O app segue a mesma regra (`situacaoDaConversa`, filtros de `listarConversas`) e a faixa vermelha "a pausa venceu" saiu. PRD 11.7 atualizado. Teste: `supabase/tests/053_auditoria_criticos.sql`, `src/modules/agente/formatacao.test.ts` |
| A-02 | Isadora responde dúvida de visita ("eu aviso por aqui") | **Corrigido agora** (dado) / **já resolvido** (regra) | O texto visto era do seed de demonstração, não do modelo. O prompt já manda, no modo `cliente`, acolher em uma frase e transferir com `pos_venda_operacao` (`n8n/prompts/isadora-system.md`, "Modo cliente"); a Isadora ainda não está conectada. Os três textos de exemplo (`seed.sql`, `demo_telas_seed.sql`, `fixtures.ts`) passaram a encaminhar à equipe. O painel da conversa diz "Família cliente: a Isadora só acolhe e passa para a equipe" em vez de "conduzindo" |
| A-03 | 9 termos de alerta desligados | **Corrigido agora** (OK do Gabriel em 27/10) | Os nove sinônimos passam a `ativo = true` em `supabase/seed.sql`; dez flexões entram desligadas para a Edilaine validar (A-06; o filtro compara por palavra inteira). Em homologação valem depois de recarregar o seed ou de um `update` manual. Testes `008_seed.sql` e `013_agente_parte1.sql` |
| O-01 | Capacidade com três números para a mesma semana | **Corrigido agora** | Radar lia a view `ocupacao_projetada` (dias ÷ limite × 7); Início e Capacidade liam `privado.capacidade_semanal` (dias ÷ limite × 7, com outro modelo de início). Agora a ocupação é famílias da semana ÷ limite de famílias, numa fonte só (`privado.capacidade_semanal`), e o Radar (`api.radar_nascimentos`) passou a ler dela. A chance de sobrevenda segue separada (`prob_excesso_pct`, coluna "Chance de passar o limite"). O 0,2% visto vinha também do dado parado: famílias com início em ~02/10 e 6 dias não ocupam a semana de 12/10. Testes de `026_gestao.sql` atualizados (4 famílias num limite de 3 = 133,3%) |
| O-02 | Alerta clínico imediato sem escalonamento | **Corrigido agora** | Não existia escalonamento: o alerta avisava a coordenação uma vez, na criação. Novo `privado.escalonar_pendencias()` (pg_cron de hora em hora): alerta imediato aberto sem acionamento depois de `alerta_clinico_escalonar_minutos` (30, [confirmar: Edilaine]) vira aviso de prioridade máxima à coordenação e à diretoria, uma vez por alerta, sem nome de família |
| S-01 | Contas com todos os papéis em Gmail pessoal | **Ainda vale** (Gabriel e Kraamzorg) | Conta e papel são dado do ambiente, não do código. Precisa de contas nominais da Kraamzorg e de tirar os papéis extras das duas contas |
| S-02 | Matriz de permissões nunca testada por papel | **Ainda vale em parte** | O invariante 2 tem pgTAP com JWT por papel (`supabase/tests/007_permissoes.sql`); o aceite da Fase 0 pede login real por papel, pelo celular, que não foi feito. O CI ainda não roda o `supabase test db` (`.github/workflows/ci.yml`, passo de placeholder) |
| S-03 | PWA não implementado | **Já resolvido no código** | `public/manifest.webmanifest`, `public/sw.js`, `src/lib/pwa/service-worker.ts`. Conferir no ambiente publicado depois do deploy de 15/10 |
| S-04 | Offline-first não implementado | **Já resolvido no código** | Fila em IndexedDB com Dexie (`src/lib/sync/db.ts`, `motor.ts`) e invariante 4 (`pnpm e2e:offline`). Conferir no celular |

## Altos (14)

| ID | Achado | Situação | Evidência |
| :-- | :-- | :-- | :-- |
| S-09 | Jobs agendados não rodam | **Ainda vale no ambiente / corrigido em parte** | Ver a seção da causa comum: os jobs existem; falta conferir o `pg_cron` em homologação. A 0053 acrescenta o que faltava (escalonamento de alerta e de evolução com erro, resumo diário) e a etapa `ficha_pendente` do recálculo (`privado.recalculo_ficha_pendente`, regra do PRD 10.1: 6 horas sem registro avisa a profissional, mais 6 a coordenação; segue desligada no seed como Fase 2) |
| A-04 | Reclamação e dúvida operacional sem dono | **Corrigido agora** | O destino já vinha da matriz (reclamação para a coordenação clínica, dúvida de visita para a operação, PRD 11.4). Faltava: a pausa não vencer com a transferência aberta (A-01) e alguém ver o prazo vencido. O resumo diário da coordenação conta as transferências com prazo vencido |
| K-01 | P2 não libera a família ao avançar para o P3 | **Corrigido agora** (causa de código) | `privado.gerar_visitas` saía cedo quando as visitas já existiam e deixava o acompanhamento em "aguardando" para sempre. Agora ativa o acompanhamento também nesse caso. As 34 famílias vistas vêm do seed, que grava os estágios direto |
| K-02 | Pré-natal urgente aplicado à família errada | **Ainda vale** (falta o caso) | Plano de ação item 9 (P1). `privado.abrir_prenatal` grava consulta, tarefa e aviso na própria família; sem a família ou o print citados pela auditoria, não deu para reproduzir |
| K-03 | Pós-assinatura não gera cobrança | **Já resolvido no código** | `contrato_registrar_assinatura` (0019) abre a automação `pos_assinatura`, que gera a cobrança; se o freio ou a automação barram, o financeiro recebe aviso. No ambiente: o webhook do Autentique não está ligado e o seed grava "assinado" direto, sem passar pela função |
| O-03 | Agenda vazia com famílias em execução | **Ainda vale** | Efeito do seed parado e de K-01. Plano de ação item 10 |
| O-04 | Agenda semanal sem sábado e domingo | **Ainda vale** (fora desta sessão) | Agenda é de outra sessão (kz-agenda) |
| O-05 | Mesma família em três estados | **Corrigido em parte** | A causa de código é a mesma do K-01 (acompanhamento preso em "aguardando"). Os três rótulos vêm de três fontes (P2, `acompanhamento.estado`, designação aceita no Radar); a fonte única de estado continua pendente |
| F-01 | Custo assistencial zerado | **Ainda vale** (C-33) | Plano de ação item 12. O custo sai de `pagamento_equipe`, e o valor da hora segue em aberto (PRD 22, C-33). Não mexido |
| G-01 | Cobertura do ABC não confirmada | **Ainda vale** (decisão do cliente) | Santo André, São Bernardo e São Caetano seguem com `requer_confirmacao` (C-01). Taxas são de outra sessão (kz-ajustes) |
| S-05 | Verificação em duas etapas sem evidência | **Ainda vale no ambiente** | As políticas exigem AAL2 para assistencial e financeiro; ligar o MFA nas contas é ação do Gabriel e de cada pessoa |
| S-06 | Log de auditoria sem tela | **Ainda vale** (decisão) | Leitura assistencial grava `log_auditoria` (`assistencial.ler_*`) e a consulta existe (`api.log_auditoria`, diretoria, AAL2); não há tela, e o PRD não diz quem vê nem com que filtros. Plano de ação item 11 |
| S-07 | Portal da enfermeira inexistente | **Já resolvido no código** | Rotas em `src/app/(enfermeira)` (hoje, minhas-familias, minhas-evolucoes, alertas, ofertas, perfil). Conferir no ambiente com um perfil de enfermeira |
| S-08 | Permissões do cliente conflitam com o escopo | **Ainda vale** (decisão do controlador) | Precisa de decisão registrada da Kraamzorg |

Outros dois Altos da seção 4 da auditoria, sem ID próprio:

| Regra | Situação | Evidência |
| :-- | :-- | :-- |
| D-11 Pesquisa no último dia | **Já resolvido no código** | Gatilho `registro_concluiu_atendimento` (0024) abre o pós-venda e a automação `pesquisa` ao registrar o último dia. O seed grava o pós-venda direto, sem esse registro. Com o freio em `atencao` ou mais, a pesquisa não sai, de propósito (categoria marketing) |
| Alerta de 34 semanas | **Corrigido agora** | Já avisava só a coordenação, por família (D-10). Agora entra também no resumo diário das 7h15 ("Prioridades do dia", com o link do Início), que diz quantas famílias têm 34 semanas ou mais sem pré-natal feito ou sem titular. Nada vai à família. A lista de alertas clínicos ganhou o botão "Ligar para a coordenação clínica" (parâmetro `coordenacao_clinica_telefone`, vazio até a Kraamzorg informar; a coordenação não vê o botão para si mesma) |

## O que depende de quem

- **Gabriel**: levar os nove termos a homologação (recarga do seed ou `update`); revisar e aplicar a 0053 em homologação; rodar a consulta de `pg_cron` acima; decidir se recarrega o banco de homologação; contas nominais e MFA (S-01, S-05).
- **Edilaine**: validar os nove termos e as variações, o prazo de 30 minutos do escalonamento e o telefone da coordenação clínica.
- **Kraamzorg**: decisões S-08, G-01, permissões e gravação.

## Limites desta revalidação

- Os testes de banco rodaram em 27/10 sem Docker (Postgres 17 local com `pg_cron` e pgTAP): 42 arquivos, 4.837 testes, todos passam, com a 0053 aplicada no banco local. A prova final continua sendo `supabase db reset && supabase test db` com Docker antes de aplicar a 0053 em homologação.
- Nada foi conferido no ambiente publicado (kraamzorg-five.vercel.app) nem no Supabase de homologação.
- O envio do resumo diário e do escalonamento fora do app (WhatsApp do grupo, push) depende de ligar o `pg_net` à rota `/api/interno/notificar`, que hoje nenhum gatilho do banco chama. As notificações já saem marcadas com esses canais e aparecem na central do app.
