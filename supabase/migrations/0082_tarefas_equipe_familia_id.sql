-- =============================================================================
-- 0082_tarefas_equipe_familia_id.sql · R6b, ação 38 (D-27)
--
-- PRD v4.8: 6.10 item 1 e D-27 (a tela mostra o nome completo da paciente no
-- lugar de "Família X").
--
-- api.tarefas_por_equipe passa a devolver familia_id em cada tarefa, ao lado do
-- nome de cadastro (chave "familia", como antes). Com o id a camada de dados
-- troca o nome pelo da paciente (api.nomes_de_clientes), no ponto único.
--
-- O tipo de retorno continua jsonb e a assinatura não muda, então basta
-- create or replace: o corpo é o da 0027 com uma chave a mais. Mesma
-- checagem de papel (coordenação e diretoria, AAL2) antes de tudo, mesmos
-- grants. Não grava nada. Idempotente.
--
-- api.minhas_ofertas NÃO ganha familia_id de propósito: a oferta não entrega o
-- id da família antes do aceite (pgTAP 024_seguranca_onda) e o nome da
-- paciente só chega à enfermeira nas famílias atribuídas.
--
-- Revisão humana do SQL antes de aplicar (CLAUDE.md).
-- =============================================================================

create or replace function api.tarefas_por_equipe() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_agora timestamptz := pg_catalog.now();
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  return (
    with t as (
      select k.id, k.titulo, k.tipo::text as tipo, k.prioridade::text as prioridade, k.status::text as status,
             k.vence_em, k.concluida_em, k.responsavel_id, k.familia_id,
             coalesce(k.papel_responsavel::text,
                      (select up.papel::text from public.usuario_papel up
                       where up.usuario_id = k.responsavel_id
                       order by pg_catalog.array_position(array['diretoria', 'coordenacao', 'comercial', 'financeiro', 'marketing', 'enfermeira'], up.papel::text)
                       limit 1),
                      'sem_equipe') as equipe,
             k.status in ('aberta', 'em_andamento') as aberta,
             (k.status in ('aberta', 'em_andamento') and k.vence_em is not null and k.vence_em < v_agora) as vencida
      from public.tarefa k
      where k.status in ('aberta', 'em_andamento') or k.concluida_em >= v_agora - interval '7 days'
    )
    select pg_catalog.jsonb_build_object(
      'em', v_agora,
      'equipes', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'equipe', e.equipe, 'abertas', e.abertas, 'em_andamento', e.em_andamento, 'vencidas', e.vencidas,
                 'sem_responsavel', e.sem_responsavel, 'concluidas_7d', e.concluidas) order by e.equipe)
        from (select equipe,
                     pg_catalog.count(*) filter (where aberta) as abertas,
                     pg_catalog.count(*) filter (where status = 'em_andamento') as em_andamento,
                     pg_catalog.count(*) filter (where vencida) as vencidas,
                     pg_catalog.count(*) filter (where aberta and responsavel_id is null) as sem_responsavel,
                     pg_catalog.count(*) filter (where not aberta) as concluidas
              from t group by equipe) e), '[]'::jsonb),
      'pessoas', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'usuario_id', p.id, 'nome', p.nome, 'equipe', x.equipe, 'abertas', x.abertas, 'vencidas', x.vencidas)
                 order by x.vencidas desc, x.abertas desc, p.nome)
        from (select responsavel_id, equipe, pg_catalog.count(*) filter (where aberta) as abertas,
                     pg_catalog.count(*) filter (where vencida) as vencidas
              from t where responsavel_id is not null group by responsavel_id, equipe) x
        join public.perfil p on p.id = x.responsavel_id where x.abertas > 0), '[]'::jsonb),
      'tarefas', coalesce((
        select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                 'id', y.id, 'titulo', y.titulo, 'tipo', y.tipo, 'prioridade', y.prioridade, 'status', y.status,
                 'vence_em', y.vence_em, 'vencida', y.vencida, 'equipe', y.equipe,
                 'responsavel', y.responsavel, 'familia_id', y.familia_id, 'familia', y.familia) order by y.vencida desc, y.ordem_prio desc, y.vence_em nulls last, y.id)
        from (select t.*, u.nome as responsavel, f.nome_exibicao as familia,
                     case t.prioridade when 'maxima' then 2 when 'alta' then 1 else 0 end as ordem_prio
              from t
              left join public.perfil u on u.id = t.responsavel_id
              left join public.familia f on f.id = t.familia_id
              where t.aberta
              order by t.vencida desc, case t.prioridade when 'maxima' then 2 when 'alta' then 1 else 0 end desc, t.vence_em nulls last, t.id
              limit 200) y), '[]'::jsonb)));
end;
$$;
comment on function api.tarefas_por_equipe() is '[P51 item 1, v4.8] Tarefas por equipe (papel responsável, ou o principal papel de quem é o responsável): abertas, em andamento, vencidas, sem responsável e concluídas nos últimos 7 dias; carga por pessoa; e as 200 tarefas abertas mais urgentes, cada uma com familia_id e o nome de cadastro (a tela troca pelo nome da paciente, D-27). Coordenação e diretoria, AAL2.';
revoke all on function api.tarefas_por_equipe() from public, anon, service_role;
grant execute on function api.tarefas_por_equipe() to authenticated;
