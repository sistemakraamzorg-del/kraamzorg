-- =============================================================================
-- 0076_whatsapp_atendentes.sql · Revisão 2 da interface (10/11/2026), ação 12
-- PRD v4.8: D-29, 6.4 ("Um número, vários atendentes"), 13 e C-44.
--
-- Um número só, o oficial da Kraamzorg, com várias pessoas da equipe atendendo
-- por ele, cada uma com o próprio usuário:
--   1. mensagem.enviada_por_perfil_id: quem da equipe escreveu a resposta que
--      saiu pelo sistema. Mensagem digitada no aparelho chega sem autor.
--   2. conversa.atendente_perfil_id: a etiqueta de quem está atendendo.
--      Preenchida ao assumir (api.assumir_conversa ou transferência assumida)
--      e pela menção (api.transferir_conversa); limpa quando a conversa volta
--      à Isadora (gatilho, sem mexer em privado.retomar_agente). Etiqueta que
--      sobrou de uma pausa vencida pelo relógio não vale: as leituras a
--      escondem (privado.isadora_conduz) e o gatilho a limpa na próxima
--      mudança de pausa ou de modo.
--   3. privado.conversa_mencao: cada passagem de uma pessoa a outra, com a
--      nota interna. A nota nunca vai à família e é coluna sensível no log.
--   4. api.transferir_conversa(conversa_id, para_perfil_id, nota): a menção.
--      Avisa o colega no app, troca a etiqueta e deixa a troca no histórico.
--      Não muda o modo da conversa nem devolve à Isadora (11.7).
--   5. api.registrar_resposta_conversa: grava a resposta humana enviada pelo
--      sistema, com o texto mascarado e o autor.
--   6. api.atendimento_conversas e api.atendimento_conversa: o que a tela lê
--      (quem pode atender, etiquetas, autores das mensagens, menções e a
--      configuração da resposta). O comercial não lê perfil de colega pela RLS;
--      por isso os nomes saem por função.
--
-- A etiqueta e a menção não criam permissão (PRD 13): só comercial,
-- coordenação e diretoria, os papéis que já leem conversa, usam as funções e
-- recebem menção. Nada aqui impede o colega de ler a conversa.
-- O que a família recebe não muda: nenhum nome entra no texto (C-44).
--
-- Pode ser colada inteira no SQL Editor, mais de uma vez.
-- =============================================================================

-- 1. Colunas ------------------------------------------------------------------

alter table public.mensagem
  add column if not exists enviada_por_perfil_id uuid references public.perfil(id);
comment on column public.mensagem.enviada_por_perfil_id is '[v4.8, D-29] Quem da equipe escreveu a resposta enviada pelo sistema. Só com enviado_por = humano; mensagem digitada no aparelho chega sem autor.';
create index if not exists mensagem_enviada_por_perfil_id_idx
  on public.mensagem (enviada_por_perfil_id) where enviada_por_perfil_id is not null;

do $$
begin
  if not exists (select 1 from pg_catalog.pg_constraint
                 where conname = 'mensagem_autor_so_humano_ck' and conrelid = 'public.mensagem'::regclass) then
    alter table public.mensagem
      add constraint mensagem_autor_so_humano_ck
      check (enviada_por_perfil_id is null or enviado_por = 'humano');
  end if;
end
$$;

alter table public.conversa
  add column if not exists atendente_perfil_id uuid references public.perfil(id);
comment on column public.conversa.atendente_perfil_id is '[v4.8, D-29] Etiqueta de quem está atendendo a conversa. Diz quem atende, não quem pode ler. Muda só por função (assumir, transferência assumida, api.transferir_conversa) e é limpa quando a conversa volta à Isadora.';
create index if not exists conversa_atendente_perfil_id_idx
  on public.conversa (atendente_perfil_id) where atendente_perfil_id is not null;

-- 2. Menções ------------------------------------------------------------------

create table if not exists privado.conversa_mencao (
  id             uuid primary key default gen_random_uuid(),
  criado_em      timestamptz not null default now(),
  criado_por     uuid references public.perfil(id),
  conversa_id    uuid not null references public.conversa(id),
  de_perfil_id   uuid references public.perfil(id),
  para_perfil_id uuid not null references public.perfil(id),
  nota           text
);
comment on table privado.conversa_mencao is '[0076, D-29] Passagem de uma conversa de uma pessoa da equipe a outra, por menção. de_perfil_id é quem estava na etiqueta (nulo se ninguém); criado_por é quem marcou. A nota é interna, nunca vai à família. Só de inclusão, por api.transferir_conversa; leitura por api.atendimento_conversa.';
create index if not exists conversa_mencao_conversa_id_idx on privado.conversa_mencao (conversa_id, criado_em);
create index if not exists conversa_mencao_para_perfil_id_idx on privado.conversa_mencao (para_perfil_id);
create index if not exists conversa_mencao_de_perfil_id_idx on privado.conversa_mencao (de_perfil_id);
create index if not exists conversa_mencao_criado_por_idx on privado.conversa_mencao (criado_por);

drop trigger if exists auditar on privado.conversa_mencao;
create trigger auditar after insert or update or delete on privado.conversa_mencao
  for each row execute function privado.auditar('id');
alter table privado.conversa_mencao enable row level security;
revoke all on privado.conversa_mencao from public, anon, authenticated, service_role;

-- A nota pode citar o que a família contou: no log ela entra como "[oculto]"
-- mais o HMAC (ADR 0002). A fonte reaproveita 'sessao_p05' (acréscimo de
-- sessão) para não mexer na constraint da tabela.
insert into privado.auditoria_coluna_sensivel (entidade, coluna, fonte) values
  ('privado.conversa_mencao', 'nota', 'sessao_p05')
on conflict (entidade, coluna) do nothing;

-- 3. Parâmetros ----------------------------------------------------------------

insert into public.parametro (chave, valor, descricao) values
  ('conversa_resposta_canal', '"manual"',
   '[v4.8, D-29] Por qual canal sai a resposta que a equipe escreve na conversa do app: "manual" (o app só monta o link e a pessoa envia do aparelho; a mensagem volta sem autor), "uazapi" ou "cloud_api" (sai pelo número da Kraamzorg e grava quem escreveu). Padrão "manual", o caminho que não envia nada sozinho. Depende do T-01 [confirmar: Leonardo e implantação].'),
  ('conversa_mencao',
   '{"nota_max": 500, "aviso_titulo": "Marcaram você em uma conversa", "aviso_corpo": "Um colega passou uma conversa do WhatsApp para você. Abra para ler o recado e continuar o atendimento.", "evento_titulo": "Conversa passada a outra pessoa da equipe", "canais": ["app", "push"]}',
   '[v4.8, D-29] Menção dentro da conversa: tamanho máximo da nota interna, texto do aviso que o colega marcado recebe (sem nome de família), título do evento na linha do tempo e canais do aviso.')
on conflict (chave) do nothing;

-- PRD 6.8 [v4.8]: a equipe responde pelo sistema (C-19 resolvido em 10/11).
update public.parametro
   set valor = 'true',
       descricao = '[v4.8] PRD 6.8, 20.6, D-29: com verdadeiro, o campo de resposta aparece na conversa do app e a resposta sai pelo adaptador de mensageria (canal em conversa_resposta_canal). Com falso, a conversa é respondida só no WhatsApp do aparelho.'
 where chave = 'comercial_resposta_no_app'
   and valor = 'false'::jsonb
   -- só na primeira vez: colar a migration de novo não religa o que a
   -- diretoria desligou em Configurações (a descrição nova marca que já rodou)
   and coalesce(descricao, '') not like '[v4.8]%';

-- 4. Quem pode atender ----------------------------------------------------------

create or replace function privado.pode_atender_conversa(perfil_id uuid) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select exists (
    select 1
    from public.perfil p
    join public.usuario_papel up on up.usuario_id = p.id
    where p.id = pode_atender_conversa.perfil_id
      and p.ativo
      and up.papel in ('comercial', 'coordenacao', 'diretoria'));
$$;
comment on function privado.pode_atender_conversa(uuid) is '[0076] Perfil ativo com papel que lê conversas (PRD 13: comercial, coordenação ou diretoria). É quem pode receber menção. Sem grant.';
revoke execute on function privado.pode_atender_conversa(uuid) from public, anon, authenticated, service_role;

-- A Isadora conduz a conversa? Mesma conta de agente.estado_conversa (0053):
-- não saiu de vez e não há pausa valendo. Pausa com data passada continua
-- valendo enquanto houver transferência aberta ou assumida. Recebe as colunas
-- em vez de ler a linha, para o gatilho poder perguntar pelo estado antigo.
-- ponytail: não olha classificação nem freio (quem cala a Isadora ali é a
-- tela e o n8n); se a etiqueta precisar sumir nesses casos, a conta entra aqui.
create or replace function privado.isadora_conduz(conversa_id uuid, encerrado_em timestamptz, pausado_ate timestamptz)
  returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select isadora_conduz.encerrado_em is null
     and (isadora_conduz.pausado_ate is null
          or (isadora_conduz.pausado_ate <= pg_catalog.now()
              and not exists (select 1 from public.handoff h
                              where h.conversa_id = isadora_conduz.conversa_id
                                and h.status in ('aberto', 'assumido'))));
$$;
comment on function privado.isadora_conduz(uuid, timestamptz, timestamptz) is '[0076] Verdadeiro quando a Isadora conduz a conversa: não foi encerrada e não há pausa valendo (pausa vencida só continua com transferência aberta ou assumida, como na 0053). Com ela conduzindo, a etiqueta de quem atende não vale. Sem grant.';
revoke execute on function privado.isadora_conduz(uuid, timestamptz, timestamptz) from public, anon, authenticated, service_role;

-- 5. Etiqueta ao assumir ---------------------------------------------------------

create or replace function api.assumir_conversa(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_encerrada boolean;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if not exists (select 1 from public.conversa c where c.id = assumir_conversa.conversa_id) then
    raise exception 'api.assumir_conversa: conversa % não existe', assumir_conversa.conversa_id
      using errcode = 'P0002';
  end if;
  v_encerrada := privado.agente_encerrar_assumida(assumir_conversa.conversa_id);
  -- [0076, D-29] quem assume vira a etiqueta, mesmo com a Isadora já fora
  update public.conversa c
     set atendente_perfil_id = auth.uid()
   where c.id = assumir_conversa.conversa_id
     and c.atendente_perfil_id is distinct from auth.uid();
  return pg_catalog.jsonb_build_object(
    'ok', true,
    'conversa_id', assumir_conversa.conversa_id,
    'encerrada', v_encerrada,
    'atendente_perfil_id', auth.uid());
end;
$$;
comment on function api.assumir_conversa(uuid) is '[0060, 0076] "Assumir conversa" sem transferência aberta (item 40, A-01): comercial, coordenação ou diretoria, AAL pela regra do perfil. A Isadora sai da conversa de vez (privado.agente_encerrar_assumida) e quem assumiu vira a etiqueta de quem atende (D-29); só "Devolver à Isadora" (api.retomar_agente) a traz de volta. encerrada falso: a Isadora já estava fora.';
revoke execute on function api.assumir_conversa(uuid) from public, anon, service_role;
grant execute on function api.assumir_conversa(uuid) to authenticated;

create or replace function privado.handoff_assumido_encerra_agente() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.conversa_id is not null then
    perform privado.agente_encerrar_assumida(new.conversa_id);
    -- [0076, D-29] quem assumiu a transferência vira a etiqueta. Só quando a
    -- transferência passa a assumida: outra escrita de status numa já
    -- assumida não desfaz uma menção feita depois.
    if new.assumido_por is not null then
      if tg_op = 'UPDATE' then
        if old.status is not distinct from new.status then
          return null;
        end if;
      end if;
      update public.conversa c
         set atendente_perfil_id = new.assumido_por
       where c.id = new.conversa_id
         and c.atendente_perfil_id is distinct from new.assumido_por;
    end if;
  end if;
  return null;
end;
$$;
comment on function privado.handoff_assumido_encerra_agente() is '[0060, 0076] Gatilho: transferência que passa a assumido encerra a Isadora na conversa (privado.agente_encerrar_assumida) e põe quem assumiu na etiqueta de quem atende (D-29). Resolver sem assumir não encerra. Sem grant.';
revoke execute on function privado.handoff_assumido_encerra_agente() from public, anon, authenticated, service_role;

-- 6. Etiqueta limpa quando a conversa volta à Isadora ---------------------------
-- Por gatilho, para não recopiar privado.retomar_agente nem
-- api.retomar_pausa_conversa: saiu de humano_comercial ou a pausa foi tirada
-- e nada mais segura a Isadora, a etiqueta sai junto.

--
-- A pausa que vence pelo relógio não gera UPDATE. Por isso o gatilho também
-- limpa a etiqueta que sobrou quando a pausa ou o modo muda e a Isadora
-- estava conduzindo antes (pausa nova por alguém digitar no aparelho, reunião
-- realizada): sem isso a pessoa antiga voltaria a aparecer como quem atende.
-- Quem grava a etiqueta no mesmo UPDATE fica com a que gravou.
create or replace function privado.conversa_limpar_atendente() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.atendente_perfil_id is not null
     and new.atendente_perfil_id is not distinct from old.atendente_perfil_id
     and ((new.agente_encerrado_em is null and new.agente_pausado_ate is null)
          or privado.isadora_conduz(old.id, old.agente_encerrado_em, old.agente_pausado_ate)) then
    new.atendente_perfil_id := null;
  end if;
  return new;
end;
$$;
comment on function privado.conversa_limpar_atendente() is '[0076, D-29] Gatilho BEFORE UPDATE de conversa: limpa a etiqueta de quem atende quando a conversa volta à Isadora (sai de humano_comercial ou a pausa é retirada) e quando a pausa ou o modo muda com a Isadora conduzindo antes (etiqueta que sobrou de pausa vencida). Sem grant.';
revoke execute on function privado.conversa_limpar_atendente() from public, anon, authenticated, service_role;

drop trigger if exists conversa_limpar_atendente on public.conversa;
create trigger conversa_limpar_atendente
  before update of agente_encerrado_em, agente_pausado_ate on public.conversa
  for each row execute function privado.conversa_limpar_atendente();

-- Transferência nova conta como pausa valendo (0053) mesmo com a data da
-- pausa já passada. As funções que abrem transferência mexem na pausa ou no
-- modo antes, e o gatilho acima limpa a sobra; se agente_pausa_handoff_horas
-- faltar, não há esse UPDATE. Aqui a sobra sai antes de a transferência
-- existir, para a pessoa antiga não reaparecer como quem atende.
create or replace function privado.handoff_limpar_atendente_vencido() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.conversa_id is not null then
    update public.conversa c
       set atendente_perfil_id = null
     where c.id = new.conversa_id
       and c.atendente_perfil_id is not null
       and privado.isadora_conduz(c.id, c.agente_encerrado_em, c.agente_pausado_ate);
  end if;
  return new;
end;
$$;
comment on function privado.handoff_limpar_atendente_vencido() is '[0076, D-29] Gatilho BEFORE INSERT de handoff: se a Isadora conduzia a conversa, a etiqueta que sobrou de uma pausa vencida é limpa antes de a transferência passar a segurar a pausa. Sem grant.';
revoke execute on function privado.handoff_limpar_atendente_vencido() from public, anon, authenticated, service_role;

drop trigger if exists handoff_limpar_atendente_vencido on public.handoff;
create trigger handoff_limpar_atendente_vencido
  before insert on public.handoff
  for each row execute function privado.handoff_limpar_atendente_vencido();

-- 7. Menção: passar a conversa a um colega ---------------------------------------

create or replace function api.transferir_conversa(conversa_id uuid, para_perfil_id uuid, nota text default null)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_uid    uuid := auth.uid();
  v_c      public.conversa;
  v_cfg    jsonb := coalesce(privado.agente_parametro('conversa_mencao'), '{}'::jsonb);
  v_max    integer;
  v_nota   text := nullif(pg_catalog.btrim(transferir_conversa.nota), '');
  v_canais text[];
  v_mencao uuid;
  v_de     uuid;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if transferir_conversa.conversa_id is null or transferir_conversa.para_perfil_id is null then
    raise exception 'api.transferir_conversa: conversa_id e para_perfil_id são obrigatórios'
      using errcode = '22023';
  end if;

  select c.* into v_c from public.conversa c where c.id = transferir_conversa.conversa_id for update;
  if not found then
    raise exception 'api.transferir_conversa: conversa % não existe', transferir_conversa.conversa_id
      using errcode = 'P0002';
  end if;

  if transferir_conversa.para_perfil_id = v_uid then
    raise exception 'api.transferir_conversa: para assumir você mesmo, use api.assumir_conversa'
      using errcode = '22023';
  end if;
  -- a menção não cria permissão (PRD 13): só quem já lê conversas a recebe
  if not privado.pode_atender_conversa(transferir_conversa.para_perfil_id) then
    raise exception 'api.transferir_conversa: a pessoa marcada não tem acesso às conversas (PRD 13)'
      using errcode = '22023';
  end if;
  -- sem o texto do parâmetro o aviso e a linha do tempo sairiam com a chave
  -- técnica no lugar do título: recusa antes de gravar qualquer coisa
  if nullif(v_cfg ->> 'aviso_titulo', '') is null or nullif(v_cfg ->> 'evento_titulo', '') is null then
    raise exception 'api.transferir_conversa: conversa_mencao_incompleto: parametro conversa_mencao sem aviso_titulo ou evento_titulo'
      using errcode = '22023';
  end if;
  -- etiqueta que sobrou de uma pausa vencida não conta: a Isadora conduz
  v_de := case when privado.isadora_conduz(v_c.id, v_c.agente_encerrado_em, v_c.agente_pausado_ate)
               then null else v_c.atendente_perfil_id end;
  if v_de is not distinct from transferir_conversa.para_perfil_id then
    return pg_catalog.jsonb_build_object('ok', true, 'conversa_id', v_c.id, 'alterado', false,
                                         'para_perfil_id', transferir_conversa.para_perfil_id);
  end if;

  v_max := case when pg_catalog.jsonb_typeof(v_cfg -> 'nota_max') = 'number'
                then (v_cfg ->> 'nota_max')::numeric::integer end;
  if v_nota is not null and v_max is not null and pg_catalog.char_length(v_nota) > v_max then
    raise exception 'api.transferir_conversa: a nota passa de % caracteres', v_max
      using errcode = '22023';
  end if;
  if v_nota is not null then
    v_nota := privado.mascarar_documentos(v_nota);
  end if;

  -- só a etiqueta muda: o modo da conversa fica como está (11.7)
  update public.conversa c
     set atendente_perfil_id = transferir_conversa.para_perfil_id
   where c.id = v_c.id;

  insert into privado.conversa_mencao (conversa_id, de_perfil_id, para_perfil_id, nota, criado_por)
  values (v_c.id, v_de, transferir_conversa.para_perfil_id, v_nota, v_uid)
  returning id into v_mencao;

  -- aviso só para a pessoa marcada, sem nome de família e sem a nota
  select coalesce(pg_catalog.array_agg(x.canal), array['app'])
    into v_canais
    from pg_catalog.jsonb_array_elements_text(
           case when pg_catalog.jsonb_typeof(v_cfg -> 'canais') = 'array' then v_cfg -> 'canais' else '[]'::jsonb end
         ) as x(canal)
   where x.canal in ('app', 'push', 'whatsapp_interno', 'email');
  insert into public.notificacao (usuario_id, prioridade, titulo, corpo, link, canais, criado_por)
  values (transferir_conversa.para_perfil_id, 'normal',
          v_cfg ->> 'aviso_titulo',
          nullif(v_cfg ->> 'aviso_corpo', ''),
          '/conversas/' || v_c.id::text,
          v_canais, v_uid);

  if v_c.familia_id is not null then
    insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito, criado_por)
    values (privado.familia_vigente(v_c.familia_id), 'conversa_transferida',
            v_cfg ->> 'evento_titulo',
            pg_catalog.jsonb_build_object('conversa_id', v_c.id, 'mencao_id', v_mencao,
                                          'de_perfil_id', v_de,
                                          'para_perfil_id', transferir_conversa.para_perfil_id),
            false, v_uid);
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'conversa_id', v_c.id,
    'alterado', true,
    'mencao_id', v_mencao,
    'de_perfil_id', v_de,
    'para_perfil_id', transferir_conversa.para_perfil_id);
end;
$$;
comment on function api.transferir_conversa(uuid, uuid, text) is '[0076, D-29] Transferência por menção: comercial, coordenação ou diretoria marca um colega ativo que também lê conversas. O colega vira a etiqueta de quem atende, recebe um aviso (parametro.conversa_mencao, sem nome de família e sem a nota) e a troca fica em privado.conversa_mencao e na linha do tempo da família. A nota é interna, mascarada e limitada por nota_max. Não muda o modo da conversa nem devolve à Isadora. Marcar a si mesmo é recusado (22023); marcar quem já está na etiqueta não muda nada (etiqueta que sobrou com a Isadora conduzindo não conta). Sem aviso_titulo ou evento_titulo no parâmetro, recusa (22023, conversa_mencao_incompleto).';

-- 8. Resposta humana enviada pelo sistema ---------------------------------------

create or replace function api.registrar_resposta_conversa(conversa_id uuid, texto text, wa_message_id text default null)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_uid      uuid := auth.uid();
  v_texto    text := nullif(pg_catalog.btrim(registrar_resposta_conversa.texto), '');
  v_wamid    text := nullif(pg_catalog.btrim(registrar_resposta_conversa.wa_message_id), '');
  v_mensagem uuid;
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  if v_texto is null then
    raise exception 'api.registrar_resposta_conversa: o texto enviado é obrigatório'
      using errcode = '22023';
  end if;
  perform 1 from public.conversa c where c.id = registrar_resposta_conversa.conversa_id for update;
  if not found then
    raise exception 'api.registrar_resposta_conversa: conversa % não existe', registrar_resposta_conversa.conversa_id
      using errcode = 'P0002';
  end if;

  -- O envio já passou pelo adaptador e pelo freio; aqui fica só o registro.
  -- Quem tira a Isadora da conversa é "Assumir": a ação do app recusa enviar
  -- por canal de API em conversa não assumida, antes de qualquer envio (o
  -- eco do envio do app é descartado no n8n e não pausa a Isadora).
  -- Se o provedor devolver a mesma mensagem antes (mesmo wa_message_id), a
  -- linha que chegou primeiro vale e o autor não é gravado (mensagem não
  -- aceita UPDATE fora da transcrição).
  insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, wa_message_id,
                               enviada_por_perfil_id, criado_por)
  values (registrar_resposta_conversa.conversa_id, 'saida', 'humano', 'texto',
          privado.mascarar_documentos(v_texto), v_wamid, v_uid, v_uid)
  on conflict (wa_message_id) do nothing
  returning id into v_mensagem;

  update public.conversa c
     set ultima_saida_em = pg_catalog.now()
   where c.id = registrar_resposta_conversa.conversa_id;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'conversa_id', registrar_resposta_conversa.conversa_id,
    'mensagem_id', v_mensagem,
    'duplicada', v_mensagem is null);
end;
$$;
comment on function api.registrar_resposta_conversa(uuid, text, text) is '[0076, D-29] Registra a resposta que alguém da equipe enviou pela conversa do app, depois de o adaptador de mensageria ter enviado (freio conferido lá): mensagem humana com o texto mascarado e o autor em enviada_por_perfil_id. Comercial, coordenação ou diretoria, AAL pela regra do perfil. wa_message_id repetido não duplica (duplicada verdadeiro). A auditoria do insert oculta o conteúdo.';

-- 9. O que a tela lê ------------------------------------------------------------

create or replace function api.atendimento_conversas() returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_canal text := coalesce(privado.agente_parametro('conversa_resposta_canal') #>> '{}', 'manual');
  v_cfg   jsonb := coalesce(privado.agente_parametro('conversa_mencao'), '{}'::jsonb);
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if v_canal not in ('manual', 'uazapi', 'cloud_api') then
    v_canal := 'manual';
  end if;
  return pg_catalog.jsonb_build_object(
    'config', pg_catalog.jsonb_build_object(
      'resposta_no_app', coalesce(privado.agente_parametro('comercial_resposta_no_app') = 'true'::jsonb, false),
      'canal', v_canal,
      'nota_max', case when pg_catalog.jsonb_typeof(v_cfg -> 'nota_max') = 'number'
                       then (v_cfg ->> 'nota_max')::numeric::integer end),
    'atendentes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', p.id, 'nome', p.nome, 'pode_atender', p.ativo) order by p.nome, p.id)
      from public.perfil p
      where exists (select 1 from public.usuario_papel up
                    where up.usuario_id = p.id
                      and up.papel in ('comercial', 'coordenacao', 'diretoria'))), '[]'::jsonb),
    'conversas', coalesce((
      select pg_catalog.jsonb_object_agg(c.id::text, c.atendente_perfil_id)
      from public.conversa c
      where c.atendente_perfil_id is not null
        and not privado.isadora_conduz(c.id, c.agente_encerrado_em, c.agente_pausado_ate)), '{}'::jsonb));
end;
$$;
comment on function api.atendimento_conversas() is '[0076, D-29] Para a lista e a conversa do app: a configuração da resposta (parametro.comercial_resposta_no_app, conversa_resposta_canal e o tamanho da nota), as pessoas com papel que lê conversas (id, nome e se podem receber menção) e a etiqueta de quem atende cada conversa (só as que não estão com a Isadora). Comercial, coordenação ou diretoria, AAL pela regra do perfil. Existe porque o comercial não lê parametro nem o perfil dos colegas pela RLS.';

create or replace function api.atendimento_conversa(conversa_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  return pg_catalog.jsonb_build_object(
    'atendente_perfil_id', (select c.atendente_perfil_id from public.conversa c
                            where c.id = atendimento_conversa.conversa_id
                              and not privado.isadora_conduz(c.id, c.agente_encerrado_em, c.agente_pausado_ate)),
    'autores', coalesce((
      select pg_catalog.jsonb_object_agg(m.id::text, m.enviada_por_perfil_id)
      from public.mensagem m
      where m.conversa_id = atendimento_conversa.conversa_id
        and m.enviada_por_perfil_id is not null), '{}'::jsonb),
    'mencoes', coalesce((
      select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
               'id', cm.id,
               'por_perfil_id', cm.criado_por,
               'de_perfil_id', cm.de_perfil_id,
               'para_perfil_id', cm.para_perfil_id,
               'nota', cm.nota,
               'criado_em', cm.criado_em) order by cm.criado_em, cm.id)
      from privado.conversa_mencao cm
      where cm.conversa_id = atendimento_conversa.conversa_id), '[]'::jsonb));
end;
$$;
comment on function api.atendimento_conversa(uuid) is '[0076, D-29] Para a conversa aberta no app: a etiqueta de quem atende, o autor de cada resposta enviada pelo sistema (mensagem_id para perfil_id) e as menções com a nota interna. Comercial, coordenação ou diretoria, AAL pela regra do perfil. A nota nunca sai daqui para a família.';

-- 10. Grants ---------------------------------------------------------------------

revoke execute on function api.transferir_conversa(uuid, uuid, text)         from public, anon, service_role;
revoke execute on function api.registrar_resposta_conversa(uuid, text, text) from public, anon, service_role;
revoke execute on function api.atendimento_conversas()                       from public, anon, service_role;
revoke execute on function api.atendimento_conversa(uuid)                    from public, anon, service_role;
grant execute on function api.transferir_conversa(uuid, uuid, text)          to authenticated;
grant execute on function api.registrar_resposta_conversa(uuid, text, text)  to authenticated;
grant execute on function api.atendimento_conversas()                        to authenticated;
grant execute on function api.atendimento_conversa(uuid)                     to authenticated;

-- 11. Conversas já assumidas: a etiqueta nasce de quem assumiu a transferência --

update public.conversa c
   set atendente_perfil_id = h.assumido_por
  from (select distinct on (x.conversa_id) x.conversa_id, x.assumido_por
          from public.handoff x
         where x.status = 'assumido' and x.conversa_id is not null and x.assumido_por is not null
         order by x.conversa_id, x.assumido_em desc nulls last) h
 where c.id = h.conversa_id
   and c.agente_encerrado_em is not null
   and c.atendente_perfil_id is null;

-- Conversa assumida pelo botão "Assumir conversa" da 0060, sem transferência:
-- quem assumiu está no log (o mais recente agente_encerrado da conversa). O
-- preenchimento da própria 0060 gravou o log sem usuário e fica de fora, assim
-- como quem já não lê conversas. Para o resto, a tela oferece "Assumir".
update public.conversa c
   set atendente_perfil_id = l.usuario_id
  from (select distinct on (x.entidade_id) x.entidade_id, x.usuario_id
          from public.log_auditoria x
         where x.acao = 'agente_encerrado' and x.entidade = 'conversa'
         order by x.entidade_id, x.id desc) l
 where l.entidade_id = c.id::text
   and l.usuario_id is not null
   and privado.pode_atender_conversa(l.usuario_id)
   and c.agente_encerrado_em is not null
   and c.agente_encerrado_motivo = 'assumida_pela_equipe'
   and c.atendente_perfil_id is null;
