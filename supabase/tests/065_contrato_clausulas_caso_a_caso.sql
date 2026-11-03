-- =============================================================================
-- supabase/tests/065_contrato_clausulas_caso_a_caso.sql
--
-- Migration 0065 (Auditoria 2, item 9): cláusula do contrato trocada só para
-- um contrato.
--   1. Estrutura: coluna, auditoria, parâmetro.
--   2. api.clausulas_do_pedido: modelo, variante, janela, quem pode alterar.
--   3. api.alterar_clausula_pedido: só a diretoria; recusas; volta ao modelo;
--      apaga a aprovação; texto nunca no log.
--   4. Aprovação: cláusula alterada pede a diretoria.
--   5. dados_para_contrato devolve a substituição; depois de gerar, trava.
--   6. Privilégios.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(29);

-- -----------------------------------------------------------------------------
-- 0. Preparação: ficha de pedido recebida (mesmo caminho do teste 051)
-- -----------------------------------------------------------------------------

insert into auth.users (id, email) values
  ('a6500000-0000-4000-8000-000000000001', 'comercial.clausula@exemplo.invalid'),
  ('a6500000-0000-4000-8000-000000000003', 'diretoria.clausula@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a6500000-0000-4000-8000-000000000001', 'Perfil Teste Comercial Clausula', 'comercial.clausula@exemplo.invalid', true),
  ('a6500000-0000-4000-8000-000000000003', 'Perfil Teste Diretoria Clausula', 'diretoria.clausula@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a6500000-0000-4000-8000-000000000001', 'comercial'),
  ('a6500000-0000-4000-8000-000000000003', 'diretoria');

insert into parametro (chave, valor) values
  ('formulario_contrato', '{"validade_horas":72,"duracao_minutos":3,"tentativas_max":10,"tentativas_janela_minutos":15}'),
  ('termo_lgpd_contrato_versao', '"lgpd-teste-1"'),
  ('contrato_kraamzorg', '{"signatario_nome":"Representante Teste","signatario_email":"assina.clausula@exemplo.invalid"}'),
  ('ficha_pedido', '{"pix_desconto_pct": 5}')
on conflict (chave) do update set valor = excluded.valor;

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

insert into pacote (id, nome, dias, gemelar, ordem, ativo) values
  ('95650000-0000-4000-8000-000000000001', 'Pacote Teste Clausula Seis', 6, false, 92, true);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, parcelas_max_sem_juros, vigencia_inicio) values
  ('96650000-0000-4000-8000-000000000001', '95650000-0000-4000-8000-000000000001', 390000, 3, 4, current_date - 1);
insert into familia (id, nome_exibicao, dpp, estado_sensivel) values
  ('c6500000-0000-4000-8000-000000000001', 'Família Teste Clausula', current_date + 60, 'normal');
insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal) values
  ('d6500000-0000-4000-8000-000000000001', 'c6500000-0000-4000-8000-000000000001', 'mae', 'Elisa Teste Clausula', '+5511900006501', true);
insert into oportunidade (id, familia_id, pipeline, estagio_p1, estagio_p2, desconto_pct, responsavel_id, plano_interesse_pacote_id) values
  ('e6500000-0000-4000-8000-000000000001', 'c6500000-0000-4000-8000-000000000001', 1, 'qualificado', null, 0,
   'a6500000-0000-4000-8000-000000000001', '95650000-0000-4000-8000-000000000001');

select testes.autenticar_authenticated('a6500000-0000-4000-8000-000000000001', 'aal2');
insert into t_r values ('link', api.gerar_link_ficha_pedido('e6500000-0000-4000-8000-000000000001', 'propria', null, null, null));
select testes.encerrar();
select testes.autenticar_service_role();
insert into t_r values ('enviar', public.formulario_contrato_enviar((select r ->> 'token' from t_r where chave = 'link'),
  jsonb_build_object(
    'gestante', '{"nome_completo":"Elisa Teste Clausula Completa","cpf":"111.444.777-35","data_nascimento":"1991-05-20","email":"elisa.clausula@exemplo.invalid","endereco":{"cep":"04567-000","logradouro":"Rua Teste da Clausula","numero":"20","bairro":"Moema","cidade":"São Paulo","uf":"SP"}}'::jsonb,
    'consentimento', '{"aceito":true,"versao":"lgpd-teste-1"}'::jsonb,
    'ficha', jsonb_build_object('estado_civil', 'solteira', 'profissao', 'Designer', 'dpp', (current_date + 45)::text,
                                'pacote_versao_id', '96650000-0000-4000-8000-000000000001', 'forma_pagamento', 'pix')),
  '203.0.113.65'));
select testes.encerrar();

create temp view v_k as select * from contrato where familia_id = 'c6500000-0000-4000-8000-000000000001';
grant select on v_k to public;


-- -----------------------------------------------------------------------------
-- 1. Estrutura
-- -----------------------------------------------------------------------------

select has_column('public', 'contrato', 'clausulas_alteradas', 'contrato.clausulas_alteradas existe');
select ok(exists (select 1 from privado.auditoria_coluna_sensivel where entidade = 'contrato' and coluna = 'clausulas_alteradas'),
  'clausulas_alteradas auditada como sensível');
select is((select (valor ->> 'max_caracteres')::integer from parametro where chave = 'contrato_clausulas'), 6000,
  'parâmetro do limite por cláusula');
select is((select r ->> 'situacao' from t_r where chave = 'enviar'), 'recebido', 'preparação: ficha recebida');


-- -----------------------------------------------------------------------------
-- 2. Leitura
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated('a6500000-0000-4000-8000-000000000001', 'aal2');
insert into t_r values ('lc', api.clausulas_do_pedido((select id from v_k)));
select is((select r ->> 'modelo' || '/' || (r ->> 'variante') from t_r where chave = 'lc'), 'padrao/completa',
  'leitura: modelo e variante do contrato');
select ok((select jsonb_array_length(r -> 'clausulas') > 5 and r -> 'alteradas' = '{}'::jsonb from t_r where chave = 'lc'),
  'leitura: cláusulas do modelo, nenhuma alterada');
select is((select (r ->> 'editavel') || '/' || (r ->> 'pode_alterar') from t_r where chave = 'lc'), 'true/false',
  'leitura: janela aberta; o comercial vê, mas não altera');

-- -----------------------------------------------------------------------------
-- 3. Alteração
-- -----------------------------------------------------------------------------

select throws_like($s$ select api.alterar_clausula_pedido((select id from v_k),
  'Cláusula quinta. Do valor e da forma de pagamento', 'Texto do comercial.', 'teste') $s$,
  'acesso negado: o papel%', 'alteração: o comercial não altera cláusula');
select is(api.aprovar_pedido_venda((select id from v_k)) ->> 'ja_aprovado', 'false', 'aprovação dentro da regra pelo comercial');
select testes.encerrar();

select testes.autenticar_authenticated('a6500000-0000-4000-8000-000000000003', 'aal1');
select throws_like($s$ select api.alterar_clausula_pedido((select id from v_k),
  'Cláusula quinta. Do valor e da forma de pagamento', 'Texto.', 'teste') $s$,
  'acesso negado: esta operação exige MFA%', 'alteração: diretoria sem o segundo fator é recusada');
select testes.encerrar();

select testes.autenticar_authenticated('a6500000-0000-4000-8000-000000000003', 'aal2');
select is((select r ->> 'pode_alterar' from (select api.clausulas_do_pedido((select id from v_k)) r) x), 'true',
  'leitura: a diretoria pode alterar');
select throws_like($s$ select api.alterar_clausula_pedido((select id from v_k), 'Cláusula inventada', 'Texto.', 'teste') $s$,
  'venda:clausula_inexistente%', 'alteração: cláusula fora do modelo é recusada');
select throws_like($s$ select api.alterar_clausula_pedido((select id from v_k),
  'Cláusula quinta. Do valor e da forma de pagamento', 'Entrada — resto depois.', 'teste') $s$,
  'venda:clausula_com_travessao%', 'alteração: travessão é recusado');
select throws_like($s$ select api.alterar_clausula_pedido((select id from v_k),
  'Cláusula quinta. Do valor e da forma de pagamento', repeat('a', 6001), 'teste') $s$,
  'venda:clausula_longa%', 'alteração: acima do limite é recusada');
select throws_like($s$ select api.alterar_clausula_pedido((select id from v_k),
  'Cláusula quinta. Do valor e da forma de pagamento', 'Texto.', null) $s$,
  'venda:revisao_sem_motivo%', 'alteração: sem motivo é recusada');

insert into t_r values ('alt', api.alterar_clausula_pedido((select id from v_k),
  'Cláusula quinta. Do valor e da forma de pagamento',
  E'Pelo serviço, a CONTRATANTE pagará {total_extenso}, em 2 parcelas: metade na assinatura e metade no 3º dia de atendimento.\n\nParágrafo único. Combinado caso a caso com a diretoria.',
  'Pagamento em duas vezes combinado'));
select is((select r -> 'alteradas' from t_r where chave = 'alt'), '["Cláusula quinta. Do valor e da forma de pagamento"]'::jsonb,
  'alteração: gravada para a cláusula');
select ok((select clausulas_alteradas ->> 'Cláusula quinta. Do valor e da forma de pagamento' like 'Pelo serviço%' from v_k),
  'alteração: texto guardado no contrato');
select ok((select aprovado_em is null from v_k), 'alteração: apaga a aprovação');
select ok((select valor ->> 'versao' is not null and valor::text not like '%Pelo serviço%' from parametro where chave = 'contrato_modelo'),
  'alteração: o modelo fica intacto');
select testes.encerrar();

select ok(not exists (select 1 from log_auditoria
                      where coalesce(valor_antes::text, '') || coalesce(valor_depois::text, '') like '%Pelo serviço%'),
  'log: o texto da cláusula nunca em claro');
select ok(exists (select 1 from log_auditoria where acao = 'clausula_alterada' and entidade_id = (select id::text from v_k)
                  and valor_depois ->> 'alterada' = 'true'),
  'log: registra a cláusula alterada (sim ou não)');

-- -----------------------------------------------------------------------------
-- 4. Aprovação
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated('a6500000-0000-4000-8000-000000000001', 'aal2');
select throws_like($s$ select api.aprovar_pedido_venda((select id from v_k)) $s$,
  'venda:pedido_precisa_diretoria%', 'aprovação: com cláusula alterada, o comercial não aprova');
select testes.encerrar();

select testes.autenticar_authenticated('a6500000-0000-4000-8000-000000000003', 'aal2');
-- volta ao modelo e altera de novo: o mapa fica só com o que vale
select is(api.alterar_clausula_pedido((select id from v_k), 'Cláusula sétima. Da responsabilidade', 'Texto provisório.', 'teste') -> 'alteradas',
  '["Cláusula quinta. Do valor e da forma de pagamento", "Cláusula sétima. Da responsabilidade"]'::jsonb, 'alteração: duas cláusulas');
select is(api.alterar_clausula_pedido((select id from v_k), 'Cláusula sétima. Da responsabilidade', '  ', 'voltar ao modelo') -> 'alteradas',
  '["Cláusula quinta. Do valor e da forma de pagamento"]'::jsonb, 'alteração: texto vazio volta ao modelo');
select is(api.aprovar_pedido_venda((select id from v_k)) ->> 'ja_aprovado', 'false', 'aprovação: a diretoria aprova');

-- -----------------------------------------------------------------------------
-- 5. Contrato
-- -----------------------------------------------------------------------------

insert into t_r values ('dados', api.dados_para_contrato((select id from v_k)));
select ok((select r #>> '{contrato,clausulas_alteradas,Cláusula quinta. Do valor e da forma de pagamento}' like 'Pelo serviço%'
           from t_r where chave = 'dados'), 'dados do contrato: a substituição vai para o PDF');
select is(api.registrar_contrato_gerado((select id from v_k), 'contratos/' || (select id from v_k) || '.pdf', repeat('c', 64)) ->> 'status',
  'gerado', 'contrato gerado');
select throws_like($s$ select api.alterar_clausula_pedido((select id from v_k), 'Cláusula sétima. Da responsabilidade', 'Tarde.', 'teste') $s$,
  'venda:pedido_fora_de_revisao%', 'alteração: recusada depois de gerar o contrato');
select testes.encerrar();

-- -----------------------------------------------------------------------------
-- 6. Privilégios
-- -----------------------------------------------------------------------------

select ok(not has_function_privilege('anon', 'api.alterar_clausula_pedido(uuid, text, text, text)', 'execute')
          and not has_function_privilege('service_role', 'api.clausulas_do_pedido(uuid)', 'execute'),
  'privilégios: anon e service_role não executam');

select * from finish();
rollback;
