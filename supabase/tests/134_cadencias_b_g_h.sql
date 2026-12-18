-- =============================================================================
-- supabase/tests/134_cadencias_b_g_h.sql
--
-- Migration 0134 (decisão Gabriel 17/12, docs/sessoes/r12-cadencias-b-g-h.md):
--   B, decisão do casal: marco decisao_casal (atualizar_ficha), D+1, D+3 e D+7,
--     no máximo 3; {parceiro} da oportunidade ou o texto sem o nome.
--   H, presente (para_quem = presente): D+2 e D+5, no máximo 2; {gestante} da
--     oportunidade ou o texto sem o nome.
--   B ou H substitui a A no silêncio, nunca as duas; H vence B; resposta da
--     família depois do marco desliga a B.
--   G: texto de 20 semanas aprovado, sem automação; toque_1 continua rascunho.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(34);

insert into parametro (chave, valor) values
  ('agente_modo', '"producao"'),
  ('agente_janela_envio', '{"inicio":"00:00","fim":"23:59"}'),
  ('agente_cadencia_dias', '[1,3,14]'),
  ('agente_cadencia_max_toques', '4'),
  ('agente_depoimentos_aprovados', '[]')
on conflict (chave) do update set valor = excluded.valor;

update automacao set ativa = true where id in ('followup_d1', 'followup_d3_d14');
update mensagem_modelo set status = 'aprovado'
 where chave in ('followup_d1_pos_pdf', 'followup_d3', 'followup_d14', 'cadencia_a_d1');

-- Famílias 1 a 9, uma conversa de lead cada, PDF enviado, DPP no futuro
--   1 B com parceiro; 2 B sem parceiro; 3 H com gestante; 4 H sem gestante;
--   5 presente e decisão do casal (H vence); 6 marco antes da última resposta (A);
--   7 A; 8 H há 36 horas; 9 B há 36 horas
insert into familia (id, nome_exibicao, dpp, cidade_informada, estado_sensivel)
select ('c9134000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'Família Teste Cadências ' || n,
       '2033-12-10', 'São Paulo', 'normal'
from generate_series(1, 9) n;
insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal)
select ('d9134000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       ('c9134000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'mae', 'Bia', '+55119001340' || lpad(n::text, 2, '0'), true
from generate_series(1, 9) n;
insert into conversa (id, wa_jid, telefone_e164, familia_id, pessoa_id, classificacao, iniciada_por, ultima_entrada_em, ultima_saida_em)
select ('f9134000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       '55119001340' || lpad(n::text, 2, '0') || '-teste@s.whatsapp.net', '+55119001340' || lpad(n::text, 2, '0'),
       ('c9134000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       ('d9134000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'lead', 'cliente',
       case when n in (8, 9) then now() - interval '36 hours' else now() - interval '20 days' end,
       case when n in (8, 9) then now() - interval '35 hours' else now() - interval '19 days' end
from generate_series(1, 9) n;
update conversa set agente_encerrado_em = now() where id::text like 'f9134000-%';
insert into oportunidade (familia_id, pipeline, estagio_p1, pdf_enviado_em, responsavel_id)
select ('c9134000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 1, 'qualificado', now() - interval '30 days', null
from generate_series(1, 9) n;
insert into mensagem (conversa_id, direcao, enviado_por, conteudo)
select ('f9134000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'entrada', 'cliente', t
from generate_series(1, 9) n, unnest(array['Oi', 'Tenho 30 semanas']) t;

create function testes.p134_conv(n integer) returns uuid language sql immutable as $$
  select ('f9134000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function testes.p134_fam(n integer) returns uuid language sql immutable as $$
  select ('c9134000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function testes.p134_tipo(n integer) returns text language sql as $$
  select privado.agente_cadencia_tipo(testes.p134_fam(n), (select ultima_entrada_em from conversa where id = testes.p134_conv(n))) $$;
create function testes.p134_dias(n integer) returns numeric[] language sql as $$
  select privado.agente_cadencia_conversa(testes.p134_fam(n), (select ultima_entrada_em from conversa where id = testes.p134_conv(n))) $$;
-- Um ciclo (agenda, lista, devolve o item da conversa); enviar empurra o envio para o passado
create function testes.p134_item(n integer) returns jsonb language plpgsql as $$
declare
  v_r jsonb;
  v_item jsonb;
begin
  update conversa set agente_encerrado_em = null where id = testes.p134_conv(n);
  perform privado.agendar_followup_d1();
  v_r := agente.followups_devidos();
  select i into v_item from jsonb_array_elements(v_r -> 'itens') i where i ->> 'conversa_id' = testes.p134_conv(n)::text;
  update conversa set agente_encerrado_em = now() where id = testes.p134_conv(n);
  return v_item;
end;
$$;
create function testes.p134_enviar(item jsonb) returns void language plpgsql as $$
begin
  perform agente.registrar_followup((item ->> 'execucao_id')::uuid, item ->> 'texto_base', true);
  update automacao_execucao set executada_em = now() - interval '2 days' where id = (item ->> 'execucao_id')::uuid;
end;
$$;
create temp table t_itens (n integer, etapa integer, item jsonb) on commit drop;

-- -----------------------------------------------------------------------------
-- 1. Ficha: decisao_casal, nome_parceiro e nome_gestante pelo caminho da Isadora
-- -----------------------------------------------------------------------------
select is(agente.atualizar_lead(testes.p134_conv(1), '{"decisao_casal": true, "nome_parceiro": "Rafael"}') ->> 'ok', 'true',
  'atualizar_ficha aceita decisao_casal com o nome do parceiro');
select ok((select (qualificacao ? 'decisao_casal_em') and qualificacao ->> 'parceiro_nome' = 'Rafael'
             from privado.agente_oportunidade_aberta(testes.p134_fam(1))),
  'marco decisao_casal e nome do parceiro na oportunidade (dado comercial)');
select is(agente.atualizar_lead(testes.p134_conv(2), '{"decisao_casal": true}') ->> 'ok', 'true', 'decisão do casal sem nome');
select is(agente.atualizar_lead(testes.p134_conv(3), '{"para_quem": "presente", "nome_gestante": "Marina"}') ->> 'ok', 'true',
  'atualizar_ficha aceita o nome da gestante no presente');
select is((select qualificacao ->> 'gestante_nome' from privado.agente_oportunidade_aberta(testes.p134_fam(3))), 'Marina',
  'nome da gestante na oportunidade (dado comercial)');
select is(agente.atualizar_lead(testes.p134_conv(4), '{"para_quem": "presente"}') ->> 'ok', 'true', 'presente sem nome');
select is(agente.atualizar_lead(testes.p134_conv(5), '{"para_quem": "presente", "decisao_casal": true}') ->> 'ok', 'true', 'presente e decisão do casal');
select is(agente.atualizar_lead(testes.p134_conv(8), '{"para_quem": "presente"}') ->> 'ok', 'true', 'presente há 36 horas');
select is(agente.atualizar_lead(testes.p134_conv(9), '{"decisao_casal": true}') ->> 'ok', 'true', 'decisão do casal há 36 horas');
-- 6: o marco é de antes da última mensagem da família
update oportunidade set qualificacao = qualificacao || jsonb_build_object('decisao_casal_em', now() - interval '21 days')
 where familia_id = testes.p134_fam(6);
select ok(not exists (select 1 from public.familia f where f.id = testes.p134_fam(1) and f.nome_exibicao ~ 'Rafael'),
  'o nome do parceiro não vai para a família');

-- -----------------------------------------------------------------------------
-- 2. Qual cadência: H vence B, resposta depois do marco volta para A
-- -----------------------------------------------------------------------------
select is(array[testes.p134_tipo(1), testes.p134_tipo(3), testes.p134_tipo(5), testes.p134_tipo(6), testes.p134_tipo(7)],
          array['b', 'h', 'h', 'a', 'a'], 'tipo: B, H, H vence B, marco antigo é A, sem marco é A');
select is(testes.p134_dias(1), array[1, 3, 7]::numeric[], 'B: D+1, D+3 e D+7');
select is(testes.p134_dias(3), array[2, 5]::numeric[], 'H: D+2 e D+5');
select is(testes.p134_dias(7), array[1, 3, 14]::numeric[], 'A segue agente_cadencia_dias');

-- -----------------------------------------------------------------------------
-- 3. Limiar: H não sai antes de D+2; B sai em D+1
-- -----------------------------------------------------------------------------
update conversa set agente_encerrado_em = null where id in (testes.p134_conv(8), testes.p134_conv(9));
select privado.agendar_followup_d1();
select is((select count(*)::integer from automacao_execucao where familia_id = testes.p134_fam(8)), 0, 'H com 36 horas de silêncio: nada');
select is((select count(*)::integer from automacao_execucao where familia_id = testes.p134_fam(9)), 1, 'B com 36 horas de silêncio: D+1 agendado');
update automacao_execucao set status = 'cancelada' where familia_id in (testes.p134_fam(8), testes.p134_fam(9));
update conversa set agente_encerrado_em = now() where id in (testes.p134_conv(8), testes.p134_conv(9));

-- -----------------------------------------------------------------------------
-- 4. B com parceiro: três toques, nenhum da A
-- -----------------------------------------------------------------------------
do $$
declare v jsonb; e integer;
begin
  for e in 1 .. 4 loop
    v := testes.p134_item(1);
    insert into t_itens values (1, e, v);
    if v is not null then perform testes.p134_enviar(v); end if;
  end loop;
end $$;
select is(array(select item ->> 'chave_texto' from t_itens where n = 1 and item is not null order by etapa),
          array['cadencia_b_d1', 'cadencia_b_d3', 'cadencia_b_d7'], 'B: D+1, D+3 e D+7 com os textos da B');
select is((select count(*)::integer from t_itens where n = 1 and item is null), 1, 'B: nenhum quarto toque');
select ok((select item ->> 'texto_base' like '%com Rafael?%' from t_itens where n = 1 and etapa = 1), 'B: o D+1 leva o nome do parceiro');
select is((select item ->> 'etapas_total' from t_itens where n = 1 and etapa = 1), '3', 'B: três etapas');

-- -----------------------------------------------------------------------------
-- 5. B sem parceiro, H com e sem gestante, H vence B, A
-- -----------------------------------------------------------------------------
insert into t_itens select 2, 1, testes.p134_item(2);
select is((select item ->> 'chave_texto' from t_itens where n = 2), 'cadencia_b_d1_sem_parceiro', 'B sem nome: texto sem o nome');

do $$
declare v jsonb; e integer;
begin
  for e in 1 .. 3 loop
    v := testes.p134_item(3);
    insert into t_itens values (3, e, v);
    if v is not null then perform testes.p134_enviar(v); end if;
  end loop;
end $$;
select is((select item ->> 'chave_texto' from t_itens where n = 3 and etapa = 1), 'cadencia_h_followup', 'H: primeiro toque é o follow-up do presente');
select ok((select item ->> 'texto_base' like '%data da Marina?%' from t_itens where n = 3 and etapa = 1), 'H: leva o nome da gestante');
select ok((select item is null from t_itens where n = 3 and etapa = 2)
          and exists (select 1 from automacao_execucao where familia_id = testes.p134_fam(3) and status = 'cancelada'
                         and motivo_aborto = 'texto_nao_aprovado' and (payload ->> 'etapa')::integer = 2),
  'H: D+5 nunca usa o legado followup_d14 ("sua DPP"); sem o encerramento sem data aprovado, não sai');
update mensagem_modelo set status = 'aprovado' where chave = 'cadencia_a_d14_sem_data';
update conversa set ultima_entrada_em = now() - interval '19 days 23 hours' where id = testes.p134_conv(3);
do $$
declare v jsonb; e integer;
begin
  for e in 1 .. 3 loop
    v := testes.p134_item(3);
    insert into t_itens values (30, e, v);
    if v is not null then perform testes.p134_enviar(v); end if;
  end loop;
end $$;
select is(array(select item ->> 'chave_texto' from t_itens where n = 30 and item is not null order by etapa),
          array['cadencia_h_followup', 'cadencia_a_d14_sem_data'], 'H com o encerramento aprovado: D+2 e D+5, nenhum terceiro toque');

insert into t_itens select 4, 1, testes.p134_item(4);
select is((select item ->> 'chave_texto' from t_itens where n = 4), 'cadencia_h_followup_sem_gestante', 'H sem nome: texto sem o nome');
insert into t_itens select 5, 1, testes.p134_item(5);
select is((select item ->> 'chave_texto' from t_itens where n = 5), 'cadencia_h_followup_sem_gestante', 'presente e decisão do casal: só a H');
insert into t_itens select 6, 1, testes.p134_item(6);
select is((select item ->> 'chave_texto' from t_itens where n = 6), 'cadencia_a_d1', 'resposta depois do marco: volta a A');
insert into t_itens select 7, 1, testes.p134_item(7);
select is((select item ->> 'chave_texto' from t_itens where n = 7), 'cadencia_a_d1', 'sem marco: A, como antes');

select is_empty($$ select n, etapa from t_itens where item is not null and (item ->> 'texto_base' ~ '[{}]' or item ->> 'texto_base' ~ '(com|da) [?,.]') $$,
  'nenhum texto sai com variável sobrando ou buraco no lugar do nome');

-- -----------------------------------------------------------------------------
-- 6. Textos
-- -----------------------------------------------------------------------------
select is((select count(*)::integer from mensagem_modelo
            where status = 'aprovado'
              and chave in ('cadencia_b_na_hora', 'cadencia_b_d1', 'cadencia_b_d3', 'cadencia_b_d7', 'cadencia_h_abertura',
                            'cadencia_b_d1_sem_parceiro', 'cadencia_h_followup_sem_gestante', 'cadencia_g_20_semanas')), 8,
  'B, H e G de 20 semanas aprovados');
select is((select status::text from mensagem_modelo where chave = 'cadencia_g_toque_1'), 'rascunho',
  'G toque 1 continua rascunho (oferece reserva antes das 20 semanas)');
select ok((select texto like '%20 semanas%' and texto !~ '26' from mensagem_modelo where chave = 'cadencia_g_20_semanas'), 'G: 20 semanas');
select is_empty($$ select chave from mensagem_modelo where chave ~ '^cadencia_[bgh]_' and texto ~ '[–—]' $$, 'nenhum travessão em B, G e H');

select * from finish();
rollback;
