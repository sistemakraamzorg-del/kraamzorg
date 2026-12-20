-- =============================================================================
-- 0172_pdf_contrato_legado.sql · Lote D do plano (caminho manual, D3 a D5)
--
-- O contrato da venda legada (assinado fora do sistema, 0161) não tem PDF.
-- A diretoria baixa o PDF assinado e anexa pela tela do contrato: o servidor
-- valida o PDF (%PDF-, 4 MB), grava em documentos/contratos/<id>-assinado.pdf
-- sem sobrescrever e chama api.anexar_pdf_contrato_legado, que trava o
-- contrato, confere tudo e só então preenche pdf_path. Se a função recusa,
-- o servidor apaga o objeto que criou, só com certeza de que não há vínculo.
--
-- Sem conciliação automática nem consulta à Autentique (D1 sem prova de
-- ambiente real, D2 fora). O webhook normal (public.contrato_registrar_assinatura)
-- não muda. Não muda status, não cria cobrança, tarefa, mensagem nem aviso.
--
-- Desvio do plano (assinatura): o plano pede (p_contrato_id, p_familia_id) e
-- também "mesmo arquivo já vinculado retorna sucesso após conferir hash". Sem
-- o hash a função não tem como conferir, então recebe p_sha256 e guarda o
-- resumo em contrato.pdf_assinado_sha256 (coluna nova, nula para os demais).
--
-- Usa privado.objeto_documento_existe (0171). Não depende da 0169 nem da 0170.
--
-- Volta (ordem): 1) app antigo; 2) voltas/0172_volta.sql; 3) voltas/0171_volta.sql.
-- =============================================================================

alter table public.contrato add column if not exists pdf_assinado_sha256 text;
do $$
begin
  if not exists (select 1 from pg_catalog.pg_constraint where conname = 'contrato_pdf_assinado_sha256_ck') then
    alter table public.contrato add constraint contrato_pdf_assinado_sha256_ck
      check (pdf_assinado_sha256 is null or pdf_assinado_sha256 ~ '^[0-9a-f]{64}$');
  end if;
end $$;
comment on column public.contrato.pdf_assinado_sha256 is '[0172] Resumo sha256 do PDF assinado anexado à mão (venda legada, api.anexar_pdf_contrato_legado). Nulo nos contratos do fluxo normal.';

create or replace function api.anexar_pdf_contrato_legado(p_contrato_id uuid, p_familia_id uuid, p_sha256 text) returns uuid
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k       public.contrato;
  v_caminho text;
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select k.* into v_k from public.contrato k where k.id = p_contrato_id for update;
  if not found then
    raise exception 'anexar_pdf_contrato_legado: contrato_inexistente' using errcode = '22023';
  end if;
  if v_k.familia_id is distinct from p_familia_id then
    raise exception 'anexar_pdf_contrato_legado: familia_divergente' using errcode = '22023';
  end if;
  if not v_k.assinado_fora_do_sistema then
    raise exception 'anexar_pdf_contrato_legado: contrato_nao_legado' using errcode = '22023';
  end if;
  if v_k.status is distinct from 'assinado' then
    raise exception 'anexar_pdf_contrato_legado: contrato_nao_assinado' using errcode = '22023';
  end if;
  if v_k.autentique_doc_id is not null then
    raise exception 'anexar_pdf_contrato_legado: contrato_com_autentique' using errcode = '22023';
  end if;
  if p_sha256 is null or p_sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'anexar_pdf_contrato_legado: sha256_invalido' using errcode = '22023';
  end if;
  v_caminho := privado.contrato_caminho_pdf(v_k.id, true);
  if v_k.pdf_path is not null then
    -- mesmo arquivo de novo: sucesso sem mudar nada; outro arquivo: revisão
    if v_k.pdf_path = v_caminho and v_k.pdf_assinado_sha256 = p_sha256 then
      return v_k.id;
    end if;
    raise exception 'anexar_pdf_contrato_legado: pdf_divergente' using errcode = '22023';
  end if;
  if not privado.objeto_documento_existe(v_caminho) then
    raise exception 'anexar_pdf_contrato_legado: objeto_ausente' using errcode = '22023';
  end if;
  update public.contrato k set pdf_path = v_caminho, pdf_assinado_sha256 = p_sha256 where k.id = v_k.id;
  perform privado.venda_log('contrato_pdf_legado_anexado', 'contrato', v_k.id::text, null,
    pg_catalog.jsonb_build_object('familia_id', v_k.familia_id, 'pdf_path', v_caminho, 'sha256', p_sha256));
  return v_k.id;
end;
$$;
comment on function api.anexar_pdf_contrato_legado(uuid, uuid, text) is '[0172] Liga o PDF assinado (já gravado pelo servidor em contratos/<id>-assinado.pdf, conferido no storage) ao contrato legado: trava o contrato e exige a família dele, assinado_fora_do_sistema, status assinado, sem autentique_doc_id e sem pdf_path. Mesmo arquivo (sha256) já ligado devolve sucesso; outro arquivo recusa (pdf_divergente). Não muda status nem cria cobrança, tarefa, mensagem ou aviso. 22023 "anexar_pdf_contrato_legado: <código>". Devolve o id do contrato. Diretoria, AAL2.';

revoke execute on function api.anexar_pdf_contrato_legado(uuid, uuid, text) from public, anon, service_role;
grant execute on function api.anexar_pdf_contrato_legado(uuid, uuid, text) to authenticated;
