-- =============================================================================
-- supabase/sem-docker/carga/medir-telas.sql
--
-- R6c, ação 52. Mede, no Postgres local do sem-docker, as consultas que as
-- telas mais usadas fazem, com o papel e o AAL certos (como o PostgREST faz:
-- set local role + JWT simulado, via testes.autenticar_authenticated do
-- 000_harness.sql, que precisa estar aplicado). Rode depois de
-- carga/volume-sintetico.sql.
--
-- Dois modos, escolhidos pela variável `modo` do psql:
--
--   -v modo=tempo   (padrão) 1 execução de aquecimento e N medidas por consulta
--                   (variável `n`, padrão 7); imprime mediana, mínimo e linhas.
--                   Sem auto_explain, que inflaria o tempo.
--   -v modo=plano   (com -v so=<ordem> só uma consulta) carrega auto_explain (nested, analyze, buffers) e executa
--                   cada consulta uma vez; os planos saem como NOTICE no
--                   stderr do psql (redirecione para um arquivo).
--
-- Não é migration nem teste: cria só testes.consulta_tela e testes.medir, que
-- existem apenas no banco local. Nunca roda em hml nem em produção.
--
-- As consultas "de tabela" repetem o que o PostgREST monta para o select do
-- supabase-js em src/lib/dados/supabase (mesmos filtros, ordem e junção com
-- `familia`); as chamadas `api.*` são exatamente as que o app faz.
-- =============================================================================

\set ON_ERROR_STOP on
\if :{?modo}
\else
  \set modo tempo
\endif
\if :{?n}
\else
  \set n 7
\endif
\if :{?so}
\else
  \set so 0
\endif
\if :{?rodada}
\else
  \set rodada agora
\endif

create schema if not exists testes;

create table if not exists testes.consulta_tela (
  ordem int primary key,
  tela text not null,
  nome text not null,
  papel text not null,
  sql text not null
);
truncate testes.consulta_tela;

insert into testes.consulta_tela (ordem, tela, nome, papel, sql) values
-- Pipeline (comercial) ------------------------------------------------------
(10, 'pipeline', 'oportunidade+familia p1', 'comercial', $q$
  select o.id, o.familia_id, o.pipeline, o.estagio_p1, o.estagio_p2, o.classificacao, o.score, o.responsavel_id,
         o.proximo_contato_em, o.pdf_enviado_em, o.motivo_perda, o.atualizado_em,
         f.id, f.nome_exibicao, f.bairro, f.dpp, f.data_nascimento, f.data_alta, f.data_inicio_efetivo, f.gemelar,
         f.primeira_gestacao, f.estado_sensivel, f.estado_sensivel_em, f.nao_contatar, f.regiao_id, f.mesclada_em_id,
         c.nome, c.uf
  from public.oportunidade o
  join public.familia f on f.id = o.familia_id
  left join public.cidade c on c.id = f.cidade_id
  where o.pipeline = 1 and f.mesclada_em_id is null
  order by o.atualizado_em desc $q$),
(11, 'pipeline', 'oportunidade+familia p2', 'comercial', $q$
  select o.id, o.familia_id, o.pipeline, o.estagio_p1, o.estagio_p2, o.classificacao, o.score, o.responsavel_id,
         o.proximo_contato_em, o.pdf_enviado_em, o.motivo_perda, o.atualizado_em,
         f.id, f.nome_exibicao, f.bairro, f.dpp, f.data_nascimento, f.data_alta, f.data_inicio_efetivo, f.gemelar,
         f.primeira_gestacao, f.estado_sensivel, f.estado_sensivel_em, f.nao_contatar, f.regiao_id, f.mesclada_em_id,
         c.nome, c.uf
  from public.oportunidade o
  join public.familia f on f.id = o.familia_id
  left join public.cidade c on c.id = f.cidade_id
  where o.pipeline = 2 and f.mesclada_em_id is null
  order by o.atualizado_em desc $q$),
(12, 'pipeline', 'handoff abertos das famílias do p2', 'comercial', $q$
  select familia_id from public.handoff
  where familia_id = any(array(select familia_id from public.oportunidade where pipeline = 2))
    and status in ('aberto', 'assumido') $q$),
(13, 'pipeline', 'api.lead_origem p2', 'comercial', $q$
  select * from api.lead_origem(array(select familia_id from public.oportunidade where pipeline = 2)) $q$),
(14, 'pipeline', 'api.pipeline_pendencias p2', 'comercial', $q$
  select api.pipeline_pendencias(array(select familia_id from public.oportunidade where pipeline = 2)) $q$),
(15, 'pipeline', 'api.pipeline_colunas', 'comercial', $q$ select api.pipeline_colunas() $q$),
-- Famílias / clientes ------------------------------------------------------
(20, 'familias', 'lista de famílias (200 por nome)', 'coordenacao', $q$
  select f.id, f.nome_exibicao, f.bairro, f.dpp, f.data_nascimento, f.data_alta, f.data_inicio_efetivo, f.gemelar,
         f.primeira_gestacao, f.estado_sensivel, f.estado_sensivel_em, f.nao_contatar, f.regiao_id, c.nome, c.uf
  from public.familia f left join public.cidade c on c.id = f.cidade_id
  where f.mesclada_em_id is null order by f.nome_exibicao limit 200 $q$),
(21, 'familias', 'busca por nome (ilike)', 'coordenacao', $q$
  select f.id, f.nome_exibicao from public.familia f
  where f.mesclada_em_id is null and f.nome_exibicao ilike '%Aurora Brisa%' order by f.nome_exibicao limit 200 $q$),
(22, 'familias', 'busca por telefone (ilike em pessoa)', 'coordenacao', $q$
  select familia_id from public.pessoa where telefone_e164 ilike '%0000123%' limit 200 $q$),
(23, 'familias', 'api.nomes_de_clientes (200 famílias)', 'coordenacao', $q$
  select * from api.nomes_de_clientes(array(select id from public.familia order by nome_exibicao limit 200)) $q$),
-- Radar (coordenação) -------------------------------------------------------
(30, 'radar', 'api.radar_nascimentos', 'coordenacao', $q$ select api.radar_nascimentos() $q$),
-- Conversas do agente (coordenação) ---------------------------------------
(40, 'conversas', 'lista da Isadora (100 por última entrada)', 'coordenacao', $q$
  select c.id, c.familia_id, c.nome_whatsapp, c.nome_contato_salvo, c.telefone_e164, c.classificacao, c.agente_pausado_ate,
         c.agente_encerrado_em, c.agente_encerrado_motivo, c.ultima_entrada_em, c.ultima_saida_em, f.nome_exibicao
  from public.conversa c left join public.familia f on f.id = c.familia_id
  where c.classificacao in ('lead', 'nao_classificado') and c.agente_encerrado_em is null
    and (c.agente_pausado_ate is null or c.agente_pausado_ate < now())
  order by c.ultima_entrada_em desc nulls last limit 100 $q$),
(41, 'conversas', 'transferências abertas das conversas', 'coordenacao', $q$
  select id, conversa_id from public.handoff
  where conversa_id = any(array(select id from public.conversa order by ultima_entrada_em desc nulls last limit 100))
    and status in ('aberto', 'assumido') $q$),
(42, 'conversas', 'mensagens de uma conversa', 'coordenacao', $q$
  select id, direcao, enviado_por, tipo, conteudo, enviada_em from public.mensagem
  where conversa_id = (select id from public.conversa order by id limit 1) order by enviada_em $q$),
(43, 'conversas', 'api.atendimento_conversas', 'coordenacao', $q$ select api.atendimento_conversas() $q$),
-- Início da gestão (coordenação) ----------------------------------------
(50, 'inicio', 'api.equipe (hoje)', 'coordenacao', $q$ select api.equipe(null, current_date, false) $q$),
(51, 'inicio', 'api.agenda (semana)', 'coordenacao', $q$
  select api.agenda(date_trunc('week', current_date)::date, (date_trunc('week', current_date) + interval '6 days')::date, null) $q$),
(52, 'inicio', 'api.alertas_clinicos (abertos)', 'coordenacao', $q$ select api.alertas_clinicos('abertos', null) $q$),
(53, 'inicio', 'api.sessoes_venda (todas)', 'coordenacao', $q$ select api.sessoes_venda(null, null, null, null) $q$),
(54, 'inicio', 'api.capacidade', 'coordenacao', $q$ select api.capacidade() $q$),
(55, 'inicio', 'api.painel_executivo (mês atual)', 'diretoria', $q$ select api.painel_executivo(null) $q$),
(56, 'inicio', 'api.dre (mês atual)', 'diretoria', $q$ select api.dre(null) $q$),
(57, 'inicio', 'api.pos_vendas (todos)', 'diretoria', $q$ select api.pos_vendas('todos') $q$),
-- Tarefas -------------------------------------------------------------------
(60, 'tarefas', 'tarefas abertas (comercial)', 'comercial', $q$
  select t.id, t.tipo, t.titulo, t.prioridade, t.status, t.vence_em, t.familia_id, t.responsavel_id, t.papel_responsavel,
         t.payload, t.criado_em, f.nome_exibicao
  from public.tarefa t left join public.familia f on f.id = t.familia_id
  where t.status in ('aberta', 'em_andamento')
  order by t.prioridade desc, t.vence_em asc nulls last $q$),
(61, 'tarefas', 'tarefas abertas (coordenação)', 'coordenacao', $q$
  select t.id, t.tipo, t.titulo, t.prioridade, t.status, t.vence_em, t.familia_id, t.responsavel_id, t.papel_responsavel,
         t.payload, t.criado_em, f.nome_exibicao
  from public.tarefa t left join public.familia f on f.id = t.familia_id
  where t.status in ('aberta', 'em_andamento')
  order by t.prioridade desc, t.vence_em asc nulls last $q$),
(62, 'tarefas', 'api.pode_enviar_mensagem (uma família)', 'comercial', $q$
  select api.pode_enviar_mensagem((select id from public.familia order by id limit 1), 'operacional', 'manual') $q$),
-- Evoluções -------------------------------------------------------------
(70, 'evolucoes', 'api.evolucoes (abertas)', 'coordenacao', $q$ select api.evolucoes('abertas') $q$),
(71, 'evolucoes', 'api.evolucoes (todas)', 'coordenacao', $q$ select api.evolucoes('todas') $q$),
-- Notificações ----------------------------------------------------------
(80, 'notificacoes', 'últimos 50 avisos (comercial)', 'comercial', $q$
  select id, usuario_id, papel, prioridade, titulo, corpo, link, canais, lida_em, criado_em
  from public.notificacao order by criado_em desc limit 50 $q$),
(81, 'notificacoes', 'últimos 50 avisos sem áreas desligadas (comercial)', 'comercial', $q$
  select id, usuario_id, papel, prioridade, titulo, corpo, link, canais, lida_em, criado_em
  from public.notificacao where (area is null or area not in ('financeiro')) order by criado_em desc limit 50 $q$),
(82, 'notificacoes', 'últimos 50 avisos (diretoria)', 'diretoria', $q$
  select id, usuario_id, papel, prioridade, titulo, corpo, link, canais, lida_em, criado_em
  from public.notificacao order by criado_em desc limit 50 $q$),
(83, 'notificacoes', 'api.minhas_preferencias_notificacao', 'comercial', $q$ select api.minhas_preferencias_notificacao() $q$),
(84, 'notificacoes', 'últimos 50 avisos (enfermeira)', 'enfermeira', $q$
  select id, usuario_id, papel, prioridade, titulo, corpo, link, canais, lida_em, criado_em
  from public.notificacao order by criado_em desc limit 50 $q$),
(85, 'notificacoes', 'últimos 50 avisos (financeiro)', 'financeiro', $q$
  select id, usuario_id, papel, prioridade, titulo, corpo, link, canais, lida_em, criado_em
  from public.notificacao order by criado_em desc limit 50 $q$),
(86, 'notificacoes', 'últimos 50 avisos (marketing)', 'marketing', $q$
  select id, usuario_id, papel, prioridade, titulo, corpo, link, canais, lida_em, criado_em
  from public.notificacao order by criado_em desc limit 50 $q$);

create table if not exists testes.medicao (
  rodada text, ordem int, tela text, nome text, mediana_ms numeric, minimo_ms numeric, linhas bigint
);

-- Executa a consulta n vezes como o papel dado e devolve mediana e mínimo em ms.
create or replace function testes.medir(p_ordem int, p_n int, p_aquecer boolean default true)
returns table (mediana_ms numeric, minimo_ms numeric, linhas bigint)
language plpgsql as $$
declare
  v record;
  r record;
  uid uuid;
  tempos numeric[] := '{}';
  t0 timestamptz;
  cont bigint;
  i int;
begin
  select * into v from testes.consulta_tela where ordem = p_ordem;
  select up.usuario_id into uid from public.usuario_papel up where up.papel = v.papel::public.papel_usuario order by up.usuario_id limit 1;
  perform testes.autenticar('authenticated', uid, 'aal2');
  if p_aquecer then
    for r in execute v.sql loop null; end loop;
  end if;
  for i in 1..p_n loop
    cont := 0;
    t0 := clock_timestamp();
    for r in execute v.sql loop cont := cont + 1; end loop;
    tempos := tempos || (extract(epoch from clock_timestamp() - t0) * 1000)::numeric;
  end loop;
  perform testes.encerrar();
  select percentile_cont(0.5) within group (order by x)::numeric, min(x)::numeric into mediana_ms, minimo_ms from unnest(tempos) x;
  linhas := cont;
  return next;
end $$;

grant execute on function testes.medir(int, int, boolean) to postgres;

select :'modo' = 'tempo' as modo_tempo \gset
\if :modo_tempo
  \echo === modo tempo (n=:n) ===
  insert into testes.medicao
  select :'rodada', c.ordem, c.tela, c.nome, round(m.mediana_ms, 2), round(m.minimo_ms, 2), m.linhas
  from testes.consulta_tela c, lateral testes.medir(c.ordem, :n) m
  order by c.ordem;
  select tela, nome, mediana_ms, minimo_ms, linhas from testes.medicao where rodada = :'rodada' order by ordem;
\else
  \echo === modo plano (auto_explain) ===
  load 'auto_explain';
  set auto_explain.log_min_duration = 0;
  set auto_explain.log_analyze = on;
  set auto_explain.log_buffers = on;
  set auto_explain.log_timing = on;
  set auto_explain.log_nested_statements = on;
  set auto_explain.log_level = notice;
  select c.ordem, c.nome, (select m.linhas from testes.medir(c.ordem, 1, false) m) as linhas from testes.consulta_tela c where (:so = 0 or c.ordem = :so) order by c.ordem;
\endif
