-- =============================================================================
-- supabase/tests/050_ajustes_revisao1.sql
--
-- Migration 0050_ajustes_revisao1 (Revisão 1, reunião de 15/10):
--   1. privado.taxa_deslocamento: taxa proporcional aos dias (6, 12, 8), taxa
--      da região quando a cidade tem zero, cidade sem taxa.
--   2. api.proposta: taxa de cada pacote e pacote sob medida na lista.
--   3. api.salvar_proposta: contrato com a taxa proporcional (12 e 8 dias),
--      4x sem juros, Pix sem aprovação, desconto manual ainda com aprovação.
--   4. privado.agente_planos: pacote sob medida fora da lista da Isadora.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(19);

insert into auth.users (id, email) values
  ('a5000000-0000-4000-8000-000000000001', 'comercial.r1@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a5000000-0000-4000-8000-000000000001', 'Perfil Teste Comercial R1', 'comercial.r1@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a5000000-0000-4000-8000-000000000001', 'comercial');

insert into parametro (chave, valor) values
  ('taxa_deslocamento_dias_base', '6'),
  ('contrato_template_versao', '"C-11 teste"')
on conflict (chave) do update set valor = excluded.valor;

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

insert into regiao (id, nome, praca, taxa_deslocamento_centavos, limite_familias_semana, ativa) values
  ('b5000000-0000-4000-8000-000000000001', 'Região Teste R1', 'Região Teste R1', 20000, 3, true);
insert into cidade (id, nome, uf, regiao_id, atendida, requer_confirmacao, taxa_deslocamento_centavos) values
  ('b5000000-0000-4000-8000-000000000011', 'Cidade Teste R1 Taxa',   'SP', 'b5000000-0000-4000-8000-000000000001', true, false, 35000),
  ('b5000000-0000-4000-8000-000000000012', 'Cidade Teste R1 Região', 'SP', 'b5000000-0000-4000-8000-000000000001', true, false, 0),
  ('b5000000-0000-4000-8000-000000000013', 'Cidade Teste R1 Livre',  'SP', null, true, false, 0);

insert into pacote (id, nome, linha, dias, gemelar, ordem, ativo, sob_medida) values
  ('b5000000-0000-4000-8000-000000000021', 'Pacote Teste R1 Doze', 'Teste', 12, false, 90, true, false),
  ('b5000000-0000-4000-8000-000000000022', 'Pacote Teste R1 Oito', 'Teste',  8, false, 91, true, true);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, parcelas_max_sem_juros, vigencia_inicio) values
  ('b5000000-0000-4000-8000-000000000031', 'b5000000-0000-4000-8000-000000000021', 800000, 3.0, 4, date '2020-01-01'),
  ('b5000000-0000-4000-8000-000000000032', 'b5000000-0000-4000-8000-000000000022', 560000, 3.0, 4, date '2020-01-01');

insert into familia (id, nome_exibicao, dpp, estado_sensivel, cidade_id) values
  ('b5000000-0000-4000-8000-000000000041', 'Família Teste R1', '2033-05-10', 'normal', 'b5000000-0000-4000-8000-000000000011');
insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal) values
  ('b5000000-0000-4000-8000-000000000051', 'b5000000-0000-4000-8000-000000000041', 'mae', 'Gestante Teste R1', '+5511900005001', true);
insert into oportunidade (id, familia_id, pipeline, estagio_p1, estagio_p2, desconto_pct, responsavel_id) values
  ('b5000000-0000-4000-8000-000000000061', 'b5000000-0000-4000-8000-000000000041', 1, 'sessao_venda_realizada', null, 0,
   'a5000000-0000-4000-8000-000000000001');

-- 1. taxa proporcional
select is(privado.taxa_deslocamento('b5000000-0000-4000-8000-000000000011', 6), 35000, 'taxa: 6 dias, R$ 350');
select is(privado.taxa_deslocamento('b5000000-0000-4000-8000-000000000011', 12), 70000, 'taxa: 12 dias, R$ 700');
select is(privado.taxa_deslocamento('b5000000-0000-4000-8000-000000000011', 8), 46667, 'taxa: 8 dias, R$ 466,67');
select is(privado.taxa_deslocamento('b5000000-0000-4000-8000-000000000011', null), 35000, 'taxa: sem dias, a taxa base');
select is(privado.taxa_deslocamento('b5000000-0000-4000-8000-000000000012', 12), 40000, 'taxa: cidade com zero usa a da região, proporcional');
select is(privado.taxa_deslocamento('b5000000-0000-4000-8000-000000000013', 12), 0, 'taxa: cidade sem taxa continua sem taxa');

-- 2. proposta
select testes.autenticar_authenticated('a5000000-0000-4000-8000-000000000001', 'aal2');
insert into t_r values ('proposta', api.proposta('b5000000-0000-4000-8000-000000000061'));
select is((select (p ->> 'taxa_centavos')::integer from t_r, jsonb_array_elements(r -> 'pacotes') p
           where chave = 'proposta' and p ->> 'pacote_id' = 'b5000000-0000-4000-8000-000000000021'), 70000,
  'proposta: pacote de 12 dias com a taxa dobrada');
select is((select (p ->> 'sob_medida')::boolean from t_r, jsonb_array_elements(r -> 'pacotes') p
           where chave = 'proposta' and p ->> 'pacote_id' = 'b5000000-0000-4000-8000-000000000022'), true,
  'proposta: pacote sob medida aparece e vem marcado');
select is((select (r #>> '{familia,cidade,taxa_dias_base}')::integer from t_r where chave = 'proposta'), 6,
  'proposta: a tela recebe a base de dias da taxa');

-- 3. salvar
insert into t_r values ('doze', api.salvar_proposta('b5000000-0000-4000-8000-000000000061',
  'b5000000-0000-4000-8000-000000000031', 4));
select is((select (r #>> '{conta,taxa_centavos}')::integer from t_r where chave = 'doze'), 70000,
  'salvar: 12 dias grava a taxa proporcional');
select is((select (r #>> '{conta,total_centavos}')::integer from t_r where chave = 'doze'), 870000,
  'salvar: total com a taxa proporcional');
select is((select r ->> 'precisa_aprovacao' from t_r where chave = 'doze'), 'false', 'salvar: 4x sem juros sem aprovação');
select throws_like($s$ select api.salvar_proposta('b5000000-0000-4000-8000-000000000061',
  'b5000000-0000-4000-8000-000000000031', 5) $s$, '%venda:parcelas_fora_da_condicao%', 'salvar: 5x continua recusado');

insert into t_r values ('oito', api.salvar_proposta('b5000000-0000-4000-8000-000000000061',
  'b5000000-0000-4000-8000-000000000032', 1, (select id from condicao_comercial where nome = 'Pix à vista')));
select is((select (r #>> '{conta,taxa_centavos}')::integer from t_r where chave = 'oito'), 46667,
  'salvar: pacote sob medida de 8 dias aceito, taxa de 8/6');
select is((select (r #>> '{conta,desconto_centavos}')::integer from t_r where chave = 'oito'), 28000,
  'salvar: Pix 5% sobre o pacote');
select is((select r ->> 'precisa_aprovacao' from t_r where chave = 'oito'), 'false', 'salvar: Pix não pede aprovação (C-04)');
select is((select taxa_deslocamento_centavos from contrato where familia_id = 'b5000000-0000-4000-8000-000000000041'
           and status = 'rascunho'), 46667, 'salvar: o contrato guarda a taxa proporcional');

insert into t_r values ('manual', api.salvar_proposta('b5000000-0000-4000-8000-000000000061',
  'b5000000-0000-4000-8000-000000000032', 1, null, 'propria', null, null, 10, 'Teste de desconto manual'));
select is((select r ->> 'precisa_aprovacao' from t_r where chave = 'manual'), 'true', 'salvar: desconto manual ainda pede aprovação');
select testes.encerrar();

-- 4. Isadora não oferece pacote sob medida
select ok(not exists (select 1 from jsonb_array_elements(privado.agente_planos()) p
                      where p ->> 'pacote_id' = 'b5000000-0000-4000-8000-000000000022')
          and exists (select 1 from jsonb_array_elements(privado.agente_planos()) p
                      where p ->> 'pacote_id' = 'b5000000-0000-4000-8000-000000000021'),
  'Isadora: pacote sob medida fora da lista de planos, o padrão dentro');

select * from finish();
rollback;
