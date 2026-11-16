-- =============================================================================
-- 0066b_contadora_log_auditoria.sql · Auditoria 2, item 51 e achado S-06
--
-- Rode depois do 0066a (que cria o valor 'contadora' do enum). Tudo aqui
-- vai numa transação: ou entra inteiro, ou nada muda.
--
-- 1. Papel contadora (item 51). Privilégio mínimo:
--    * nenhuma política de tabela nova: num select direto a contadora só
--      vê a própria linha de perfil e de usuario_papel, como todo papel;
--    * MFA obrigatório (privado.perfil_exige_mfa), porque a nota tem valor,
--      pagador e CPF;
--    * entra só nas sete funções de nota fiscal (0024), as mesmas do
--      financeiro: fila, detalhe, dados de emissão, emitir, registrar
--      resultado, registrar emissão à mão e abrir PDF ou XML;
--    * quem só tem o papel contadora não recebe o nome nem o id da família
--      nem o id do contrato (privado.nota_so_contadora): recebe o tomador
--      (quem paga), que é o que a nota precisa. Os dados de emissão (CPF e
--      endereço do tomador) continuam saindo só sob pedido, nota a nota, com
--      a leitura gravada no log (privado.nota_montar).
--
-- 2. Consulta do log de auditoria pela diretoria (S-06): api.log_auditoria_consulta,
--    com período, pessoa, ação e entidade, paginada. Devolve quando, quem,
--    ação, entidade, origem e os NOMES dos campos que mudaram, nunca os
--    valores (os sensíveis já estão como "[oculto]" e HMAC; os demais
--    também não saem, para a tela não virar uma cópia do cadastro). Omite as
--    linhas de parâmetro restrito, como api.log_auditoria (0029). A própria
--    consulta vira uma linha 'leitura' no log antes de devolver.
-- =============================================================================

begin;

-- =============================================================================
-- 1. MFA obrigatório para a contadora
--
-- Mesmo corpo da 0007, mais a contadora. As políticas exige_mfa_do_perfil e
-- privado.autorizar chamam esta função; trocar o corpo vale para todas.
-- src/lib/auth/papeis.ts (PAPEIS_COM_MFA) espelha a lista, e o teste
-- papeis.test.ts lê a versão mais nova desta função nas migrations.
-- =============================================================================

create or replace function privado.perfil_exige_mfa() returns boolean
  language sql
  stable
  set search_path = ''
  as $$
  select privado.tem_papel('enfermeira')
      or privado.tem_papel('financeiro')
      or privado.tem_papel('coordenacao')
      or privado.tem_papel('diretoria')
      or privado.tem_papel('contadora')
$$;
comment on function privado.perfil_exige_mfa() is 'Verdadeiro se auth.uid() tem papel enfermeira, financeiro, coordenacao, diretoria ou contadora (perfis com MFA obrigatório, PRD 13; contadora na 0066). Sem grant: usada pelos wrappers de api.';

-- As políticas restritivas exige_mfa_do_perfil (0007) trazem a lista dos
-- papéis escrita por extenso, não chamam a função acima. Das tabelas com
-- select direto, a contadora só alcança linhas em tarefa e notificacao (as
-- próprias, como todo papel; perfil e usuario_papel ficam abertos na
-- própria linha em AAL1 por desenho). Nessas duas a política passa a
-- contar a contadora: sem AAL2, nem as próprias. As demais tabelas não têm
-- política que a deixe ver nada (matriz do pgTAP 007).
drop policy exige_mfa_do_perfil on public.tarefa;
create policy exige_mfa_do_perfil on public.tarefa as restrictive for all to authenticated
  using ((select privado.aal2())
         or not ((select privado.tem_papel('enfermeira')) or (select privado.tem_papel('financeiro'))
                 or (select privado.tem_papel('coordenacao')) or (select privado.tem_papel('diretoria'))
                 or (select privado.tem_papel('contadora'))))
  with check ((select privado.aal2())
              or not ((select privado.tem_papel('enfermeira')) or (select privado.tem_papel('financeiro'))
                      or (select privado.tem_papel('coordenacao')) or (select privado.tem_papel('diretoria'))
                      or (select privado.tem_papel('contadora'))));

drop policy exige_mfa_do_perfil on public.notificacao;
create policy exige_mfa_do_perfil on public.notificacao as restrictive for all to authenticated
  using ((select privado.aal2())
         or not ((select privado.tem_papel('enfermeira')) or (select privado.tem_papel('financeiro'))
                 or (select privado.tem_papel('coordenacao')) or (select privado.tem_papel('diretoria'))
                 or (select privado.tem_papel('contadora'))))
  with check ((select privado.aal2())
              or not ((select privado.tem_papel('enfermeira')) or (select privado.tem_papel('financeiro'))
                      or (select privado.tem_papel('coordenacao')) or (select privado.tem_papel('diretoria'))
                      or (select privado.tem_papel('contadora'))));


-- =============================================================================
-- 2. Notas fiscais: a contadora entra, sem dado de família
-- =============================================================================

create function privado.nota_so_contadora() returns boolean
  language sql
  stable
  set search_path = ''
  as $$
  select not (privado.tem_papel('financeiro') or privado.tem_papel('diretoria'))
$$;
comment on function privado.nota_so_contadora() is '[0066] Verdadeiro para quem abre as notas só com o papel contadora (sem financeiro nem diretoria): as funções de nota devolvem o tomador, sem nome nem id da família e sem id do contrato. Chamar depois de privado.autorizar. Sem grant.';

create or replace function api.notas_fiscais(p_situacao text default null) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_itens  jsonb;
  v_resumo jsonb;
  v_so     boolean;
begin
  perform privado.autorizar(array['financeiro', 'diretoria', 'contadora']::public.papel_usuario[], true);
  v_so := privado.nota_so_contadora();
  if p_situacao is not null and p_situacao not in ('pendente', 'processando', 'emitida', 'erro', 'cancelada') then
    perform privado.recusar('nota', 'situacao_invalida');
  end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'id', n.id, 'cobranca_id', n.cobranca_id,
           'contrato_id', case when v_so then null else c.contrato_id end,
           'familia_id', case when v_so then null else k.familia_id end,
           'familia_nome', case when v_so then null else f.nome_exibicao end,
           'tomador_nome', p.nome, 'parcela', c.parcela,
           'valor_centavos', c.valor_centavos, 'pago_em', c.pago_em, 'status', n.status, 'numero', n.numero,
           'provider', n.provider, 'erro', n.erro, 'tentativas', n.tentativas, 'manual', n.manual,
           'tem_pdf', n.pdf_path is not null, 'tem_xml', n.xml_path is not null,
           'emitida_em', n.emitida_em, 'criado_em', n.criado_em)
           order by (n.status = 'emitida'), (n.status = 'cancelada'), c.pago_em nulls last, n.criado_em), '[]'::jsonb)
    into v_itens
  from (select * from public.nota_fiscal x where p_situacao is null or x.status::text = p_situacao limit 300) n
  join public.cobranca c on c.id = n.cobranca_id
  join public.contrato k on k.id = c.contrato_id
  join public.familia f on f.id = k.familia_id
  left join public.pessoa p on p.id = coalesce(k.pagador_pessoa_id, k.contratante_pessoa_id);

  select pg_catalog.jsonb_build_object(
           'pendentes', count(*) filter (where status = 'pendente'),
           'processando', count(*) filter (where status = 'processando'),
           'emitidas', count(*) filter (where status = 'emitida'),
           'com_erro', count(*) filter (where status = 'erro'),
           'canceladas', count(*) filter (where status = 'cancelada'))
    into v_resumo from public.nota_fiscal;

  return pg_catalog.jsonb_build_object(
    'resumo', v_resumo, 'notas', v_itens,
    'emissao_automatica', coalesce((privado.venda_parametro('nfse_emissao') ->> 'automatica')::boolean, false));
end;
$$;
comment on function api.notas_fiscais(text) is '[P43; 0066] Notas fiscais: estado, número, valor, quem paga (o tomador), tentativas, motivo do erro e se há PDF e XML; mais o resumo por estado e se a emissão automática está ligada (parametro.nfse_emissao). No máximo 300. Financeiro, diretoria e contadora, AAL2; só a contadora recebe sem nome nem id da família e sem id do contrato.';

create or replace function api.nota_fiscal(p_nota_id uuid) returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
declare
  v_n public.nota_fiscal;
  v_c public.cobranca;
  v_k public.contrato;
  v_f public.familia;
  v_p public.pessoa;
  v_d public.pessoa_dados_contrato;
  v_srv jsonb := privado.venda_parametro('nfse_servico');
  v_so boolean;
begin
  perform privado.autorizar(array['financeiro', 'diretoria', 'contadora']::public.papel_usuario[], true);
  v_so := privado.nota_so_contadora();
  select n.* into v_n from public.nota_fiscal n where n.id = p_nota_id;
  if not found then
    perform privado.recusar('nota', 'inexistente');
  end if;
  select c.* into v_c from public.cobranca c where c.id = v_n.cobranca_id;
  select k.* into v_k from public.contrato k where k.id = v_c.contrato_id;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  select p.* into v_p from public.pessoa p where p.id = coalesce(v_k.pagador_pessoa_id, v_k.contratante_pessoa_id);
  select d.* into v_d from public.pessoa_dados_contrato d where d.pessoa_id = v_p.id;
  return pg_catalog.jsonb_build_object(
    'id', v_n.id, 'cobranca_id', v_c.id,
    'contrato_id', case when v_so then null else v_k.id end,
    'familia_id', case when v_so then null else v_f.id end,
    'familia_nome', case when v_so then null else v_f.nome_exibicao end,
    'tomador_nome', v_p.nome, 'tomador_tem_cpf', v_d.cpf is not null,
    'parcela', v_c.parcela, 'valor_centavos', v_c.valor_centavos, 'pago_em', v_c.pago_em,
    'cobranca_situacao', v_c.status, 'status', v_n.status, 'numero', v_n.numero, 'provider', v_n.provider,
    'provider_ref', v_n.provider_ref, 'erro', v_n.erro, 'tentativas', v_n.tentativas, 'manual', v_n.manual,
    'tem_pdf', v_n.pdf_path is not null, 'tem_xml', v_n.xml_path is not null,
    'emitida_em', v_n.emitida_em, 'criado_em', v_n.criado_em, 'versao', v_n.edicao,
    'codigo_servico', v_srv ->> 'codigo', 'descricao_servico', v_srv ->> 'descricao',
    'emissao_automatica', coalesce((privado.venda_parametro('nfse_emissao') ->> 'automatica')::boolean, false),
    'pode_emitir', v_n.status in ('pendente', 'erro') and v_c.status = 'paga',
    'pode_consultar', v_n.status = 'processando' and v_n.provider_ref is not null);
end;
$$;
comment on function api.nota_fiscal(uuid) is '[P43; 0066] Uma nota fiscal, sem CPF nem endereço: estado, número, tomador (quem paga), valor, tentativas, motivo do erro, código e descrição do serviço e o que dá para fazer. Financeiro, diretoria e contadora, AAL2; só a contadora recebe sem nome nem id da família e sem id do contrato.';

create or replace function api.dados_emissao_nota(p_nota_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_st text;
begin
  perform privado.autorizar(array['financeiro', 'diretoria', 'contadora']::public.papel_usuario[], true);
  select n.status::text into v_st from public.nota_fiscal n where n.id = p_nota_id;
  if v_st is null then
    perform privado.recusar('nota', 'inexistente');
  end if;
  if v_st not in ('pendente', 'erro') then
    perform privado.recusar('nota', v_st || '_nao_emite');
  end if;
  if privado.nota_so_contadora() then
    return privado.nota_montar(p_nota_id) - 'familia_id';
  end if;
  return privado.nota_montar(p_nota_id);
end;
$$;
comment on function api.dados_emissao_nota(uuid) is '[P43; 0066] Tudo o que a emissão pede, com CPF e endereço completos do tomador (quem paga, C-10) e o serviço do cadastro. Só de nota pendente ou com erro, cobrança paga. Grava a leitura do CPF no log. Financeiro, diretoria e contadora, AAL2; só a contadora recebe sem o id da família.';

create or replace function api.iniciar_emissao_nota(p_nota_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['financeiro', 'diretoria', 'contadora']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  perform privado.nota_iniciar(p_nota_id);
  return pg_catalog.jsonb_build_object('id', p_nota_id, 'status', 'processando');
end;
$$;
comment on function api.iniciar_emissao_nota(uuid) is '[P43; 0066] Marca a nota como processando e conta a tentativa, antes de pedir ao provedor. Recusa nota emitida, cancelada ou já em processamento há menos de dez minutos. Financeiro, diretoria e contadora, AAL2.';

create or replace function api.registrar_resultado_nota(
  p_nota_id      uuid,
  p_estado       text,
  p_provider_ref text default null,
  p_numero       text default null,
  p_pdf_path     text default null,
  p_xml_path     text default null,
  p_erro         text default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['financeiro', 'diretoria', 'contadora']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  return privado.nota_registrar(p_nota_id, p_estado, p_provider_ref, p_numero, p_pdf_path, p_xml_path, p_erro);
end;
$$;
comment on function api.registrar_resultado_nota(uuid, text, text, text, text, text, text) is '[P43; 0066] Guarda o que o provedor respondeu: emitida (número obrigatório), erro (com o motivo) ou ainda processando. Financeiro, diretoria e contadora, AAL2.';

create or replace function api.registrar_nota_manual(
  p_nota_id    uuid,
  p_numero     text,
  p_emitida_em date,
  p_provider   text default null,
  p_pdf_path   text default null,
  p_xml_path   text default null
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
begin
  perform privado.autorizar(array['financeiro', 'diretoria', 'contadora']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  return privado.nota_registrar_manual(p_nota_id, p_numero, p_provider, p_emitida_em, p_pdf_path, p_xml_path);
end;
$$;
comment on function api.registrar_nota_manual(uuid, text, date, text, text, text) is '[P43; 0066] Registra uma nota emitida à mão no portal do provedor (emissão manual assistida): número, data, PDF e XML opcionais. Financeiro, diretoria e contadora, AAL2.';

create or replace function api.arquivo_da_nota(p_nota_id uuid, p_tipo text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_n public.nota_fiscal;
begin
  perform privado.autorizar(array['financeiro', 'diretoria', 'contadora']::public.papel_usuario[], true);
  if p_tipo not in ('pdf', 'xml') then
    perform privado.recusar('nota', 'tipo_invalido');
  end if;
  select n.* into v_n from public.nota_fiscal n where n.id = p_nota_id;
  if not found then
    perform privado.recusar('nota', 'inexistente');
  end if;
  if (case p_tipo when 'pdf' then v_n.pdf_path else v_n.xml_path end) is null then
    perform privado.recusar('nota', 'sem_arquivo');
  end if;
  perform privado.venda_log('nota_arquivo_aberto', 'nota_fiscal', v_n.id::text, null, pg_catalog.jsonb_build_object('tipo', p_tipo));
  return pg_catalog.jsonb_build_object('caminho', case p_tipo when 'pdf' then v_n.pdf_path else v_n.xml_path end);
end;
$$;
comment on function api.arquivo_da_nota(uuid, text) is '[P43; 0066] Caminho do PDF ou do XML da nota no storage privado (notas/<id>.pdf ou .xml); o servidor assina a URL curta. Registra a abertura no log. Financeiro, diretoria e contadora, AAL2.';


-- =============================================================================
-- 3. Consulta do log de auditoria pela diretoria (S-06)
-- =============================================================================

-- O filtro por período ordena e recorta por criado_em; sem índice, cada
-- página varreria o log inteiro.
create index if not exists log_auditoria_criado_em_idx on public.log_auditoria (criado_em desc);

create function api.log_auditoria_consulta(
  desde      timestamptz,
  ate        timestamptz,
  usuario_id uuid default null,
  acao       text default null,
  entidade   text default null,
  pagina     integer default 1,
  por_pagina integer default 50
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_pagina  integer := greatest(coalesce(log_auditoria_consulta.pagina, 1), 1);
  v_tamanho integer := least(greatest(coalesce(log_auditoria_consulta.por_pagina, 50), 1), 200);
  v_acao    text := nullif(pg_catalog.btrim(log_auditoria_consulta.acao), '');
  v_ent     text := nullif(pg_catalog.btrim(log_auditoria_consulta.entidade), '');
  v_total   bigint;
  v_itens   jsonb;
  v_opcoes  jsonb;
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  if log_auditoria_consulta.desde is null or log_auditoria_consulta.ate is null
     or log_auditoria_consulta.ate <= log_auditoria_consulta.desde then
    raise exception 'log:periodo_invalido informe o início e o fim do período, com o fim depois do início'
      using errcode = 'P0001';
  end if;

  -- A leitura do log também fica no log, antes de devolver (PRD 13).
  perform privado.registrar_leitura('log_auditoria', null, pg_catalog.jsonb_build_object(
    'funcao', 'api.log_auditoria_consulta',
    'desde', log_auditoria_consulta.desde, 'ate', log_auditoria_consulta.ate,
    'usuario_id', log_auditoria_consulta.usuario_id, 'acao', v_acao, 'entidade', v_ent,
    'pagina', v_pagina));

  with base as (
    select l.id, l.criado_em, l.usuario_id, l.acao, l.entidade, l.entidade_id, l.origem,
           l.valor_antes, l.valor_depois
      from public.log_auditoria l
     where l.criado_em >= log_auditoria_consulta.desde
       and l.criado_em < log_auditoria_consulta.ate
       and not (l.entidade = 'parametro' and privado.parametro_restrito(l.entidade_id))
  ), filtrado as (
    select b.* from base b
     where (log_auditoria_consulta.usuario_id is null or b.usuario_id = log_auditoria_consulta.usuario_id)
       and (v_acao is null or b.acao = v_acao)
       and (v_ent is null or b.entidade = v_ent)
  ), pag as (
    select f.* from filtrado f order by f.id desc
     limit v_tamanho offset (v_pagina - 1) * v_tamanho
  )
  select
    (select count(*) from filtrado),
    (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
              'id', g.id, 'quando', g.criado_em, 'usuario_id', g.usuario_id, 'quem', p.nome,
              'acao', g.acao, 'entidade', g.entidade, 'entidade_id', g.entidade_id, 'origem', g.origem,
              -- só os nomes dos campos gravados, nunca os valores
              'campos', case when pg_catalog.jsonb_typeof(coalesce(g.valor_depois, g.valor_antes)) = 'object'
                             then (select pg_catalog.jsonb_agg(k order by k)
                                     from pg_catalog.jsonb_object_keys(coalesce(g.valor_depois, g.valor_antes)) k) end)
              order by g.id desc), '[]'::jsonb)
       from pag g left join public.perfil p on p.id = g.usuario_id),
    pg_catalog.jsonb_build_object(
      'pessoas', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p.id, 'nome', p.nome) order by p.nome)
                             from public.perfil p where p.id in (select b.usuario_id from base b)), '[]'::jsonb),
      'acoes', coalesce((select pg_catalog.jsonb_agg(x order by x) from (select distinct b.acao as x from base b) a), '[]'::jsonb),
      'entidades', coalesce((select pg_catalog.jsonb_agg(x order by x) from (select distinct b.entidade as x from base b) e), '[]'::jsonb))
    into v_total, v_itens, v_opcoes;

  return pg_catalog.jsonb_build_object(
    'itens', v_itens, 'total', v_total, 'pagina', v_pagina, 'por_pagina', v_tamanho, 'opcoes', v_opcoes);
end;
$$;
comment on function api.log_auditoria_consulta(timestamptz, timestamptz, uuid, text, text, integer, integer) is '[0066, Auditoria 2 S-06] Consulta paginada do log de auditoria para a tela da diretoria: período obrigatório, pessoa, ação e entidade. Devolve quando, quem, ação, entidade, id da entidade, origem e os nomes dos campos gravados, nunca os valores; omite parâmetro restrito. Também devolve as pessoas, ações e entidades do período para os filtros. Grava a própria leitura no log antes de devolver. Diretoria, AAL2.';


-- =============================================================================
-- 4. Execute
-- =============================================================================

revoke execute on function privado.nota_so_contadora() from public, anon, authenticated, service_role;
revoke execute on function api.log_auditoria_consulta(timestamptz, timestamptz, uuid, text, text, integer, integer)
  from public, anon, service_role;
grant  execute on function api.log_auditoria_consulta(timestamptz, timestamptz, uuid, text, text, integer, integer)
  to authenticated;

-- create or replace preserva os grants; confere.
do $$
begin
  if not has_function_privilege('authenticated', 'api.notas_fiscais(text)', 'execute')
     or not has_function_privilege('authenticated', 'api.arquivo_da_nota(uuid, text)', 'execute')
     or has_function_privilege('anon', 'api.notas_fiscais(text)', 'execute')
     or has_function_privilege('anon', 'api.log_auditoria_consulta(timestamptz, timestamptz, uuid, text, text, integer, integer)', 'execute')
     or has_function_privilege('authenticated', 'privado.nota_so_contadora()', 'execute') then
    raise exception '0066: grants das funções de nota ou do log mudaram';
  end if;
end $$;

commit;
