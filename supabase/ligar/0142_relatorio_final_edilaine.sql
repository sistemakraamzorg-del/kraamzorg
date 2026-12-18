-- =============================================================================
-- ligar/0142_relatorio_final_edilaine.sql · ata 17/12, item 8 (liga)
--
-- NÃO está em migrations/ de propósito. Aplicar SÓ junto com
-- KZ_RELATORIO_130=1 e o redeploy (sem a flag, o app atual chama as vias
-- antigas e a aprovação para de funcionar). Rodar numa transação só:
--   psql "$URL" -1 -v ON_ERROR_STOP=1 -f supabase/ligar/0142_relatorio_final_edilaine.sql
--
--   1. privado.kz_designar(nome): designa a revisora pelo nome do perfil,
--      exigindo exatamente um perfil ATIVO com papel coordenação cujo nome
--      começa com esse nome (sem acento, sem caixa). Senão aborta a liga
--      inteira. Chamado no fim com 'Edilaine'.
--   2. Abre para authenticated a aprovação por versão (kz_aprovar130), os
--      destinos (kz_destinos) e a conferência (kz_pre_envio). Quem pode é
--      decidido dentro: privado.kz_revisora (coordenação, AAL2, designada).
--   3. Fecha as quatro vias antigas (aprovar, compartilhar, dados de envio e
--      registro de envio por e-mail), por onde qualquer coordenação aprovava
--      e a enfermeira compartilhava sem a Edilaine (fase131/ensaio-legado.sql).
--   4. Liga o gatilho kz_mudanca_vinculo (troca de mãe, família ou telefone
--      revoga a autorização de destino), desligado na 0130.
-- Não liga privado.kz_config130 (alerta de 34 semanas por WhatsApp).
-- Não cria transporte de WhatsApp: com a flag, o relatório aprovado fica
-- parado até existir o envio pelo sistema (ver relatório da tarefa).
-- Volta: supabase/voltas/0142_volta.sql.
-- =============================================================================

create or replace function privado.kz_designar(p_nome text) returns uuid
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_ids uuid[];
begin
  select pg_catalog.array_agg(p.id) into v_ids
    from public.perfil p
   where p.ativo
     and privado.sem_acento(pg_catalog.lower(p.nome)) like privado.sem_acento(pg_catalog.lower(pg_catalog.btrim(p_nome))) || '%'
     and exists (select 1 from public.usuario_papel up where up.usuario_id = p.id and up.papel = 'coordenacao');
  if coalesce(pg_catalog.cardinality(v_ids), 0) <> 1 then
    raise exception 'kz_designar: esperava exatamente 1 perfil ativo de coordenação com nome "%", achei %',
      p_nome, coalesce(pg_catalog.cardinality(v_ids), 0);
  end if;
  insert into privado.kz_designacao (unica, uid) values (true, v_ids[1])
  on conflict (unica) do update set uid = excluded.uid;
  return v_ids[1];
end;
$$;
revoke all on function privado.kz_designar(text) from public, anon, authenticated, service_role;

grant execute on function api.kz_aprovar130(uuid, integer),
                          api.kz_destinos(uuid, integer, uuid, text, text, text, uuid),
                          api.kz_pre_envio(uuid, integer, uuid, text, text, uuid)
  to authenticated;

revoke execute on function api.aprovar_evolucao(uuid, integer),
                           api.compartilhar_evolucao(uuid, text),
                           api.dados_envio_evolucao(uuid),
                           api.registrar_envio_evolucao(uuid, text, jsonb, text)
  from public, authenticated;

alter table public.pessoa enable trigger kz_mudanca_vinculo;

select privado.kz_designar('Edilaine');
