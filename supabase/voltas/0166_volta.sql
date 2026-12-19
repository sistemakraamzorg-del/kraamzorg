-- Volta da 0166: recria o corpo da 0165 (sem o bloco exception).

create or replace function privado.cadencia_manual_mensagem() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_execucoes uuid[];
begin
  if new.direcao = 'saida' and new.enviado_por = 'humano' then
    -- o comercial mandou a mensagem: a etapa aconteceu
    with feitas as (
      update public.automacao_execucao e
         set status = 'executada',
             executada_em = pg_catalog.now(),
             motivo_aborto = null,
             payload = e.payload || pg_catalog.jsonb_build_object('por', 'comercial', 'mensagem_id', new.id)
       where e.automacao_id in ('followup_d1', 'followup_d3_d14')
         and e.status = 'cancelada'
         and e.motivo_aborto = 'aguardando_comercial'
         and e.payload ->> 'conversa_id' = new.conversa_id::text
      returning e.id)
    select pg_catalog.array_agg(id) into v_execucoes from feitas;
    if v_execucoes is not null then
      update public.tarefa t
         set status = 'concluida', concluida_em = pg_catalog.now()
       where t.status in ('aberta', 'em_andamento')
         and t.payload ->> 'acao' = 'cadencia_manual'
         and (t.payload ->> 'execucao_id')::uuid = any (v_execucoes);
    end if;
  elsif new.direcao = 'entrada' then
    -- a família respondeu: a etapa perdeu o sentido; o motor recomeça pelo novo silêncio
    update public.automacao_execucao e
       set motivo_aborto = 'familia_respondeu'
     where e.automacao_id in ('followup_d1', 'followup_d3_d14')
       and e.status = 'cancelada'
       and e.motivo_aborto = 'aguardando_comercial'
       and e.payload ->> 'conversa_id' = new.conversa_id::text;
    update public.tarefa t
       set status = 'cancelada'
     where t.status in ('aberta', 'em_andamento')
       and t.payload ->> 'acao' = 'cadencia_manual'
       and t.payload ->> 'conversa_id' = new.conversa_id::text;
  end if;
  return null;
end;
$$;
revoke execute on function privado.cadencia_manual_mensagem() from public, anon, authenticated, service_role;
