-- =============================================================================
-- 0078_posvenda_notificacoes.sql
--
-- R6, Revisão 2 da interface (10/11/2026), frente F8. PRD v4.8: 6.6, 6.7, 6.8,
-- 7.4 (D-11 ajustada), 23.3, C-45, O-22.
--
--   ação 46  cada pessoa desliga as notificações das áreas que não acompanha.
--            notificacao.area, parametro.notificacao_areas e a tabela
--            notificacao_preferencia. Área clínica, aviso de prioridade máxima
--            e aviso sem área nunca se desligam: o banco recusa. O piso
--            clínico (a chave "clinico" e os começos de link clínicos) é fixo
--            em privado.notificacao_regras: editar o parâmetro não o derruba.
--            Quem consulta a preferência hoje é a lista de avisos da tela
--            Notificações (select direto em notificacao, RLS da 0007) e a
--            rota interna de despacho (public.notificacao_area_ligada).
--   ação 47  envio automático da pesquisa quando o pós-venda abre, ligado por
--            parametro.pesquisa_envio_automatico. O banco só pede o envio à
--            rota interna do app; quem envia é o adaptador de mensageria, com
--            pode_executar, pode_enviar_mensagem e o freio reconsultado no
--            instante de sair. A tarefa humana enviar_pesquisa continua
--            nascendo como antes (0024) e é a reserva: o envio que sai a
--            conclui, o envio que não sai a deixa aberta.
--            Ocorrência (pode ser intercorrência) fica na área clínica.
--            Também marca como automática a transição do pipeline 4 para
--            pesquisa_enviada, senão o registro do envio seria recusado.
--   ação 48  todas as respostas de cada pesquisa, pergunta por pergunta, para
--            coordenação e diretoria, com a leitura no log.
--
-- Nada aqui troca função de migration anterior: privado.iniciar_pos_conclusao,
-- api.pos_vendas, api.gerar_link_pesquisa e api.marcar_pesquisa_enviada ficam
-- como estão. Arquivo idempotente o bastante para colar no SQL Editor.
-- Escrita, NÃO aplicada: depende de revisão humana (CLAUDE.md).
-- =============================================================================


-- =============================================================================
-- 1. Parâmetros (PRD 6.8 [v4.8])
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('pesquisa_envio_automatico', 'true',
   '[0078] Ligado, a pesquisa de satisfação sai sozinha para a família quando o pós-venda abre, se o texto do convite estiver aprovado e o freio deixar. Desligado, ou quando o envio não pode sair, vale a tarefa de enviar a pesquisa, como antes. [confirmar: Leonardo e Edilaine, C-45]'),
  ('notificacao_areas',
   '[
      {"chave": "clinico", "rotulo": "Alertas clínicos, de saúde e de freio", "clinica": true,
       "links": ["/alertas", "/alertas-clinicos", "/transferencias", "/conversas", "/agente", "/prenatal", "/ocorrencias"]},
      {"chave": "comercial", "rotulo": "Comercial", "links": ["/pipeline", "/sessoes-venda", "/sessoes", "/marketing", "/parceiros", "/medicos"]},
      {"chave": "operacao", "rotulo": "Operação", "links": ["/radar", "/agenda", "/equipe", "/talentos", "/capacidade", "/hoje", "/minhas-familias", "/ofertas"]},
      {"chave": "assistencial", "rotulo": "Assistencial", "links": ["/evolucoes", "/minhas-evolucoes"]},
      {"chave": "financeiro", "rotulo": "Financeiro", "links": ["/financeiro", "/cobrancas", "/notas"]},
      {"chave": "pos_venda", "rotulo": "Pós-venda", "links": ["/pos-venda"]},
      {"chave": "sistema", "rotulo": "Sistema", "links": ["/configuracoes", "/auditoria"]}
    ]',
   '[0078] Áreas de notificação que cada pessoa pode desligar. Cada área tem a chave, o rótulo da tela e os começos de link que pertencem a ela. Área com "clinica" não se desliga. Aviso de prioridade máxima, aviso sem link e aviso cujo link não está em nenhuma área também nunca se desligam. A área "clinico" e os links clínicos são fixos no banco (privado.notificacao_regras): tirar a marca ou mover um link clínico daqui não muda nada. [confirmar: Leonardo, O-22]')
on conflict (chave) do nothing;


-- =============================================================================
-- 2. Ação 46: área da notificação e preferência por pessoa (PRD 6.7 [v4.8])
-- =============================================================================

alter table public.notificacao add column if not exists area text;
comment on column public.notificacao.area is '[v4.8] Chave de parametro.notificacao_areas. Nula = nunca se desliga (alerta clínico, saúde, freio, prioridade máxima ou link fora de qualquer área). Preenchida pelo gatilho definir_area.';

-- Regras de parametro.notificacao_areas, uma linha por começo de link. "clinica"
-- vale para qualquer valor diferente de false: marca mal escrita conta como
-- clínica (falha para o lado de nunca desligar).
--
-- O piso clínico NÃO mora no parâmetro, que a diretoria edita em Configurações:
-- a chave "clinico" é sempre clínica e os começos de link abaixo pertencem
-- sempre a ela, esteja o parâmetro como estiver (mesmo caminho da 0029, que
-- fixa em função as chaves que a tela não pode mexer). São as telas de alerta
-- clínico, saúde, freio, transferência e ocorrência (0014, 0023, 0053, 0060),
-- mais a ficha da família (/familias), para onde apontam os avisos de saúde e
-- de freio que não são de prioridade máxima.
-- Link novo dessas origens entra aqui, em migration, nunca só no parâmetro.
create or replace function privado.notificacao_regras() returns table (chave text, rotulo text, clinica boolean, prefixo text)
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select 'clinico', null::text, true, f.prefixo
    from pg_catalog.unnest(array['/alertas', '/alertas-clinicos', '/transferencias', '/conversas',
                                 '/agente', '/prenatal', '/ocorrencias', '/familias']::text[]) as f(prefixo)
  union all
  select a.item ->> 'chave',
         coalesce(a.item ->> 'rotulo', a.item ->> 'chave'),
         a.item ->> 'chave' = 'clinico'
           or ((a.item ? 'clinica') and (a.item -> 'clinica') is distinct from 'false'::jsonb),
         l.prefixo
    from public.parametro p
    cross join lateral pg_catalog.jsonb_array_elements(
           case when pg_catalog.jsonb_typeof(p.valor) = 'array' then p.valor else '[]'::jsonb end) as a(item)
    left join lateral pg_catalog.jsonb_array_elements_text(
           case when pg_catalog.jsonb_typeof(a.item -> 'links') = 'array' then a.item -> 'links' else '[]'::jsonb end) as l(prefixo) on true
   where p.chave = 'notificacao_areas'
     and pg_catalog.jsonb_typeof(a.item) = 'object'
     and coalesce(a.item ->> 'chave', '') <> ''
$$;
comment on function privado.notificacao_regras() is '[0078] parametro.notificacao_areas aberto em linhas (chave, rótulo, clínica, começo de link), mais o piso clínico fixo: a chave clinico e os começos de link clínicos são sempre clínicos, não importa o que o parâmetro diga. Sem grant.';

-- Área que pode ser desligada: existe no parâmetro e não é clínica.
create or replace function privado.notificacao_area_desligavel(p_area text) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select p_area is not null
     and exists (select 1 from privado.notificacao_regras() r where r.chave = p_area)
     and not exists (select 1 from privado.notificacao_regras() r where r.chave = p_area and r.clinica)
$$;
comment on function privado.notificacao_area_desligavel(text) is '[0078] Verdadeiro só para área cadastrada em parametro.notificacao_areas e não clínica. Sem grant.';

-- Área de um aviso pelo link. Nulo (nunca se desliga) quando: prioridade
-- máxima, sem link, link de área clínica ou link fora de qualquer área.
create or replace function privado.notificacao_area(p_link text, p_prioridade public.prioridade) returns text
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  with casadas as (
    select r.chave, r.clinica, r.prefixo
      from privado.notificacao_regras() r
     where r.prefixo ~ '^/[a-z0-9-]'
       and (p_link = r.prefixo
            or pg_catalog.starts_with(p_link, r.prefixo || '/')
            or pg_catalog.starts_with(p_link, r.prefixo || '?'))
  )
  select case
           when p_link is null or p_prioridade = 'maxima' then null
           when exists (select 1 from casadas c where c.clinica) then null
           else (select c.chave from casadas c
                  where privado.notificacao_area_desligavel(c.chave)
                  order by pg_catalog.length(c.prefixo) desc, c.chave limit 1)
         end
$$;
comment on function privado.notificacao_area(text, public.prioridade) is '[0078] Área de um aviso pelo começo do link (o mais comprido vence). Nulo, que nunca se desliga, para prioridade máxima, aviso sem link, link de área clínica e link fora de qualquer área. Sem grant.';

create or replace function privado.notificacao_definir_area() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.prioridade = 'maxima' then
    new.area := null;
  elsif new.area is null then
    new.area := privado.notificacao_area(new.link, new.prioridade);
  elsif not privado.notificacao_area_desligavel(new.area) then
    new.area := null;
  end if;
  return new;
end;
$$;
comment on function privado.notificacao_definir_area() is '[0078] Gatilho BEFORE INSERT de notificacao: preenche a área pelo link. Área informada por quem insere só vale se for cadastrada e não clínica; prioridade máxima fica sempre sem área. Sem grant.';

drop trigger if exists definir_area on public.notificacao;
create trigger definir_area before insert on public.notificacao
  for each row execute function privado.notificacao_definir_area();

create table if not exists public.notificacao_preferencia (
  id uuid primary key default gen_random_uuid(),
  criado_em timestamptz not null default now(),
  atualizado_em timestamptz not null default now(),
  criado_por uuid references public.perfil(id),
  usuario_id uuid not null references public.perfil(id),
  area text not null check (pg_catalog.length(area) between 1 and 60),
  ativa boolean not null default true,
  unique (usuario_id, area)
);
create index if not exists notificacao_preferencia_criado_por_idx on public.notificacao_preferencia (criado_por);
comment on table public.notificacao_preferencia is '[v4.8] Cada pessoa desliga as notificações das áreas que não acompanha (PRD 6.7). Sem linha = ligada. Área clínica não aceita ativa = false. Desligar não muda permissão nem esconde tela: só deixa de avisar.';

alter table public.notificacao_preferencia enable row level security;
revoke all on table public.notificacao_preferencia from public, anon, authenticated, service_role;
grant select on public.notificacao_preferencia to authenticated;
grant insert (usuario_id, area, ativa) on public.notificacao_preferencia to authenticated;
grant update (ativa) on public.notificacao_preferencia to authenticated;

drop policy if exists ler on public.notificacao_preferencia;
create policy ler on public.notificacao_preferencia for select to authenticated
  using (usuario_id = (select auth.uid()));
drop policy if exists criar on public.notificacao_preferencia;
create policy criar on public.notificacao_preferencia for insert to authenticated
  with check (usuario_id = (select auth.uid()));
drop policy if exists alterar on public.notificacao_preferencia;
create policy alterar on public.notificacao_preferencia for update to authenticated
  using (usuario_id = (select auth.uid()))
  with check (usuario_id = (select auth.uid()));

create or replace function privado.notificacao_preferencia_guardar() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if tg_op = 'UPDATE' and (new.usuario_id <> old.usuario_id or new.area <> old.area) then
    raise exception 'notificacao: a preferência não muda de pessoa nem de área' using errcode = '42501';
  end if;
  if not new.ativa and not privado.notificacao_area_desligavel(new.area) then
    raise exception 'notificacao:area_nao_desliga Os alertas clínicos, de saúde e de freio ficam sempre ligados.'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;
comment on function privado.notificacao_preferencia_guardar() is '[0078] Gatilho de notificacao_preferencia: recusa ativa = false em área clínica ou não cadastrada. Sem grant.';

drop trigger if exists guardar on public.notificacao_preferencia;
create trigger guardar before insert or update on public.notificacao_preferencia
  for each row execute function privado.notificacao_preferencia_guardar();
drop trigger if exists tocar_atualizado_em on public.notificacao_preferencia;
create trigger tocar_atualizado_em before update on public.notificacao_preferencia
  for each row execute function privado.tocar_atualizado_em();
drop trigger if exists auditar on public.notificacao_preferencia;
create trigger auditar after insert or update or delete on public.notificacao_preferencia
  for each row execute function privado.auditar('id');

-- A área está ligada para a pessoa? Área nula, clínica ou não cadastrada: sempre.
create or replace function privado.notificacao_ligada(p_usuario_id uuid, p_area text) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select not privado.notificacao_area_desligavel(p_area)
      or not exists (select 1 from public.notificacao_preferencia np
                      where np.usuario_id = p_usuario_id and np.area = p_area and not np.ativa)
$$;
comment on function privado.notificacao_ligada(uuid, text) is '[0078] Falso só quando a pessoa desligou uma área que pode ser desligada. Sem grant.';

create or replace function api.minhas_preferencias_notificacao() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['comercial', 'enfermeira', 'financeiro', 'marketing', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  return (select case when auth.uid() is null then '[]'::jsonb else coalesce((
    select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
             'chave', a.chave, 'rotulo', a.rotulo, 'clinica', a.clinica,
             'ativa', a.clinica or privado.notificacao_ligada(auth.uid(), a.chave))
             order by a.clinica desc, a.rotulo)
      from (select r.chave, coalesce(pg_catalog.min(r.rotulo), r.chave) as rotulo, pg_catalog.bool_or(r.clinica) as clinica
              from privado.notificacao_regras() r group by r.chave) a), '[]'::jsonb) end);
end;
$$;
comment on function api.minhas_preferencias_notificacao() is '[0078] Áreas de notificação com o rótulo, a marca de clínica e se estão ligadas para quem chama. Quem tem papel da equipe (a contadora não recebe notificação de área), só as próprias.';

create or replace function api.definir_preferencia_notificacao(p_area text, p_ativa boolean) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_uid uuid := auth.uid();
begin
  perform privado.autorizar(array['comercial', 'enfermeira', 'financeiro', 'marketing', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if p_area is null or p_ativa is null
     or not exists (select 1 from privado.notificacao_regras() r where r.chave = p_area) then
    raise exception 'notificacao:area_inexistente Essa área de notificação não existe.' using errcode = 'P0001';
  end if;
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  -- o gatilho guardar recusa desligar área clínica
  insert into public.notificacao_preferencia (usuario_id, area, ativa, criado_por)
  values (v_uid, p_area, p_ativa, v_uid)
  on conflict (usuario_id, area) do update set ativa = excluded.ativa;
  return pg_catalog.jsonb_build_object('area', p_area, 'ativa', p_ativa);
end;
$$;
comment on function api.definir_preferencia_notificacao(text, boolean) is '[0078] Liga ou desliga uma área de notificação para quem chama. Área clínica não se desliga (P0001). Qualquer pessoa logada e ativa, só a própria preferência.';

-- A central não tem função própria: a tela lê public.notificacao direto, com a
-- RLS da 0007, e tira no filtro da consulta as áreas que a pessoa desligou
-- (coluna area). Uma versão anterior deste arquivo criava
-- api.minhas_notificacoes; se alguém chegou a colar aquela versão, ela sai aqui.
drop function if exists api.minhas_notificacoes(integer);

-- Para a rota interna de despacho (push, WhatsApp interno, e-mail): sem sessão.
create or replace function public.notificacao_area_ligada(p_usuario_id uuid, p_area text) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$ select privado.notificacao_ligada(p_usuario_id, p_area) $$;
comment on function public.notificacao_area_ligada(uuid, text) is '[0078] A área está ligada para a pessoa? Só service_role (rota /api/interno/notificar).';


-- =============================================================================
-- 3. Ação 48: todas as respostas de uma pesquisa (PRD 6.6 [v4.8])
-- =============================================================================

create or replace function api.respostas_pos_venda(p_pos_venda_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_pv   public.pos_venda;
  v_perg jsonb := coalesce(privado.venda_parametro('pesquisa_perguntas'), '[]'::jsonb);
  v_enf  jsonb;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select pv.* into v_pv from public.pos_venda pv where pv.id = p_pos_venda_id;
  if not found then
    perform privado.recusar('pesquisa', 'inexistente');
  end if;
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('nome', pr.nome, 'papel', ve.papel)
                                       order by (ve.papel = 'titular') desc, pr.nome), '[]'::jsonb)
    into v_enf
    from privado.pos_venda_enfermeira ve join public.profissional pr on pr.id = ve.profissional_id
   where ve.pos_venda_id = v_pv.id;
  -- a leitura fica no log antes de devolver (só o id; nunca a resposta)
  perform privado.venda_log('pesquisa_respostas_lidas', 'pos_venda', v_pv.id::text, null, null);
  return pg_catalog.jsonb_build_object(
    'id', v_pv.id,
    'respondida_em', v_pv.pesquisa_respondida_em,
    'respostas', coalesce(v_pv.respostas, '{}'::jsonb),
    'perguntas', case when pg_catalog.jsonb_typeof(v_perg) = 'array' then v_perg else '[]'::jsonb end,
    'enfermeiras', v_enf);
end;
$$;
comment on function api.respostas_pos_venda(uuid) is '[0078] Tudo o que a família respondeu na pesquisa de um pós-venda, com as perguntas vigentes (para o rótulo) e as enfermeiras que ela escolheu. Grava a leitura em log_auditoria antes de devolver. Coordenação e diretoria, AAL2.';


-- =============================================================================
-- 4. Ação 47: envio automático da pesquisa (PRD 7.4 [v4.8], D-11 ajustada)
--
-- pos_venda nasce (0024)  ->  gatilho pedir_envio  ->  pg_net  ->  rota interna
-- do app  ->  pesquisa_envio_preparar  ->  adaptador de mensageria, que chama
-- pesquisa_envio_liberado no instante de sair  ->  pesquisa_envio_registrar.
-- =============================================================================

-- O sistema passa a mandar a pesquisa, então o passo "pesquisa enviada" do
-- pipeline 4 precisa aceitar chamada sem usuário (privado.transicionar só deixa
-- o sistema fazer transição marcada como automática; a 0006 a criou manual).
-- Para quem está logado nada muda: o papel exigido continua o mesmo. Mesmo
-- caminho da 0028 para as transições que a Isadora passou a fazer.
update privado.transicao_permitida
   set automatica = true
 where maquina = 'p4' and de = 'protocolo_ultimo_dia_concluido' and para = 'pesquisa_enviada';

-- O banco só pede. Nada daqui pode desfazer a gravação do registro do último
-- dia: sem parâmetro da rota, sem segredo no Vault ou com o pg_net fora do ar,
-- o pedido não sai e a tarefa humana (0024) cuida do envio.
create or replace function privado.pesquisa_pedir_envio() returns trigger
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
begin
  if privado.venda_parametro('pesquisa_envio_automatico') is not distinct from 'true'::jsonb then
    begin
      -- o primeiro argumento só vai no cabeçalho X-Automacao-Execucao-Id; a
      -- execução de verdade nasce no preparo, então aqui segue o id do pós-venda
      perform privado.chamar_rota_automacao(new.id, '/pesquisa',
        pg_catalog.jsonb_build_object('pos_venda_id', new.id));
    exception when others then
      null;
    end;
  end if;
  return new;
end;
$$;
comment on function privado.pesquisa_pedir_envio() is '[0078] Gatilho AFTER INSERT de pos_venda: com parametro.pesquisa_envio_automatico ligado, pede à rota interna do app (automacao_rota_interna + /pesquisa) que envie a pesquisa. Falha do pedido nunca desfaz a transação. Sem grant.';

drop trigger if exists pedir_envio_pesquisa on public.pos_venda;
create trigger pedir_envio_pesquisa after insert on public.pos_venda
  for each row execute function privado.pesquisa_pedir_envio();

-- Prepara o envio e o reserva: uma tentativa automática por pós-venda.
create or replace function public.pesquisa_envio_preparar(p_pos_venda_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_pv     public.pos_venda;
  v_f      public.familia;
  v_p      public.pessoa;
  v_m      public.mensagem_modelo;
  v_canal  public.modo_mensageria;
  v_exec   uuid;
  v_pode   jsonb;
  v_dias   numeric := coalesce(privado.venda_numero('pesquisa', 'validade_dias'), 30);
  v_token  text;
  v_expira timestamptz;
  v_ultima timestamptz;
begin
  perform pg_catalog.set_config('app.origem', 'cron', true);
  if privado.venda_parametro('pesquisa_envio_automatico') is distinct from 'true'::jsonb then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'parametro_desligado');
  end if;
  select pv.* into v_pv from public.pos_venda pv where pv.id = p_pos_venda_id for update;
  if not found then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'inexistente');
  end if;
  if v_pv.estagio <> 'protocolo_ultimo_dia_concluido' or v_pv.pesquisa_enviada_em is not null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'fora_da_fase');
  end if;
  -- a reserva: com a linha do pós-venda travada, uma segunda chamada cai aqui
  if exists (select 1 from public.automacao_execucao e
              where e.automacao_id = 'pesquisa'
                and e.payload ->> 'pos_venda_id' = v_pv.id::text
                and e.payload ->> 'etapa' = 'envio_automatico') then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'ja_tentado');
  end if;
  select f.* into v_f from public.familia f join public.acompanhamento a on a.familia_id = f.id
   where a.id = v_pv.acompanhamento_id;
  -- só texto aprovado sai sozinho (C-43); rascunho fica com a tarefa humana
  select m.* into v_m from public.mensagem_modelo m where m.chave = 'pesquisa_convite';
  if v_m.status is distinct from 'aprovado' then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'texto_nao_aprovado');
  end if;
  v_p := privado.venda_contato(v_f.id);
  if v_p.telefone_e164 is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_telefone');
  end if;
  -- o canal é o da conversa da família com a Kraamzorg (0048); o padrão é o seguro
  v_canal := case when privado.venda_parametro('whatsapp_canal_agente') #>> '{}' = 'uazapi'
                  then 'uazapi' else 'cloud_api' end::public.modo_mensageria;

  -- pode_executar: a execução fica registrada, inclusive o aborto do freio
  v_exec := privado.venda_automacao_iniciar(v_f.id, 'pesquisa',
    pg_catalog.jsonb_build_object('pos_venda_id', v_pv.id, 'etapa', 'envio_automatico', 'canal', v_canal));
  if v_exec is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'freio_ou_automacao_desligada');
  end if;
  -- Entre este preparo e o registro há um envio HTTP, em outra transação. O
  -- motor (privado.processar_automacoes, a cada 5 minutos) marca como executada
  -- toda execução agendada e vencida cujo executor não é o agente, e a
  -- automação "pesquisa" é humano_tarefa: sem isto ele fecharia a reserva no
  -- meio do envio e o registro seria recusado depois de a mensagem sair. Com a
  -- data no infinito o motor não a enxerga; o freio (freio_reavaliar) continua
  -- abortando pela família. O registro devolve a data ao instante real.
  update public.automacao_execucao e set agendada_para = 'infinity' where e.id = v_exec;
  v_pode := privado.pode_enviar_mensagem(v_f.id, 'marketing', v_canal);
  if not coalesce((v_pode ->> 'pode')::boolean, false) then
    update public.automacao_execucao e
       set status = 'falhou', agendada_para = pg_catalog.clock_timestamp(),
           payload = e.payload || pg_catalog.jsonb_build_object('motivo', coalesce(v_pode ->> 'motivo', 'desconhecido'))
     where e.id = v_exec;
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', coalesce(v_pode ->> 'motivo', 'desconhecido'));
  end if;

  v_token := pg_catalog.rtrim(pg_catalog.translate(
               pg_catalog.encode(extensions.gen_random_bytes(32), 'base64'), '+/', '-_'), '=');
  v_expira := pg_catalog.now() + pg_catalog.make_interval(days => v_dias::integer);
  update public.pos_venda pv
     set pesquisa_token_hash = privado.formulario_hash(v_token), pesquisa_expira_em = v_expira
   where pv.id = v_pv.id;
  select max(c.ultima_entrada_em) into v_ultima from public.conversa c where c.familia_id = v_f.id;

  return pg_catalog.jsonb_build_object(
    'enviar', true,
    'execucao_id', v_exec,
    'familia_id', v_f.id,
    'telefone', v_p.telefone_e164,
    'canal', v_canal,
    'mensagem_chave', v_m.chave,
    'nome', privado.venda_primeiro_nome(v_p.nome),
    'texto', privado.aplicar_texto(v_m.texto, privado.venda_primeiro_nome(v_p.nome),
                                   pg_catalog.jsonb_build_object('link', '@@LINK@@')),
    'token', v_token,
    'ultima_entrada_em', v_ultima,
    -- cloud_api: a janela e o modelo aprovado pela Meta para fora dela (T-12)
    'janela_horas', privado.venda_numero('whatsapp_janela_horas'),
    'modelo', (select pg_catalog.jsonb_build_object(
                        'mensagem_chave', w.mensagem_chave, 'nome_meta', w.nome_meta, 'idioma', w.idioma,
                        'variaveis', w.variaveis, 'valores_padrao', w.valores_padrao, 'texto', w.texto)
                 from privado.modelo_whatsapp w
                where w.mensagem_chave = v_m.chave and w.idioma = 'pt_BR' and w.status = 'aprovado'
                order by w.aprovado_em desc, w.id limit 1));
end;
$$;
comment on function public.pesquisa_envio_preparar(uuid) is '[0078] Prepara o envio automático da pesquisa: parâmetro ligado, pós-venda aguardando envio, uma tentativa só (reserva em automacao_execucao, com agendada_para no infinito até o registro, para o motor de automações não a fechar no meio do envio), texto pesquisa_convite aprovado, privado.pode_executar e privado.pode_enviar_mensagem no canal vigente. Devolve telefone, texto com @@LINK@@ e o token (só o sha256 fica no banco), ou o motivo de não enviar. Só service_role.';

-- O freio de novo, no instante de sair (invariante 3).
create or replace function public.pesquisa_envio_liberado(p_execucao_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_e    public.automacao_execucao;
  v_pode jsonb;
begin
  select e.* into v_e from public.automacao_execucao e where e.id = p_execucao_id for update;
  if not found or v_e.automacao_id <> 'pesquisa' or v_e.status <> 'agendada'
     or v_e.payload ->> 'etapa' is distinct from 'envio_automatico' then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'execucao_invalida');
  end if;
  if privado.venda_parametro('pesquisa_envio_automatico') is distinct from 'true'::jsonb then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'parametro_desligado');
  end if;
  if not privado.pode_executar(v_e.familia_id, 'pesquisa', v_e.id) then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'familia_em_estado_sensivel');
  end if;
  v_pode := privado.pode_enviar_mensagem(v_e.familia_id, 'marketing',
              (v_e.payload ->> 'canal')::public.modo_mensageria);
  return pg_catalog.jsonb_build_object(
    'pode', coalesce((v_pode ->> 'pode')::boolean, false),
    'motivo', coalesce(v_pode ->> 'motivo', ''));
end;
$$;
comment on function public.pesquisa_envio_liberado(uuid) is '[0078] Reconsulta privado.pode_executar e privado.pode_enviar_mensagem para a execução reservada, no instante em que o adaptador vai enviar. Só service_role.';

create or replace function public.pesquisa_envio_registrar(p_execucao_id uuid, p_enviado boolean, p_motivo text default null)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_e        public.automacao_execucao;
  v_pv       public.pos_venda;
  v_conversa uuid;
  v_texto    text;
  v_nome     text;
begin
  perform pg_catalog.set_config('app.origem', 'cron', true);
  select e.* into v_e from public.automacao_execucao e where e.id = p_execucao_id for update;
  if not found or v_e.automacao_id <> 'pesquisa'
     or v_e.payload ->> 'etapa' is distinct from 'envio_automatico'
     or v_e.status not in ('agendada', 'abortada_freio') then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'execucao_invalida');
  end if;
  select pv.* into v_pv from public.pos_venda pv
   where pv.id = (v_e.payload ->> 'pos_venda_id')::uuid for update;

  if not coalesce(p_enviado, false) or v_e.status <> 'agendada' then
    -- não saiu: o link gerado nunca chegou a ninguém e deixa de valer; a tarefa humana segue aberta
    update public.pos_venda pv set pesquisa_token_hash = null, pesquisa_expira_em = null
     where pv.id = v_pv.id and pv.estagio = 'protocolo_ultimo_dia_concluido';
    update public.automacao_execucao e
       set status = case when e.status = 'agendada' then 'falhou'::public.status_execucao else e.status end,
           agendada_para = pg_catalog.clock_timestamp(),
           payload = e.payload || pg_catalog.jsonb_build_object(
                       'motivo', pg_catalog.left(coalesce(p_motivo, 'desconhecido'), 80))
     where e.id = v_e.id;
    perform privado.venda_log('pesquisa_envio_automatico_falhou', 'pos_venda', v_pv.id::text, null,
      pg_catalog.jsonb_build_object('motivo', pg_catalog.left(coalesce(p_motivo, 'desconhecido'), 80)));
    return pg_catalog.jsonb_build_object('ok', true, 'enviado', false);
  end if;

  if v_pv.estagio = 'protocolo_ultimo_dia_concluido' then
    update public.pos_venda pv set pesquisa_enviada_em = pg_catalog.now() where pv.id = v_pv.id;
    perform privado.transicionar('p4', v_pv.id, 'pesquisa_enviada', 'Pesquisa enviada à família pelo sistema');
  end if;
  update public.tarefa t
     set status = 'concluida', concluida_em = pg_catalog.now()
   where t.tipo = 'enviar_pesquisa' and t.status in ('aberta', 'em_andamento')
     and t.payload ->> 'pos_venda_id' = v_pv.id::text;

  -- a conversa guarda o que saiu, sem o link (o token nunca fica em claro no banco)
  select c.id into v_conversa from public.conversa c
   where c.familia_id = v_e.familia_id
   order by coalesce(c.ultima_entrada_em, c.primeira_msg_em, c.criado_em) desc limit 1;
  if v_conversa is not null then
    v_nome := privado.venda_primeiro_nome((privado.venda_contato(v_e.familia_id)).nome);
    select privado.aplicar_texto(m.texto, v_nome, pg_catalog.jsonb_build_object('link', '[link da pesquisa]'))
      into v_texto from public.mensagem_modelo m where m.chave = 'pesquisa_convite';
    insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo)
    values (v_conversa, 'saida', 'sistema', 'texto', privado.mascarar_documentos(coalesce(v_texto, '')));
    update public.conversa c set ultima_saida_em = pg_catalog.now() where c.id = v_conversa;
  end if;

  update public.automacao_execucao e set agendada_para = pg_catalog.clock_timestamp() where e.id = v_e.id;
  perform privado.venda_automacao_concluir(v_e.id);
  perform privado.venda_log('pesquisa_enviada_automaticamente', 'pos_venda', v_pv.id::text, null,
    pg_catalog.jsonb_build_object('canal', v_e.payload ->> 'canal'));
  return pg_catalog.jsonb_build_object('ok', true, 'enviado', true);
end;
$$;
comment on function public.pesquisa_envio_registrar(uuid, boolean, text) is '[0078] Fecha a tentativa de envio automático. Enviado: anda o pipeline 4 para pesquisa_enviada, conclui a tarefa enviar_pesquisa, grava a mensagem na conversa sem o link e marca a execução como executada. Não enviado: invalida o link gerado, marca a execução como falhou com o motivo e deixa a tarefa humana aberta. Só service_role.';


-- =============================================================================
-- 5. Grants (execute padrão para public é revogado em todo schema)
-- =============================================================================

revoke execute on function privado.notificacao_regras()                                  from public, anon, authenticated, service_role;
revoke execute on function privado.notificacao_area_desligavel(text)                     from public, anon, authenticated, service_role;
revoke execute on function privado.notificacao_area(text, public.prioridade)             from public, anon, authenticated, service_role;
revoke execute on function privado.notificacao_definir_area()                            from public, anon, authenticated, service_role;
revoke execute on function privado.notificacao_preferencia_guardar()                     from public, anon, authenticated, service_role;
revoke execute on function privado.notificacao_ligada(uuid, text)                        from public, anon, authenticated, service_role;
revoke execute on function privado.pesquisa_pedir_envio()                                from public, anon, authenticated, service_role;

revoke execute on function api.minhas_preferencias_notificacao()                         from public, anon, service_role;
revoke execute on function api.definir_preferencia_notificacao(text, boolean)            from public, anon, service_role;
revoke execute on function api.respostas_pos_venda(uuid)                                 from public, anon, service_role;
grant execute on function api.minhas_preferencias_notificacao()                          to authenticated;
grant execute on function api.definir_preferencia_notificacao(text, boolean)             to authenticated;
grant execute on function api.respostas_pos_venda(uuid)                                  to authenticated;

revoke execute on function public.notificacao_area_ligada(uuid, text)                    from public, anon, authenticated;
revoke execute on function public.pesquisa_envio_preparar(uuid)                          from public, anon, authenticated;
revoke execute on function public.pesquisa_envio_liberado(uuid)                          from public, anon, authenticated;
revoke execute on function public.pesquisa_envio_registrar(uuid, boolean, text)          from public, anon, authenticated;
grant execute on function public.notificacao_area_ligada(uuid, text)                     to service_role;
grant execute on function public.pesquisa_envio_preparar(uuid)                           to service_role;
grant execute on function public.pesquisa_envio_liberado(uuid)                           to service_role;
grant execute on function public.pesquisa_envio_registrar(uuid, boolean, text)           to service_role;
