-- =============================================================================
-- 0089_caixa_solicitacoes.sql · Revisão 2 da interface (10/11/2026), ação 59
-- PRD v4.8 [R6c]: capítulo 12 (caixa de solicitações do suporte), 6.7, 13 e
-- T-21 (22.1).
--
-- Nos primeiros 30 dias de homologação o suporte atende num grupo exclusivo do
-- sistema. Em vez de pedidos espalhados pelas mensagens do grupo, cada pedido
-- vira um registro com estado, para que nenhum se perca e os dois lados saibam
-- o que está em andamento.
--
--   1. parametro.solicitacoes_suporte: limites de tamanho, texto dos avisos e
--      canais. Nenhum texto nem limite fica nas funções.
--   2. public.solicitacao_suporte: título, descrição, tela de origem
--      (opcional), prioridade, estado (aberta, aguardando, resolvida), quem
--      abriu e quem respondeu por último.
--   3. public.solicitacao_suporte_comentario: o histórico. Cada comentário e
--      cada mudança de estado é uma linha; nada se edita nem se apaga.
--   4. RLS: diretoria e coordenação leem todas; os demais papéis leem só as
--      que abriram. Ninguém grava pela tabela: a escrita é só pelas funções.
--   5. api.solicitacoes_suporte, api.solicitacao_suporte,
--      api.abrir_solicitacao_suporte, api.comentar_solicitacao_suporte e
--      api.mudar_estado_solicitacao_suporte. Todas começam por
--      privado.autorizar.
--   6. Aviso interno em public.notificacao quando uma solicitação nasce, ganha
--      comentário ou muda de estado. O aviso vai para o outro lado de quem
--      agiu e nunca leva o título nem o texto da solicitação. O link
--      (/mais/solicitacoes/...) não está em nenhuma área de
--      parametro.notificacao_areas, então o aviso nunca se desliga.
--
-- Quem muda o estado: só a diretoria (a Drop atende com esse papel). Quem
-- abriu comenta e, se a solicitação estava resolvida, a reabre. A coordenação
-- lê e comenta todas, sem mudar o estado; o comentário dela não conta como
-- resposta do suporte (respondida_por é só da diretoria). Todos os papéis da
-- equipe abrem e veem as próprias, enfermeira e contadora inclusive. O que a
-- reunião não fechou está no T-21.
--
-- Título, descrição e comentários podem trazer o que a pessoa digitar: o texto
-- passa por privado.mascarar_documentos (CPF e cartão) e as três colunas
-- entram no log de auditoria como "[oculto]" mais HMAC.
--
-- Pode ser colada inteira no SQL Editor, mais de uma vez.
-- Escrita, NÃO aplicada em ambiente remoto: depende de revisão humana (CLAUDE.md).
-- =============================================================================


-- =============================================================================
-- 1. Parâmetro
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('solicitacoes_suporte',
   '{"titulo_max": 120, "descricao_max": 2000, "comentario_max": 1000, "tela_max": 200, "lista_max": 100,
     "canais": ["app"],
     "avisos": {
       "nova": {"titulo": "Nova solicitação de suporte", "corpo": "Alguém da equipe abriu uma solicitação. Abra para ler e responder."},
       "comentario": {"titulo": "Há um comentário novo em uma solicitação", "corpo": "Uma solicitação de suporte recebeu uma resposta. Abra para ler."},
       "estado": {"titulo": "Uma solicitação sua mudou de estado", "corpo": "O estado de uma solicitação sua foi atualizado. Abra para ver."}
     }}',
   '[v4.8, R6c, T-21] Caixa de solicitações do suporte (ação 59): tamanho máximo do título, da descrição, do comentário e do caminho da tela de origem, quantas solicitações a lista traz, canais do aviso interno e o texto dos três avisos (nova, comentário e mudança de estado). O aviso nunca leva o título nem o texto da solicitação. [confirmar: Leonardo, Edilaine e Camila (Drop), T-21]')
on conflict (chave) do nothing;


-- =============================================================================
-- 2. Tipos e tabelas
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_catalog.pg_type t join pg_catalog.pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'public' and t.typname = 'estado_solicitacao_suporte') then
    create type public.estado_solicitacao_suporte as enum ('aberta', 'aguardando', 'resolvida');
  end if;
  if not exists (select 1 from pg_catalog.pg_type t join pg_catalog.pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'public' and t.typname = 'prioridade_solicitacao_suporte') then
    create type public.prioridade_solicitacao_suporte as enum ('baixa', 'normal', 'alta');
  end if;
end;
$$;

create table if not exists public.solicitacao_suporte (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  criado_por uuid references public.perfil(id),
  titulo text not null check (pg_catalog.btrim(titulo) <> ''),
  descricao text not null check (pg_catalog.btrim(descricao) <> ''),
  tela_origem text check (tela_origem is null or (tela_origem like '/%' and tela_origem not like '//%')),
  prioridade public.prioridade_solicitacao_suporte not null default 'normal',
  estado public.estado_solicitacao_suporte not null default 'aberta',
  aberta_por uuid not null references public.perfil(id),
  respondida_por uuid references public.perfil(id),
  resolvida_em timestamptz,
  check ((estado = 'resolvida') = (resolvida_em is not null))
);
comment on table public.solicitacao_suporte is '[v4.8, R6c] Caixa de solicitações do suporte (ação 59, T-21). Estado enum aberta, aguardando, resolvida. Sem grant de escrita: só as funções api.*_solicitacao_suporte gravam. Título e descrição entram no log como "[oculto]".';
comment on column public.solicitacao_suporte.aberta_por is 'Quem abriu. Nunca muda.';
comment on column public.solicitacao_suporte.respondida_por is 'Última pessoa da diretoria (o suporte) que, sem ser quem abriu, comentou ou mudou o estado. Comentário da coordenação não conta: é a diretoria que muda o estado e precisa do aviso.';
create index if not exists solicitacao_suporte_criado_por_idx on public.solicitacao_suporte (criado_por);
create index if not exists solicitacao_suporte_aberta_por_idx on public.solicitacao_suporte (aberta_por);
create index if not exists solicitacao_suporte_respondida_por_idx on public.solicitacao_suporte (respondida_por) where respondida_por is not null;
create index if not exists solicitacao_suporte_estado_idx on public.solicitacao_suporte (estado, atualizado_em desc);

create table if not exists public.solicitacao_suporte_comentario (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  criado_por uuid references public.perfil(id),
  solicitacao_id uuid not null references public.solicitacao_suporte(id),
  autor_id uuid not null references public.perfil(id),
  texto text check (texto is null or pg_catalog.btrim(texto) <> ''),
  estado_para public.estado_solicitacao_suporte,
  check (texto is not null or estado_para is not null)
);
comment on table public.solicitacao_suporte_comentario is '[v4.8, R6c] Histórico da solicitação: um comentário, ou uma mudança de estado (estado_para preenchido, texto opcional). Só se acrescenta: o banco recusa editar e apagar.';
create index if not exists solicitacao_suporte_comentario_criado_por_idx on public.solicitacao_suporte_comentario (criado_por);
create index if not exists solicitacao_suporte_comentario_solicitacao_idx on public.solicitacao_suporte_comentario (solicitacao_id, criado_em);
create index if not exists solicitacao_suporte_comentario_autor_idx on public.solicitacao_suporte_comentario (autor_id);

-- A solicitação não troca de dono nem de data; o histórico só cresce.
create or replace function privado.solicitacao_guardar() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.aberta_por <> old.aberta_por or new.criado_em <> old.criado_em then
    raise exception 'solicitacao:imutavel quem abriu e a data não mudam' using errcode = '42501';
  end if;
  return new;
end;
$$;
comment on function privado.solicitacao_guardar() is '[0089] Gatilho de solicitacao_suporte: aberta_por e criado_em não mudam. Sem grant.';

create or replace function privado.solicitacao_historico_fixo() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  raise exception 'solicitacao:historico_fixo o histórico da solicitação não se edita nem se apaga' using errcode = '42501';
end;
$$;
comment on function privado.solicitacao_historico_fixo() is '[0089] Gatilho de solicitacao_suporte_comentario: recusa update e delete. Sem grant.';

drop trigger if exists guardar on public.solicitacao_suporte;
create trigger guardar before update on public.solicitacao_suporte
  for each row execute function privado.solicitacao_guardar();
drop trigger if exists historico_fixo on public.solicitacao_suporte_comentario;
create trigger historico_fixo before update or delete on public.solicitacao_suporte_comentario
  for each row execute function privado.solicitacao_historico_fixo();

drop trigger if exists tocar_atualizado_em on public.solicitacao_suporte;
create trigger tocar_atualizado_em before update on public.solicitacao_suporte
  for each row execute function privado.tocar_atualizado_em();
drop trigger if exists tocar_atualizado_em on public.solicitacao_suporte_comentario;
create trigger tocar_atualizado_em before update on public.solicitacao_suporte_comentario
  for each row execute function privado.tocar_atualizado_em();

drop trigger if exists auditar on public.solicitacao_suporte;
create trigger auditar after insert or update or delete on public.solicitacao_suporte
  for each row execute function privado.auditar('id');
drop trigger if exists auditar on public.solicitacao_suporte_comentario;
create trigger auditar after insert or update or delete on public.solicitacao_suporte_comentario
  for each row execute function privado.auditar('id');

-- O log prova a mudança sem copiar o que a pessoa escreveu (pode trazer nome).
insert into privado.auditoria_coluna_sensivel (entidade, coluna, fonte) values
  ('solicitacao_suporte', 'titulo', 'sessao_p05'),
  ('solicitacao_suporte', 'descricao', 'sessao_p05'),
  ('solicitacao_suporte_comentario', 'texto', 'sessao_p05')
on conflict (entidade, coluna) do nothing;


-- =============================================================================
-- 3. RLS e grants: leitura por política, escrita só pelas funções
-- =============================================================================

alter table public.solicitacao_suporte enable row level security;
alter table public.solicitacao_suporte_comentario enable row level security;
revoke all on table public.solicitacao_suporte from public, anon, authenticated, service_role;
revoke all on table public.solicitacao_suporte_comentario from public, anon, authenticated, service_role;
grant select on public.solicitacao_suporte to authenticated;
grant select on public.solicitacao_suporte_comentario to authenticated;

drop policy if exists ler on public.solicitacao_suporte;
create policy ler on public.solicitacao_suporte for select to authenticated
  using (aberta_por = (select auth.uid())
         or (select privado.tem_papel('coordenacao'))
         or (select privado.tem_papel('diretoria')));

-- O histórico segue a solicitação: o subselect passa pela política acima.
drop policy if exists ler on public.solicitacao_suporte_comentario;
create policy ler on public.solicitacao_suporte_comentario for select to authenticated
  using (exists (select 1 from public.solicitacao_suporte s where s.id = solicitacao_id));

-- Mesma regra das demais tabelas (0007 e 0066b): papel com MFA obrigatório só lê em AAL2.
drop policy if exists exige_mfa_do_perfil on public.solicitacao_suporte;
create policy exige_mfa_do_perfil on public.solicitacao_suporte as restrictive for all to authenticated
  using ((select privado.aal2())
         or not ((select privado.tem_papel('enfermeira')) or (select privado.tem_papel('financeiro'))
                 or (select privado.tem_papel('coordenacao')) or (select privado.tem_papel('diretoria'))
                 or (select privado.tem_papel('contadora'))))
  with check ((select privado.aal2())
              or not ((select privado.tem_papel('enfermeira')) or (select privado.tem_papel('financeiro'))
                      or (select privado.tem_papel('coordenacao')) or (select privado.tem_papel('diretoria'))
                      or (select privado.tem_papel('contadora'))));
drop policy if exists exige_mfa_do_perfil on public.solicitacao_suporte_comentario;
create policy exige_mfa_do_perfil on public.solicitacao_suporte_comentario as restrictive for all to authenticated
  using ((select privado.aal2())
         or not ((select privado.tem_papel('enfermeira')) or (select privado.tem_papel('financeiro'))
                 or (select privado.tem_papel('coordenacao')) or (select privado.tem_papel('diretoria'))
                 or (select privado.tem_papel('contadora'))))
  with check ((select privado.aal2())
              or not ((select privado.tem_papel('enfermeira')) or (select privado.tem_papel('financeiro'))
                      or (select privado.tem_papel('coordenacao')) or (select privado.tem_papel('diretoria'))
                      or (select privado.tem_papel('contadora'))));


-- =============================================================================
-- 4. Funções de apoio (privado, sem grant)
-- =============================================================================

create or replace function privado.solicitacao_recusar(codigo text, detalhe text default null) returns void
  language plpgsql
  volatile
  set search_path = ''
  as $$
begin
  raise exception 'solicitacao:% %', solicitacao_recusar.codigo, coalesce(solicitacao_recusar.detalhe, '')
    using errcode = 'P0001';
end;
$$;
comment on function privado.solicitacao_recusar(text, text) is '[0089] Recusa de negócio da caixa de solicitações: erro P0001 com a mensagem "solicitacao:<código> <detalhe>", que a tela troca por uma frase. Sem texto da pessoa no detalhe. Sem grant.';

-- parametro.solicitacoes_suporte, ou recusa: sem ele os limites e os avisos não existem.
create or replace function privado.solicitacao_config() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v jsonb := privado.agente_parametro('solicitacoes_suporte');
begin
  if v is null or pg_catalog.jsonb_typeof(v) <> 'object' then
    perform privado.solicitacao_recusar('parametro_ausente');
  end if;
  return v;
end;
$$;
comment on function privado.solicitacao_config() is '[0089] parametro.solicitacoes_suporte como objeto; recusa se faltar. Sem grant.';

-- Inteiro positivo de uma chave do parâmetro, ou recusa.
create or replace function privado.solicitacao_limite(chave text) returns integer
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v jsonb := privado.solicitacao_config() -> solicitacao_limite.chave;
begin
  if pg_catalog.jsonb_typeof(v) is distinct from 'number' or (v #>> '{}') !~ '^[0-9]{1,6}$' or (v #>> '{}')::integer < 1 then
    perform privado.solicitacao_recusar('parametro_incompleto');
  end if;
  return (v #>> '{}')::integer;
end;
$$;
comment on function privado.solicitacao_limite(text) is '[0089] Limite numérico de parametro.solicitacoes_suporte (inteiro de 1 a 999999), ou recusa. Sem grant.';

-- Texto livre: em branco ou grande demais recusa; CPF e cartão saem mascarados.
create or replace function privado.solicitacao_texto(texto text, chave_limite text, codigo text) returns text
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_t text := nullif(pg_catalog.btrim(solicitacao_texto.texto), '');
begin
  if v_t is null then
    perform privado.solicitacao_recusar(solicitacao_texto.codigo || '_vazio');
  end if;
  if pg_catalog.char_length(v_t) > privado.solicitacao_limite(solicitacao_texto.chave_limite) then
    perform privado.solicitacao_recusar(solicitacao_texto.codigo || '_grande');
  end if;
  return privado.mascarar_documentos(v_t);
end;
$$;
comment on function privado.solicitacao_texto(text, text, text) is '[0089] Texto de solicitação ou comentário: sem espaços nas pontas, recusa em branco ou acima do limite do parâmetro, e mascara CPF e cartão. Sem grant.';

-- Quem lê as solicitações de todos.
create or replace function privado.solicitacao_ve_todas() returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select privado.tem_papel('coordenacao') or privado.tem_papel('diretoria')
$$;
comment on function privado.solicitacao_ve_todas() is '[0089] Verdadeiro para coordenação e diretoria. Sem grant.';

-- Aviso interno, sempre para o outro lado de quem agiu e sem o texto da
-- solicitação. Quem agiu e não abriu: avisa quem abriu. Quem abriu agiu: avisa
-- quem respondeu por último, ou, se ninguém respondeu, a diretoria.
create or replace function privado.solicitacao_avisar(p_id uuid, p_tipo text) returns void
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_s      public.solicitacao_suporte;
  v_cfg    jsonb := privado.solicitacao_config();
  v_aviso  jsonb := v_cfg #> array['avisos', solicitacao_avisar.p_tipo];
  v_canais text[];
  v_para   uuid;
  v_papel  public.papel_usuario;
begin
  if v_aviso is null or nullif(v_aviso ->> 'titulo', '') is null or nullif(v_aviso ->> 'corpo', '') is null then
    perform privado.solicitacao_recusar('parametro_incompleto');
  end if;
  select s.* into v_s from public.solicitacao_suporte s where s.id = solicitacao_avisar.p_id;
  if not found then
    return;
  end if;

  if auth.uid() is distinct from v_s.aberta_por then
    v_para := v_s.aberta_por;
  elsif v_s.respondida_por is not null and v_s.respondida_por <> v_s.aberta_por then
    v_para := v_s.respondida_por;
  else
    v_papel := 'diretoria';
  end if;

  select coalesce(pg_catalog.array_agg(x.canal), array['app'])
    into v_canais
    from pg_catalog.jsonb_array_elements_text(
           case when pg_catalog.jsonb_typeof(v_cfg -> 'canais') = 'array' then v_cfg -> 'canais' else '[]'::jsonb end
         ) as x(canal)
   where x.canal in ('app', 'push', 'whatsapp_interno', 'email');

  insert into public.notificacao (usuario_id, papel, prioridade, titulo, corpo, link, canais, criado_por)
  values (v_para, v_papel,
          case when v_s.prioridade = 'alta' then 'alta'::public.prioridade else 'normal'::public.prioridade end,
          v_aviso ->> 'titulo', v_aviso ->> 'corpo',
          '/mais/solicitacoes/' || v_s.id::text, v_canais, auth.uid());
end;
$$;
comment on function privado.solicitacao_avisar(uuid, text) is '[0089] Aviso interno da caixa de solicitações (tipo nova, comentario ou estado), com o texto de parametro.solicitacoes_suporte e sem o título nem a descrição. Vai para o outro lado de quem agiu. Sem grant.';


-- =============================================================================
-- 5. Funções de api
-- =============================================================================

-- Lista: a diretoria e a coordenação recebem todas, os demais só as que abriram.
-- Os nomes saem por aqui porque quem abre não lê o perfil dos colegas.
create or replace function api.solicitacoes_suporte(p_estado public.estado_solicitacao_suporte default null) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_uid    uuid := auth.uid();
  v_todas  boolean;
  v_max    integer;
  v_cfg    jsonb;
  v_itens  jsonb;
  v_conta  jsonb;
  v_total  integer;
begin
  perform privado.autorizar(array['comercial', 'financeiro', 'marketing', 'coordenacao', 'diretoria', 'enfermeira', 'contadora']::public.papel_usuario[], false);
  v_cfg := privado.solicitacao_config();
  v_max := privado.solicitacao_limite('lista_max');
  v_todas := privado.solicitacao_ve_todas();

  select pg_catalog.jsonb_build_object(
           'aberta', pg_catalog.count(*) filter (where s.estado = 'aberta'),
           'aguardando', pg_catalog.count(*) filter (where s.estado = 'aguardando'),
           'resolvida', pg_catalog.count(*) filter (where s.estado = 'resolvida'))
    into v_conta
    from public.solicitacao_suporte s
   where v_todas or s.aberta_por = v_uid;

  v_total := case when p_estado is null
                  then (v_conta ->> 'aberta')::integer + (v_conta ->> 'aguardando')::integer + (v_conta ->> 'resolvida')::integer
                  else (v_conta ->> p_estado::text)::integer end;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', x.id, 'titulo', x.titulo, 'estado', x.estado, 'prioridade', x.prioridade,
           'tela_origem', x.tela_origem, 'criado_em', x.criado_em, 'atualizado_em', x.atualizado_em,
           'resolvida_em', x.resolvida_em,
           'aberta_por', x.aberta_por, 'aberta_por_nome', x.aberta_nome,
           'respondida_por_nome', x.respondida_nome,
           'comentarios', x.comentarios, 'minha', x.aberta_por = v_uid)
           order by (x.estado = 'resolvida'), x.prioridade desc, x.atualizado_em desc), '[]'::jsonb)
    into v_itens
    from (select s.*, pa.nome as aberta_nome, pr.nome as respondida_nome,
                 (select pg_catalog.count(*)::integer from public.solicitacao_suporte_comentario c
                   where c.solicitacao_id = s.id and c.texto is not null) as comentarios
            from public.solicitacao_suporte s
            join public.perfil pa on pa.id = s.aberta_por
            left join public.perfil pr on pr.id = s.respondida_por
           where (v_todas or s.aberta_por = v_uid)
             and (p_estado is null or s.estado = p_estado)
           order by (s.estado = 'resolvida'), s.prioridade desc, s.atualizado_em desc
           limit v_max) x;

  return pg_catalog.jsonb_build_object(
    've_todas', v_todas,
    'pode_mudar_estado', privado.tem_papel('diretoria'),
    'contagem', v_conta,
    'truncada', v_total > v_max,
    'itens', v_itens,
    'limites', pg_catalog.jsonb_build_object(
      'titulo_max', v_cfg -> 'titulo_max', 'descricao_max', v_cfg -> 'descricao_max',
      'comentario_max', v_cfg -> 'comentario_max', 'tela_max', v_cfg -> 'tela_max'));
end;
$$;
comment on function api.solicitacoes_suporte(public.estado_solicitacao_suporte) is '[0089] Lista da caixa de solicitações, com a contagem por estado e os limites de tamanho. Diretoria e coordenação veem todas; os demais papéis só as que abriram. Sem a descrição. Devolve truncada=true quando o filtro tem mais itens que lista_max. AAL pela regra do perfil.';

create or replace function api.solicitacao_suporte(p_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_uid   uuid := auth.uid();
  v_s     public.solicitacao_suporte;
  v_cfg   jsonb;
  v_hist  jsonb;
  v_dir   boolean;
begin
  perform privado.autorizar(array['comercial', 'financeiro', 'marketing', 'coordenacao', 'diretoria', 'enfermeira', 'contadora']::public.papel_usuario[], false);
  v_cfg := privado.solicitacao_config();
  select s.* into v_s from public.solicitacao_suporte s where s.id = p_id;
  if not found or not (privado.solicitacao_ve_todas() or v_s.aberta_por = v_uid) then
    raise exception 'solicitacao:nao_encontrada' using errcode = 'P0002';
  end if;
  v_dir := privado.tem_papel('diretoria');

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', c.id, 'autor_id', c.autor_id, 'autor_nome', pe.nome, 'texto', c.texto,
           'estado_para', c.estado_para, 'criado_em', c.criado_em, 'meu', c.autor_id = v_uid)
           order by c.criado_em, c.id), '[]'::jsonb)
    into v_hist
    from public.solicitacao_suporte_comentario c
    join public.perfil pe on pe.id = c.autor_id
   where c.solicitacao_id = v_s.id;

  return pg_catalog.jsonb_build_object(
    'solicitacao', pg_catalog.jsonb_build_object(
      'id', v_s.id, 'titulo', v_s.titulo, 'descricao', v_s.descricao, 'estado', v_s.estado,
      'prioridade', v_s.prioridade, 'tela_origem', v_s.tela_origem,
      'criado_em', v_s.criado_em, 'atualizado_em', v_s.atualizado_em, 'resolvida_em', v_s.resolvida_em,
      'aberta_por', v_s.aberta_por,
      'aberta_por_nome', (select pe.nome from public.perfil pe where pe.id = v_s.aberta_por),
      'respondida_por_nome', (select pe.nome from public.perfil pe where pe.id = v_s.respondida_por),
      'minha', v_s.aberta_por = v_uid),
    'comentarios', v_hist,
    'pode_comentar', v_s.estado <> 'resolvida',
    'pode_mudar_estado', v_dir,
    'pode_reabrir', v_s.estado = 'resolvida' and not v_dir and v_s.aberta_por = v_uid,
    'limites', pg_catalog.jsonb_build_object('comentario_max', v_cfg -> 'comentario_max'));
end;
$$;
comment on function api.solicitacao_suporte(uuid) is '[0089] Uma solicitação com o histórico de comentários e de mudanças de estado, e o que quem chama pode fazer nela. Recusa (P0002) se não existe ou se não é de quem pede e a pessoa não é da diretoria nem da coordenação.';

create or replace function api.abrir_solicitacao_suporte(
  p_titulo text,
  p_descricao text,
  p_tela_origem text default null,
  p_prioridade public.prioridade_solicitacao_suporte default 'normal') returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_uid    uuid := auth.uid();
  v_titulo text;
  v_desc   text;
  v_tela   text := nullif(pg_catalog.btrim(p_tela_origem), '');
  v_id     uuid;
begin
  perform privado.autorizar(array['comercial', 'financeiro', 'marketing', 'coordenacao', 'diretoria', 'enfermeira', 'contadora']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  v_titulo := privado.solicitacao_texto(p_titulo, 'titulo_max', 'titulo');
  v_desc := privado.solicitacao_texto(p_descricao, 'descricao_max', 'descricao');
  if p_prioridade is null then
    perform privado.solicitacao_recusar('prioridade_invalida');
  end if;
  if v_tela is not null and (v_tela not like '/%' or v_tela like '//%'
                             or pg_catalog.char_length(v_tela) > privado.solicitacao_limite('tela_max')) then
    perform privado.solicitacao_recusar('tela_invalida');
  end if;

  insert into public.solicitacao_suporte (titulo, descricao, tela_origem, prioridade, aberta_por, criado_por)
  values (v_titulo, v_desc, v_tela, p_prioridade, v_uid, v_uid)
  returning id into v_id;
  perform privado.solicitacao_avisar(v_id, 'nova');
  return pg_catalog.jsonb_build_object('ok', true, 'id', v_id);
end;
$$;
comment on function api.abrir_solicitacao_suporte(text, text, text, public.prioridade_solicitacao_suporte) is '[0089] Abre uma solicitação no estado aberta e avisa a diretoria. Todos os papéis da equipe. Título e descrição em branco ou acima do limite do parâmetro são recusados (solicitacao:titulo_vazio, titulo_grande, descricao_vazio, descricao_grande); a tela de origem é um caminho que começa com uma barra só (tela_invalida). CPF e cartão saem mascarados.';

create or replace function api.comentar_solicitacao_suporte(p_id uuid, p_texto text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_uid uuid := auth.uid();
  v_s   public.solicitacao_suporte;
  v_t   text;
begin
  perform privado.autorizar(array['comercial', 'financeiro', 'marketing', 'coordenacao', 'diretoria', 'enfermeira', 'contadora']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select s.* into v_s from public.solicitacao_suporte s where s.id = p_id for update;
  if not found or not (privado.solicitacao_ve_todas() or v_s.aberta_por = v_uid) then
    raise exception 'solicitacao:nao_encontrada' using errcode = 'P0002';
  end if;
  v_t := privado.solicitacao_texto(p_texto, 'comentario_max', 'comentario');
  if v_s.estado = 'resolvida' then
    perform privado.solicitacao_recusar('resolvida');
  end if;

  insert into public.solicitacao_suporte_comentario (solicitacao_id, autor_id, texto, criado_por)
  values (v_s.id, v_uid, v_t, v_uid);
  -- atualizado_em sobe junto, para a lista mostrar o que mexeu por último
  update public.solicitacao_suporte s
     set respondida_por = case when v_uid <> s.aberta_por and privado.tem_papel('diretoria') then v_uid else s.respondida_por end,
         atualizado_em = pg_catalog.now()
   where s.id = v_s.id;
  perform privado.solicitacao_avisar(v_s.id, 'comentario');
  return pg_catalog.jsonb_build_object('ok', true, 'id', v_s.id);
end;
$$;
comment on function api.comentar_solicitacao_suporte(uuid, text) is '[0089] Acrescenta um comentário e avisa o outro lado. Quem abriu, a coordenação e a diretoria comentam; solicitação resolvida não recebe comentário (reabra antes: solicitacao:resolvida). Recusas: nao_encontrada (P0002), comentario_vazio, comentario_grande.';

create or replace function api.mudar_estado_solicitacao_suporte(
  p_id uuid,
  p_estado public.estado_solicitacao_suporte,
  p_texto text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_uid uuid := auth.uid();
  v_s   public.solicitacao_suporte;
  v_t   text := nullif(pg_catalog.btrim(p_texto), '');
begin
  perform privado.autorizar(array['comercial', 'financeiro', 'marketing', 'coordenacao', 'diretoria', 'enfermeira', 'contadora']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select s.* into v_s from public.solicitacao_suporte s where s.id = p_id for update;
  if not found or not (privado.solicitacao_ve_todas() or v_s.aberta_por = v_uid) then
    raise exception 'solicitacao:nao_encontrada' using errcode = 'P0002';
  end if;
  if p_estado is null then
    perform privado.solicitacao_recusar('estado_invalido');
  end if;

  -- a diretoria muda para qualquer estado; quem abriu só reabre a resolvida
  if not (privado.tem_papel('diretoria')
          or (v_s.aberta_por = v_uid and v_s.estado = 'resolvida' and p_estado = 'aberta')) then
    perform privado.solicitacao_recusar('sem_permissao');
  end if;
  if v_s.estado = p_estado then
    return pg_catalog.jsonb_build_object('ok', true, 'id', v_s.id, 'estado', v_s.estado, 'alterado', false);
  end if;
  if v_t is not null then
    v_t := privado.solicitacao_texto(v_t, 'comentario_max', 'comentario');
  end if;

  update public.solicitacao_suporte s
     set estado = p_estado,
         resolvida_em = case when p_estado = 'resolvida' then pg_catalog.now() else null end,
         respondida_por = case when v_uid <> s.aberta_por and privado.tem_papel('diretoria') then v_uid else s.respondida_por end,
         atualizado_em = pg_catalog.now()
   where s.id = v_s.id;
  insert into public.solicitacao_suporte_comentario (solicitacao_id, autor_id, texto, estado_para, criado_por)
  values (v_s.id, v_uid, v_t, p_estado, v_uid);
  perform privado.solicitacao_avisar(v_s.id, 'estado');
  return pg_catalog.jsonb_build_object('ok', true, 'id', v_s.id, 'estado', p_estado, 'alterado', true);
end;
$$;
comment on function api.mudar_estado_solicitacao_suporte(uuid, public.estado_solicitacao_suporte, text) is '[0089] Muda o estado e grava a mudança no histórico, com um texto opcional, e avisa o outro lado. A diretoria muda para qualquer estado; quem abriu só reabre a resolvida (resolvida para aberta); a coordenação e os demais papéis não mudam (solicitacao:sem_permissao). Mesmo estado não grava nada (alterado = false).';


-- =============================================================================
-- 6. Grants (execute padrão para public é revogado em todo schema)
-- =============================================================================

revoke execute on function privado.solicitacao_guardar()                              from public, anon, authenticated, service_role;
revoke execute on function privado.solicitacao_historico_fixo()                       from public, anon, authenticated, service_role;
revoke execute on function privado.solicitacao_recusar(text, text)                    from public, anon, authenticated, service_role;
revoke execute on function privado.solicitacao_config()                               from public, anon, authenticated, service_role;
revoke execute on function privado.solicitacao_limite(text)                           from public, anon, authenticated, service_role;
revoke execute on function privado.solicitacao_texto(text, text, text)                from public, anon, authenticated, service_role;
revoke execute on function privado.solicitacao_ve_todas()                             from public, anon, authenticated, service_role;
revoke execute on function privado.solicitacao_avisar(uuid, text)                     from public, anon, authenticated, service_role;

revoke execute on function api.solicitacoes_suporte(public.estado_solicitacao_suporte) from public, anon, service_role;
revoke execute on function api.solicitacao_suporte(uuid)                               from public, anon, service_role;
revoke execute on function api.abrir_solicitacao_suporte(text, text, text, public.prioridade_solicitacao_suporte) from public, anon, service_role;
revoke execute on function api.comentar_solicitacao_suporte(uuid, text)                from public, anon, service_role;
revoke execute on function api.mudar_estado_solicitacao_suporte(uuid, public.estado_solicitacao_suporte, text) from public, anon, service_role;
grant execute on function api.solicitacoes_suporte(public.estado_solicitacao_suporte)  to authenticated;
grant execute on function api.solicitacao_suporte(uuid)                                to authenticated;
grant execute on function api.abrir_solicitacao_suporte(text, text, text, public.prioridade_solicitacao_suporte) to authenticated;
grant execute on function api.comentar_solicitacao_suporte(uuid, text)                 to authenticated;
grant execute on function api.mudar_estado_solicitacao_suporte(uuid, public.estado_solicitacao_suporte, text) to authenticated;
