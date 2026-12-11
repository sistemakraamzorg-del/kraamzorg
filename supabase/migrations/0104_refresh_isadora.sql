-- =============================================================================
-- 0104 · Refresh da Isadora ao devolver a conversa (Isadora v5, item 7.6)
--
-- "Devolver à Isadora" religava a Isadora, mas ela só respondia a próxima
-- mensagem da família: a fala que ficou sem resposta durante a trava já estava
-- marcada como processada. Agora, logo depois de devolver, o app chama
-- agente.reabrir_para_refresh e roda a Isadora em cima dessa fala.
--
-- Reabre só quando a última mensagem da conversa é da família (ninguém
-- respondeu depois dela) e ela está dentro da janela da varredura
-- (agente_varredura.janela_horas): fala mais antiga não volta, para não
-- despejar histórico no modelo. Se a equipe já respondeu, nada é reaberto e a
-- Isadora espera a próxima mensagem. Nunca reabre com outra execução viva.
-- Não muda pausa, freio nem modo: quem decide se a Isadora pode falar
-- continua sendo o pipeline (pode_responder, pode_enviar).
-- =============================================================================

create function agente.reabrir_para_refresh(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_janela  integer := coalesce((privado.agente_parametro('agente_varredura') ->> 'janela_horas')::numeric, 24)::integer;
  v_ultima  public.mensagem;
  v_saida   timestamptz;
  v_exec    agente.execucao_conversa;
  v_ids     uuid[];
begin
  perform privado.agente_contexto();

  select e.* into v_exec from agente.execucao_conversa e
   where e.conversa_id = reabrir_para_refresh.conversa_id for update;
  if v_exec.expira_em is not null and v_exec.expira_em > pg_catalog.clock_timestamp() then
    return pg_catalog.jsonb_build_object('ok', true, 'mensagem_id', null, 'motivo', 'em_execucao');
  end if;

  -- última mensagem que conta como fala (reação e figurinha não contam)
  select m.* into v_ultima from public.mensagem m
   where m.conversa_id = reabrir_para_refresh.conversa_id
     and (m.tipo in ('texto', 'imagem', 'video', 'documento', 'audio')
          or (m.tipo = 'outro' and nullif(pg_catalog.btrim(m.conteudo), '') is not null))
   order by m.enviada_em desc, m.criado_em desc, m.id desc
   limit 1;
  if v_ultima.id is null or v_ultima.direcao <> 'entrada' then
    return pg_catalog.jsonb_build_object('ok', true, 'mensagem_id', null, 'motivo', 'sem_fala_pendente');
  end if;
  if v_ultima.enviada_em < pg_catalog.clock_timestamp() - pg_catalog.make_interval(hours => v_janela) then
    return pg_catalog.jsonb_build_object('ok', true, 'mensagem_id', null, 'motivo', 'fora_da_janela');
  end if;

  -- as falas da família depois da última saída voltam a ser o lote pendente
  select pg_catalog.max(s.enviada_em) into v_saida from public.mensagem s
   where s.conversa_id = reabrir_para_refresh.conversa_id and s.direcao = 'saida';
  select pg_catalog.array_agg(m.id) into v_ids from public.mensagem m
   where m.conversa_id = reabrir_para_refresh.conversa_id
     and m.direcao = 'entrada'
     and (v_saida is null or m.enviada_em > v_saida)
     and m.enviada_em >= pg_catalog.clock_timestamp() - pg_catalog.make_interval(hours => v_janela);

  delete from agente.entrada_processada p
   where p.mensagem_id = any (v_ids) and p.estado = 'processada';

  -- tentativas zeradas: a trava anterior não conta contra a nova resposta
  update agente.execucao_conversa e
     set tentativa_mensagem_id = null, tentativas = 0, expira_em = null,
         atualizada_em = pg_catalog.clock_timestamp()
   where e.conversa_id = reabrir_para_refresh.conversa_id;

  return pg_catalog.jsonb_build_object('ok', true, 'mensagem_id', v_ultima.id, 'motivo', null);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.reabrir_para_refresh(uuid) is '[0104, v5 7.6] Depois de "Devolver à Isadora": se a última fala da conversa é da família e está na janela da varredura, desmarca como processadas as falas da família depois da última saída, zera as tentativas e devolve o id da última, para o app rodar a Isadora em cima dela. Equipe já respondeu, fala fora da janela ou execução viva: mensagem_id nulo. Não mexe em pausa, freio nem modo.';
revoke execute on function agente.reabrir_para_refresh(uuid) from public, anon, authenticated, service_role;
grant execute on function agente.reabrir_para_refresh(uuid) to n8n_agente;
