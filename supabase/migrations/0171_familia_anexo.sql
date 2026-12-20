-- =============================================================================
-- 0171_familia_anexo.sql · Lote C do plano de importação das 18 vendas
--
-- PDF anexado à família (as fichas de entrevista das vendas legadas). Mesmo
-- desenho da 0063 (anexos da candidata):
--   * o navegador nunca fala com o storage: o servidor do app confere sessão,
--     diretoria e AAL2, valida o PDF pelo conteúdo (%PDF-), tamanho (4 MB, o
--     limite do bucket) e grava em documentos/familias/<familia>/<anexo>.pdf
--     sem sobrescrever; só depois api.registrar_familia_anexo liga o arquivo
--     à família. Se o registro falha, o servidor só apaga o objeto que criou
--     quando o banco respondeu a recusa (o caminho tem id novo, ninguém mais
--     o conhece); falha de rede ou dúvida: o PDF fica para reconciliação.
--   * a tabela não tem leitura direta (RLS ligado, sem política, sem grant):
--     só as três funções api, que conferem o vínculo família/anexo em cada
--     chamada. Nada do portal da família.
--   * o bucket `documentos` não muda (privado, 4 MB, mesmos MIME).
-- Erros de regra: 22023 "<função>: <código>". Permissão: 42501 (autorizar).
-- Não depende da 0169 nem da 0170. Idempotente para rodar de novo depois de
-- uma volta que preservou a tabela preenchida.
--
-- Volta (ordem): 1) app antigo; 2) voltas/0172_volta.sql; 3) voltas/0171_volta.sql.
-- =============================================================================

-- 1. Tabela
create table if not exists public.familia_anexo (
  id          uuid primary key,
  familia_id  uuid not null references public.familia(id) on delete cascade,
  categoria   text not null default 'ficha_entrevista' check (categoria in ('ficha_entrevista')),
  caminho     text not null unique,
  mime        text not null default 'application/pdf' check (mime = 'application/pdf'),
  bytes       integer not null check (bytes between 1 and 4194304),
  sha256      text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  criado_por  uuid not null references public.perfil(id),
  criado_em   timestamptz not null default now(),
  constraint familia_anexo_familia_sha256_key unique (familia_id, sha256),
  constraint familia_anexo_caminho_ck check (caminho = 'familias/' || familia_id::text || '/' || id::text || '.pdf')
);
comment on table public.familia_anexo is '[0171] PDF anexado à família (ficha de entrevista da venda legada) no bucket privado documentos, em familias/<familia_id>/<id>.pdf. Um arquivo (sha256) por família. Sem leitura direta: só api.registrar_familia_anexo, api.listar_familia_anexos e api.obter_familia_anexo (diretoria, AAL2). Apagar a família apaga as linhas; os objetos saem do storage pelo app.';
create index if not exists familia_anexo_criado_por_idx on public.familia_anexo (criado_por);
create or replace trigger auditar after insert or update or delete on public.familia_anexo
  for each row execute function privado.auditar('id');
alter table public.familia_anexo enable row level security;
revoke all on public.familia_anexo from public, anon, authenticated, service_role;

-- 2. O objeto existe no bucket documentos? (também usado pela 0172)
create or replace function privado.objeto_documento_existe(p_caminho text) returns boolean
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  -- sem storage.objects não há como conferir: recusa (os testes criam um mínimo)
  if pg_catalog.to_regclass('storage.objects') is null then
    return false;
  end if;
  return exists (select 1 from storage.objects o where o.bucket_id = 'documentos' and o.name = p_caminho);
end;
$$;
comment on function privado.objeto_documento_existe(text) is '[0171] Confere que o objeto existe no bucket privado documentos antes de ligá-lo a um registro. Sem storage.objects recusa (false). Sem grant.';
revoke execute on function privado.objeto_documento_existe(text) from public, anon, authenticated, service_role;

-- 3. Registrar
create or replace function api.registrar_familia_anexo(familia_id uuid, anexo_id uuid, bytes integer, sha256 text) returns uuid
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_caminho text;
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if registrar_familia_anexo.familia_id is null
     or not exists (select 1 from public.familia f where f.id = registrar_familia_anexo.familia_id ) then
    raise exception 'registrar_familia_anexo: familia_inexistente' using errcode = '22023';
  end if;
  if registrar_familia_anexo.anexo_id is null then
    raise exception 'registrar_familia_anexo: anexo_invalido' using errcode = '22023';
  end if;
  if registrar_familia_anexo.bytes is null or registrar_familia_anexo.bytes not between 1 and 4194304 then
    raise exception 'registrar_familia_anexo: tamanho_invalido' using errcode = '22023';
  end if;
  if registrar_familia_anexo.sha256 is null or registrar_familia_anexo.sha256 !~ '^[0-9a-f]{64}$' then
    raise exception 'registrar_familia_anexo: sha256_invalido' using errcode = '22023';
  end if;
  if exists (select 1 from public.familia_anexo a
             where a.id = registrar_familia_anexo.anexo_id
                or (a.familia_id = registrar_familia_anexo.familia_id and a.sha256 = registrar_familia_anexo.sha256)) then
    raise exception 'registrar_familia_anexo: anexo_duplicado' using errcode = '22023';
  end if;
  v_caminho := 'familias/' || registrar_familia_anexo.familia_id::text || '/' || registrar_familia_anexo.anexo_id::text || '.pdf';
  if not privado.objeto_documento_existe(v_caminho) then
    raise exception 'registrar_familia_anexo: objeto_ausente' using errcode = '22023';
  end if;
  begin
    insert into public.familia_anexo (id, familia_id, caminho, bytes, sha256, criado_por)
    values (registrar_familia_anexo.anexo_id, registrar_familia_anexo.familia_id, v_caminho,
            registrar_familia_anexo.bytes, registrar_familia_anexo.sha256, auth.uid());
  exception when unique_violation then
    -- duas gravações do mesmo arquivo ao mesmo tempo: a segunda perde
    raise exception 'registrar_familia_anexo: anexo_duplicado' using errcode = '22023';
  end;
  perform privado.venda_log('familia_anexo_registrado', 'familia_anexo', registrar_familia_anexo.anexo_id::text, null,
    pg_catalog.jsonb_build_object('familia_id', registrar_familia_anexo.familia_id, 'bytes', registrar_familia_anexo.bytes,
                                  'sha256', registrar_familia_anexo.sha256));
  return registrar_familia_anexo.anexo_id;
end;
$$;
comment on function api.registrar_familia_anexo(uuid, uuid, integer, text) is '[0171] Liga à família o PDF já gravado pelo servidor em documentos/familias/<familia_id>/<anexo_id>.pdf (caminho derivado aqui, objeto conferido no storage). Recusa família inexistente, tamanho fora de 1 byte a 4 MB, sha256 fora do formato, anexo repetido (mesmo id ou mesmo arquivo na família) e objeto ausente: 22023 "registrar_familia_anexo: <código>". Devolve o id. Diretoria, AAL2.';

-- 4. Listar (metadados, nunca o caminho)
create or replace function api.listar_familia_anexos(familia_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  if listar_familia_anexos.familia_id is null
     or not exists (select 1 from public.familia f where f.id = listar_familia_anexos.familia_id) then
    raise exception 'listar_familia_anexos: familia_inexistente' using errcode = '22023';
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', a.id, 'categoria', a.categoria, 'bytes', a.bytes, 'sha256', a.sha256, 'criado_em', a.criado_em)
           order by a.criado_em, a.id)
    from public.familia_anexo a where a.familia_id = listar_familia_anexos.familia_id), '[]'::jsonb);
end;
$$;
comment on function api.listar_familia_anexos(uuid) is '[0171] PDFs anexados à família: id, categoria, bytes, sha256 e data (nunca o caminho). 22023 "listar_familia_anexos: familia_inexistente". Diretoria, AAL2.';

-- 5. Obter o caminho para o servidor abrir (com o vínculo conferido)
create or replace function api.obter_familia_anexo(familia_id uuid, anexo_id uuid) returns text
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_a public.familia_anexo;
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  select a.* into v_a from public.familia_anexo a
   where a.id = obter_familia_anexo.anexo_id and a.familia_id = obter_familia_anexo.familia_id;
  if not found then
    raise exception 'obter_familia_anexo: anexo_inexistente' using errcode = '22023';
  end if;
  if v_a.caminho is distinct from 'familias/' || v_a.familia_id::text || '/' || v_a.id::text || '.pdf' then
    raise exception 'obter_familia_anexo: caminho_invalido' using errcode = '22023';
  end if;
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  perform privado.venda_log('familia_anexo_aberto', 'familia_anexo', v_a.id::text, null,
    pg_catalog.jsonb_build_object('familia_id', v_a.familia_id));
  return v_a.caminho;
end;
$$;
comment on function api.obter_familia_anexo(uuid, uuid) is '[0171] Caminho do PDF anexado, só se o anexo é daquela família, para o servidor abrir pela URL assinada curta. Grava a abertura no log. 22023 "obter_familia_anexo: anexo_inexistente". Diretoria, AAL2.';

-- 6. Grants explícitos (ADR 0002)
revoke execute on function api.registrar_familia_anexo(uuid, uuid, integer, text) from public, anon, service_role;
revoke execute on function api.listar_familia_anexos(uuid)                         from public, anon, service_role;
revoke execute on function api.obter_familia_anexo(uuid, uuid)                     from public, anon, service_role;
grant execute on function api.registrar_familia_anexo(uuid, uuid, integer, text) to authenticated;
grant execute on function api.listar_familia_anexos(uuid)                         to authenticated;
grant execute on function api.obter_familia_anexo(uuid, uuid)                     to authenticated;
