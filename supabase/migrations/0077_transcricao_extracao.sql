-- =============================================================================
-- 0077_transcricao_extracao.sql · R6, ações 15, 16 e 17 (PRD v4.8: D-30, 6.3,
-- 6.5, 6.8, 13, 21.3, L-06)
--
-- Transcrição das reuniões online e extração de dados como sugestão.
--
--   1. public.consulta_prenatal_transcricao: o texto da consulta pré-natal
--      (a sessão de orientação já tem sessao_venda_gravacao). Assistencial:
--      sem grant, sem política, leitura só por api.prenatal_transcricao, com
--      log e AAL2.
--   2. public.sugestao_extracao: o que a IA propôs a partir de uma
--      transcrição. NUNCA é a ficha: nenhuma função daqui escreve em
--      consulta_prenatal, familia ou bebe. A confirmação só muda o status; o
--      valor entra na ficha pelo mesmo caminho de quem digita o campo
--      (api.prenatal_salvar_campo, pela entrevista).
--   3. Parâmetros: transcricao_extracao_ativa (falso até a aprovação escrita
--      da controladora, L-06) e transcricao_extracao_campos (endereços
--      "bloco.campo" do DOC 1 que a extração pode sugerir).
--   4. A idade gestacional nunca vira sugestão: só entram campos do DOC 1
--      vigente dos tipos texto, texto_longo, data e opcao_unica; campo
--      automático (a IG) fica de fora mesmo que alguém o ponha na lista.
--   5. Na entrevista pré-natal a coordenação vê e decide também a sugestão
--      que veio da sessão de orientação conduzida por outra pessoa (PRD 6.3:
--      "a coordenadora (ou quem conduziu a reunião) confirma"). O trecho, que
--      é texto da transcrição, só vai para quem conduziu e para a diretoria
--      (PRD 13, sessão gravada).
--   6. Transcrição apagada apaga as sugestões dela; transcrição trocada apaga
--      as pendentes. A eliminação a pedido do titular apaga as duas tabelas.
--
-- Idempotente: pode ser colada de novo no SQL Editor.
-- =============================================================================

-- 1. Tipo e tabelas ------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_catalog.pg_type t join pg_catalog.pg_namespace n on n.oid = t.typnamespace
                 where n.nspname = 'public' and t.typname = 'status_sugestao') then
    create type public.status_sugestao as enum ('pendente', 'confirmada', 'corrigida', 'descartada');
  end if;
end;
$$;
comment on type public.status_sugestao is '[v4.8] Estado de uma sugestão da extração por IA (PRD 6.3): pendente até uma pessoa confirmar, corrigir ou descartar.';

create table if not exists public.consulta_prenatal_transcricao (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  criado_por uuid references public.perfil(id),
  consulta_prenatal_id uuid not null unique references public.consulta_prenatal(id) on delete cascade,
  transcricao text,
  origem text not null default 'colada' check (origem in ('colada', 'arquivo'))
);
comment on table public.consulta_prenatal_transcricao is '[v4.8] D-30: transcrição em texto da consulta pré-natal (Gemini da conta Google da cliente; sem áudio). Mesmo desenho de sessao_venda_gravacao, separada da consulta. Assistencial: sem select direto, leitura por api.prenatal_transcricao, com log e AAL2 (PRD 6.5, 13).';
create index if not exists consulta_prenatal_transcricao_criado_por_idx on public.consulta_prenatal_transcricao (criado_por);

create table if not exists public.sugestao_extracao (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  criado_por uuid references public.perfil(id),
  familia_id uuid not null references public.familia(id),
  sessao_venda_id uuid references public.sessao_venda(id) on delete cascade,
  consulta_prenatal_id uuid references public.consulta_prenatal(id) on delete cascade,
  campo text not null,
  valor_sugerido text not null,
  trecho text,
  status public.status_sugestao not null default 'pendente',
  decidido_por uuid references public.perfil(id),
  decidido_em timestamptz,
  check ((sessao_venda_id is null) <> (consulta_prenatal_id is null))
);
comment on table public.sugestao_extracao is '[v4.8] D-30: valor que a IA propôs a partir de uma transcrição (PRD 6.3). Nunca é a ficha: só vira dado quando uma pessoa confirma, e a gravação passa pela função de quem digita o campo. Leitura como a da transcrição de origem, só por api.sugestoes_extracao, com log.';
comment on column public.sugestao_extracao.familia_id is 'Cópia da família na hora da busca. A família que vale é a da reunião de origem (a sessão muda de família numa mesclagem): leitura e decisão usam a da reunião.';
comment on column public.sugestao_extracao.campo is 'Endereço "bloco.campo" do DOC 1, da lista de parametro.transcricao_extracao_campos.';
comment on column public.sugestao_extracao.trecho is 'Frase da transcrição que sustenta o valor.';
create index if not exists sugestao_extracao_familia_idx on public.sugestao_extracao (familia_id, status);
create index if not exists sugestao_extracao_sessao_idx on public.sugestao_extracao (sessao_venda_id);
create index if not exists sugestao_extracao_consulta_idx on public.sugestao_extracao (consulta_prenatal_id);
create index if not exists sugestao_extracao_criado_por_idx on public.sugestao_extracao (criado_por);
create index if not exists sugestao_extracao_decidido_por_idx on public.sugestao_extracao (decidido_por);

drop trigger if exists tocar_atualizado_em on public.consulta_prenatal_transcricao;
create trigger tocar_atualizado_em before update on public.consulta_prenatal_transcricao
  for each row execute function privado.tocar_atualizado_em();
drop trigger if exists tocar_atualizado_em on public.sugestao_extracao;
create trigger tocar_atualizado_em before update on public.sugestao_extracao
  for each row execute function privado.tocar_atualizado_em();

drop trigger if exists auditar on public.consulta_prenatal_transcricao;
create trigger auditar after insert or update or delete on public.consulta_prenatal_transcricao
  for each row execute function privado.auditar('id');
drop trigger if exists auditar on public.sugestao_extracao;
create trigger auditar after insert or update or delete on public.sugestao_extracao
  for each row execute function privado.auditar('id');

-- O log prova a mudança sem copiar o texto (PRD 13).
insert into privado.auditoria_coluna_sensivel (entidade, coluna, fonte) values
  ('consulta_prenatal_transcricao', 'transcricao', 'prd_13'),
  ('sugestao_extracao', 'valor_sugerido', 'prd_13'),
  ('sugestao_extracao', 'trecho', 'prd_13')
on conflict do nothing;

-- RLS ligada, sem política e sem grant: ninguém lê nem grava pela tabela.
alter table public.consulta_prenatal_transcricao enable row level security;
alter table public.sugestao_extracao enable row level security;
revoke all on public.consulta_prenatal_transcricao from public, anon, authenticated, service_role;
revoke all on public.sugestao_extracao from public, anon, authenticated, service_role;

-- 2. Parâmetros ----------------------------------------------------------------
insert into public.parametro (chave, valor, descricao) values
  ('transcricao_extracao_ativa', 'false',
   '[v4.8] PRD 6.3, 21.3 e L-06: busca de dados na transcrição das reuniões por IA. Mandar a transcrição a um provedor de IA é envio de dado a terceiro: só liga com a aprovação escrita da controladora. Desligada, a tela mostra a transcrição e nenhuma sugestão.'),
  ('transcricao_extracao_campos', '["C.sexo_do_bebe","C.nome_do_bebe","B.data_provavel_do_parto","C.endereco_completo","A.como_chegou"]',
   '[v4.8] PRD 6.3: campos da entrevista pré-natal (DOC 1) que a extração pode sugerir, como "bloco.campo". Nenhum campo clínico entra sem aprovação da Edilaine. A idade gestacional nunca entra: é calculada pela DPP.')
on conflict (chave) do nothing;

-- 3. Funções internas ----------------------------------------------------------
create or replace function privado.extracao_ativa() returns boolean
  language sql
  stable
  set search_path = ''
  as $$
  select coalesce(privado.venda_parametro('transcricao_extracao_ativa') = 'true'::jsonb, false)
$$;
comment on function privado.extracao_ativa() is '[0077] parametro.transcricao_extracao_ativa; falso quando ausente ou com outro valor (L-06). Sem grant.';

-- Os campos que a extração pode sugerir: a lista do parâmetro cruzada com o
-- DOC 1 vigente. Rótulo, tipo e opções vêm do instrumento aprovado, nunca do
-- código. Campo automático (idade gestacional), numérico, de múltipla escolha
-- ou de bloco por bebê não entra.
create or replace function privado.extracao_campos() returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'campo', x.endereco,
           'bloco', b.valor ->> 'id',
           'id', c.valor ->> 'id',
           'rotulo', c.valor ->> 'rotulo',
           'tipo', c.valor ->> 'tipo',
           'opcoes', coalesce(c.valor -> 'opcoes', '[]'::jsonb)) order by x.n), '[]'::jsonb)
  from pg_catalog.jsonb_array_elements_text(
         case when pg_catalog.jsonb_typeof(privado.venda_parametro('transcricao_extracao_campos')) = 'array'
              then privado.venda_parametro('transcricao_extracao_campos') else '[]'::jsonb end
       ) with ordinality as x(endereco, n)
  cross join lateral (
    select i.definicao from public.instrumento i
    where i.codigo = 'DOC1_ENTREVISTA' and i.vigente
    order by i.criado_em desc, i.id limit 1) d
  cross join lateral pg_catalog.jsonb_array_elements(d.definicao -> 'blocos') as b(valor)
  cross join lateral pg_catalog.jsonb_array_elements(b.valor -> 'campos') as c(valor)
  where x.endereco = (b.valor ->> 'id') || '.' || (c.valor ->> 'id')
    and c.valor ->> 'tipo' in ('texto', 'texto_longo', 'data', 'opcao_unica')
    and not coalesce((b.valor ->> 'repete_por_bebe')::boolean, false)
$$;
comment on function privado.extracao_campos() is '[0077] Campos que a extração pode sugerir: parametro.transcricao_extracao_campos cruzado com o DOC 1 vigente (rótulo, tipo e opções do instrumento). Só texto, texto_longo, data e opcao_unica: a idade gestacional (automático) nunca entra. Sem grant.';

-- Confere quem pede, como a transcrição de origem, e devolve a família.
create or replace function privado.extracao_pode(sessao_venda_id uuid, consulta_prenatal_id uuid) returns uuid
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_s       public.sessao_venda;
  v_familia uuid;
begin
  -- papel antes de olhar argumento: conta sem papel recebe 42501 (pgTAP 053, 066)
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  if (extracao_pode.sessao_venda_id is null) = (extracao_pode.consulta_prenatal_id is null) then
    perform privado.venda_recusar('dados_obrigatorios', 'sessao_venda_id ou consulta_prenatal_id');
  end if;
  if extracao_pode.sessao_venda_id is not null then
    perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
    v_s := privado.venda_pode_gravacao(extracao_pode.sessao_venda_id);
    return v_s.familia_id;
  end if;
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  select cp.familia_id into v_familia from public.consulta_prenatal cp where cp.id = extracao_pode.consulta_prenatal_id;
  if not found then
    perform privado.operacao_recusar('sem_consulta');
  end if;
  return v_familia;
end;
$$;
comment on function privado.extracao_pode(uuid, uuid) is '[0077] Permissão da transcrição de origem (PRD 6.3, 13): sessão de orientação, quem conduziu e a diretoria; consulta pré-natal, coordenação e diretoria. Sempre AAL2. Devolve a família. Sem grant.';

-- Transcrição apagada leva as sugestões dela; transcrição trocada leva as
-- pendentes (o trecho citado não existe mais no texto novo).
create or replace function privado.extracao_limpar() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare
  v_tudo boolean;
begin
  -- sem a transcrição somem todas; com texto novo, só as pendentes
  if tg_op = 'DELETE' then
    v_tudo := true;
  elsif new.transcricao is null then
    v_tudo := true;
  elsif new.transcricao is distinct from old.transcricao then
    v_tudo := false;
  else
    return null;
  end if;
  if tg_table_name = 'sessao_venda_gravacao' then
    delete from public.sugestao_extracao s
     where s.sessao_venda_id = old.sessao_id and (v_tudo or s.status = 'pendente');
  else
    delete from public.sugestao_extracao s
     where s.consulta_prenatal_id = old.consulta_prenatal_id and (v_tudo or s.status = 'pendente');
  end if;
  return null;
end;
$$;
comment on function privado.extracao_limpar() is '[0077] Gatilho de sessao_venda_gravacao e de consulta_prenatal_transcricao: sem a transcrição (consentimento retirado, eliminação do titular), as sugestões dela somem; com texto novo, somem as pendentes. Sem grant.';

drop trigger if exists extracao_limpar on public.sessao_venda_gravacao;
create trigger extracao_limpar after update of transcricao or delete on public.sessao_venda_gravacao
  for each row execute function privado.extracao_limpar();
drop trigger if exists extracao_limpar on public.consulta_prenatal_transcricao;
create trigger extracao_limpar after update of transcricao or delete on public.consulta_prenatal_transcricao
  for each row execute function privado.extracao_limpar();

-- 4. Transcrição da consulta pré-natal -----------------------------------------
create or replace function api.prenatal_transcricao(consulta_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_t public.consulta_prenatal_transcricao;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if not exists (select 1 from public.consulta_prenatal cp where cp.id = prenatal_transcricao.consulta_id) then
    perform privado.operacao_recusar('sem_consulta');
  end if;

  -- a leitura vai para o log antes de qualquer devolução
  perform privado.registrar_leitura(
    'consulta_prenatal_transcricao',
    prenatal_transcricao.consulta_id::text,
    pg_catalog.jsonb_build_object('funcao', 'api.prenatal_transcricao', 'consulta_prenatal_id', prenatal_transcricao.consulta_id));

  select t.* into v_t from public.consulta_prenatal_transcricao t
  where t.consulta_prenatal_id = prenatal_transcricao.consulta_id;
  if not found then
    return null;
  end if;
  return pg_catalog.jsonb_build_object(
    'consulta_prenatal_id', v_t.consulta_prenatal_id,
    'transcricao', v_t.transcricao,
    'origem', v_t.origem,
    'atualizado_em', v_t.atualizado_em);
end;
$$;
comment on function api.prenatal_transcricao(uuid) is '[v4.8, D-30] Única leitura de consulta_prenatal_transcricao: coordenação e diretoria, AAL2, grava a leitura no log antes de devolver (PRD 6.5, 13).';

create or replace function api.registrar_transcricao_prenatal(
  consulta_id uuid,
  transcricao text default null,
  origem      text default 'colada'
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_cp     public.consulta_prenatal;
  v_texto  text := nullif(pg_catalog.btrim(registrar_transcricao_prenatal.transcricao), '');
  v_origem text := case when registrar_transcricao_prenatal.origem = 'arquivo' then 'arquivo' else 'colada' end;
  v_max    numeric := privado.venda_numero('sessao_gravacao', 'transcricao_max_caracteres');
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select cp.* into v_cp from public.consulta_prenatal cp where cp.id = registrar_transcricao_prenatal.consulta_id;
  if not found then
    perform privado.operacao_recusar('sem_consulta');
  end if;
  if v_cp.status not in ('pendente', 'agendada', 'realizada') then
    perform privado.operacao_recusar('consulta_encerrada');
  end if;
  if v_texto is not null and v_max is not null and pg_catalog.length(v_texto) > v_max then
    perform privado.venda_recusar('transcricao_longa');
  end if;

  if v_texto is null then
    delete from public.consulta_prenatal_transcricao t where t.consulta_prenatal_id = v_cp.id;
  else
    insert into public.consulta_prenatal_transcricao (consulta_prenatal_id, transcricao, origem, criado_por)
    values (v_cp.id, v_texto, v_origem, auth.uid())
    on conflict (consulta_prenatal_id) do update
      set transcricao = excluded.transcricao, origem = excluded.origem;
  end if;

  perform privado.venda_log('consulta_prenatal_transcricao', 'consulta_prenatal', v_cp.id::text, null,
    pg_catalog.jsonb_build_object('transcricao', v_texto is not null, 'origem', v_origem));
  return pg_catalog.jsonb_build_object('ok', true, 'guardada', v_texto is not null);
end;
$$;
comment on function api.registrar_transcricao_prenatal(uuid, text, text) is '[v4.8, D-30] Guarda a transcrição em texto da consulta pré-natal (colada ou de arquivo): coordenação e diretoria, AAL2. Texto vazio apaga a transcrição e as sugestões dela. Limite de tamanho em parametro.sessao_gravacao. Log sem o texto.';

-- 5. Sugestões -----------------------------------------------------------------
create or replace function api.sugestoes_extracao(
  sessao_venda_id      uuid default null,
  consulta_prenatal_id uuid default null,
  familia_id           uuid default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_ativa     boolean := privado.extracao_ativa();
  v_diretoria boolean;
  v_lista     jsonb;
begin
  if sugestoes_extracao.familia_id is not null then
    -- Na entrevista pré-natal: as pendentes da família, da consulta e da
    -- sessão de orientação. A família é a da reunião de origem, não a coluna
    -- copiada na busca: a sessão muda de família numa mesclagem. O trecho da
    -- sessão é texto da transcrição dela e só vai para quem conduziu e para a
    -- diretoria (PRD 13); a coordenação recebe o campo e o valor (PRD 6.3).
    perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
    v_diretoria := privado.tem_papel('diretoria');
    if v_ativa then
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', s.id, 'campo', s.campo, 'valor', s.valor_sugerido,
               'trecho', case when s.consulta_prenatal_id is not null or v_diretoria
                                   or sv.conduzida_por is not distinct from auth.uid()
                              then s.trecho end,
               'status', s.status,
               'origem', case when s.sessao_venda_id is not null then 'sessao' else 'prenatal' end,
               'criado_em', s.criado_em, 'decidido_em', s.decidido_em) order by s.criado_em, s.id)
        into v_lista
      from public.sugestao_extracao s
      left join public.sessao_venda sv on sv.id = s.sessao_venda_id
      left join public.consulta_prenatal cp on cp.id = s.consulta_prenatal_id
      where coalesce(sv.familia_id, cp.familia_id) = sugestoes_extracao.familia_id and s.status = 'pendente';
    end if;
    -- só vai para o log a leitura que devolveu sugestão
    if v_lista is not null then
      perform privado.registrar_leitura('sugestao_extracao', sugestoes_extracao.familia_id::text,
        pg_catalog.jsonb_build_object('funcao', 'api.sugestoes_extracao', 'familia_id', sugestoes_extracao.familia_id));
    end if;
  else
    perform privado.extracao_pode(sugestoes_extracao.sessao_venda_id, sugestoes_extracao.consulta_prenatal_id);
    if v_ativa then
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', s.id, 'campo', s.campo, 'valor', s.valor_sugerido, 'trecho', s.trecho, 'status', s.status,
               'origem', case when s.sessao_venda_id is not null then 'sessao' else 'prenatal' end,
               'criado_em', s.criado_em, 'decidido_em', s.decidido_em) order by s.criado_em, s.id)
        into v_lista
      from public.sugestao_extracao s
      where (sugestoes_extracao.sessao_venda_id is not null and s.sessao_venda_id = sugestoes_extracao.sessao_venda_id)
         or (sugestoes_extracao.consulta_prenatal_id is not null and s.consulta_prenatal_id = sugestoes_extracao.consulta_prenatal_id);
    end if;
    if v_lista is not null then
      perform privado.registrar_leitura('sugestao_extracao',
        coalesce(sugestoes_extracao.sessao_venda_id, sugestoes_extracao.consulta_prenatal_id)::text,
        pg_catalog.jsonb_build_object('funcao', 'api.sugestoes_extracao',
          'sessao_venda_id', sugestoes_extracao.sessao_venda_id,
          'consulta_prenatal_id', sugestoes_extracao.consulta_prenatal_id));
    end if;
  end if;

  return pg_catalog.jsonb_build_object(
    'ativa', v_ativa,
    'campos', case when v_ativa then privado.extracao_campos() else '[]'::jsonb end,
    'sugestoes', coalesce(v_lista, '[]'::jsonb));
end;
$$;
comment on function api.sugestoes_extracao(uuid, uuid, uuid) is '[v4.8, D-30] Sugestões da extração de uma reunião (sessão de orientação ou consulta pré-natal) ou as pendentes de uma família, para a entrevista. Por reunião: permissão da transcrição de origem. Por família: coordenação e diretoria, e o trecho que veio da sessão de orientação só para quem a conduziu e para a diretoria (PRD 6.3, 13). AAL2; a leitura que devolve sugestão vai para o log. Com parametro.transcricao_extracao_ativa falso, devolve ativa = false e nenhuma sugestão.';

create or replace function api.registrar_sugestoes_extracao(
  sessao_venda_id      uuid default null,
  consulta_prenatal_id uuid default null,
  sugestoes            jsonb default '[]'::jsonb,
  modelo               text default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_familia uuid;
  v_n       integer;
begin
  v_familia := privado.extracao_pode(registrar_sugestoes_extracao.sessao_venda_id,
                                     registrar_sugestoes_extracao.consulta_prenatal_id);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if not privado.extracao_ativa() then
    perform privado.venda_recusar('extracao_desligada');
  end if;
  if registrar_sugestoes_extracao.sessao_venda_id is not null then
    if not exists (select 1 from public.sessao_venda_gravacao g
                   where g.sessao_id = registrar_sugestoes_extracao.sessao_venda_id
                     and g.consentimento_gravacao and g.transcricao is not null) then
      perform privado.venda_recusar('sem_transcricao');
    end if;
  elsif not exists (select 1 from public.consulta_prenatal_transcricao t
                    where t.consulta_prenatal_id = registrar_sugestoes_extracao.consulta_prenatal_id
                      and t.transcricao is not null) then
    perform privado.venda_recusar('sem_transcricao');
  end if;
  if pg_catalog.jsonb_typeof(registrar_sugestoes_extracao.sugestoes) is distinct from 'array' then
    perform privado.venda_recusar('sugestoes_invalidas');
  end if;

  -- busca nova troca as pendentes da mesma reunião; as já decididas ficam
  delete from public.sugestao_extracao s
   where s.status = 'pendente'
     and ((registrar_sugestoes_extracao.sessao_venda_id is not null
           and s.sessao_venda_id = registrar_sugestoes_extracao.sessao_venda_id)
       or (registrar_sugestoes_extracao.consulta_prenatal_id is not null
           and s.consulta_prenatal_id = registrar_sugestoes_extracao.consulta_prenatal_id));

  -- só campo da lista (nunca a idade gestacional), uma sugestão por campo,
  -- data em AAAA-MM-DD e opção que exista no instrumento
  insert into public.sugestao_extracao
    (familia_id, sessao_venda_id, consulta_prenatal_id, campo, valor_sugerido, trecho, criado_por)
  select distinct on (c.valor ->> 'campo')
         v_familia,
         registrar_sugestoes_extracao.sessao_venda_id,
         registrar_sugestoes_extracao.consulta_prenatal_id,
         c.valor ->> 'campo',
         pg_catalog.left(pg_catalog.btrim(s.valor ->> 'valor'), 500),
         nullif(pg_catalog.left(pg_catalog.btrim(coalesce(s.valor ->> 'trecho', '')), 500), ''),
         auth.uid()
  from pg_catalog.jsonb_array_elements(registrar_sugestoes_extracao.sugestoes) with ordinality as s(valor, n)
  join pg_catalog.jsonb_array_elements(privado.extracao_campos()) as c(valor)
    on c.valor ->> 'campo' = s.valor ->> 'campo'
  where pg_catalog.jsonb_typeof(s.valor -> 'valor') = 'string'
    and pg_catalog.btrim(s.valor ->> 'valor') <> ''
    and (c.valor ->> 'tipo' <> 'data'
         or pg_catalog.btrim(s.valor ->> 'valor') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$')
    and (c.valor ->> 'tipo' <> 'opcao_unica'
         or exists (select 1 from pg_catalog.jsonb_array_elements(c.valor -> 'opcoes') as o(valor)
                    where o.valor ->> 'valor' = pg_catalog.btrim(s.valor ->> 'valor')))
  order by c.valor ->> 'campo', s.n;
  get diagnostics v_n = row_count;

  -- o envio da transcrição ao provedor fica no log, sem texto nenhum
  perform privado.venda_log('extracao_transcricao',
    case when registrar_sugestoes_extracao.sessao_venda_id is not null then 'sessao_venda' else 'consulta_prenatal' end,
    coalesce(registrar_sugestoes_extracao.sessao_venda_id, registrar_sugestoes_extracao.consulta_prenatal_id)::text,
    null,
    pg_catalog.jsonb_build_object('sugestoes', v_n,
      'modelo', pg_catalog.left(registrar_sugestoes_extracao.modelo, 100)));
  return pg_catalog.jsonb_build_object('ok', true, 'quantidade', v_n);
end;
$$;
comment on function api.registrar_sugestoes_extracao(uuid, uuid, jsonb, text) is '[v4.8, D-30] Guarda o que a IA propôs como sugestão pendente. Só com parametro.transcricao_extracao_ativa verdadeiro e com transcrição guardada; só campo de privado.extracao_campos() (a idade gestacional nunca entra). Não escreve na ficha. Permissão da transcrição de origem, AAL2. Log sem valor nem trecho.';

create or replace function api.decidir_sugestao_extracao(
  sugestao_id uuid,
  decisao     public.status_sugestao
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_s       public.sugestao_extracao;
  v_familia uuid;
  v_equipe  boolean;
  v_outra   uuid;
begin
  select s.* into v_s from public.sugestao_extracao s where s.id = decidir_sugestao_extracao.sugestao_id for update;
  if not found then
    -- sem dizer se existe a quem não pode ver
    perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
    perform privado.venda_recusar('sugestao_inexistente');
  end if;
  -- Quem decide (PRD 6.3): a coordenação e a diretoria, que respondem pela
  -- entrevista, e quem conduziu a sessão de orientação de origem. A família é
  -- a da reunião de origem (a sessão muda de família numa mesclagem).
  if v_s.sessao_venda_id is not null then
    perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
    v_equipe := privado.tem_papel('coordenacao') or privado.tem_papel('diretoria');
    if v_equipe then
      select sv.familia_id into v_familia from public.sessao_venda sv where sv.id = v_s.sessao_venda_id;
    else
      v_familia := (privado.venda_pode_gravacao(v_s.sessao_venda_id)).familia_id;
    end if;
  else
    v_familia := privado.extracao_pode(null, v_s.consulta_prenatal_id);
    v_equipe := true;
  end if;
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if decidir_sugestao_extracao.decisao is null or decidir_sugestao_extracao.decisao = 'pendente' then
    perform privado.venda_recusar('decisao_invalida');
  end if;
  if v_s.status <> 'pendente' then
    perform privado.venda_recusar('sugestao_decidida');
  end if;

  update public.sugestao_extracao s
     set status = decidir_sugestao_extracao.decisao, decidido_por = auth.uid(), decidido_em = pg_catalog.now()
   where s.id = v_s.id;

  -- a decisão fica no log com a origem "transcricao", sem o valor
  perform privado.venda_log('sugestao_extracao_' || decidir_sugestao_extracao.decisao::text,
    'sugestao_extracao', v_s.id::text, null,
    pg_catalog.jsonb_build_object('campo', v_s.campo, 'origem', 'transcricao', 'familia_id', v_familia));

  -- Campo confirmado ou corrigido: as outras pendentes do mesmo campo e da
  -- mesma família (a sessão e a consulta podem sugerir o mesmo campo) saem
  -- como descartadas, para um valor antigo não voltar acima do campo já
  -- decidido. Só as que quem decide poderia decidir.
  if decidir_sugestao_extracao.decisao in ('confirmada', 'corrigida') then
    for v_outra in
      update public.sugestao_extracao o
         set status = 'descartada', decidido_por = auth.uid(), decidido_em = pg_catalog.now()
       where o.id <> v_s.id and o.campo = v_s.campo and o.status = 'pendente'
         and coalesce((select sv.familia_id from public.sessao_venda sv where sv.id = o.sessao_venda_id),
                      (select cp.familia_id from public.consulta_prenatal cp where cp.id = o.consulta_prenatal_id)) = v_familia
         and (v_equipe or exists (select 1 from public.sessao_venda sv
                                   where sv.id = o.sessao_venda_id and sv.conduzida_por = auth.uid()))
      returning o.id
    loop
      perform privado.venda_log('sugestao_extracao_descartada', 'sugestao_extracao', v_outra::text, null,
        pg_catalog.jsonb_build_object('campo', v_s.campo, 'origem', 'transcricao', 'familia_id', v_familia,
                                      'motivo', 'outra_sugestao_decidida'));
    end loop;
  end if;
  return pg_catalog.jsonb_build_object('ok', true, 'status', decidir_sugestao_extracao.decisao, 'campo', v_s.campo);
end;
$$;
comment on function api.decidir_sugestao_extracao(uuid, public.status_sugestao) is '[v4.8, D-30] Uma pessoa confirma, corrige ou descarta a sugestão: só muda o status e grava a decisão no log com a origem "transcricao". Não escreve na ficha: o valor confirmado entra pela função de quem digita o campo (api.prenatal_salvar_campo). Decide a coordenação, a diretoria e quem conduziu a sessão de orientação de origem (PRD 6.3); AAL2. Confirmar ou corrigir descarta as outras pendentes do mesmo campo e da mesma família.';

-- 6. Eliminação a pedido do titular (PRD 21.3) ---------------------------------
-- ponytail: o wrapper apaga as tabelas novas depois da função privada, que
-- confere diretoria e AAL2 e é chamada só por aqui. Se privado.eliminar_titular
-- ganhar outro chamador, leve estes dois deletes para dentro dela.
create or replace function api.eliminar_titular(familia_id uuid, motivo text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_resultado jsonb;
  v_familias  uuid[];
begin
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  v_resultado := privado.eliminar_titular(eliminar_titular.familia_id, eliminar_titular.motivo);

  with recursive arvore(id) as (
    select eliminar_titular.familia_id
    union
    select f.id from public.familia f join arvore a on f.mesclada_em_id = a.id
  )
  select pg_catalog.array_agg(a.id) into v_familias from arvore a;

  delete from public.consulta_prenatal_transcricao t
   where t.consulta_prenatal_id in (select cp.id from public.consulta_prenatal cp where cp.familia_id = any (v_familias));
  -- pela cópia e pela reunião de origem (a sessão pode ter vindo de outra família)
  delete from public.sugestao_extracao s
   where s.familia_id = any (v_familias)
      or s.sessao_venda_id in (select sv.id from public.sessao_venda sv where sv.familia_id = any (v_familias))
      or s.consulta_prenatal_id in (select cp.id from public.consulta_prenatal cp where cp.familia_id = any (v_familias));
  return v_resultado;
end;
$$;
comment on function api.eliminar_titular(uuid, text) is 'Wrapper do app para privado.eliminar_titular (PRD 21.3): diretoria com AAL2, conferido na função privada. [v4.8, 0077] Apaga também consulta_prenatal_transcricao e sugestao_extracao da família e das mescladas nela.';

-- 7. Execute -------------------------------------------------------------------
revoke execute on function privado.extracao_ativa()                                  from public, anon, authenticated, service_role;
revoke execute on function privado.extracao_campos()                                 from public, anon, authenticated, service_role;
revoke execute on function privado.extracao_pode(uuid, uuid)                         from public, anon, authenticated, service_role;
revoke execute on function privado.extracao_limpar()                                 from public, anon, authenticated, service_role;

revoke execute on function api.prenatal_transcricao(uuid)                            from public, anon, service_role;
revoke execute on function api.registrar_transcricao_prenatal(uuid, text, text)      from public, anon, service_role;
revoke execute on function api.sugestoes_extracao(uuid, uuid, uuid)                  from public, anon, service_role;
revoke execute on function api.registrar_sugestoes_extracao(uuid, uuid, jsonb, text) from public, anon, service_role;
revoke execute on function api.decidir_sugestao_extracao(uuid, public.status_sugestao) from public, anon, service_role;
revoke execute on function api.eliminar_titular(uuid, text)                          from public, anon, service_role;

grant execute on function api.prenatal_transcricao(uuid)                            to authenticated;
grant execute on function api.registrar_transcricao_prenatal(uuid, text, text)      to authenticated;
grant execute on function api.sugestoes_extracao(uuid, uuid, uuid)                  to authenticated;
grant execute on function api.registrar_sugestoes_extracao(uuid, uuid, jsonb, text) to authenticated;
grant execute on function api.decidir_sugestao_extracao(uuid, public.status_sugestao) to authenticated;
grant execute on function api.eliminar_titular(uuid, text)                          to authenticated;
