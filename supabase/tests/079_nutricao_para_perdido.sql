-- =============================================================================
-- supabase/tests/079_nutricao_para_perdido.sql
--
-- Migration 0079_nutricao_para_perdido (R6b, ação 11 da Revisão 2; PRD 7.1,
-- D-23): perdido é quando a paciente informa que fechou com outra empresa ou
-- contratou outra solução. A máquina do pipeline 1 ganha nutricao para perdido.
--   1. A linha existe: automática (marco da Isadora) e papel mínimo comercial.
--   2. Manual: comercial e diretoria movem; enfermeira, coordenação e quem não
--      tem papel não; o resto das saídas de nutricao não mudou.
--   3. Automática: o sistema (sem usuário) move; nao_qualificado continua sem
--      caminho a partir de nutricao.
--   4. Marco fechou_com_outro (agente.registrar_marco e agente.atualizar_lead)
--      leva nutricao direto para perdido, sem passar por em_conversa_ia, com
--      motivo optou_outro_servico, um único evento na linha do tempo e os
--      retornos cancelados. qualificado continua indo para perdido e
--      sem_interesse continua indo para nutricao, sem motivo de perda.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(24);

-- -----------------------------------------------------------------------------
-- 0. Preparação
-- -----------------------------------------------------------------------------

insert into parametro (chave, valor) values ('agente_modo', '"producao"')
on conflict (chave) do update set valor = excluded.valor;

insert into auth.users (id, email)
select ('a7900000-0000-4000-8000-00000000000' || n)::uuid, papel || '.p79@exemplo.invalid'
from unnest(array['comercial', 'diretoria', 'enfermeira', 'coordenacao', 'sem_papel']) with ordinality as t(papel, n);
insert into perfil (id, nome, email, ativo)
select ('a7900000-0000-4000-8000-00000000000' || n)::uuid, 'Perfil Teste 079 ' || papel, papel || '.p79@exemplo.invalid', true
from unnest(array['comercial', 'diretoria', 'enfermeira', 'coordenacao', 'sem_papel']) with ordinality as t(papel, n);
insert into usuario_papel (usuario_id, papel)
select ('a7900000-0000-4000-8000-00000000000' || n)::uuid, papel::papel_usuario
from unnest(array['comercial', 'diretoria', 'enfermeira', 'coordenacao', 'sem_papel']) with ordinality as t(papel, n)
where papel <> 'sem_papel';

create function testes.p79_como(n integer) returns void language sql as $$
  select set_config('request.jwt.claims',
                    json_build_object('sub', ('a7900000-0000-4000-8000-00000000000' || n)::uuid,
                                      'role', 'authenticated', 'aal', 'aal2')::text, true) $$;
create function testes.p79_sistema() returns void language sql as $$
  select set_config('request.jwt.claims', '', true) $$;
create function testes.p79_fam(n integer) returns uuid language sql immutable as $$
  select ('c7900000-0000-4000-8000-00000000000' || n)::uuid $$;
create function testes.p79_conv(n integer) returns uuid language sql immutable as $$
  select ('f7900000-0000-4000-8000-00000000000' || n)::uuid $$;
create function testes.p79_op(n integer) returns uuid language sql stable as $$
  select o.id from public.oportunidade o where o.familia_id = testes.p79_fam(n) $$;

-- Famílias 1 a 8, cada uma com pessoa e conversa de lead; a 7 nasce em
-- qualificado e as outras em nutrição
insert into familia (id, nome_exibicao, dpp, estado_sensivel)
select ('c7900000-0000-4000-8000-00000000000' || n)::uuid, 'Família Teste 079 ' || n, '2033-02-10', 'normal'
from generate_series(1, 8) n;
insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal)
select ('d7900000-0000-4000-8000-00000000000' || n)::uuid, ('c7900000-0000-4000-8000-00000000000' || n)::uuid,
       'mae', 'Mãe Teste 079 ' || n, '+5511900079' || lpad(n::text, 3, '0'), true
from generate_series(1, 8) n;
insert into conversa (id, wa_jid, telefone_e164, familia_id, pessoa_id, classificacao, iniciada_por, ultima_entrada_em, ultima_saida_em)
select ('f7900000-0000-4000-8000-00000000000' || n)::uuid, '5511900079' || lpad(n::text, 3, '0') || '-teste@s.whatsapp.net',
       '+5511900079' || lpad(n::text, 3, '0'), ('c7900000-0000-4000-8000-00000000000' || n)::uuid,
       ('d7900000-0000-4000-8000-00000000000' || n)::uuid, 'lead', 'cliente', now() - interval '10 minutes', now() - interval '9 minutes'
from generate_series(1, 8) n;
-- o estágio só muda por privado.transicionar; na criação ele é livre
insert into oportunidade (familia_id, pipeline, estagio_p1)
select ('c7900000-0000-4000-8000-00000000000' || n)::uuid, 1, case when n = 7 then 'qualificado' else 'nutricao' end::estagio_p1
from generate_series(1, 8) n;

-- -----------------------------------------------------------------------------
-- 1. A linha da máquina
-- -----------------------------------------------------------------------------

select results_eq(
  $$ select automatica, papel_minimo::text from privado.transicao_permitida
      where maquina = 'p1' and de = 'nutricao' and para = 'perdido' $$,
  $$ values (true, 'comercial'::text) $$,
  'p1 nutricao para perdido existe: automática (marco da Isadora) e papel mínimo comercial');
select results_eq(
  $$ select para from privado.transicao_permitida where maquina = 'p1' and de = 'nutricao' order by para $$,
  $$ values ('em_conversa_ia'::text), ('perdido'), ('qualificado'), ('sessao_venda_agendada') $$,
  'as saídas de nutricao são as três de antes mais perdido; nao_qualificado e fora_de_cobertura continuam fora');

-- -----------------------------------------------------------------------------
-- 2. Manual: a equipe comercial
-- -----------------------------------------------------------------------------

select testes.p79_como(3);
select throws_ok($$ select privado.transicionar('p1', testes.p79_op(1), 'perdido', 'fechou com outra empresa') $$, '42501', null,
  'enfermeira não move nutrição para perdido');
select testes.p79_como(4);
select throws_ok($$ select privado.transicionar('p1', testes.p79_op(1), 'perdido', 'fechou com outra empresa') $$, '42501', null,
  'coordenação não move nutrição para perdido');
select testes.p79_como(5);
select throws_ok($$ select privado.transicionar('p1', testes.p79_op(1), 'perdido', 'fechou com outra empresa') $$, '42501', null,
  'usuário sem papel não move nutrição para perdido');
select testes.p79_como(1);
select lives_ok($$ select privado.transicionar('p1', testes.p79_op(1), 'perdido', 'fechou com outra empresa') $$,
  'comercial move nutrição para perdido');
select testes.p79_como(2);
select lives_ok($$ select privado.transicionar('p1', testes.p79_op(2), 'perdido', 'fechou com outra empresa') $$,
  'diretoria move nutrição para perdido');
select testes.p79_sistema();
select is((select estagio_p1::text from oportunidade where familia_id = testes.p79_fam(1)), 'perdido', 'a oportunidade ficou em perdido');
select ok(exists (select 1 from evento_familia e where e.familia_id = testes.p79_fam(1) and e.tipo = 'estagio'
                   and e.dados ->> 'de' = 'nutricao' and e.dados ->> 'para' = 'perdido'),
  'a linha do tempo registra nutricao para perdido');
select ok(exists (select 1 from log_auditoria l where l.acao = 'transicao' and l.entidade_id = testes.p79_op(1)::text
                   and l.valor_antes ->> 'estado' = 'nutricao' and l.valor_depois ->> 'estado' = 'perdido'),
  'o log de auditoria registra a transição');
select lives_ok($$ select privado.transicionar('p1', testes.p79_op(1), 'em_conversa_ia', 'a família voltou a escrever') $$,
  'perdido continua reabrindo em em_conversa_ia quando a família volta a escrever');

-- -----------------------------------------------------------------------------
-- 3. Automática: sistema sem usuário; nao_qualificado e fora_de_cobertura seguem fora
-- -----------------------------------------------------------------------------

select lives_ok($$ select privado.transicionar('p1', testes.p79_op(3), 'perdido', 'agente: fechou_com_outro') $$,
  'o sistema, sem usuário, move nutrição para perdido (transição automática)');
select throws_ok($$ select privado.transicionar('p1', testes.p79_op(4), 'nao_qualificado', 'tentativa') $$, '22023', null,
  'nutrição não vai para nao_qualificado: a máquina não tem essa transição');
select throws_ok($$ select privado.transicionar('p1', testes.p79_op(4), 'fora_de_cobertura', 'tentativa') $$, '22023', null,
  'nutrição não vai para fora_de_cobertura');

-- -----------------------------------------------------------------------------
-- 4. Marco fechou_com_outro, direto
-- -----------------------------------------------------------------------------

insert into automacao_execucao (automacao_id, familia_id, agendada_para, status, payload) values
  ('followup_d1', testes.p79_fam(5), now(), 'agendada', '{}');

select results_eq(
  $$ select a ->> 'estagio', a ->> 'aviso' from agente.registrar_marco(testes.p79_conv(5), 'fechou_com_outro', null) a $$,
  $$ values ('perdido', null::text) $$,
  'fechou_com_outro leva a nutrição para perdido, sem aviso da máquina');
select is((select motivo_perda::text from oportunidade where familia_id = testes.p79_fam(5)), 'optou_outro_servico',
  'com o motivo optou_outro_servico');
select is((select count(*)::integer from evento_familia e where e.familia_id = testes.p79_fam(5) and e.tipo = 'estagio'
            and e.dados ->> 'de' = 'nutricao' and e.dados ->> 'para' = 'perdido'), 1,
  'um evento de estágio, de nutricao direto para perdido');
select is((select count(*)::integer from evento_familia e where e.familia_id = testes.p79_fam(5) and e.tipo = 'estagio'
            and e.dados ->> 'para' = 'em_conversa_ia'), 0,
  'nenhuma passagem por em_conversa_ia na linha do tempo');
select is((select status::text from automacao_execucao where familia_id = testes.p79_fam(5) and automacao_id = 'followup_d1'), 'cancelada',
  'os retornos da Isadora foram cancelados');

select ok((select r -> 'campos_gravados' ? 'fechou_com_outro' and r ->> 'estagio' = 'perdido'
             from (select agente.atualizar_lead(testes.p79_conv(6), '{"fechou_com_outro": true}'::jsonb) as r) x),
  'atualizar_lead com fechou_com_outro leva a nutrição para perdido');
select is((select motivo_perda::text from oportunidade where familia_id = testes.p79_fam(6)), 'optou_outro_servico',
  'e grava o motivo optou_outro_servico');

select is(agente.registrar_marco(testes.p79_conv(7), 'fechou_com_outro', null) ->> 'estagio', 'perdido',
  'quem estava em qualificado continua indo para perdido');

select is(agente.registrar_marco(testes.p79_conv(8), 'sem_interesse', null) ->> 'estagio', 'nutricao',
  'sem_interesse continua deixando o lead em nutrição');
select is((select motivo_perda::text from oportunidade where familia_id = testes.p79_fam(8)), null,
  'sem_interesse não grava motivo de perda');

select * from finish();
rollback;
