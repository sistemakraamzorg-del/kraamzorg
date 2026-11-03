-- =============================================================================
-- 0064_base_medicos.sql · Auditoria 2 (Camila, 02/11), itens 45, 46 e 47; N-08
--
-- Base única de médicos da Kraamzorg, com busca por nome e sobrenome, CRM
-- opcional com UF, link de conferência no Guia Médico do CREMESP (só o link,
-- a equipe confere; nada é raspado do site) e a classificação médico parceiro
-- x médico assistente. A consulta pré-natal e a ficha da família escolhem o
-- médico da base, e ele liga à família sem duplicar a base.
--
-- Modelo (sem tabela nova; public.medico já tinha os dois usos, PRD 6.2):
--   * medico com familia_id nulo = a BASE. Até aqui só os parceiros do P50
--     moravam ali; agora entram também os médicos assistentes.
--   * medico com familia_id = o CONTATO daquele médico na família (obstetra,
--     pediatra), que a evolução, o checklist do último dia e a aprovação já
--     usam (telefone ou e-mail). Nada disso muda. O contato ganha base_id,
--     o elo com a base.
--   * Elo: a tela escolhe o médico (api.medico_ligar_familia, elo explícito).
--     Quando o nome chega digitado (entrevista pré-natal offline, último dia),
--     o gatilho liga sozinho se o nome bate com um único médico da base.
--     Trocar o nome do contato à mão para outro médico desfaz o elo; corrigir
--     o nome na base corrige os contatos ligados.
--   * Parceiro tem também a linha de privado.parceiro_medico (relacionamento,
--     P50). Classificar como parceiro cria a linha; passar a assistente
--     encerra o relacionamento, sem apagar o histórico.
--
-- Funções (api, papel e AAL2, ADR 0002): medicos_buscar, medico_salvar,
-- medico_ligar_familia, familia_medicos. Comercial, coordenação e diretoria.
--
-- N-08: o aviso da tela de parceiros deixa de citar "brinde" (conflitava com o
-- uso relacional que o Leonardo descreveu). Texto neutro, a validar com o
-- Leonardo e o jurídico.
-- =============================================================================

-- 1. Tipo e colunas -----------------------------------------------------------
create type privado.classificacao_medico as enum ('parceiro', 'assistente');
comment on type privado.classificacao_medico is '[0064] Auditoria 2, item 47: médico parceiro (relacionamento institucional, P50) ou médico assistente (acompanha famílias, sem relacionamento comercial).';

alter table public.medico
  add column crm text check (crm is null or crm ~ '^[0-9]{1,8}$'),
  add column crm_uf text check (crm_uf is null or crm_uf in (
    'AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO')),
  add column classificacao privado.classificacao_medico,
  add column base_id uuid references public.medico(id) on delete set null,
  add constraint medico_crm_com_uf check ((crm is null) = (crm_uf is null));

comment on column public.medico.crm is '[0064] Número do CRM, só dígitos, opcional. Só na base (familia_id nulo).';
comment on column public.medico.crm_uf is '[0064] UF do CRM, obrigatória quando há CRM.';
comment on column public.medico.classificacao is '[0064] parceiro ou assistente. Só na base; contato de família fica nulo.';
comment on column public.medico.base_id is '[0064] No contato de uma família: o médico da base que ele é. Nulo na base e no contato sem elo.';
comment on column public.medico.familia_id is 'null = médico da base única da Kraamzorg (parceiro ou assistente, 0064); preenchido = contato do médico naquela família';

update public.medico set classificacao = 'parceiro' where familia_id is null;

alter table public.medico
  add constraint medico_base_classificada check (familia_id is not null or classificacao is not null),
  add constraint medico_elo_so_familia check (base_id is null or familia_id is not null);

create unique index medico_crm_unico on public.medico (crm_uf, crm) where familia_id is null and crm is not null;
create index on public.medico (base_id);
-- ponytail: busca sem índice de texto; a base tem dezenas de médicos. Com milhares, gin_trgm em privado.medico_nome_chave(nome).

insert into privado.auditoria_coluna_sensivel (entidade, coluna, fonte) values
  ('medico', 'crm', 'sessao_p05')
on conflict do nothing;

-- 2. Nome comparável e elo ------------------------------------------------------
create function privado.medico_nome_chave(nome text) returns text
  language sql
  immutable
  set search_path = ''
  as $$
  select nullif(pg_catalog.regexp_replace(
           pg_catalog.regexp_replace(pg_catalog.lower(privado.sem_acento(pg_catalog.btrim(coalesce(medico_nome_chave.nome, '')))),
                                     '^(dr|dra|doutor|doutora)\.?\s+', ''),
           '\s+', ' ', 'g'), '')
$$;
comment on function privado.medico_nome_chave(text) is '[0064] Nome do médico para comparar e buscar: sem acento, minúsculo, espaços únicos, sem "Dr." ou "Dra." na frente. Sem grant.';

create function privado.medico_base_por_nome(nome text, especialidade public.especialidade_medico) returns uuid
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_chave text := privado.medico_nome_chave(medico_base_por_nome.nome);
  v_ids   uuid[];
begin
  if v_chave is null then
    return null;
  end if;
  select pg_catalog.array_agg(m.id) into v_ids
  from public.medico m where m.familia_id is null and privado.medico_nome_chave(m.nome) = v_chave;
  if pg_catalog.cardinality(v_ids) = 1 then
    return v_ids[1];
  end if;
  -- homônimos: desempata pela especialidade; se ainda houver dúvida, sem elo
  select pg_catalog.array_agg(m.id) into v_ids
  from public.medico m
  where m.familia_id is null and privado.medico_nome_chave(m.nome) = v_chave
    and m.especialidade = medico_base_por_nome.especialidade;
  return case when pg_catalog.cardinality(v_ids) = 1 then v_ids[1] end;
end;
$$;
comment on function privado.medico_base_por_nome(text, public.especialidade_medico) is '[0064] O médico da base com este nome (um só; homônimos desempatam pela especialidade). Nulo se não houver ou se continuar ambíguo. Sem grant.';

create function privado.medico_coerente() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.familia_id is null then
    new.base_id := null;
    new.classificacao := coalesce(new.classificacao, 'parceiro');
    return new;
  end if;
  new.classificacao := null;
  new.crm := null;
  new.crm_uf := null;
  if new.base_id is not null and not exists (
       select 1 from public.medico b
       where b.id = new.base_id and b.familia_id is null
         and privado.medico_nome_chave(b.nome) = privado.medico_nome_chave(new.nome)) then
    new.base_id := null;
  end if;
  if new.base_id is null then
    new.base_id := privado.medico_base_por_nome(new.nome, new.especialidade);
  end if;
  return new;
end;
$$;
comment on function privado.medico_coerente() is '[0064] Gatilho: a base é classificada (parceiro por padrão, o caminho do P50) e não tem elo; o contato de família não tem CRM nem classificação, e o elo com a base vale enquanto o nome bate (liga sozinho quando o nome é de um só médico da base). Sem grant.';
create trigger coerente before insert or update of nome, especialidade, familia_id, base_id, classificacao, crm, crm_uf
  on public.medico for each row execute function privado.medico_coerente();

create function privado.medico_base_propagar() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  update public.medico m set nome = new.nome where m.base_id = new.id;
  return null;
end;
$$;
comment on function privado.medico_base_propagar() is '[0064] Gatilho: nome corrigido na base corrige os contatos ligados nas famílias (o elo continua). Sem grant.';
create trigger propagar_nome after update of nome on public.medico
  for each row when (new.familia_id is null and old.nome is distinct from new.nome)
  execute function privado.medico_base_propagar();

-- contatos que já existem: liga os que batem com um único médico da base
update public.medico m set base_id = privado.medico_base_por_nome(m.nome, m.especialidade)
where m.familia_id is not null and m.base_id is null;

-- 3. Parâmetro: onde conferir o CRM -------------------------------------------
insert into public.parametro (chave, valor, descricao) values
  ('medicos_conferencia',
   '{"SP": {"rotulo": "Conferir no Guia Médico do CREMESP", "url": "https://guiamedico.cremesp.org.br/"}, "outras": {"rotulo": "Conferir na busca de médicos do CFM", "url": "https://portal.cfm.org.br/busca-medicos/"}}',
   'Auditoria 2, item 46: link de conferência do CRM aberto pela equipe numa aba nova. SP vai ao Guia Médico do CREMESP; as outras UFs, à busca do CFM. O sistema não consulta nem raspa esses sites.')
on conflict (chave) do nothing;

-- 4. Funções api ---------------------------------------------------------------
create function api.medicos_buscar(termo text default null, classificacao text default null, limite integer default 30)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_chave  text := privado.medico_nome_chave(medicos_buscar.termo);
  v_tokens text[];
  v_crm    text := nullif(pg_catalog.regexp_replace(coalesce(medicos_buscar.termo, ''), '\D', '', 'g'), '');
  v_classe privado.classificacao_medico;
  v_limite integer := least(greatest(coalesce(medicos_buscar.limite, 30), 1), 100);
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  if nullif(medicos_buscar.classificacao, '') is not null then
    begin
      v_classe := medicos_buscar.classificacao::privado.classificacao_medico;
    exception when invalid_text_representation then
      perform privado.relacao_recusar('classificacao_invalida');
    end;
  end if;
  -- termo só com números procura o CRM; com letras, cada palavra tem de estar no nome
  if v_chave is not null and v_chave !~ '^[0-9 ]+$' then
    v_tokens := pg_catalog.string_to_array(v_chave, ' ');
    v_crm := null;
  end if;

  return pg_catalog.jsonb_build_object(
    'conferencia', (select p.valor from public.parametro p where p.chave = 'medicos_conferencia'),
    'itens', coalesce((
      select pg_catalog.jsonb_agg(x.item order by x.nome, x.id)
      from (
        select m.id, m.nome, pg_catalog.jsonb_build_object(
                 'medico_id', m.id, 'nome', m.nome, 'especialidade', m.especialidade::text,
                 'classificacao', m.classificacao::text, 'crm', m.crm, 'crm_uf', m.crm_uf,
                 'hospital', m.hospital, 'telefone_e164', m.telefone_e164, 'email', m.email,
                 'familias', (select pg_catalog.count(distinct c.familia_id) from public.medico c where c.base_id = m.id)) as item
        from public.medico m
        where m.familia_id is null
          and (v_classe is null or m.classificacao = v_classe)
          and (v_tokens is null or not exists (
                 select 1 from pg_catalog.unnest(v_tokens) as t(p)
                 where pg_catalog.strpos(privado.medico_nome_chave(m.nome), t.p) = 0))
          and (v_crm is null or m.crm like v_crm || '%')
        order by m.nome, m.id
        limit v_limite
      ) x), '[]'::jsonb));
end;
$$;
comment on function api.medicos_buscar(text, text, integer) is '[0064] Busca na base única de médicos: cada palavra do termo no nome (sem acento, sem "Dr."), ou o número do CRM quando o termo é só número; filtro opcional por classificação. Devolve também os links de conferência do CRM (parametro.medicos_conferencia). Comercial, coordenação e diretoria, AAL2.';

create function api.medico_salvar(
  medico_id     uuid,
  nome          text,
  especialidade text,
  classificacao text,
  crm           text default null,
  crm_uf        text default null,
  telefone      text default null,
  email         text default null,
  hospital      text default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_nome   text := pg_catalog.btrim(medico_salvar.nome);
  v_tel    text := privado.relacao_telefone(medico_salvar.telefone);
  v_email  text := nullif(pg_catalog.btrim(medico_salvar.email), '');
  v_crm    text := nullif(pg_catalog.regexp_replace(coalesce(medico_salvar.crm, ''), '\D', '', 'g'), '');
  v_uf     text := nullif(pg_catalog.upper(pg_catalog.btrim(medico_salvar.crm_uf)), '');
  v_id     uuid := medico_salvar.medico_id;
  v_esp    public.especialidade_medico;
  v_classe privado.classificacao_medico;
  v_antes  privado.classificacao_medico;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  if v_nome is null or pg_catalog.char_length(v_nome) not between 2 and 120 then
    perform privado.relacao_recusar('nome_invalido');
  end if;
  begin
    v_esp := medico_salvar.especialidade::public.especialidade_medico;
  exception when invalid_text_representation then
    perform privado.relacao_recusar('especialidade_invalida');
  end;
  if v_esp is null then
    perform privado.relacao_recusar('especialidade_invalida');
  end if;
  begin
    v_classe := medico_salvar.classificacao::privado.classificacao_medico;
  exception when invalid_text_representation then
    perform privado.relacao_recusar('classificacao_invalida');
  end;
  if v_classe is null then
    perform privado.relacao_recusar('classificacao_invalida');
  end if;
  if nullif(pg_catalog.btrim(medico_salvar.crm), '') is not null
     and (v_crm is null or pg_catalog.char_length(v_crm) > 8) then
    perform privado.relacao_recusar('crm_invalido');
  end if;
  if (v_crm is null) <> (v_uf is null) then
    perform privado.relacao_recusar('crm_sem_uf');
  end if;
  if v_uf is not null and v_uf not in ('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB',
                                       'PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO') then
    perform privado.relacao_recusar('crm_sem_uf');
  end if;
  if nullif(pg_catalog.btrim(medico_salvar.telefone), '') is not null and v_tel is null then
    perform privado.relacao_recusar('telefone_invalido');
  end if;
  if v_email is not null and v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' then
    perform privado.relacao_recusar('email_invalido');
  end if;
  if v_crm is not null and exists (
       select 1 from public.medico m
       where m.familia_id is null and m.crm = v_crm and m.crm_uf = v_uf and m.id is distinct from v_id) then
    perform privado.relacao_recusar('crm_em_uso');
  end if;

  if v_id is null then
    -- sem duplicar: o mesmo nome na mesma especialidade já está na base
    if exists (select 1 from public.medico m
               where m.familia_id is null and m.especialidade = v_esp
                 and privado.medico_nome_chave(m.nome) = privado.medico_nome_chave(v_nome)
                 and (v_crm is null or m.crm is null or m.crm = v_crm)) then
      perform privado.relacao_recusar('medico_ja_cadastrado');
    end if;
    insert into public.medico (familia_id, especialidade, nome, telefone_e164, email, hospital, crm, crm_uf,
                               classificacao, origem_cadastro, capturado_em, criado_por)
    values (null, v_esp, v_nome, v_tel, v_email, nullif(pg_catalog.btrim(medico_salvar.hospital), ''), v_crm, v_uf,
            v_classe, 'base', pg_catalog.now(), auth.uid())
    returning id into v_id;
  else
    select m.classificacao into v_antes from public.medico m where m.id = v_id and m.familia_id is null for update;
    if not found then
      perform privado.relacao_recusar('medico_inexistente');
    end if;
    update public.medico m
       set nome = v_nome, especialidade = v_esp, telefone_e164 = v_tel, email = v_email,
           hospital = nullif(pg_catalog.btrim(medico_salvar.hospital), ''), crm = v_crm, crm_uf = v_uf,
           classificacao = v_classe
     where m.id = v_id;
  end if;

  -- relacionamento do P50: parceiro tem a linha; assistente encerra a que houver
  if v_classe = 'parceiro' then
    insert into privado.parceiro_medico as pm (medico_id, criado_por, estado)
    values (v_id, auth.uid(), 'prospeccao')
    on conflict (medico_id) do update
      set estado = case when pm.estado = 'encerrado' then 'prospeccao'::privado.estado_parceiro else pm.estado end;
  else
    update privado.parceiro_medico pm set estado = 'encerrado' where pm.medico_id = v_id and pm.estado <> 'encerrado';
  end if;

  perform privado.relacao_log(case when medico_salvar.medico_id is null then 'medico_base_cadastrado' else 'medico_base_alterado' end,
    'medico', v_id::text,
    case when v_antes is null then null else pg_catalog.jsonb_build_object('classificacao', v_antes::text) end,
    pg_catalog.jsonb_build_object('classificacao', v_classe::text, 'tem_crm', v_crm is not null));
  return pg_catalog.jsonb_build_object('ok', true, 'medico_id', v_id);
end;
$$;
comment on function api.medico_salvar(uuid, text, text, text, text, text, text, text, text) is '[0064] Cadastra ou edita um médico da base única: nome, especialidade, classificação (parceiro ou assistente), CRM opcional com UF (único na base), telefone, e-mail e clínica. Recusa o mesmo nome na mesma especialidade (sem duplicar). Parceiro ganha a linha de relacionamento do P50; assistente encerra a que houver. Log só com ids e a classificação. Comercial, coordenação e diretoria, AAL2.';

create function api.medico_ligar_familia(
  familia_id    uuid,
  medico_id     uuid,
  especialidade text default null,
  origem        text default 'coordenacao'
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_base public.medico;
  v_esp  public.especialidade_medico;
  v_id   uuid;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  if coalesce(medico_ligar_familia.origem, '') not in ('prenatal', 'coordenacao') then
    perform privado.relacao_recusar('origem_ligacao_invalida');
  end if;
  if not exists (select 1 from public.familia f where f.id = medico_ligar_familia.familia_id) then
    perform privado.relacao_recusar('familia_inexistente');
  end if;
  select m.* into v_base from public.medico m where m.id = medico_ligar_familia.medico_id and m.familia_id is null;
  if not found then
    perform privado.relacao_recusar('medico_inexistente');
  end if;
  begin
    v_esp := coalesce(nullif(medico_ligar_familia.especialidade, '')::public.especialidade_medico, v_base.especialidade);
  exception when invalid_text_representation then
    perform privado.relacao_recusar('especialidade_invalida');
  end;

  -- o contato da família naquela especialidade passa a ser este médico; o
  -- telefone e o e-mail que a família deu continuam, a base só completa
  update public.medico m
     set base_id = v_base.id, nome = v_base.nome,
         telefone_e164 = coalesce(m.telefone_e164, v_base.telefone_e164),
         email = coalesce(m.email, v_base.email),
         hospital = coalesce(m.hospital, v_base.hospital)
   where m.familia_id = medico_ligar_familia.familia_id and m.especialidade = v_esp;
  if not found then
    insert into public.medico (familia_id, especialidade, nome, telefone_e164, email, hospital, base_id,
                               origem_cadastro, capturado_em, criado_por)
    values (medico_ligar_familia.familia_id, v_esp, v_base.nome, v_base.telefone_e164, v_base.email, v_base.hospital,
            v_base.id, medico_ligar_familia.origem, pg_catalog.now(), auth.uid())
    returning id into v_id;
  end if;

  perform privado.relacao_log('medico_ligado_familia', 'familia', medico_ligar_familia.familia_id::text, null,
    pg_catalog.jsonb_build_object('medico_id', v_base.id, 'especialidade', v_esp::text, 'origem', medico_ligar_familia.origem));
  return pg_catalog.jsonb_build_object('ok', true, 'medico_id', v_base.id, 'especialidade', v_esp::text);
end;
$$;
comment on function api.medico_ligar_familia(uuid, uuid, text, text) is '[0064] Liga um médico da base à família como obstetra, pediatra ou outro (padrão: a especialidade da base). O contato que a família já tinha naquela especialidade passa a ser este médico, mantendo o telefone e o e-mail dados pela família; sem contato, nasce um. A base não é copiada nem duplicada. origem prenatal (entrevista) ou coordenacao (ficha). Log só com ids. Comercial, coordenação e diretoria, AAL2.';

create function api.familia_medicos(familia_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], true);
  if not exists (select 1 from public.familia f where f.id = familia_medicos.familia_id) then
    perform privado.relacao_recusar('familia_inexistente');
  end if;
  return coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'id', m.id, 'especialidade', m.especialidade::text, 'nome', m.nome,
             'telefone_e164', m.telefone_e164, 'email', m.email, 'hospital', m.hospital,
             'base', case when b.id is null then null else pg_catalog.jsonb_build_object(
                       'medico_id', b.id, 'classificacao', b.classificacao::text, 'crm', b.crm, 'crm_uf', b.crm_uf) end)
           order by m.especialidade, m.nome, m.id)
    from public.medico m left join public.medico b on b.id = m.base_id
    where m.familia_id = familia_medicos.familia_id), '[]'::jsonb);
end;
$$;
comment on function api.familia_medicos(uuid) is '[0064] Os médicos de uma família (contatos usados pela evolução e pela aprovação), com o médico da base a que cada um está ligado (classificação e CRM). Comercial, coordenação e diretoria, AAL2.';

-- 5. N-08: aviso da tela de parceiros sem "brinde" ---------------------------
update public.mensagem_modelo
   set texto = 'Parceria com médicos é relacionamento institucional. A Kraamzorg não paga comissão nem qualquer contrapartida financeira por indicação de paciente, porque a ética médica veda isso. Esta tela não tem campo de valor e não deve ganhar um. Texto a validar com o Leonardo e o jurídico da Kraamzorg.'
 where chave = 'parceiros_aviso_vedacao';

-- 6. Grants explícitos (ADR 0002) ---------------------------------------------
do $$
declare
  v_f record;
begin
  for v_f in
    select p.oid::regprocedure as assinatura
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'api'
      and p.proname = any (array['medicos_buscar', 'medico_salvar', 'medico_ligar_familia', 'familia_medicos'])
  loop
    execute format('revoke execute on function %s from public, anon, service_role', v_f.assinatura);
    execute format('grant execute on function %s to authenticated', v_f.assinatura);
  end loop;

  for v_f in
    select p.oid::regprocedure as assinatura
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'privado'
      and p.proname = any (array['medico_nome_chave', 'medico_base_por_nome', 'medico_coerente', 'medico_base_propagar'])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated, service_role', v_f.assinatura);
  end loop;
end $$;
