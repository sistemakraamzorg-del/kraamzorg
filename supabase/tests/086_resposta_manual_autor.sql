-- =============================================================================
-- supabase/tests/086_resposta_manual_autor.sql
--
-- Migration 0086_resposta_manual_autor.sql (R6c, ação 12; PRD v4.8, D-29, C-44):
-- a resposta enviada pelo aparelho, depois de a pessoa tocar em "Abrir no
-- WhatsApp" no app, volta pelo webhook com o nome de quem tocou.
--   1. Estrutura: tabela de intenções com RLS e sem grant, função de api só
--      para authenticated, parâmetro da validade.
--   2. Gravar a intenção: papel, texto, conversa, parâmetro; nunca o texto.
--   3. Casar no webhook: mesmo texto na mesma conversa, dentro da validade,
--      uma pessoa só. Espaço repetido não atrapalha. Cada intenção vale uma
--      mensagem.
--   4. Quando NÃO casa: texto mudado, vencida, outra conversa, duas pessoas,
--      mensagem da Isadora, perfil que deixou de atender.
--   5. Reenvio do mesmo evento (wa_message_id repetido) não gasta a intenção.
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(46);

insert into auth.users (id, email) values
  ('a8600000-0000-4000-8000-000000000001', 'comercial.p86@exemplo.invalid'),
  ('a8600000-0000-4000-8000-000000000002', 'coordenacao.p86@exemplo.invalid'),
  ('a8600000-0000-4000-8000-000000000003', 'enfermeira.p86@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a8600000-0000-4000-8000-000000000001', 'Perfil Teste P86 comercial',   'comercial.p86@exemplo.invalid',   true),
  ('a8600000-0000-4000-8000-000000000002', 'Perfil Teste P86 coordenacao', 'coordenacao.p86@exemplo.invalid', true),
  ('a8600000-0000-4000-8000-000000000003', 'Perfil Teste P86 enfermeira',  'enfermeira.p86@exemplo.invalid',  true);
insert into usuario_papel (usuario_id, papel) values
  ('a8600000-0000-4000-8000-000000000001', 'comercial'),
  ('a8600000-0000-4000-8000-000000000002', 'coordenacao'),
  ('a8600000-0000-4000-8000-000000000003', 'enfermeira');

update parametro set valor = '"producao"' where chave = 'agente_modo';

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;
create temp table t_lixo (r jsonb) on commit drop;
grant all on t_lixo to public;

-- Duas conversas, abertas pela família (entrada) como o n8n faz.
set local role n8n_agente;
insert into t_r values
  ('ent1', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'entrada', 'cliente', 'oi, quero saber mais',
                                     'texto', 'P86-E1', 'Familia Teste 1', '5511900008601', null, null)),
  ('ent2', agente.registrar_mensagem('5511900008602@s.whatsapp.net', 'entrada', 'cliente', 'oi, boa tarde',
                                     'texto', 'P86-E2', 'Familia Teste 2', '5511900008602', null, null));
reset role;

create temp table t_c as
  select (select (r ->> 'conversa_id')::uuid from t_r where chave = 'ent1') as c1,
         (select (r ->> 'conversa_id')::uuid from t_r where chave = 'ent2') as c2;
grant select on t_c to public;

-- 1. Estrutura ---------------------------------------------------------------------

select ok((select relrowsecurity from pg_class where oid = 'privado.conversa_resposta_intencao'::regclass),
  'privado.conversa_resposta_intencao tem RLS ligada');
select ok(not has_table_privilege('authenticated', 'privado.conversa_resposta_intencao', 'select')
          and not has_table_privilege('anon', 'privado.conversa_resposta_intencao', 'select')
          and not has_table_privilege('n8n_agente', 'privado.conversa_resposta_intencao', 'select')
          and not has_table_privilege('authenticated', 'privado.conversa_resposta_intencao', 'insert'),
  'ninguém lê nem grava a tabela de intenções direto');
select ok(has_function_privilege('authenticated', 'api.registrar_intencao_resposta(uuid, text)', 'execute')
          and not has_function_privilege('anon', 'api.registrar_intencao_resposta(uuid, text)', 'execute')
          and not has_function_privilege('authenticated', 'privado.casar_intencao_resposta(uuid, text)', 'execute')
          and not has_function_privilege('n8n_agente', 'privado.casar_intencao_resposta(uuid, text)', 'execute')
          and not has_function_privilege('authenticated', 'privado.texto_resposta_hmac(text)', 'execute')
          and not has_function_privilege('authenticated', 'privado.intencao_resposta_minutos()', 'execute')
          and has_function_privilege('authenticated', 'api.intencao_resposta_minutos()', 'execute')
          and not has_function_privilege('anon', 'api.intencao_resposta_minutos()', 'execute'),
  'só authenticated executa a função de api; as internas não têm grant');
select ok(has_function_privilege('n8n_agente',
            'agente.registrar_mensagem(text, text, text, text, text, text, text, text, text, text)', 'execute'),
  'n8n_agente continua executando agente.registrar_mensagem');
select is((select valor ->> 'validade_minutos' from parametro where chave = 'conversa_resposta_intencao'), '30',
  'a validade da intenção vem do parâmetro (30 minutos)');
select ok(not exists (select 1 from information_schema.columns
                       where table_schema = 'privado' and table_name = 'conversa_resposta_intencao'
                         and column_name in ('texto', 'conteudo', 'mensagem')),
  'a tabela não tem coluna de texto: só o HMAC');

-- 2. Gravar a intenção ---------------------------------------------------------------

select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000003', 'aal2');
select throws_ok(
  format($$ select api.registrar_intencao_resposta(%L, 'Olá, tudo bem?') $$, (select c1 from t_c)),
  '42501', null, 'enfermeira não grava intenção de resposta');
select testes.encerrar();

select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  format($$ select api.registrar_intencao_resposta(%L, '   ') $$, (select c1 from t_c)),
  '22023', null, 'texto vazio é recusado');
select throws_ok(
  $$ select api.registrar_intencao_resposta('e8600000-0000-4000-8000-0000000000ff', 'Olá, tudo bem?') $$,
  'P0002', null, 'conversa que não existe é recusada');
select testes.encerrar();

update parametro set valor = valor - 'validade_minutos' where chave = 'conversa_resposta_intencao';
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  format($$ select api.registrar_intencao_resposta(%L, 'Olá, tudo bem?') $$, (select c1 from t_c)),
  '22023', null, 'sem a validade no parâmetro a intenção é recusada');
select testes.encerrar();
-- valor que não é inteiro maior que zero: recusa; sem teto nem piso além disso
update parametro set valor = '{"validade_minutos": 0}' where chave = 'conversa_resposta_intencao';
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  format($$ select api.registrar_intencao_resposta(%L, 'Olá, tudo bem?') $$, (select c1 from t_c)),
  '22023', null, 'validade zero é recusada');
select testes.encerrar();
update parametro set valor = '{"validade_minutos": -5}' where chave = 'conversa_resposta_intencao';
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  format($$ select api.registrar_intencao_resposta(%L, 'Olá, tudo bem?') $$, (select c1 from t_c)),
  '22023', null, 'validade negativa é recusada');
select testes.encerrar();
update parametro set valor = '{"validade_minutos": 1.5}' where chave = 'conversa_resposta_intencao';
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(
  format($$ select api.registrar_intencao_resposta(%L, 'Olá, tudo bem?') $$, (select c1 from t_c)),
  '22023', null, 'validade decimal é recusada');
select testes.encerrar();

update parametro set valor = '{"validade_minutos": 2880}' where chave = 'conversa_resposta_intencao';
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select is(api.intencao_resposta_minutos(), 2880, 'sem teto escrito no código: 2880 minutos vale');
select testes.encerrar();
update parametro set valor = '{"validade_minutos": 30}' where chave = 'conversa_resposta_intencao';
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select is(api.intencao_resposta_minutos(), 30, 'a tela lê a validade por api.intencao_resposta_minutos');
select testes.encerrar();
update parametro set valor = valor - 'validade_minutos' where chave = 'conversa_resposta_intencao';
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select is(api.intencao_resposta_minutos(), null, 'sem a validade no parâmetro, a tela recebe nulo');
select testes.encerrar();
update parametro set valor = '{"validade_minutos": 30}' where chave = 'conversa_resposta_intencao';

select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($$ select api.intencao_resposta_minutos() $$,
  '42501', null, 'enfermeira não lê a validade da intenção');
select testes.encerrar();

-- uma linha vencida de outra época: a próxima gravação a apaga
insert into privado.conversa_resposta_intencao (conversa_id, perfil_id, texto_hmac, expira_em)
values ((select c2 from t_c), 'a8600000-0000-4000-8000-000000000002', 'hmac-antigo', now() - interval '1 hour');

select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
insert into t_r select 'int1', api.registrar_intencao_resposta((select c1 from t_c), 'Olá, tudo bem?');
insert into t_r select 'int1b', api.registrar_intencao_resposta((select c1 from t_c), '  Olá,   tudo bem?  ');
select testes.encerrar();

select is((select (r ->> 'ok')::boolean from t_r where chave = 'int1'), true, 'a intenção é gravada');
select is((select count(*)::integer from privado.conversa_resposta_intencao
            where conversa_id = (select c1 from t_c) and perfil_id = 'a8600000-0000-4000-8000-000000000001'), 1,
  'tocar de novo, com espaço a mais, só renova: continua uma intenção');
select ok(not exists (select 1 from privado.conversa_resposta_intencao where texto_hmac like '%Olá%'),
  'o texto não é guardado, só o HMAC');
select is((select count(*)::integer from privado.conversa_resposta_intencao where texto_hmac = 'hmac-antigo'), 0,
  'a linha vencida foi apagada na gravação');
select ok((select expira_em between now() + interval '29 minutes' and now() + interval '31 minutes'
             from privado.conversa_resposta_intencao
            where conversa_id = (select c1 from t_c)),
  'a validade é a do parâmetro');

-- 3. Casar no webhook ------------------------------------------------------------------

set local role n8n_agente;
insert into t_r values
  ('sai1', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'humano', E'Olá,\n tudo   bem? ',
                                     'texto', 'P86-S1', null, '5511900008601', null, null));
reset role;

select is((select enviada_por_perfil_id::text from mensagem where wa_message_id = 'P86-S1'),
  'a8600000-0000-4000-8000-000000000001',
  'mensagem humana com o mesmo texto (espaço e quebra de linha à parte) leva o nome de quem tocou');
select is((select conteudo from mensagem where wa_message_id = 'P86-S1'), E'Olá,\n tudo   bem? ',
  'o texto gravado é o que a família recebeu, sem assinatura (C-44)');
select ok((select usada_em is not null and mensagem_id = (select id from mensagem where wa_message_id = 'P86-S1')
             from privado.conversa_resposta_intencao
            where conversa_id = (select c1 from t_c)),
  'a intenção fica usada e ligada à mensagem');

set local role n8n_agente;
insert into t_r values
  ('sai2', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'humano', 'Olá, tudo bem?',
                                     'texto', 'P86-S2', null, '5511900008601', null, null));
reset role;
select is((select enviada_por_perfil_id from mensagem where wa_message_id = 'P86-S2'), null,
  'cada intenção vale uma mensagem: a segunda igual chega como Equipe');

-- 4. Quando não casa --------------------------------------------------------------------

select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select api.registrar_intencao_resposta((select c1 from t_c), 'Texto que vou mudar');
select testes.encerrar();
set local role n8n_agente;
insert into t_r values
  ('sai3', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'humano', 'Texto que mudei no celular',
                                     'texto', 'P86-S3', null, '5511900008601', null, null));
reset role;
select is((select enviada_por_perfil_id from mensagem where wa_message_id = 'P86-S3'), null,
  'texto mudado no celular: Equipe');
select is((select count(*)::integer from privado.conversa_resposta_intencao
            where conversa_id = (select c1 from t_c) and usada_em is null), 1,
  'a intenção que não casou continua viva');

-- mesma frase, outra conversa
set local role n8n_agente;
insert into t_r values
  ('sai4', agente.registrar_mensagem('5511900008602@s.whatsapp.net', 'saida', 'humano', 'Texto que vou mudar',
                                     'texto', 'P86-S4', null, '5511900008602', null, null));
reset role;
select is((select enviada_por_perfil_id from mensagem where wa_message_id = 'P86-S4'), null,
  'mesma frase em outra conversa: Equipe');

-- a Isadora (ia) com o mesmo texto não leva autor
set local role n8n_agente;
insert into t_r values
  ('sai5', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'ia', 'Texto que vou mudar',
                                     'texto', 'P86-S5', null, '5511900008601', null, null));
reset role;
select is((select enviada_por_perfil_id from mensagem where wa_message_id = 'P86-S5'), null,
  'mensagem da Isadora nunca leva autor');
select is((select count(*)::integer from privado.conversa_resposta_intencao
            where conversa_id = (select c1 from t_c) and usada_em is null), 1,
  'e não gasta a intenção');

-- entrada da família com o mesmo texto: nada
set local role n8n_agente;
insert into t_r values
  ('ent3', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'entrada', 'cliente', 'Texto que vou mudar',
                                     'texto', 'P86-E3', 'Familia Teste 1', '5511900008601', null, null));
reset role;
select is((select enviada_por_perfil_id from mensagem where wa_message_id = 'P86-E3'), null,
  'mensagem da família nunca leva autor');

-- vencida
update privado.conversa_resposta_intencao set expira_em = now() - interval '1 minute'
 where conversa_id = (select c1 from t_c) and usada_em is null;
set local role n8n_agente;
insert into t_r values
  ('sai6', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'humano', 'Texto que vou mudar',
                                     'texto', 'P86-S6', null, '5511900008601', null, null));
reset role;
select is((select enviada_por_perfil_id from mensagem where wa_message_id = 'P86-S6'), null,
  'intenção vencida: Equipe');

-- duas pessoas com o mesmo texto vivo na mesma conversa: ambíguo
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select api.registrar_intencao_resposta((select c2 from t_c), 'Mesmo texto das duas');
select testes.encerrar();
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000002', 'aal2');
select api.registrar_intencao_resposta((select c2 from t_c), 'Mesmo texto das duas');
select testes.encerrar();
set local role n8n_agente;
insert into t_r values
  ('sai7', agente.registrar_mensagem('5511900008602@s.whatsapp.net', 'saida', 'humano', 'Mesmo texto das duas',
                                     'texto', 'P86-S7', null, '5511900008602', null, null));
reset role;
select is((select enviada_por_perfil_id from mensagem where wa_message_id = 'P86-S7'), null,
  'duas pessoas com o mesmo texto vivo: ambíguo, vale Equipe');
select is((select count(*)::integer from privado.conversa_resposta_intencao
            where conversa_id = (select c2 from t_c) and usada_em is null), 2,
  'e nenhuma das duas intenções é gasta');

-- uma delas deixa de atender: sobra uma só, e ela vale
update perfil set ativo = false where id = 'a8600000-0000-4000-8000-000000000002';
set local role n8n_agente;
insert into t_r values
  ('sai8', agente.registrar_mensagem('5511900008602@s.whatsapp.net', 'saida', 'humano', 'Mesmo texto das duas',
                                     'texto', 'P86-S8', null, '5511900008602', null, null));
reset role;
select is((select enviada_por_perfil_id::text from mensagem where wa_message_id = 'P86-S8'),
  'a8600000-0000-4000-8000-000000000001',
  'quem deixou de atender não conta: a pessoa que sobrou é a autora');
update perfil set ativo = true where id = 'a8600000-0000-4000-8000-000000000002';

-- perfil que deixou de atender antes do webhook
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select api.registrar_intencao_resposta((select c1 from t_c), 'Intenção de quem saiu');
select testes.encerrar();
update perfil set ativo = false where id = 'a8600000-0000-4000-8000-000000000001';
set local role n8n_agente;
insert into t_r values
  ('sai9', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'humano', 'Intenção de quem saiu',
                                     'texto', 'P86-S9', null, '5511900008601', null, null));
reset role;
select is((select enviada_por_perfil_id from mensagem where wa_message_id = 'P86-S9'), null,
  'perfil que deixou de atender antes da mensagem chegar: Equipe');
update perfil set ativo = true where id = 'a8600000-0000-4000-8000-000000000001';

-- Com CPF: o n8n mascara antes de chamar o banco, e a intenção casa mesmo assim
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
insert into t_lixo select api.registrar_intencao_resposta((select c1 from t_c), 'Seu CPF 529.982.247-25 está certo?');
select testes.encerrar();
set local role n8n_agente;
insert into t_r values
  ('sai11', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'humano',
                                      'Seu CPF [CPF ocultado] está certo?',
                                      'texto', 'P86-S11', null, '5511900008601', null, null));
reset role;
select is((select enviada_por_perfil_id::text from mensagem where wa_message_id = 'P86-S11'),
  'a8600000-0000-4000-8000-000000000001',
  'texto com CPF: o n8n mascara antes de chegar e a intenção ainda casa');
select ok(not exists (select 1 from mensagem where wa_message_id = 'P86-S11' and conteudo like '%529%'),
  'e o CPF não fica gravado');

-- tipo "outro" (a UAZAPI trouxe um tipo que o n8n não conhece, mas há texto)
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
insert into t_lixo select api.registrar_intencao_resposta((select c1 from t_c), 'Texto de tipo desconhecido');
select testes.encerrar();
set local role n8n_agente;
insert into t_r values
  ('sai12', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'humano', 'Texto de tipo desconhecido',
                                      'outro', 'P86-S12', null, '5511900008601', null, null));
reset role;
select is((select enviada_por_perfil_id::text from mensagem where wa_message_id = 'P86-S12'),
  'a8600000-0000-4000-8000-000000000001', 'tipo outro com texto também casa');

-- foto com legenda igual ao texto: mídia nunca casa
select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
insert into t_lixo select api.registrar_intencao_resposta((select c1 from t_c), 'Legenda igual ao texto');
select testes.encerrar();
set local role n8n_agente;
insert into t_r values
  ('sai13', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'humano', 'Legenda igual ao texto',
                                      'imagem', 'P86-S13', null, '5511900008601', null, null));
reset role;
select is((select enviada_por_perfil_id from mensagem where wa_message_id = 'P86-S13'), null,
  'foto com legenda igual ao texto não casa');

-- 5. Reenvio do mesmo evento -------------------------------------------------------------

select testes.autenticar_authenticated('a8600000-0000-4000-8000-000000000001', 'aal1');
select api.registrar_intencao_resposta((select c1 from t_c), 'Texto do reenvio');
select testes.encerrar();
set local role n8n_agente;
insert into t_r values
  ('sai10', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'humano', 'Texto do reenvio',
                                      'texto', 'P86-S10', null, '5511900008601', null, null)),
  ('sai10b', agente.registrar_mensagem('5511900008601@s.whatsapp.net', 'saida', 'humano', 'Texto do reenvio',
                                       'texto', 'P86-S10', null, '5511900008601', null, null));
reset role;
select is((select (r ->> 'duplicada')::boolean from t_r where chave = 'sai10b'), true,
  'o mesmo evento chegando de novo é duplicada');
select is((select count(*)::integer from mensagem where wa_message_id = 'P86-S10'), 1,
  'uma mensagem só');
select is((select enviada_por_perfil_id::text from mensagem where wa_message_id = 'P86-S10'),
  'a8600000-0000-4000-8000-000000000001',
  'e o autor da primeira vez fica');

-- 6. Fora do webhook, o autor continua só por quem enviou pelo app ------------------------

select throws_ok(
  $$ insert into mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, enviada_por_perfil_id)
     select c1, 'saida', 'ia', 'texto', 'Texto sintético', 'a8600000-0000-4000-8000-000000000001' from t_c $$,
  '23514', null, 'a regra de autor só em mensagem humana segue valendo');
select ok(exists (select 1 from log_auditoria where entidade = 'mensagem'
                   and acao = 'insert'
                   and entidade_id = (select id::text from mensagem where wa_message_id = 'P86-S1'))
          and not exists (select 1 from log_auditoria
                           where entidade = 'mensagem'
                             and (coalesce(valor_antes::text, '') || coalesce(valor_depois::text, '')) like '%Olá,%tudo%bem%'),
  'a mensagem com autor entra no log com o conteúdo oculto');

select * from finish();
rollback;
