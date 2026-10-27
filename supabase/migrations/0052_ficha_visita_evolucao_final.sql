-- =============================================================================
-- 0052_ficha_visita_evolucao_final.sql
--
-- Reunião de 15/10/2026 (ficha de visita e evolução final). PRD 9.2 e 9.5
-- [15/10]. ESCRITA PARA REVISÃO HUMANA: não aplicar sem o OK do Gabriel.
--
-- 1. Seções da ficha de visita no DOC 2 (abertura, três blocos de navegação
--    livre, encerramento). Só arranjo de tela: nenhum campo clínico nasce,
--    some ou muda de nome; o vetor de blocos e campos fica intacto. O
--    rascunho veio da reunião e espera a validação da Edilaine
--    (docs/aceite/mapeamento-ficha-visita.md). Fonte:
--    supabase/dados/instrumentos/doc2-secoes.json (o teste confere que é
--    igual ao que está aqui).
-- 2. Evolução final em texto livre, compartilhada pela enfermeira: o PDF
--    aprovado fica no storage privado e sai por um link curto (token de 18
--    bytes, só o sha256 em privado.link_evolucao, validade em parametro.evolucao_link). O
--    sistema não envia nada sozinho: devolve o texto de encaminhamento com
--    @@LINK@@ e a enfermeira cola no WhatsApp dela.
-- 3. A aprovação passa a pedir um contato do médico (telefone ou e-mail),
--    não mais o e-mail: o relatório sai pelo WhatsApp da enfermeira.
--
-- Sem mudança de RLS em tabela assistencial; registro_atendimento continua
-- append-only e intocado. relatorio_medico só muda pelas funções, como antes.
-- =============================================================================

-- --- 1. Seções da ficha (DOC 2 v1) -----------------------------------------
update public.instrumento i
   set definicao = i.definicao || pg_catalog.jsonb_build_object('secoes', $secoes$[
  {
    "id": "abertura",
    "titulo": "Abertura",
    "lugar": "abertura",
    "blocos": [
      "1"
    ]
  },
  {
    "id": "puerpera",
    "titulo": "Puérpera",
    "lugar": "bloco",
    "blocos": [
      "2",
      "2.1",
      "2.2",
      "2.3",
      "2.4",
      "2.5"
    ]
  },
  {
    "id": "recem_nascido",
    "titulo": "Recém-nascido",
    "lugar": "bloco",
    "blocos": [
      "3",
      "3.1",
      "3.2",
      "4",
      "5"
    ]
  },
  {
    "id": "amamentacao",
    "titulo": "Amamentação",
    "lugar": "bloco",
    "blocos": [
      "2.6",
      "2.7",
      "2.8",
      "2.9",
      "2.10",
      "2.11",
      "2.12",
      "2.13"
    ]
  },
  {
    "id": "encerramento",
    "titulo": "Encerramento",
    "lugar": "encerramento",
    "blocos": [
      "6",
      "7",
      "8",
      "9",
      "ultimo_dia",
      "resumo",
      "assinatura"
    ]
  }
]$secoes$::jsonb)
 where i.codigo = 'DOC2_CHECKLIST' and i.versao = 'v1-2026-09'
   and pg_catalog.jsonb_array_length(i.definicao -> 'blocos') > 0
   and not (i.definicao ? 'secoes');

-- --- 2. Link curto do relatório ----------------------------------------------
create table privado.link_evolucao (
  id               uuid primary key default gen_random_uuid(),
  criado_em        timestamptz not null default now(),
  criado_por       uuid references public.perfil(id),
  relatorio_id     uuid not null references public.relatorio_medico(id),
  token_hash       text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expira_em        timestamptz not null,
  acessos          integer not null default 0,
  ultimo_acesso_em timestamptz
);
comment on table privado.link_evolucao is '[15/10] Links curtos do PDF da evolução que a enfermeira compartilha com o médico. Só o sha256 do token fica aqui (o token tem 18 bytes aleatórios; hash puro basta, ADR 0002). Sem nome, sem caminho: o caminho vem de relatorio_medico.pdf_path. Em privado, como privado.pesquisa_tentativa: sem grant, só as funções leem e gravam.';
create index on privado.link_evolucao (relatorio_id);
create index on privado.link_evolucao (criado_por);
alter table privado.link_evolucao enable row level security;
revoke all on privado.link_evolucao from public, anon, authenticated, service_role;

insert into public.parametro (chave, valor, descricao) values
  ('evolucao_link', '{"validade_dias":30}',
   '[15/10] Quantos dias o link curto do relatório de evolução vale depois de compartilhado [confirmar: Edilaine].')
on conflict (chave) do nothing;

-- Textos de encaminhamento ao médico. PROVISÓRIOS: o texto validado está na
-- ata de 15/10 (Drive) e substitui estes antes do aceite [confirmar: Gabriel].
insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('evolucao_compartilhar_puerperal', 'whatsapp', 'medico',
   'Olá, Dr(a). {medico}. Aqui é {enfermeira}, enfermeira da Kraamzorg Brasil. Segue o relatório de evolução de enfermagem da paciente {paciente}, do acompanhamento domiciliar pós-parto: {link}. Fico à disposição.',
   array['medico', 'enfermeira', 'paciente', 'link'], 'rascunho'),
  ('evolucao_compartilhar_neonatal', 'whatsapp', 'medico',
   'Olá, Dr(a). {medico}. Aqui é {enfermeira}, enfermeira da Kraamzorg Brasil. Segue o relatório de evolução de enfermagem de {bebe}, filho(a) de {paciente}, do acompanhamento domiciliar pós-parto: {link}. Fico à disposição.',
   array['medico', 'enfermeira', 'paciente', 'bebe', 'link'], 'rascunho')
on conflict (chave) do nothing;

-- A enfermeira do acompanhamento (ou a coordenação) gera o link do relatório
-- aprovado. O servidor já gravou o PDF em evolucoes/<id>.pdf antes de chamar.
create function api.compartilhar_evolucao(p_relatorio_id uuid, p_pdf_path text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_r      public.relatorio_medico;
  v_a      public.acompanhamento;
  v_f      public.familia;
  v_dias   numeric := coalesce(privado.venda_numero('evolucao_link', 'validade_dias'), 30);
  v_token  text;
  v_expira timestamptz;
  v_texto  text;
  v_vars   jsonb;
  v_espec  public.especialidade_medico;
begin
  perform privado.autorizar(array['enfermeira', 'coordenacao']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select r.* into v_r from public.relatorio_medico r where r.id = p_relatorio_id for update;
  if not found then
    perform privado.recusar('evolucao', 'inexistente');
  end if;
  v_a := privado.evolucao_acesso(v_r.acompanhamento_id, true);
  select f.* into v_f from public.familia f where f.id = v_a.familia_id;
  if v_r.status not in ('aprovado', 'erro_envio', 'enviado') then
    perform privado.recusar('evolucao', 'nao_aprovada');
  end if;
  if p_pdf_path is null or p_pdf_path <> 'evolucoes/' || v_r.id::text || '.pdf' then
    perform privado.recusar('evolucao', 'caminho_invalido');
  end if;

  v_token := pg_catalog.rtrim(pg_catalog.translate(
               pg_catalog.encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_'), '=');
  -- Parâmetro errado (0, negativo, fração) não pode gerar link já vencido.
  v_expira := pg_catalog.now() + pg_catalog.make_interval(days => greatest(1, pg_catalog.ceil(v_dias))::integer);
  insert into privado.link_evolucao (relatorio_id, token_hash, expira_em, criado_por)
  values (v_r.id, privado.formulario_hash(v_token), v_expira, auth.uid());

  -- Enviado pelo fluxo antigo sem PDF arquivado: arquiva agora, senão o link
  -- nasceria sem caminho e nunca abriria.
  if v_r.status = 'enviado' and v_r.pdf_path is null then
    update public.relatorio_medico r set pdf_path = p_pdf_path where r.id = v_r.id;
  end if;
  if v_r.status <> 'enviado' then
    update public.relatorio_medico r
       set status = 'enviado', enviado_em = pg_catalog.now(), pdf_path = p_pdf_path, erro_envio = null
     where r.id = v_r.id;
    insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito, criado_por)
    values (v_f.id, 'evolucao', 'Evolução de enfermagem compartilhada com o médico',
            pg_catalog.jsonb_build_object('relatorio_id', v_r.id, 'tipo', v_r.tipo), true, auth.uid());
  end if;

  v_espec := case v_r.tipo when 'puerperal' then 'obstetra' else 'pediatra' end::public.especialidade_medico;
  v_vars := pg_catalog.jsonb_build_object(
    'medico', (select m.nome from public.medico m
                where m.familia_id = v_f.id and m.especialidade = v_espec order by m.criado_em limit 1),
    'enfermeira', (select pr.nome from public.profissional pr where pr.id = v_r.profissional_id),
    'paciente', (select p.nome from public.pessoa p where p.familia_id = v_f.id and p.papel = 'mae'
                  order by p.contato_principal desc, p.criado_em, p.id limit 1),
    'bebe', (select b.nome from public.bebe b where b.id = v_r.bebe_id),
    'link', '@@LINK@@');
  select privado.aplicar_texto(m.texto, null, v_vars) into v_texto
    from public.mensagem_modelo m where m.chave = 'evolucao_compartilhar_' || v_r.tipo::text;

  perform privado.venda_log('evolucao_compartilhada', 'relatorio_medico', v_r.id::text, null,
    pg_catalog.jsonb_build_object('tipo', v_r.tipo, 'expira_em', v_expira));
  return pg_catalog.jsonb_build_object('token', v_token, 'expira_em', v_expira, 'texto', v_texto);
end;
$$;
comment on function api.compartilhar_evolucao(uuid, text) is '[15/10] Gera um link curto do relatório aprovado (token de 18 bytes, só o sha256 em link_evolucao, validade de parametro.evolucao_link) e devolve o texto de encaminhamento (mensagem_modelo evolucao_compartilhar_<tipo>) com @@LINK@@ no lugar do link. Na primeira vez arquiva o PDF (pdf_path), marca enviado e cria o evento restrito na ficha. O sistema não envia: a enfermeira cola no WhatsApp dela. O token volta uma vez e nunca é gravado nem logado. Enfermeira do acompanhamento ou coordenação, AAL2.';

-- Abre o link: devolve só o caminho do PDF; o servidor assina a URL de 60 s.
create function public.evolucao_por_link(p_token text, p_origem text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_origem text := privado.pesquisa_origem('evolucao:' || coalesce(p_origem, ''));
  v_l      privado.link_evolucao;
  v_path   text;
begin
  if privado.pesquisa_limite(v_origem) then
    return pg_catalog.jsonb_build_object('situacao', 'limite');
  end if;
  select l.* into v_l from privado.link_evolucao l
   where p_token is not null and pg_catalog.length(p_token) between 20 and 100
     and l.token_hash = privado.formulario_hash(p_token)
     and l.expira_em > pg_catalog.now()
  for update;
  if found then
    select r.pdf_path into v_path from public.relatorio_medico r
     where r.id = v_l.relatorio_id and r.status = 'enviado';
  end if;
  if v_path is null then
    insert into privado.pesquisa_tentativa (origem_hmac) values (v_origem);
    return pg_catalog.jsonb_build_object('situacao', 'invalido');
  end if;
  update privado.link_evolucao l
     set acessos = l.acessos + 1, ultimo_acesso_em = pg_catalog.now()
   where l.id = v_l.id;
  perform privado.registrar_leitura('relatorio_medico', v_l.relatorio_id::text,
    pg_catalog.jsonb_build_object('funcao', 'public.evolucao_por_link', 'link_id', v_l.id));
  return pg_catalog.jsonb_build_object('situacao', 'valido', 'pdf_path', v_path);
end;
$$;
comment on function public.evolucao_por_link(text, text) is '[15/10] Abre o link curto do relatório: token dentro da validade, relatório enviado. Devolve só o caminho do PDF (sem nome). Conta o acesso, grava a leitura no log e limita tentativas inválidas por origem (HMAC do IP, mesmo limite da pesquisa). Só service_role.';

-- --- 3. Aprovação pede contato do médico, não e-mail ------------------------
create or replace function api.aprovar_evolucao(p_relatorio_id uuid, p_versao_base integer default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_r     public.relatorio_medico;
  v_a     public.acompanhamento;
  v_espec public.especialidade_medico;
  v_dest  jsonb;
begin
  perform privado.autorizar(array['coordenacao']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select r.* into v_r from public.relatorio_medico r where r.id = p_relatorio_id for update;
  if not found then
    perform privado.recusar('evolucao', 'inexistente');
  end if;
  select a.* into v_a from public.acompanhamento a where a.id = v_r.acompanhamento_id;
  if v_r.status <> 'em_revisao' then
    perform privado.recusar('evolucao', 'fora_da_revisao');
  end if;
  if p_versao_base is not null and v_r.edicao <> p_versao_base then
    raise exception 'evolucao:versao_desatualizada o documento mudou' using errcode = '40001';
  end if;
  if v_r.erros_validacao <> '[]'::jsonb then
    perform privado.recusar('evolucao', 'com_erros');
  end if;

  v_espec := case v_r.tipo when 'puerperal' then 'obstetra' else 'pediatra' end::public.especialidade_medico;
  select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('especialidade', m.especialidade, 'medico_id', m.id)
                              order by m.criado_em)
    into v_dest
  from public.medico m
  where m.familia_id = v_a.familia_id and m.especialidade = v_espec
    and coalesce(m.telefone_e164, nullif(pg_catalog.btrim(coalesce(m.email, '')), '')) is not null;
  if v_dest is null then
    perform privado.recusar('evolucao', 'sem_contato_do_medico');
  end if;

  update public.relatorio_medico r
     set status = 'aprovado', aprovado_por = auth.uid(), aprovado_em = pg_catalog.now(), destinatarios = v_dest
   where r.id = v_r.id;
  perform privado.venda_log('evolucao_aprovada', 'relatorio_medico', v_r.id::text, null,
    pg_catalog.jsonb_build_object('tipo', v_r.tipo));
  return pg_catalog.jsonb_build_object('id', v_r.id, 'status', 'aprovado');
end;
$$;
comment on function api.aprovar_evolucao(uuid, integer) is '[P41, 15/10] A coordenação aprova o documento em revisão (PRD 9.5: Edilaine aprova). Exige validação sem erro e um contato (telefone ou e-mail) do obstetra (puerperal) ou do pediatra (neonatal); guarda os destinatários. Coordenação, AAL2.';

-- --- Permissões ---------------------------------------------------------------
revoke execute on function api.compartilhar_evolucao(uuid, text)       from public, anon, service_role;
revoke execute on function public.evolucao_por_link(text, text)        from public, anon, authenticated;
grant execute on function api.compartilhar_evolucao(uuid, text)        to authenticated;
grant execute on function public.evolucao_por_link(text, text)         to service_role;
