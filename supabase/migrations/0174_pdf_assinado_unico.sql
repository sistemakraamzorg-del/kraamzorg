-- =============================================================================
-- 0174_pdf_assinado_unico.sql · busca dos PDFs na Autentique (21/12)
--
-- O mesmo PDF assinado (mesmo sha256) não liga em dois contratos. A 0172
-- trava o contrato; este índice trava o arquivo, também entre instâncias e
-- contra o anexo manual ao mesmo tempo.
-- Volta: voltas/0174_volta.sql.
-- =============================================================================
create unique index if not exists contrato_pdf_assinado_sha256_unico
  on public.contrato (pdf_assinado_sha256)
  where pdf_assinado_sha256 is not null;

-- -----------------------------------------------------------------------------
-- Revisão do Analisador (21/12): reserva antes do upload, ligação presa à
-- reserva conferida e volta seletiva pelo manifesto (esta mesma tabela).
--
-- 1. api.reservar_pdf_legado_autentique: depois que o servidor baixou e
--    conferiu o PDF, e antes de mostrá-lo para conferência humana, reserva
--    documento externo, contrato e sha256 para a sessão, por 15 minutos.
--    Guarda o hash do detalhe do documento e o da mãe do cadastro.
-- 2. api.ligar_pdf_legado_autentique: com p_so_conferir = true só confere
--    (antes do upload); com false liga, sob trava da reserva e do contrato,
--    exigindo o mesmo usuário e a mesma sessão autenticada (claim session_id
--    do JWT), dentro do prazo, e tudo igual ao reservado.
-- 3. api.desfazer_pdf_legado_autentique: volta de uma ligação do manifesto.
--    Revalida família, mãe do cadastro, estado do contrato, origem (auditoria
--    da ligação por esta reserva), caminho e hash. Só desliga no banco: o
--    objeto privado fica para reconciliação (o caminho é o mesmo do anexo
--    manual da 0172). O manifesto guarda os dados da ligação desfeita.
-- Nenhuma cria cobrança, tarefa, mensagem ou aviso, nem muda status.
-- -----------------------------------------------------------------------------
create table privado.reserva_pdf_legado (
  id                 uuid primary key default gen_random_uuid(),
  contrato_id        uuid not null references public.contrato (id),
  familia_id         uuid not null,
  documento_externo  text not null check (documento_externo ~ '^[0-9A-Za-z-]{8,80}$'),
  sha256             text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  detalhe_sha256     text not null check (detalhe_sha256 ~ '^[0-9a-f]{64}$'),
  mae_sha256         text not null,
  usuario_id         uuid not null,
  sessao_id          text not null,
  estado             text not null check (estado in ('revisada', 'ligada', 'expirada', 'desfeita')),
  criada_em          timestamptz not null default pg_catalog.now(),
  expira_em          timestamptz not null,
  ligada_em          timestamptz,
  desfeita_em        timestamptz
);
comment on table privado.reserva_pdf_legado is '[0174] Reserva e manifesto da busca dos PDFs legados na Autentique. Só ids e hashes; nunca nome, link ou PDF.';
create unique index reserva_pdf_legado_documento on privado.reserva_pdf_legado (documento_externo) where estado in ('revisada', 'ligada');
create unique index reserva_pdf_legado_contrato on privado.reserva_pdf_legado (contrato_id) where estado in ('revisada', 'ligada');
create unique index reserva_pdf_legado_sha on privado.reserva_pdf_legado (sha256) where estado in ('revisada', 'ligada');
revoke all on privado.reserva_pdf_legado from public, anon, authenticated, service_role;

-- mãe do cadastro (id e nome): muda se trocarem a mãe ou o nome dela
create function privado.reserva_pdf_mae(p_familia_id uuid) returns text
  language sql stable set search_path = ''
  as $$
    select case when pg_catalog.count(*) = 1
      then pg_catalog.encode(extensions.digest(pg_catalog.min(p.id::text || '|' || p.nome), 'sha256'), 'hex') end
    from public.pessoa p where p.familia_id = p_familia_id and p.papel = 'mae'
  $$;
revoke execute on function privado.reserva_pdf_mae(uuid) from public, anon, authenticated, service_role;

-- sessão autenticada do Supabase (claim session_id), não só o usuário
create function privado.reserva_pdf_sessao() returns text
  language sql stable set search_path = ''
  as $$ select nullif(auth.jwt() ->> 'session_id', '') $$;
revoke execute on function privado.reserva_pdf_sessao() from public, anon, authenticated, service_role;

-- contrato travado e ainda apto a receber o PDF legado
create function privado.reserva_pdf_contrato(p_contrato_id uuid, p_familia_id uuid) returns public.contrato
  language plpgsql volatile set search_path = ''
  as $$
declare
  v_k public.contrato;
begin
  select k.* into v_k from public.contrato k where k.id = p_contrato_id for update;
  if not found then raise exception 'reserva_pdf_legado: contrato_inexistente' using errcode = '22023'; end if;
  if v_k.familia_id is distinct from p_familia_id then raise exception 'reserva_pdf_legado: familia_divergente' using errcode = '22023'; end if;
  if not v_k.assinado_fora_do_sistema then raise exception 'reserva_pdf_legado: contrato_nao_legado' using errcode = '22023'; end if;
  if v_k.status is distinct from 'assinado' then raise exception 'reserva_pdf_legado: contrato_nao_assinado' using errcode = '22023'; end if;
  if v_k.autentique_doc_id is not null then raise exception 'reserva_pdf_legado: contrato_com_autentique' using errcode = '22023'; end if;
  return v_k;
end;
$$;
revoke execute on function privado.reserva_pdf_contrato(uuid, uuid) from public, anon, authenticated, service_role;

create function api.reservar_pdf_legado_autentique(
  p_contrato_id uuid, p_familia_id uuid, p_documento text, p_sha256 text, p_detalhe_sha256 text
) returns jsonb
  language plpgsql volatile security definer set search_path = ''
  as $$
declare
  v_k   public.contrato;
  v_mae text;
  v_r   privado.reserva_pdf_legado;
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then perform pg_catalog.set_config('app.origem', 'app', true); end if;
  v_k := privado.reserva_pdf_contrato(p_contrato_id, p_familia_id);
  if v_k.pdf_path is not null or v_k.pdf_assinado_sha256 is not null then
    raise exception 'reserva_pdf_legado: contrato_com_pdf' using errcode = '22023';
  end if;
  if privado.reserva_pdf_sessao() is null then
    raise exception 'reserva_pdf_legado: sessao_indefinida' using errcode = '22023';
  end if;
  v_mae := privado.reserva_pdf_mae(p_familia_id);
  if v_mae is null then raise exception 'reserva_pdf_legado: mae_indefinida' using errcode = '22023'; end if;
  -- reservas vencidas não seguram nada; a mesma pessoa pode revisar de novo o mesmo contrato
  update privado.reserva_pdf_legado r set estado = 'expirada'
   where r.estado = 'revisada'
     and (r.expira_em <= pg_catalog.now() or (r.contrato_id = p_contrato_id and r.usuario_id = auth.uid()))
     and (r.contrato_id = p_contrato_id or r.documento_externo = p_documento or r.sha256 = p_sha256);
  begin
    insert into privado.reserva_pdf_legado (contrato_id, familia_id, documento_externo, sha256, detalhe_sha256,
                                           mae_sha256, usuario_id, sessao_id, estado, expira_em)
    values (p_contrato_id, p_familia_id, p_documento, p_sha256, p_detalhe_sha256, v_mae, auth.uid(),
            privado.reserva_pdf_sessao(), 'revisada',
            pg_catalog.now() + interval '15 minutes')
    returning * into v_r;
  exception when unique_violation then
    raise exception 'reserva_pdf_legado: ja_reservado' using errcode = '22023';
  end;
  perform privado.venda_log('contrato_pdf_legado_reservado', 'contrato', p_contrato_id::text, null,
    pg_catalog.jsonb_build_object('reserva_id', v_r.id, 'documento_externo', p_documento, 'sha256', p_sha256));
  return pg_catalog.jsonb_build_object('reserva_id', v_r.id, 'expira_em', v_r.expira_em);
end;
$$;

create function api.ligar_pdf_legado_autentique(
  p_reserva_id uuid, p_contrato_id uuid, p_familia_id uuid, p_documento text, p_sha256 text,
  p_detalhe_sha256 text, p_so_conferir boolean
) returns uuid
  language plpgsql volatile security definer set search_path = ''
  as $$
declare
  v_r       privado.reserva_pdf_legado;
  v_k       public.contrato;
  v_caminho text;
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then perform pg_catalog.set_config('app.origem', 'app', true); end if;
  select r.* into v_r from privado.reserva_pdf_legado r where r.id = p_reserva_id for update;
  if not found or v_r.usuario_id is distinct from auth.uid()
     or v_r.sessao_id is distinct from privado.reserva_pdf_sessao() then
    raise exception 'reserva_pdf_legado: reserva_inexistente' using errcode = '22023';
  end if;
  if v_r.contrato_id is distinct from p_contrato_id or v_r.familia_id is distinct from p_familia_id
     or v_r.documento_externo is distinct from p_documento or v_r.sha256 is distinct from p_sha256
     or v_r.detalhe_sha256 is distinct from p_detalhe_sha256 then
    raise exception 'reserva_pdf_legado: reserva_divergente' using errcode = '22023';
  end if;
  v_k := privado.reserva_pdf_contrato(p_contrato_id, p_familia_id);
  v_caminho := privado.contrato_caminho_pdf(v_k.id, true);
  -- resposta perdida: a mesma reserva já ligou este PDF
  if v_r.estado = 'ligada' and v_k.pdf_path = v_caminho and v_k.pdf_assinado_sha256 = p_sha256 then
    return v_k.id;
  end if;
  if v_r.estado <> 'revisada' or v_r.expira_em <= pg_catalog.now() then
    raise exception 'reserva_pdf_legado: reserva_vencida' using errcode = '22023';
  end if;
  if privado.reserva_pdf_mae(p_familia_id) is distinct from v_r.mae_sha256 then
    raise exception 'reserva_pdf_legado: cadastro_mudou' using errcode = '22023';
  end if;
  if v_k.pdf_path is not null or v_k.pdf_assinado_sha256 is not null then
    raise exception 'reserva_pdf_legado: contrato_com_pdf' using errcode = '22023';
  end if;
  if p_so_conferir then return v_k.id; end if;
  if not privado.objeto_documento_existe(v_caminho) then
    raise exception 'reserva_pdf_legado: objeto_ausente' using errcode = '22023';
  end if;
  update public.contrato k set pdf_path = v_caminho, pdf_assinado_sha256 = p_sha256 where k.id = v_k.id;
  update privado.reserva_pdf_legado r set estado = 'ligada', ligada_em = pg_catalog.now() where r.id = v_r.id;
  perform privado.venda_log('contrato_pdf_legado_anexado', 'contrato', v_k.id::text, null,
    pg_catalog.jsonb_build_object('familia_id', v_k.familia_id, 'pdf_path', v_caminho, 'sha256', p_sha256,
      'reserva_id', v_r.id, 'documento_externo', v_r.documento_externo, 'origem', 'busca_autentique'));
  return v_k.id;
end;
$$;

create function api.desfazer_pdf_legado_autentique(p_reserva_id uuid) returns text
  language plpgsql volatile security definer set search_path = ''
  as $$
declare
  v_r       privado.reserva_pdf_legado;
  v_k       public.contrato;
  v_caminho text;
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then perform pg_catalog.set_config('app.origem', 'app', true); end if;
  select r.* into v_r from privado.reserva_pdf_legado r where r.id = p_reserva_id for update;
  if not found or v_r.estado <> 'ligada' then
    raise exception 'reserva_pdf_legado: fora_do_manifesto' using errcode = '22023';
  end if;
  v_k := privado.reserva_pdf_contrato(v_r.contrato_id, v_r.familia_id);
  if privado.reserva_pdf_mae(v_r.familia_id) is distinct from v_r.mae_sha256 then
    raise exception 'reserva_pdf_legado: cadastro_mudou' using errcode = '22023';
  end if;
  if not exists (select 1 from public.log_auditoria l
                  where l.acao = 'contrato_pdf_legado_anexado' and l.entidade = 'contrato'
                    and l.entidade_id = v_k.id::text
                    and l.valor_depois ->> 'reserva_id' = v_r.id::text
                    and l.valor_depois ->> 'origem' = 'busca_autentique'
                    and l.valor_depois ->> 'sha256' = v_r.sha256) then
    raise exception 'reserva_pdf_legado: origem_divergente' using errcode = '22023';
  end if;
  v_caminho := privado.contrato_caminho_pdf(v_k.id, true);
  if v_k.pdf_path is distinct from v_caminho or v_k.pdf_assinado_sha256 is distinct from v_r.sha256 then
    raise exception 'reserva_pdf_legado: pdf_mudou' using errcode = '22023';
  end if;
  update public.contrato k set pdf_path = null, pdf_assinado_sha256 = null where k.id = v_k.id;
  update privado.reserva_pdf_legado r set estado = 'desfeita', desfeita_em = pg_catalog.now() where r.id = v_r.id;
  perform privado.venda_log('contrato_pdf_legado_desfeito', 'contrato', v_k.id::text,
    pg_catalog.jsonb_build_object('pdf_path', v_caminho, 'sha256', v_r.sha256), pg_catalog.jsonb_build_object('reserva_id', v_r.id));
  return v_caminho;
end;
$$;

comment on function api.reservar_pdf_legado_autentique(uuid, uuid, text, text, text) is '[0174] Reserva documento externo, contrato e sha256 do PDF legado para a sessão, por 15 min, antes da conferência humana e do upload. 22023 "reserva_pdf_legado: <código>". Diretoria, AAL2.';
comment on function api.ligar_pdf_legado_autentique(uuid, uuid, uuid, text, text, text, boolean) is '[0174] Confere (p_so_conferir) ou liga o PDF da reserva: mesma sessão, no prazo, tudo igual ao reservado, mãe do cadastro igual, contrato sem PDF, objeto no storage. Não muda status nem cria cobrança, tarefa, mensagem ou aviso. Diretoria, AAL2.';
comment on function api.desfazer_pdf_legado_autentique(uuid) is '[0174] Volta seletiva de uma ligação do manifesto: revalida família, mãe, estado do contrato, origem na auditoria, caminho e hash; só desliga no banco (o objeto privado fica para reconciliação) e devolve o caminho. Diretoria, AAL2.';
revoke execute on function api.reservar_pdf_legado_autentique(uuid, uuid, text, text, text) from public, anon, service_role;
revoke execute on function api.ligar_pdf_legado_autentique(uuid, uuid, uuid, text, text, text, boolean) from public, anon, service_role;
revoke execute on function api.desfazer_pdf_legado_autentique(uuid) from public, anon, service_role;
grant execute on function api.reservar_pdf_legado_autentique(uuid, uuid, text, text, text) to authenticated;
grant execute on function api.ligar_pdf_legado_autentique(uuid, uuid, uuid, text, text, text, boolean) to authenticated;
grant execute on function api.desfazer_pdf_legado_autentique(uuid) to authenticated;
