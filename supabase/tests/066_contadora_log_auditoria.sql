-- =============================================================================
-- supabase/tests/066_contadora_log_auditoria.sql
--
-- Auditoria 2, item 51 (papel contadora) e achado S-06 (consulta do log de
-- auditoria). Migrations 0066a e 0066b. Prova:
--   1. A contadora tem MFA obrigatório e, das funções de api, só passa da
--      checagem de papel nas sete de nota fiscal (varredura de todas as
--      funções que authenticated executa). Sem AAL2, nem as notas.
--   2. Nas notas, a contadora recebe o tomador e o que a emissão pede, sem
--      nome nem id da família e sem id do contrato; o financeiro continua
--      recebendo tudo. Ler o CPF continua gravando no log.
--   3. api.log_auditoria_consulta: só a diretoria em AAL2; período
--      obrigatório; filtros e páginas; só nomes de campos, nunca valores;
--      parâmetro restrito fora; a própria consulta fica no log.
-- O select direto de cada tabela pela contadora (só a própria linha de
-- perfil e de usuario_papel) está na matriz do 007.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(32);

-- -----------------------------------------------------------------------------
-- 0. Preparação
--   ...01 contadora   ...02 financeiro   ...03 diretoria   ...04 coordenação
--   ...05 contadora + financeiro
-- -----------------------------------------------------------------------------

create temp table u66 (chave text primary key, id uuid not null) on commit drop;
insert into u66 values
  ('contadora',  'a6600000-0000-4000-8000-000000000001'),
  ('financeiro', 'a6600000-0000-4000-8000-000000000002'),
  ('diretoria',  'a6600000-0000-4000-8000-000000000003'),
  ('coordenacao','a6600000-0000-4000-8000-000000000004'),
  ('cont_fin',   'a6600000-0000-4000-8000-000000000005');
grant select on u66 to authenticated;

create function testes.u66(p text) returns uuid language sql stable as $$ select id from u66 where chave = p $$;
grant execute on function testes.u66(text) to authenticated;

insert into auth.users (id, email) select id, chave || '.p66@exemplo.invalid' from u66;
insert into perfil (id, nome, email) select id, 'Perfil Teste 066 ' || chave, chave || '.p66@exemplo.invalid' from u66;
insert into usuario_papel (usuario_id, papel) values
  (testes.u66('contadora'),   'contadora'),
  (testes.u66('financeiro'),  'financeiro'),
  (testes.u66('diretoria'),   'diretoria'),
  (testes.u66('coordenacao'), 'coordenacao'),
  (testes.u66('cont_fin'),    'contadora'),
  (testes.u66('cont_fin'),    'financeiro');

insert into pacote (id, nome, dias) values ('b6600000-0000-4000-8000-000000000001', 'Pacote Teste 066', 2);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, vigencia_inicio)
  values ('b6600000-0000-4000-8000-000000000002', 'b6600000-0000-4000-8000-000000000001', 100, 6, '2020-01-01');
insert into familia (id, nome_exibicao) values ('c6600000-0000-4000-8000-000000000001', 'Família Teste Contadora 066');
insert into pessoa (id, familia_id, papel, nome, telefone_e164, email, contato_principal) values
  ('96600000-0000-4000-8000-000000000001', 'c6600000-0000-4000-8000-000000000001', 'mae', 'Mãe Teste 066',
   '+5511900066001', 'mae.066@exemplo.invalid', true),
  ('96600000-0000-4000-8000-000000000002', 'c6600000-0000-4000-8000-000000000001', 'presenteador', 'Pagadora Teste 066',
   '+5511900066002', 'pagadora.066@exemplo.invalid', false);
insert into pessoa_dados_contrato (pessoa_id, cpf, endereco_residencial) values
  ('96600000-0000-4000-8000-000000000002', '52998224725',
   '{"cep":"01310100","logradouro":"Rua de Teste","numero":"200","bairro":"Bairro de Teste","cidade":"São Paulo","uf":"SP"}');
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status, pagador_pessoa_id, contratante_pessoa_id)
  values ('b6600000-0000-4000-8000-000000000003', 'c6600000-0000-4000-8000-000000000001', 'b6600000-0000-4000-8000-000000000002',
          100, 'teste', 'assinado', '96600000-0000-4000-8000-000000000002', '96600000-0000-4000-8000-000000000001');
insert into cobranca (id, contrato_id, parcela, valor_centavos, vencimento, external_id, status, valor_pago_centavos, pago_em)
  values ('ca660000-0000-4000-8000-000000000001', 'b6600000-0000-4000-8000-000000000003', 1, 420000, current_date - 3,
          'ca660000-0000-4000-8000-000000000001', 'paga', 420000, now() - interval '2 days');
insert into nota_fiscal (id, cobranca_id, provider, status)
  values ('1a660000-0000-4000-8000-000000000001', 'ca660000-0000-4000-8000-000000000001', 'a_definir', 'pendente');

create temp table r66 (chave text primary key, r jsonb) on commit drop;
grant all on r66 to authenticated;


-- -----------------------------------------------------------------------------
-- 1. Contadora: MFA e só as funções de nota
-- -----------------------------------------------------------------------------

select enum_has_labels('public', 'papel_usuario',
  array['comercial','enfermeira','financeiro','marketing','coordenacao','diretoria','contadora'],
  'papel_usuario tem contadora no fim (0066a)');

select testes.autenticar_authenticated(testes.u66('contadora'), 'aal1');
select ok(privado.tem_papel('contadora'), 'a contadora tem o papel');
select throws_ok($s$ select api.notas_fiscais() $s$, '42501', null, 'a contadora sem MFA (AAL1) não abre as notas');
select testes.encerrar();
-- perfil_exige_mfa não tem grant: confere como dono, com o JWT da contadora.
select set_config('request.jwt.claims', format('{"role":"authenticated","sub":"%s"}', testes.u66('contadora')), true);
select ok(privado.perfil_exige_mfa(), 'a contadora está entre os perfis com MFA obrigatório (privado.perfil_exige_mfa)');
select set_config('request.jwt.claims', '', true);

-- Varredura: toda função de api que authenticated executa, chamada pela
-- contadora em AAL2 com argumentos sorteados. Quem recusa por papel dá
-- 42501; qualquer outro resultado quer dizer que a checagem de papel passou.
-- transicionar e transicoes_permitidas validam a máquina antes do papel:
-- ficam fora da varredura e são chamadas abaixo com uma máquina válida.
create temp table passou66 (funcao text) on commit drop;
grant all on passou66 to authenticated;
do $$
declare
  f record; args text; ty text; v text; st text;
begin
  for f in
    select p.proname, p.proargtypes::oid[] as tipos, p.pronargs
    from pg_proc p
    where p.pronamespace = 'api'::regnamespace
      and has_function_privilege('authenticated', p.oid, 'execute')
      and p.proname not in ('transicionar', 'transicoes_permitidas')
    order by 1
  loop
    args := '';
    for i in 1 .. f.pronargs loop
      ty := format_type(f.tipos[i - 1], null);
      v := case ty
        when 'uuid' then quote_literal(gen_random_uuid())
        when 'text' then '''x'''
        when 'integer' then '1' when 'bigint' then '1' when 'numeric' then '1'
        when 'date' then 'current_date'
        when 'timestamp with time zone' then 'now()'
        when 'jsonb' then '''{}''::jsonb'
        when 'boolean' then 'false'
        when 'uuid[]' then '''{}''::uuid[]'
        when 'text[]' then '''{}''::text[]'
        when 'time without time zone' then '''10:00''::time'
        else coalesce(quote_literal((select e.enumlabel from pg_enum e where e.enumtypid = f.tipos[i - 1]
                                     order by e.enumsortorder limit 1)), 'null') end;
      args := args || case when i > 1 then ',' else '' end || v || '::' || ty;
    end loop;
    begin
      perform testes.autenticar_authenticated('a6600000-0000-4000-8000-000000000001', 'aal2');
      execute format('select api.%I(%s)', f.proname, args);
      perform testes.encerrar();
      insert into passou66 values (f.proname);
    exception when others then
      get stacked diagnostics st = returned_sqlstate;
      perform testes.encerrar();
      if st <> '42501' then
        insert into passou66 values (f.proname);
      end if;
    end;
  end loop;
end $$;

select set_eq(
  $$ select funcao from passou66 $$,
  $$ values ('notas_fiscais'), ('nota_fiscal'), ('dados_emissao_nota'), ('iniciar_emissao_nota'),
            ('registrar_resultado_nota'), ('registrar_nota_manual'), ('arquivo_da_nota'),
            -- [R6c, 0089] a caixa de solicitações é de todos os papéis da equipe
            ('solicitacoes_suporte'), ('solicitacao_suporte'), ('abrir_solicitacao_suporte'),
            ('comentar_solicitacao_suporte'), ('mudar_estado_solicitacao_suporte') $$,
  'a contadora em AAL2 só passa da checagem de papel nas sete funções de nota fiscal e nas cinco da caixa de solicitações');

select testes.autenticar_authenticated(testes.u66('contadora'), 'aal2');
select throws_ok($s$ select api.transicoes_permitidas('p2', 'c6600000-0000-4000-8000-000000000001') $s$, '42501', null,
  'a contadora não vê transições do pipeline');
select throws_ok($s$ select api.transicionar('p2', 'c6600000-0000-4000-8000-000000000001', 'ganho', null) $s$, '42501', null,
  'a contadora não move estágio');
select is((select count(*)::integer from familia), 0, 'a contadora não lê família num select direto');
select is((select count(*)::integer from perfil), 1, 'a contadora lê só o próprio perfil');
select throws_ok($s$ select count(*) from pessoa_dados_contrato $s$, '42501', null, 'nem CPF num select direto');
select testes.encerrar();


-- -----------------------------------------------------------------------------
-- 2. Notas: tomador sim, família não
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated(testes.u66('contadora'), 'aal2');
insert into r66 select 'lista', api.notas_fiscais();
insert into r66 select 'nota', api.nota_fiscal('1a660000-0000-4000-8000-000000000001');
insert into r66 select 'dados', api.dados_emissao_nota('1a660000-0000-4000-8000-000000000001');
select testes.encerrar();

select is(
  (select jsonb_build_object('fam', n -> 'familia_nome', 'fid', n -> 'familia_id', 'ctr', n -> 'contrato_id', 'tom', n ->> 'tomador_nome')
     from r66, jsonb_array_elements(r -> 'notas') n
    where chave = 'lista' and n ->> 'id' = '1a660000-0000-4000-8000-000000000001'),
  jsonb_build_object('fam', null, 'fid', null, 'ctr', null, 'tom', 'Pagadora Teste 066'),
  'lista da contadora: o tomador, sem nome nem id da família e sem id do contrato');
select is(
  (select jsonb_build_object('fam', r -> 'familia_nome', 'fid', r -> 'familia_id', 'ctr', r -> 'contrato_id', 'tom', r ->> 'tomador_nome')
     from r66 where chave = 'nota'),
  jsonb_build_object('fam', null, 'fid', null, 'ctr', null, 'tom', 'Pagadora Teste 066'),
  'detalhe da contadora: o tomador, sem família nem contrato');
select ok((select not (r ? 'familia_id') and r #>> '{tomador,cpf}' = '52998224725' and r ->> 'cobranca_id' is not null
             from r66 where chave = 'dados'),
  'dados de emissão da contadora: CPF do tomador e cobrança (referência da nota), sem o id da família');
select ok((select count(*) >= 1 from log_auditoria where acao = 'leitura' and entidade = 'pessoa_dados_contrato'
             and entidade_id = '96600000-0000-4000-8000-000000000002' and usuario_id = testes.u66('contadora')),
  'o CPF que a contadora abre fica no log com o nome dela');

select testes.autenticar_authenticated(testes.u66('financeiro'), 'aal2');
select is((api.nota_fiscal('1a660000-0000-4000-8000-000000000001') ->> 'familia_nome'), 'Família Teste Contadora 066',
  'o financeiro continua vendo a família');
select testes.encerrar();
select testes.autenticar_authenticated(testes.u66('cont_fin'), 'aal2');
select is((api.nota_fiscal('1a660000-0000-4000-8000-000000000001') ->> 'familia_nome'), 'Família Teste Contadora 066',
  'contadora que também é do financeiro vê como o financeiro (os papéis somam)');
select testes.encerrar();

select testes.autenticar_authenticated(testes.u66('contadora'), 'aal2');
select is((api.iniciar_emissao_nota('1a660000-0000-4000-8000-000000000001') ->> 'status'), 'processando',
  'a contadora começa a emissão');
select is((api.registrar_resultado_nota('1a660000-0000-4000-8000-000000000001', 'emitida', 'ref-066', 'NF-066') ->> 'status'),
  'emitida', 'e registra a nota emitida');
select testes.encerrar();


-- -----------------------------------------------------------------------------
-- 3. Consulta do log (S-06)
-- -----------------------------------------------------------------------------

insert into parametro (chave, valor) values ('agente_teste_066', '"x"') on conflict (chave) do update set valor = excluded.valor;
update parametro set valor = '"y"' where chave = 'agente_teste_066';

select testes.autenticar_authenticated(testes.u66('diretoria'), 'aal1');
select throws_ok($s$ select api.log_auditoria_consulta(now() - interval '1 day', now() + interval '1 day') $s$, '42501', null,
  'diretoria sem MFA não consulta o log');
select testes.encerrar();
select testes.autenticar_authenticated(testes.u66('coordenacao'), 'aal2');
select throws_ok($s$ select api.log_auditoria_consulta(now() - interval '1 day', now() + interval '1 day') $s$, '42501', null,
  'coordenação não consulta o log');
select testes.encerrar();
select testes.autenticar_authenticated(testes.u66('financeiro'), 'aal2');
select throws_ok($s$ select api.log_auditoria_consulta(now() - interval '1 day', now() + interval '1 day') $s$, '42501', null,
  'financeiro não consulta o log');
select testes.encerrar();
select testes.autenticar_authenticated(testes.u66('contadora'), 'aal2');
select throws_ok($s$ select api.log_auditoria_consulta(now() - interval '1 day', now() + interval '1 day') $s$, '42501', null,
  'contadora não consulta o log');
select testes.encerrar();

select testes.autenticar_authenticated(testes.u66('diretoria'), 'aal2');
select throws_like($s$ select api.log_auditoria_consulta(now(), now() - interval '1 day') $s$, 'log:periodo_invalido%',
  'período ao contrário é recusado');
insert into r66 select 'log1', api.log_auditoria_consulta(now() - interval '1 day', now() + interval '1 day',
  testes.u66('contadora'), 'leitura', 'pessoa_dados_contrato');
insert into r66 select 'log_todo', api.log_auditoria_consulta(now() - interval '1 day', now() + interval '1 day', null, null, null, 1, 200);
insert into r66 select 'log_p2', api.log_auditoria_consulta(now() - interval '1 day', now() + interval '1 day', null, null, null, 2, 1);
select testes.encerrar();

select ok((select (r ->> 'total')::integer >= 1
              and not exists (select 1 from jsonb_array_elements(r -> 'itens') i
                               where i ->> 'acao' <> 'leitura' or i ->> 'entidade' <> 'pessoa_dados_contrato'
                                  or i ->> 'usuario_id' <> testes.u66('contadora')::text)
             from r66 where chave = 'log1'),
  'filtros por pessoa, ação e entidade recortam a consulta');
select is((select i ->> 'quem' from r66, jsonb_array_elements(r -> 'itens') i where chave = 'log1' limit 1),
  'Perfil Teste 066 contadora', 'cada linha diz quem fez, pelo nome');
select is_empty(
  $$ select k from r66, jsonb_array_elements(r -> 'itens') i, jsonb_object_keys(i) k
      where chave = 'log_todo'
        and k not in ('id', 'quando', 'usuario_id', 'quem', 'acao', 'entidade', 'entidade_id', 'origem', 'campos') $$,
  'nenhuma linha traz valor antes, valor depois nem ip: só quando, quem, ação, entidade, origem e nomes de campos');
select ok((select bool_and(jsonb_typeof(i -> 'campos') in ('array', 'null'))
             from r66, jsonb_array_elements(r -> 'itens') i where chave = 'log_todo')
          and (select r::text not like '%52998224725%' from r66 where chave = 'log_todo'),
  'campos são uma lista de nomes, e nenhum CPF aparece na consulta');
select ok((select not exists (select 1 from jsonb_array_elements(r -> 'itens') i
                               where i ->> 'entidade' = 'parametro' and i ->> 'entidade_id' = 'agente_teste_066')
             from r66 where chave = 'log_todo')
          and exists (select 1 from log_auditoria where entidade = 'parametro' and entidade_id = 'agente_teste_066'),
  'parâmetro restrito do agente fica fora da consulta, embora esteja no log');
select ok((select jsonb_array_length(r -> 'itens') = 1 and (r ->> 'pagina')::integer = 2 and (r ->> 'por_pagina')::integer = 1
             from r66 where chave = 'log_p2'),
  'página 2 com 1 por página devolve uma linha');
select ok((select r #> '{opcoes,acoes}' ? 'leitura' and r #> '{opcoes,entidades}' ? 'log_auditoria'
             from r66 where chave = 'log_todo'),
  'as opções dos filtros trazem as ações e as entidades do período');
select is((select count(*)::integer from log_auditoria
            where acao = 'leitura' and entidade = 'log_auditoria' and usuario_id = testes.u66('diretoria')
              and valor_depois ->> 'funcao' = 'api.log_auditoria_consulta'),
  3, 'cada consulta da diretoria fica no log (três consultas, três linhas; a recusada não grava)');

select ok(has_function_privilege('authenticated', 'api.log_auditoria_consulta(timestamptz, timestamptz, uuid, text, text, integer, integer)', 'execute')
          and not has_function_privilege('anon', 'api.log_auditoria_consulta(timestamptz, timestamptz, uuid, text, text, integer, integer)', 'execute')
          and not has_function_privilege('authenticated', 'privado.nota_so_contadora()', 'execute'),
  'execute: a consulta do log para authenticated (a função confere o papel), nada para anon; nota_so_contadora sem grant');

select * from finish();

rollback;
