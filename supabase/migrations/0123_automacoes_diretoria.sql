-- 0123: funções da tela de automações da diretoria (PRD 6.7 e 10, R14).
--
-- Até aqui a tela não tinha porta em api: public.automacao e
-- public.automacao_execucao só têm RLS (0007), e a linha de execução traz
-- familia_id, payload e erro, que a tela não deve receber.
--
-- O que faz (três funções, só diretoria, sempre com a verificação em duas
-- etapas, AAL2):
--   1. api.automacoes_listar(): o catálogo para a tela: id, nome, categoria,
--      executor, ativa e descrição. Não devolve gatilho, condições nem ações.
--   2. api.automacao_definir_ativa(automacao_id, ativa): liga ou desliga uma
--      automação. O log de auditoria é o do gatilho auditar que
--      public.automacao já tem (0005): uma linha update com quem mudou e o
--      antes e depois de ativa. Pedir o valor que já está não altera nem
--      grava log. Automação que não existe: P0002. Valor nulo: 22023.
--   3. api.automacao_execucoes(dias): contagens por automação, status e
--      motivo, no período pedido (de 1 a 90 dias, padrão 7, contado por
--      criado_em). Só contagem e código: nunca familia_id, payload ou erro.
--      motivo_aborto é texto livre no banco; só passa o que tem forma de
--      código (minúsculas, números e sublinhado); o resto vira "outro".
--
-- Não muda tabela, política nem dado. Não bloqueia nenhuma automação: quem
-- tem o papel liga qualquer uma, como a RLS da 0007 já permitia. As que estão
-- desligadas de propósito (as que esperam aprovação clínica, por exemplo)
-- continuam dependendo de quem opera a tela.
--
-- Como desfazer:
--   drop function if exists api.automacoes_listar();
--   drop function if exists api.automacao_definir_ativa(text, boolean);
--   drop function if exists api.automacao_execucoes(integer);
--
-- Pode ser colada inteira no SQL Editor, mais de uma vez.

create or replace function api.automacoes_listar() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', a.id, 'nome', a.nome, 'categoria', a.categoria, 'executor', a.executor,
             'ativa', a.ativa, 'descricao', a.descricao) order by a.nome, a.id), '[]'::jsonb)
      from public.automacao a);
end;
$$;
comment on function api.automacoes_listar() is '[0123, PRD 10] Catálogo de automações para a tela da diretoria: id, nome, categoria, executor, ativa e descrição, em ordem de nome. Sem gatilho, condições nem ações. Só diretoria, AAL2.';

create or replace function api.automacao_definir_ativa(automacao_id text, ativa boolean) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_atual boolean;
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  if automacao_definir_ativa.ativa is null then
    raise exception 'api.automacao_definir_ativa: informe se a automação fica ligada ou desligada'
      using errcode = '22023';
  end if;
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select a.ativa into v_atual
    from public.automacao a
   where a.id = automacao_definir_ativa.automacao_id
     for update;
  if not found then
    raise exception 'api.automacao_definir_ativa: automação % não existe', automacao_definir_ativa.automacao_id
      using errcode = 'P0002';
  end if;

  if v_atual is distinct from automacao_definir_ativa.ativa then
    -- O gatilho auditar de public.automacao grava quem mudou e o antes e depois.
    update public.automacao a
       set ativa = automacao_definir_ativa.ativa
     where a.id = automacao_definir_ativa.automacao_id;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'ativa', automacao_definir_ativa.ativa,
    'alterada', v_atual is distinct from automacao_definir_ativa.ativa);
end;
$$;
comment on function api.automacao_definir_ativa(text, boolean) is '[0123, PRD 10] Liga ou desliga uma automação. Só diretoria, AAL2. A mudança entra em log_auditoria pelo gatilho auditar de public.automacao (quem, antes e depois de ativa); pedir o valor que já está não altera nem grava log (alterada falso). Automação inexistente: P0002. Valor nulo: 22023.';

create or replace function api.automacao_execucoes(dias integer default 7) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  -- Janela da consulta, de 1 a 90 dias: teto técnico para a contagem não
  -- varrer a tabela inteira, não regra de negócio.
  v_dias integer := least(greatest(coalesce(automacao_execucoes.dias, 7), 1), 90);
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  return (
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'automacao_id', t.automacao_id, 'status', t.status, 'motivo', t.motivo, 'total', t.total)
             order by t.automacao_id, t.status, t.motivo), '[]'::jsonb)
      from (
        select e.automacao_id,
               e.status,
               case when e.motivo_aborto is null then null
                    when e.motivo_aborto ~ '^[a-z0-9_]{1,60}$' then e.motivo_aborto
                    else 'outro' end as motivo,
               pg_catalog.count(*) as total
          from public.automacao_execucao e
         where e.criado_em >= pg_catalog.now() - pg_catalog.make_interval(days => v_dias)
         group by 1, 2, 3
      ) t);
end;
$$;
comment on function api.automacao_execucoes(integer) is '[0123, PRD 10 e 8.3] Contagem das execuções de automação criadas nos últimos dias (1 a 90, padrão 7), por automação, status e motivo. Só contagem e código: nunca familia_id, payload ou erro; motivo que não tem forma de código vira "outro". Só diretoria, AAL2.';

revoke execute on function api.automacoes_listar() from public, anon, service_role;
revoke execute on function api.automacao_definir_ativa(text, boolean) from public, anon, service_role;
revoke execute on function api.automacao_execucoes(integer) from public, anon, service_role;
grant execute on function api.automacoes_listar() to authenticated;
grant execute on function api.automacao_definir_ativa(text, boolean) to authenticated;
grant execute on function api.automacao_execucoes(integer) to authenticated;
