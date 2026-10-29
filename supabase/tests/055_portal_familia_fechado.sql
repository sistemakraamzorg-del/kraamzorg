-- =============================================================================
-- supabase/tests/055_portal_familia_fechado.sql
--
-- Revisão 1, item 10 (reunião de 15/10): portal da família visível só para a
-- equipe. Migration 0055. Prova:
--   1. Fechado (chave ausente ou falsa): a família não entra no portal (42501),
--      localizar responde "fechado" sem contar no limite e sem e-mail, e o
--      liberar recusa "portal_fechado" sem criar acesso nem convite.
--   2. A equipe continua vendo a lista de acessos com o portal fechado, e o
--      acesso que já existia continua ativo (nada é apagado).
--   3. Aberto de novo: os três voltam a funcionar.
--   4. Fechado de novo: a família perde a entrada e o acesso fica guardado.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(14);

-- -----------------------------------------------------------------------------
-- 0. Preparação (dado sintético, sem e-mail real)
-- -----------------------------------------------------------------------------

insert into auth.users (id, email) values
  ('a5500000-0000-4000-8000-000000000001', 'comercial.055@exemplo.invalid'),
  ('a5500000-0000-4000-8000-0000000000f1', 'mae.055@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a5500000-0000-4000-8000-000000000001', 'Perfil Teste Comercial 055', 'comercial.055@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a5500000-0000-4000-8000-000000000001', 'comercial');

insert into pacote (id, nome, dias) values ('b5500000-0000-4000-8000-000000000001', 'Pacote Teste 055', 3);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, vigencia_inicio)
  values ('b5500000-0000-4000-8000-000000000002', 'b5500000-0000-4000-8000-000000000001', 100, 6, '2020-01-01');

insert into familia (id, nome_exibicao, dpp, data_nascimento, estado_sensivel) values
  ('c5500000-0000-4000-8000-0000000000a1', 'Família Teste Fechado 055', '2033-05-10', null, 'normal'),
  ('c5500000-0000-4000-8000-0000000000a2', 'Família Teste Fechada B 055', '2033-06-10', null, 'normal');
insert into pessoa (id, familia_id, papel, nome, telefone_e164, email, contato_principal) values
  ('f5500000-0000-4000-8000-0000000000a1', 'c5500000-0000-4000-8000-0000000000a1', 'mae', 'Mãe Fechada 055', '+5511900055001', 'mae.055@exemplo.invalid', true),
  ('f5500000-0000-4000-8000-0000000000a2', 'c5500000-0000-4000-8000-0000000000a2', 'mae', 'Mãe Fechada B 055', '+5511900055002', 'mae2.055@exemplo.invalid', true);
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status, assinado_em) values
  ('e5500000-0000-4000-8000-0000000000a1', 'c5500000-0000-4000-8000-0000000000a1', 'b5500000-0000-4000-8000-000000000002', 100, 'teste', 'assinado', '2033-05-01 10:00-03'),
  ('e5500000-0000-4000-8000-0000000000a2', 'c5500000-0000-4000-8000-0000000000a2', 'b5500000-0000-4000-8000-000000000002', 100, 'teste', 'assinado', '2033-05-02 10:00-03');

-- A família A já tinha acesso liberado antes de o interruptor fechar.
insert into privado.acesso_familia (familia_id, pessoa_id, usuario_id, ativo) values
  ('c5500000-0000-4000-8000-0000000000a1', 'f5500000-0000-4000-8000-0000000000a1', 'a5500000-0000-4000-8000-0000000000f1', true);

-- -----------------------------------------------------------------------------
-- 1. Fechado: a chave ausente em parametro.portal_familia vale falso
-- -----------------------------------------------------------------------------

update parametro set valor = valor - 'externo_ativo' where chave = 'portal_familia';

select testes.autenticar_authenticated('a5500000-0000-4000-8000-0000000000f1', 'aal1');
select throws_ok($s$ select api.portal_familia() $s$, '42501', null,
  'chave ausente: a família com acesso não entra no portal (42501)');
select testes.encerrar();

select is(public.portal_familia_localizar('mae.055@exemplo.invalid', '203.0.113.55') ->> 'situacao', 'fechado',
  'localizar devolve fechado, sem mandar o link');

-- Doze pedidos seguidos da mesma origem: se contassem no limite (10 por origem),
-- o décimo primeiro viraria "limite". Com o portal fechado, nenhum conta.
select is((select count(*)::integer from generate_series(1, 12) g
           where public.portal_familia_localizar('mae.055@exemplo.invalid', '203.0.113.99') ->> 'situacao' = 'fechado'),
  12, 'doze pedidos com o portal fechado: todos fechado, nenhum conta no limite');

select testes.autenticar_authenticated('a5500000-0000-4000-8000-000000000001', 'aal1');
select throws_like($s$ select api.portal_familia_liberar('f5500000-0000-4000-8000-0000000000a2') $s$, 'relacao:portal_fechado%',
  'liberar recusa com portal_fechado: nenhum convite sai');
select testes.encerrar();

select is((select count(*)::integer from privado.acesso_familia a where a.pessoa_id = 'f5500000-0000-4000-8000-0000000000a2'), 0,
  'a recusa não criou acesso para a outra pessoa');

-- -----------------------------------------------------------------------------
-- 2. Fechado: a equipe segue vendo a lista de acessos, e nada foi apagado
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated('a5500000-0000-4000-8000-000000000001', 'aal1');
select lives_ok($s$ select api.portal_familia_acessos() $s$, 'a equipe vê a lista de acessos com o portal fechado');
select is((select count(*)::integer from jsonb_array_elements(api.portal_familia_acessos()) x
           where x ->> 'nome_exibicao' = 'Família Teste Fechado 055'), 1,
  'a lista mostra a família que já tinha acesso');
select testes.encerrar();

select is((select a.ativo from privado.acesso_familia a where a.pessoa_id = 'f5500000-0000-4000-8000-0000000000a1'), true,
  'o acesso já existente continua ativo, só a porta externa está fechada');

-- -----------------------------------------------------------------------------
-- 3. Aberto de novo: os três voltam a funcionar
-- -----------------------------------------------------------------------------

update parametro set valor = valor || '{"externo_ativo": true}' where chave = 'portal_familia';

select testes.autenticar_authenticated('a5500000-0000-4000-8000-0000000000f1', 'aal1');
select is(api.portal_familia() ->> 'situacao', 'ok', 'aberto: a família entra no portal');
select testes.encerrar();

select is(public.portal_familia_localizar('mae.055@exemplo.invalid', '203.0.113.99') ->> 'situacao', 'ok',
  'aberto: localizar manda o link (o limite da origem não foi gasto com os pedidos fechados)');

select testes.autenticar_authenticated('a5500000-0000-4000-8000-000000000001', 'aal1');
select is(api.portal_familia_liberar('f5500000-0000-4000-8000-0000000000a2') ->> 'ok', 'true',
  'aberto: a equipe libera o acesso da outra família');
select testes.encerrar();

select is((select count(*)::integer from privado.acesso_familia a where a.pessoa_id = 'f5500000-0000-4000-8000-0000000000a2' and a.ativo), 1,
  'aberto: o acesso da outra família foi criado');

-- -----------------------------------------------------------------------------
-- 4. Fechado de novo: a entrada fecha, o acesso fica guardado
-- -----------------------------------------------------------------------------

update parametro set valor = valor || '{"externo_ativo": false}' where chave = 'portal_familia';

select testes.autenticar_authenticated('a5500000-0000-4000-8000-0000000000f1', 'aal1');
select throws_ok($s$ select api.portal_familia() $s$, '42501', null,
  'fechado de novo: a família perde a entrada na hora');
select testes.encerrar();

select is((select a.ativo from privado.acesso_familia a where a.pessoa_id = 'f5500000-0000-4000-8000-0000000000a1'), true,
  'fechado de novo: o acesso continua guardado (ativo), nada foi apagado');

select * from finish();
rollback;
