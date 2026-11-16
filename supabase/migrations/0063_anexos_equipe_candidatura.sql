-- =============================================================================
-- 0063_anexos_equipe_candidatura.sql · Auditoria 2 (Camila, 02/11), itens 33 e 34
--
-- Anexos de arquivo em dois lugares:
--   * documento_profissional (equipe): a coluna arquivo_path já existe (0004);
--     passa a ter formato conferido e funções para anexar e abrir.
--   * candidata (banco de talentos, cadastro interno e página pública):
--     privado.candidata_anexo, nova.
--
-- Storage: tudo no bucket privado `documentos`. O navegador nunca fala com o
-- storage: o servidor do app, depois de api.* conferir papel e AAL2, grava e
-- abre com a chave de serviço e entrega uma URL assinada de 60 segundos. Por
-- isso NÃO há política de storage.objects para authenticated ou anon: sem
-- política, o storage nega (RLS ligado por padrão no Supabase).
--
-- Caminhos (só ids e código aleatório, nunca nome de pessoa):
--   profissionais/<id da profissional>/documentos/<id do documento>-<código>.<pdf|png|jpg|jpeg>
--   candidatas/<id da candidata>/<código>.<pdf|png|jpg|jpeg>
-- O tipo do arquivo é conferido pelo conteúdo no servidor do app; o banco
-- confere formato do caminho, tamanho e quantidade.
--
-- Quem vê e envia: coordenação e diretoria (AAL2). A própria enfermeira só vê
-- e abre os documentos dela. A página pública de candidatura continua
-- DESLIGADA (parametro.talentos_pagina_publica.ativa); os anexos dela só
-- valem quando ela for ligada.
-- =============================================================================

-- 1. Bucket privado (só onde existe o schema storage; ambiente sem Docker não tem).
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('documentos', 'documentos', false, 4194304,
            array['application/pdf', 'image/png', 'image/jpeg', 'application/xml'])
    on conflict (id) do nothing;
    -- o bucket já existia (contratos, notas): garante que continua privado
    update storage.buckets set public = false where id = 'documentos';
  end if;
end $$;

-- 2. Parâmetros: tamanho e quantidade; tipos de documento da equipe.
insert into public.parametro (chave, valor, descricao) values
  ('anexos_pessoas',
   '{"max_bytes": 3145728, "candidata_max_arquivos": 10, "candidatura_max_bytes": 1572864, "candidatura_max_arquivos": 2}',
   'Auditoria 2, itens 33 e 34: tamanho máximo de cada anexo da equipe (3 MB), quantos anexos a coordenação guarda por candidata, e na página pública o tamanho de cada arquivo (1,5 MB) e quantos por envio (2: currículo e diploma). O corpo de uma requisição passa de 4 MB e a Vercel corta em 4,5 MB; o bucket documentos limita cada arquivo em 4 MB.')
on conflict (chave) do nothing;

update public.parametro
   set valor = '["Carteira do COREN","Diploma de enfermagem","Pós-graduação","Currículo","CPF","Foto","Contrato de prestação de serviço","Comprovante de vacinação","MEI"]',
       descricao = 'P37, PRD 6.5 O-02, Auditoria 2 item 33: sugestões de tipo no cadastro de documentos da profissional. Lista provisória, o campo aceita outro tipo [confirmar: Edilaine, lista].'
 where chave = 'documento_profissional_tipos';

-- 3. Documento da equipe: formato do caminho do arquivo.
alter table public.documento_profissional
  add constraint documento_profissional_arquivo_path_ck
  check (arquivo_path is null
         or arquivo_path ~ ('^profissionais/' || profissional_id::text || '/documentos/[0-9a-f-]{36}-[a-z0-9]{8,32}\.(pdf|png|jpg|jpeg)$'))
  not valid;

-- 4. Anexo da candidata.
create table privado.candidata_anexo (
  id            uuid primary key default gen_random_uuid(),
  criado_em     timestamptz not null default now(),
  criado_por    uuid references public.perfil(id),
  candidata_id  uuid not null references privado.candidata(id) on delete cascade,
  tipo          text not null check (tipo in ('curriculo', 'diploma', 'outro')),
  arquivo_path  text not null unique,
  tamanho_bytes integer not null check (tamanho_bytes > 0),
  origem        text not null check (origem in ('coordenacao', 'pagina_publica')),
  check (arquivo_path ~ ('^candidatas/' || candidata_id::text || '/[a-z0-9]{16,32}\.(pdf|png|jpg|jpeg)$'))
);
comment on table privado.candidata_anexo is '[0063] Anexo (currículo, diploma) da candidata do banco de talentos. Só coordenação e diretoria, por api.talento_anexo*; a página pública grava por public.candidatura_anexar (service_role). Eliminação a pedido: apagar a candidata apaga as linhas; os arquivos saem do storage pelo app.';
create index on privado.candidata_anexo (candidata_id);
create index on privado.candidata_anexo (criado_por);
create trigger auditar after insert or update or delete on privado.candidata_anexo
  for each row execute function privado.auditar('id');
alter table privado.candidata_anexo enable row level security;
revoke all on privado.candidata_anexo from public, anon, authenticated, service_role;

-- 5. Equipe: quais documentos têm arquivo, abrir e anexar.
create function api.documentos_profissional_arquivos(profissional_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['coordenacao', 'diretoria', 'enfermeira']::public.papel_usuario[], true);
  if not (privado.tem_papel('coordenacao') or privado.tem_papel('diretoria'))
     and not exists (select 1 from public.profissional pr
                     where pr.id = documentos_profissional_arquivos.profissional_id and pr.usuario_id = auth.uid()) then
    raise exception 'acesso negado: a enfermeira só vê os próprios documentos' using errcode = '42501';
  end if;
  return pg_catalog.jsonb_build_object(
    'max_bytes', privado.venda_numero('anexos_pessoas', 'max_bytes'),
    'documentos', coalesce((
      select pg_catalog.jsonb_agg(d.id order by d.id)
      from public.documento_profissional d
      where d.profissional_id = documentos_profissional_arquivos.profissional_id and d.arquivo_path is not null), '[]'::jsonb));
end;
$$;
comment on function api.documentos_profissional_arquivos(uuid) is '[0063] Ids dos documentos da profissional que já têm arquivo e o tamanho máximo de um anexo. Coordenação e diretoria; a enfermeira só da própria ficha. AAL2.';

create function api.documento_profissional_caminho(documento_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_d public.documento_profissional;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria', 'enfermeira']::public.papel_usuario[], true);
  select d.* into v_d from public.documento_profissional d where d.id = documento_profissional_caminho.documento_id;
  if not found then
    perform privado.equipe_recusar('documento_inexistente');
  end if;
  if not (privado.tem_papel('coordenacao') or privado.tem_papel('diretoria'))
     and not exists (select 1 from public.profissional pr where pr.id = v_d.profissional_id and pr.usuario_id = auth.uid()) then
    raise exception 'acesso negado: a enfermeira só abre os próprios documentos' using errcode = '42501';
  end if;
  if v_d.arquivo_path is null then
    perform privado.equipe_recusar('sem_arquivo');
  end if;
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  perform privado.equipe_log('documento_profissional_aberto', 'documento_profissional', v_d.id::text, null,
    pg_catalog.jsonb_build_object('profissional_id', v_d.profissional_id));
  return pg_catalog.jsonb_build_object('caminho', v_d.arquivo_path);
end;
$$;
comment on function api.documento_profissional_caminho(uuid) is '[0063] Caminho do arquivo de um documento da profissional, para o servidor assinar a URL curta. Grava a abertura no log. Coordenação e diretoria; a enfermeira só dos próprios. AAL2.';

create function api.anexar_documento_profissional(documento_id uuid, caminho text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_d public.documento_profissional;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select d.* into v_d from public.documento_profissional d where d.id = anexar_documento_profissional.documento_id for update;
  if not found then
    perform privado.equipe_recusar('documento_inexistente');
  end if;
  if anexar_documento_profissional.caminho is null
     or anexar_documento_profissional.caminho !~ ('^profissionais/' || v_d.profissional_id::text || '/documentos/' || v_d.id::text || '-[a-z0-9]{8,32}\.(pdf|png|jpg|jpeg)$') then
    perform privado.equipe_recusar('caminho_invalido');
  end if;
  update public.documento_profissional d set arquivo_path = anexar_documento_profissional.caminho where d.id = v_d.id;
  perform privado.equipe_log('documento_profissional_anexado', 'documento_profissional', v_d.id::text, null,
    pg_catalog.jsonb_build_object('profissional_id', v_d.profissional_id, 'substituiu', v_d.arquivo_path is not null));
  return pg_catalog.jsonb_build_object('ok', true, 'caminho_anterior', v_d.arquivo_path);
end;
$$;
comment on function api.anexar_documento_profissional(uuid, text) is '[0063] Liga o arquivo (já gravado no storage pelo servidor) ao documento da profissional. Confere o formato do caminho com os ids. Devolve o caminho anterior para o servidor apagar. Coordenação e diretoria, AAL2.';

-- 6. Banco de talentos: listar, abrir e anexar (cadastro interno).
create function api.talento_anexos(candidata_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if not exists (select 1 from privado.candidata c where c.id = talento_anexos.candidata_id) then
    perform privado.relacao_recusar('candidata_inexistente');
  end if;
  return pg_catalog.jsonb_build_object(
    'max_bytes', privado.venda_numero('anexos_pessoas', 'max_bytes'),
    'max_arquivos', privado.venda_numero('anexos_pessoas', 'candidata_max_arquivos'),
    'itens', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', a.id, 'tipo', a.tipo, 'tamanho_bytes', a.tamanho_bytes, 'origem', a.origem, 'criado_em', a.criado_em)
             order by a.criado_em, a.id)
      from privado.candidata_anexo a where a.candidata_id = talento_anexos.candidata_id), '[]'::jsonb));
end;
$$;
comment on function api.talento_anexos(uuid) is '[0063] Anexos da candidata (tipo, tamanho, origem, data; nunca o caminho) e os limites. Coordenação e diretoria, AAL2.';

create function api.talento_anexar(candidata_id uuid, tipo text, caminho text, tamanho_bytes integer) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_id uuid;
  v_max numeric := privado.venda_numero('anexos_pessoas', 'max_bytes');
  v_qtd numeric := privado.venda_numero('anexos_pessoas', 'candidata_max_arquivos');
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if not exists (select 1 from privado.candidata c where c.id = talento_anexar.candidata_id) then
    perform privado.relacao_recusar('candidata_inexistente');
  end if;
  if talento_anexar.tipo is null or talento_anexar.tipo not in ('curriculo', 'diploma', 'outro') then
    perform privado.relacao_recusar('anexo_tipo_invalido');
  end if;
  if talento_anexar.tamanho_bytes is null or talento_anexar.tamanho_bytes < 1 or talento_anexar.tamanho_bytes > v_max then
    perform privado.relacao_recusar('anexo_tamanho');
  end if;
  if talento_anexar.caminho is null
     or talento_anexar.caminho !~ ('^candidatas/' || talento_anexar.candidata_id::text || '/[a-z0-9]{16,32}\.(pdf|png|jpg|jpeg)$') then
    perform privado.relacao_recusar('anexo_caminho');
  end if;
  if (select pg_catalog.count(*) from privado.candidata_anexo a where a.candidata_id = talento_anexar.candidata_id) >= v_qtd then
    perform privado.relacao_recusar('anexo_limite');
  end if;
  insert into privado.candidata_anexo (candidata_id, tipo, arquivo_path, tamanho_bytes, origem, criado_por)
  values (talento_anexar.candidata_id, talento_anexar.tipo, talento_anexar.caminho, talento_anexar.tamanho_bytes, 'coordenacao', auth.uid())
  returning id into v_id;
  perform privado.relacao_log('anexo_criado', 'privado.candidata_anexo', v_id::text, null,
    pg_catalog.jsonb_build_object('candidata_id', talento_anexar.candidata_id, 'tipo', talento_anexar.tipo));
  return pg_catalog.jsonb_build_object('ok', true, 'id', v_id);
end;
$$;
comment on function api.talento_anexar(uuid, text, text, integer) is '[0063] Registra um anexo (currículo, diploma ou outro) da candidata, já gravado no storage pelo servidor. Confere tipo, tamanho, formato do caminho e o limite por candidata. Coordenação e diretoria, AAL2.';

create function api.talento_anexo_caminho(anexo_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_a privado.candidata_anexo;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  select a.* into v_a from privado.candidata_anexo a where a.id = talento_anexo_caminho.anexo_id;
  if not found then
    perform privado.relacao_recusar('anexo_inexistente');
  end if;
  perform privado.relacao_log('anexo_aberto', 'privado.candidata_anexo', v_a.id::text, null,
    pg_catalog.jsonb_build_object('candidata_id', v_a.candidata_id));
  return pg_catalog.jsonb_build_object('caminho', v_a.arquivo_path);
end;
$$;
comment on function api.talento_anexo_caminho(uuid) is '[0063] Caminho do anexo da candidata, para o servidor assinar a URL curta. Grava a abertura no log. Coordenação e diretoria, AAL2.';

-- 7. Página pública: limites, nova candidata devolve o id ao servidor, anexar.
create function public.candidatura_limites() returns jsonb
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select pg_catalog.jsonb_build_object(
    'max_bytes', privado.venda_numero('anexos_pessoas', 'candidatura_max_bytes'),
    'max_arquivos', privado.venda_numero('anexos_pessoas', 'candidatura_max_arquivos'))
$$;
comment on function public.candidatura_limites() is '[0063] Tamanho máximo de cada arquivo e quantidade de anexos da página pública de candidatura (parametro.anexos_pessoas). Só o servidor do app (service_role).';

create or replace function public.candidatura_enviar(dados jsonb, origem text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_cfg    jsonb := coalesce(privado.venda_parametro('talentos_pagina_publica'), '{}'::jsonb);
  v_nome   text := pg_catalog.btrim(candidatura_enviar.dados ->> 'nome');
  v_tel    text := privado.relacao_telefone(candidatura_enviar.dados ->> 'telefone');
  v_email  text := nullif(pg_catalog.btrim(candidatura_enviar.dados ->> 'email'), '');
  v_cidade text := nullif(pg_catalog.btrim(candidatura_enviar.dados ->> 'cidade'), '');
  v_cons   text := nullif(pg_catalog.btrim(candidatura_enviar.dados ->> 'conselho'), '');
  v_apres  text := nullif(pg_catalog.btrim(candidatura_enviar.dados ->> 'apresentacao'), '');
  v_erros  jsonb := '{}'::jsonb;
  v_novo   uuid;
begin
  if not coalesce((v_cfg ->> 'ativa')::boolean, false) then
    return pg_catalog.jsonb_build_object('situacao', 'desligada');
  end if;
  if privado.relacao_limite('candidatura', candidatura_enviar.origem,
       (v_cfg ->> 'tentativas_max')::integer, (v_cfg ->> 'janela_minutos')::integer, true) then
    return pg_catalog.jsonb_build_object('situacao', 'limite', 'minutos', (v_cfg ->> 'janela_minutos')::integer);
  end if;
  if candidatura_enviar.dados is null or pg_catalog.jsonb_typeof(candidatura_enviar.dados) <> 'object' then
    return pg_catalog.jsonb_build_object('situacao', 'corrigir', 'erros', '{"nome":"obrigatorio"}'::jsonb);
  end if;

  if v_nome is null or pg_catalog.char_length(v_nome) not between 3 and 120 then
    v_erros := v_erros || '{"nome":"invalido"}'::jsonb;
  end if;
  if nullif(pg_catalog.btrim(candidatura_enviar.dados ->> 'telefone'), '') is not null and v_tel is null then
    v_erros := v_erros || '{"telefone":"invalido"}'::jsonb;
  end if;
  if v_email is not null and (v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or pg_catalog.char_length(v_email) > 200) then
    v_erros := v_erros || '{"email":"invalido"}'::jsonb;
  end if;
  if v_tel is null and v_email is null then
    v_erros := v_erros || '{"contato":"obrigatorio"}'::jsonb;
  end if;
  if v_cidade is not null and pg_catalog.char_length(v_cidade) > 80 then
    v_erros := v_erros || '{"cidade":"muito_longo"}'::jsonb;
  end if;
  if v_cons is not null and pg_catalog.char_length(v_cons) > 60 then
    v_erros := v_erros || '{"conselho":"muito_longo"}'::jsonb;
  end if;
  if v_apres is not null and pg_catalog.char_length(v_apres) > 1500 then
    v_erros := v_erros || '{"apresentacao":"muito_longo"}'::jsonb;
  end if;
  if (candidatura_enviar.dados #>> '{consentimento,aceito}') is distinct from 'true'
     or (candidatura_enviar.dados #>> '{consentimento,versao}') is distinct from (v_cfg ->> 'termo_versao') then
    v_erros := v_erros || '{"consentimento":"obrigatorio"}'::jsonb;
  end if;
  if v_erros <> '{}'::jsonb then
    return pg_catalog.jsonb_build_object('situacao', 'corrigir', 'erros', v_erros);
  end if;

  -- Mesma pessoa enviando de novo: recebido, sem duplicar e sem id (nenhum
  -- anexo novo entra numa candidata que já existe).
  if not exists (select 1 from privado.candidata c
                 where (v_tel is not null and c.telefone_e164 = v_tel) or (v_email is not null and pg_catalog.lower(c.email) = pg_catalog.lower(v_email))) then
    insert into privado.candidata (nome, telefone_e164, email, cidade, conselho, apresentacao, origem, consentimento)
    values (v_nome, v_tel, v_email, v_cidade, v_cons, v_apres, 'pagina_publica',
            pg_catalog.jsonb_build_object('lgpd_talentos', pg_catalog.jsonb_build_object(
              'aceito', true, 'versao', v_cfg ->> 'termo_versao', 'em', pg_catalog.now(), 'canal', 'pagina_publica')))
    returning id into v_novo;
    insert into public.notificacao (papel, prioridade, titulo, link)
    values ('coordenacao', 'normal', 'Nova candidatura no banco de talentos', '/talentos');
  end if;
  return pg_catalog.jsonb_build_object('situacao', 'recebido', 'candidata_id', v_novo);
end;
$$;
comment on function public.candidatura_enviar(jsonb, text) is '[P51 item 3, 0063] Recebe a candidatura da página pública: só com a página ligada (parametro.talentos_pagina_publica.ativa, desligada por padrão), com limite por origem, validação e consentimento na versão do termo. Repetida (mesmo telefone ou e-mail) responde recebido sem duplicar e sem candidata_id. Candidata nova devolve candidata_id só ao servidor, para ele gravar os anexos. Avisa a coordenação sem nome. Só o servidor do app (service_role).';

create function public.candidatura_anexar(candidata_id uuid, tipo text, caminho text, tamanho_bytes integer) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_max numeric := privado.venda_numero('anexos_pessoas', 'candidatura_max_bytes');
  v_qtd numeric := privado.venda_numero('anexos_pessoas', 'candidatura_max_arquivos');
  v_id  uuid;
begin
  -- Só a candidata que acabou de entrar pela página pública (10 minutos).
  if not exists (select 1 from privado.candidata c
                 where c.id = candidatura_anexar.candidata_id and c.origem = 'pagina_publica'
                   and c.criado_em >= pg_catalog.now() - interval '10 minutes') then
    return pg_catalog.jsonb_build_object('situacao', 'recusado');
  end if;
  if candidatura_anexar.tipo is null or candidatura_anexar.tipo not in ('curriculo', 'diploma', 'outro')
     or candidatura_anexar.tamanho_bytes is null or candidatura_anexar.tamanho_bytes < 1 or candidatura_anexar.tamanho_bytes > v_max
     or candidatura_anexar.caminho is null
     or candidatura_anexar.caminho !~ ('^candidatas/' || candidatura_anexar.candidata_id::text || '/[a-z0-9]{16,32}\.(pdf|png|jpg|jpeg)$') then
    return pg_catalog.jsonb_build_object('situacao', 'recusado');
  end if;
  if (select pg_catalog.count(*) from privado.candidata_anexo a where a.candidata_id = candidatura_anexar.candidata_id) >= v_qtd then
    return pg_catalog.jsonb_build_object('situacao', 'limite');
  end if;
  insert into privado.candidata_anexo (candidata_id, tipo, arquivo_path, tamanho_bytes, origem)
  values (candidatura_anexar.candidata_id, candidatura_anexar.tipo, candidatura_anexar.caminho, candidatura_anexar.tamanho_bytes, 'pagina_publica')
  returning id into v_id;
  return pg_catalog.jsonb_build_object('situacao', 'ok');
end;
$$;
comment on function public.candidatura_anexar(uuid, text, text, integer) is '[0063] Registra o anexo de uma candidata que acabou de chegar pela página pública (até 10 minutos, origem pagina_publica). Confere tipo, tamanho, caminho e a quantidade por envio (parametro.anexos_pessoas). Só o servidor do app (service_role).';

-- 8. Grants explícitos (ADR 0002).
do $$
declare
  v_f record;
begin
  for v_f in
    select p.oid::regprocedure as assinatura
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'api'
      and p.proname = any (array['documentos_profissional_arquivos', 'documento_profissional_caminho',
        'anexar_documento_profissional', 'talento_anexos', 'talento_anexar', 'talento_anexo_caminho'])
  loop
    execute format('revoke execute on function %s from public, anon, service_role', v_f.assinatura);
    execute format('grant execute on function %s to authenticated', v_f.assinatura);
  end loop;

  for v_f in
    select p.oid::regprocedure as assinatura
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('candidatura_limites', 'candidatura_anexar')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', v_f.assinatura);
    execute format('grant execute on function %s to service_role', v_f.assinatura);
  end loop;
end $$;
