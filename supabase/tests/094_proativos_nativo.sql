-- =============================================================================
-- supabase/tests/094_proativos_nativo.sql
--
-- Migration 0094_proativos_nativo (R7, frente de proativos; PRD v4.9, D-31 a
-- D-34, 11.15 e 19; treinamento v4 da Isadora, capítulo 9):
--   1. Cadência A em quatro etapas (D+1, D+3, D+7, D+14): a etapa é a posição
--      na cadência, a última é sempre o encerramento, o D+3 é prova social só
--      com depoimento aprovado e o D+7 não cita número de vagas.
--   2. Cadência E (respondeu, nunca recebeu o preço), mensagem única de I (DPP
--      que já passou) e de J (fora da área), no máximo quatro toques e texto do
--      v4 só depois de aprovado (senão o de antes).
--      O D+14 só promete o retorno às semanas do parâmetro com DPP e antes
--      delas (texto com {semanas}); senão vale o texto sem data. I e J sem o
--      texto aprovado esperam. O lote por rodada e a expiração da reserva presa
--      são parâmetros.
--   3. Os textos-base do v4 entram em rascunho, sem depoimento real e sem
--      palavra que a marca evita.
--   4. privado.chamar_rota_agente e os jobs do pg_cron: nada sai com
--      agente_motor = n8n; com nativo, URL e segredo, uma chamada com o
--      segredo no cabeçalho; nenhum papel além do dono executa a função.
--   5. Revisão de segurança: o parâmetro dos depoimentos tem o prefixo
--      restrito agente_; agente.marcar_envio_proativo grava o marco de envio e
--      a reserva que expira com ele não volta a ser devida (vira falha e
--      tarefa do comercial), na execução e na consulta à equipe.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(136);

-- -----------------------------------------------------------------------------
-- 0. Preparação
-- -----------------------------------------------------------------------------

-- o que o seed deixa em agente_cadencia_dias (o D+7 só liga depois de o Leonardo aprovar os textos)
create temp table t_padrao on commit drop as select valor from parametro where chave = 'agente_cadencia_dias';
grant all on t_padrao to public;

insert into parametro (chave, valor) values
  ('agente_modo', '"producao"'),
  ('agente_janela_envio', '{"inicio":"00:00","fim":"23:59"}'),
  ('agente_cadencia_dias', '[1,3,7,14]'),
  ('agente_cadencia_max_toques', '4'),
  ('agente_retorno_longo_prazo_semanas', '26'),
  ('agente_depoimentos_aprovados', '[]')
on conflict (chave) do update set valor = excluded.valor;

update automacao set ativa = true where id in ('followup_d1', 'followup_d3_d14');
update mensagem_modelo set status = 'aprovado'
 where chave in ('followup_d1_pos_pdf', 'followup_d1_pos_abertura', 'followup_d3', 'followup_d14', 'sem_resposta_abertura_2',
                 'cadencia_a_d1', 'cadencia_a_d7', 'cadencia_a_d7_sem_dpp', 'cadencia_a_d14', 'cadencia_e_toque_1', 'cadencia_e_d3',
                 'cadencia_j_fora_area');

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- Famílias 1 a 7, cada uma com uma pessoa, uma conversa de lead e a oportunidade
--   1 e 2: com PDF e DPP no futuro (cadência A); 3: sem PDF (E); 4: DPP que já passou (I);
--   5: fora da área (J); 6: com PDF e sem DPP; 7: com PDF, para o depoimento aprovado;
--   8: com PDF, para o D+7 sem texto aprovado
insert into familia (id, nome_exibicao, dpp, cidade_informada, estado_sensivel) values
  ('c9400000-0000-4000-8000-000000000001', 'Família Teste Proativos 1', '2033-12-10', 'São Paulo', 'normal'),
  ('c9400000-0000-4000-8000-000000000002', 'Família Teste Proativos 2', '2033-03-10', 'São Paulo', 'normal'),
  ('c9400000-0000-4000-8000-000000000003', 'Família Teste Proativos 3', '2033-05-10', 'São Paulo', 'normal'),
  ('c9400000-0000-4000-8000-000000000004', 'Família Teste Proativos 4', current_date - 10, 'São Paulo', 'normal'),
  ('c9400000-0000-4000-8000-000000000005', 'Família Teste Proativos 5', '2033-06-10', 'Cidade Distante', 'normal'),
  ('c9400000-0000-4000-8000-000000000006', 'Família Teste Proativos 6', null, 'São Paulo', 'normal'),
  ('c9400000-0000-4000-8000-000000000007', 'Família Teste Proativos 7', '2033-09-10', 'São Paulo', 'normal'),
  ('c9400000-0000-4000-8000-000000000008', 'Família Teste Proativos 8', '2033-10-10', 'São Paulo', 'normal');
insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal)
select ('d9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       ('c9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'mae', 'Mãe Teste Proativos ' || n, '+55119000094' || lpad(n::text, 2, '0'), true
from generate_series(1, 8) n;
insert into conversa (id, wa_jid, telefone_e164, familia_id, pessoa_id, classificacao, iniciada_por, ultima_entrada_em, ultima_saida_em)
select ('f9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       '55119000094' || lpad(n::text, 2, '0') || '-teste@s.whatsapp.net', '+55119000094' || lpad(n::text, 2, '0'),
       ('c9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       ('d9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'lead', 'cliente', now() - interval '20 days', now() - interval '19 days'
from generate_series(1, 8) n;
-- followups_devidos reserva tudo o que está devido de uma vez: cada família só entra no ciclo quando o teste a libera
update conversa set agente_encerrado_em = now() where id::text like 'f9400000-%';
insert into oportunidade (familia_id, pipeline, estagio_p1, pdf_enviado_em, responsavel_id)
select ('c9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 1,
       case when n = 5 then 'fora_de_cobertura' else 'qualificado' end::estagio_p1,
       case when n = 3 then null else now() - interval '30 days' end, null
from generate_series(1, 8) n;
insert into mensagem (conversa_id, direcao, enviado_por, conteudo)
select ('f9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'entrada', 'cliente', t
from generate_series(1, 8) n, unnest(array['Oi', 'Tenho 30 semanas']) t;

create function testes.p94_conv(n integer) returns uuid language sql immutable as $$
  select ('f9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;
create function testes.p94_fam(n integer) returns uuid language sql immutable as $$
  select ('c9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid $$;

-- Um ciclo: agenda, lista o que está devido, devolve o item da conversa e o fecha como enviado.
-- O envio de hoje é empurrado para o passado, para o limite de um conteúdo por dia não esconder a etapa seguinte.
create function testes.p94_item(n integer) returns jsonb language plpgsql as $$
declare
  v_r jsonb;
  v_item jsonb;
begin
  update conversa set agente_encerrado_em = null where id = testes.p94_conv(n);
  perform privado.agendar_followup_d1();
  v_r := agente.followups_devidos();
  select i into v_item from jsonb_array_elements(v_r -> 'itens') i where i ->> 'conversa_id' = testes.p94_conv(n)::text;
  if v_item is not null then
    v_item := v_item || jsonb_build_object('max_toques', v_r -> 'max_toques');
  end if;
  return v_item;
end;
$$;
create function testes.p94_enviar(item jsonb, texto text) returns jsonb language plpgsql as $$
declare
  v_r jsonb := agente.registrar_followup((item ->> 'execucao_id')::uuid, texto, true);
begin
  update automacao_execucao set executada_em = now() - interval '2 days' where id = (item ->> 'execucao_id')::uuid;
  return v_r;
end;
$$;


-- -----------------------------------------------------------------------------
-- 1. Parâmetros e cadência de até quatro dias
-- -----------------------------------------------------------------------------

select is((select valor from t_padrao), '[1, 3, 14]'::jsonb,
  'o seed mantém [1,3,14]: o D+7 só liga com os textos aprovados (a D-34 fica pendente dessa aprovação)');
select is((select valor from parametro where chave = 'agente_motor'), '"n8n"'::jsonb,
  'o padrão é o motor n8n: nada muda até alguém ligar o nativo');
select is(privado.agente_cadencia(), array[1, 3, 7, 14]::numeric[], 'cadência de quatro dias (D+1, D+3, D+7, D+14)');
update parametro set valor = '[1,3,14]' where chave = 'agente_cadencia_dias';
select is(privado.agente_cadencia(), array[1, 3, 14]::numeric[], 'cadência de três dias continua valendo');
update parametro set valor = '[1,3,7,14,30]' where chave = 'agente_cadencia_dias';
select is(privado.agente_cadencia(), array[1, 3, 7, 14]::numeric[], 'nunca mais de quatro retornos, mesmo com cinco valores');
update parametro set valor = '[1,3,7,14,30]' where chave = 'agente_cadencia_dias';
update parametro set valor = '2' where chave = 'agente_cadencia_max_toques';
select is(privado.agente_cadencia(), array[1, 3]::numeric[], 'o teto de toques é um parâmetro');
update parametro set valor = '4' where chave = 'agente_cadencia_max_toques';
update parametro set valor = '[1,3,7,14]' where chave = 'agente_cadencia_dias';
update parametro set valor = '[0.2,3,7,14]' where chave = 'agente_cadencia_dias';
select is((privado.agente_cadencia())[1], 1::numeric, 'o primeiro retorno nunca é menor que um dia');
update parametro set valor = '[1,3,7,14]' where chave = 'agente_cadencia_dias';
select is(jsonb_array_length(valor), 0, 'agente_depoimentos_aprovados: lista vazia no repositório') from parametro where chave = 'agente_depoimentos_aprovados';
select ok((select restrito from parametro where chave = 'agente_depoimentos_aprovados'),
  'agente_depoimentos_aprovados é restrito (prefixo agente_: só a diretoria edita)');
select is((select count(*)::integer from parametro where chave = 'depoimentos_aprovados'), 0,
  'não existe mais o parâmetro sem prefixo (depoimentos_aprovados), que o app podia editar');
select ok((select valor -> 'palavras_evitadas' ? 'aguardo seu contato' from parametro where chave = 'validador_listas'),
  'validador_listas: "aguardo seu contato" é palavra evitada');
select ok((select valor -> 'termos_quantidade_vagas' ? 'poucas' from parametro where chave = 'validador_listas'),
  'validador_listas: os termos da regra de vagas moram no parametro, não no código');
select is((select valor from parametro where chave = 'agente_proativos_lote_max'), '20'::jsonb, 'lote máximo por rodada: 20');
select is((select valor from parametro where chave = 'agente_reserva_expira_minutos'), '20'::jsonb, 'a reserva presa expira em 20 minutos');
select ok(not has_function_privilege('n8n_agente', 'privado.liberar_reservas_proativos()', 'execute'),
  'liberar_reservas_proativos não tem grant para o papel do n8n');


-- -----------------------------------------------------------------------------
-- 2. Cadência A, etapa por etapa (família 1: PDF enviado, DPP em dezembro)
-- -----------------------------------------------------------------------------

insert into t_r select 'a1', testes.p94_item(1);
select is((select r ->> 'etapa' from t_r where chave = 'a1'), '1', 'etapa 1');
select is((select r ->> 'chave_texto' from t_r where chave = 'a1'), 'cadencia_a_d1', 'etapa 1: o texto do v4 aprovado');
select is((select r ->> 'motivo' from t_r where chave = 'a1'), 'esclarecer_apresentacao', 'etapa 1: motivo é a apresentação');
select is((select r ->> 'etapas_total' from t_r where chave = 'a1'), '4', 'etapas_total vem do banco');
select is((select r ->> 'max_toques' from t_r where chave = 'a1'), '4', 'max_toques vem do banco');
select ok((select r ->> 'texto_base' from t_r where chave = 'a1') like '%Conseguiu dar uma olhada nos planos%', 'etapa 1: texto do D+1');
select is((select r ->> 'retorno_semanas' from t_r where chave = 'a1'), null, 'só a última etapa leva a data de retorno');
select is(testes.p94_enviar((select r from t_r where chave = 'a1'), 'Oi! Conseguiu dar uma olhada nos planos?') ->> 'status', 'executada', 'registrar_followup fecha a etapa 1');

insert into t_r select 'a2', testes.p94_item(1);
select is((select r ->> 'etapa' from t_r where chave = 'a2'), '2', 'etapa 2');
select is((select r ->> 'chave_texto' from t_r where chave = 'a2'), 'followup_d3', 'etapa 2 sem depoimento aprovado: a reunião de 30 minutos');
select is((select r ->> 'motivo' from t_r where chave = 'a2'), 'oferecer_reuniao', 'etapa 2: motivo é a reunião');
select is((select r ->> 'prova_social' from t_r where chave = 'a2'), 'false', 'sem depoimento aprovado a prova social não sai');
select is((select r ->> 'depoimento' from t_r where chave = 'a2'), null, 'sem depoimento aprovado nenhum depoimento vai no item');
select is(testes.p94_enviar((select r from t_r where chave = 'a2'), 'Oi! A Edilaine faz uma reunião online.') ->> 'status', 'executada', 'registrar_followup fecha a etapa 2');

insert into t_r select 'a3', testes.p94_item(1);
select is((select r ->> 'etapa' from t_r where chave = 'a3'), '3', 'etapa 3');
select is((select r ->> 'chave_texto' from t_r where chave = 'a3'), 'cadencia_a_d7', 'etapa 3 de quatro: a disponibilidade (D+7)');
select is((select r ->> 'motivo' from t_r where chave = 'a3'), 'disponibilidade', 'etapa 3: motivo é a disponibilidade');
select ok((select r ->> 'texto_base' from t_r where chave = 'a3') like '%a agenda de dezembro está andando%', 'D+7: o mês da DPP entra no texto');
select ok((select r ->> 'texto_base' from t_r where chave = 'a3') !~* 'vaga', 'D+7: nenhum número de vagas');
select is(testes.p94_enviar((select r from t_r where chave = 'a3'), 'Oi! A agenda de dezembro está andando.') ->> 'status', 'executada', 'registrar_followup fecha a etapa 3');

insert into t_r select 'a4', testes.p94_item(1);
select is((select r ->> 'etapa' from t_r where chave = 'a4'), '4', 'etapa 4');
select is((select r ->> 'chave_texto' from t_r where chave = 'a4'), 'cadencia_a_d14', 'a última etapa é o encerramento (D+14)');
select is((select r ->> 'motivo' from t_r where chave = 'a4'), 'respeitar_o_tempo', 'etapa 4: motivo é respeitar o tempo');
select is((select r ->> 'retorno_semanas' from t_r where chave = 'a4'), '26', 'o encerramento leva as semanas do retorno de longo prazo');
select ok((select r ->> 'texto_base' from t_r where chave = 'a4') !~* 'aguardo seu contato', 'o encerramento nunca é "aguardo seu contato"');
select ok((select r ->> 'texto_base' from t_r where chave = 'a4') like '%quando você estiver com 26 semanas%', 'o encerramento promete o retorno às semanas do parâmetro (variável {semanas})');
select is(testes.p94_enviar((select r from t_r where chave = 'a4'), 'Posso te chamar de novo com 26 semanas?') ->> 'status', 'executada', 'registrar_followup fecha a etapa 4');
select is((select cadencia_etapa from oportunidade where familia_id = testes.p94_fam(1)), 4, 'cadencia_etapa = 4 depois do quarto retorno');
select is(testes.p94_item(1), null, 'depois do D+14 nada mais é devido (nutrição de longo prazo, nunca régua contínua)');
select is((select count(*)::integer from automacao_execucao where familia_id = testes.p94_fam(1) and status = 'agendada'), 0,
  'depois do D+14 nada mais fica agendado');
select is((select count(*)::integer from automacao_execucao where familia_id = testes.p94_fam(1) and status = 'executada'), 4,
  'no máximo quatro retornos na sequência');


-- -----------------------------------------------------------------------------
-- 3. Prova social só com depoimento aprovado (família 2 e 7)
-- -----------------------------------------------------------------------------

-- família 2: o depoimento está aprovado, mas o texto do v4 da prova social ainda é rascunho: vale o de antes
update parametro set valor = '["Texto de teste de uma cliente fictícia."]' where chave = 'agente_depoimentos_aprovados';
insert into t_r select 'b1', testes.p94_item(2);
select is(testes.p94_enviar((select r from t_r where chave = 'b1'), 'Oi! Conseguiu dar uma olhada nos planos?') ->> 'status', 'executada', 'família 2: etapa 1 enviada');
insert into t_r select 'b2', testes.p94_item(2);
select is((select r ->> 'chave_texto' from t_r where chave = 'b2'), 'followup_d3',
  'texto da prova social em rascunho: vale o texto de antes, nunca o depoimento solto');
select is((select r ->> 'prova_social' from t_r where chave = 'b2'), 'false', 'rascunho: prova_social falso');
select ok((select r ->> 'texto_base' from t_r where chave = 'b2') not like '%Texto de teste%', 'rascunho: o depoimento não vaza no texto');

-- família 7: texto aprovado e depoimento aprovado: prova social, com o depoimento no texto
update mensagem_modelo set status = 'aprovado' where chave = 'cadencia_a_d3_prova_social';
insert into t_r select 'c1', testes.p94_item(7);
select is(testes.p94_enviar((select r from t_r where chave = 'c1'), 'Oi! Conseguiu dar uma olhada nos planos?') ->> 'status', 'executada', 'família 7: etapa 1 enviada');
insert into t_r select 'c2', testes.p94_item(7);
select is((select r ->> 'chave_texto' from t_r where chave = 'c2'), 'cadencia_a_d3_prova_social', 'D+3: prova social com depoimento aprovado');
select is((select r ->> 'prova_social' from t_r where chave = 'c2'), 'true', 'prova_social verdadeiro');
select is((select r ->> 'depoimento' from t_r where chave = 'c2'), 'Texto de teste de uma cliente fictícia.', 'o depoimento aprovado vai no item');
select ok((select r ->> 'texto_base' from t_r where chave = 'c2') like '%"Texto de teste de uma cliente fictícia."%', 'o depoimento aprovado entra no texto, entre aspas');
select is((select r ->> 'motivo' from t_r where chave = 'c2'), 'prova_social', 'motivo: prova social');

-- sem nenhum depoimento: volta ao outro motivo (família 6, sem DPP, etapa 2)
update parametro set valor = '[]' where chave = 'agente_depoimentos_aprovados';
insert into t_r select 'd1', testes.p94_item(6);
select is(testes.p94_enviar((select r from t_r where chave = 'd1'), 'Oi! Conseguiu dar uma olhada nos planos?') ->> 'status', 'executada', 'família 6: etapa 1 enviada');
insert into t_r select 'd2', testes.p94_item(6);
select is((select r ->> 'chave_texto' from t_r where chave = 'd2'), 'followup_d3', 'lista de depoimentos vazia: o D+3 usa a reunião de 30 minutos');
select is(testes.p94_enviar((select r from t_r where chave = 'd2'), 'Oi! A Edilaine faz uma reunião online.') ->> 'status', 'executada', 'família 6: etapa 2 enviada');
insert into t_r select 'd3', testes.p94_item(6);
select is((select r ->> 'chave_texto' from t_r where chave = 'd3'), 'cadencia_a_d7_sem_dpp', 'D+7 sem DPP: texto sem o mês');
select ok((select r ->> 'texto_base' from t_r where chave = 'd3') !~ '\{|\}', 'D+7 sem DPP: nenhuma variável sobra no texto');
select is(testes.p94_enviar((select r from t_r where chave = 'd3'), 'Oi! A agenda da Edilaine está andando.') ->> 'status', 'executada', 'família 6: etapa 3 enviada');
-- D+14 sem DPP: o banco recusaria a data de retorno, então o texto não promete e a execução não pede a data
update mensagem_modelo set status = 'aprovado' where chave = 'cadencia_a_d14_sem_data';
insert into t_r select 'd4', testes.p94_item(6);
select is((select r ->> 'chave_texto' from t_r where chave = 'd4'), 'cadencia_a_d14_sem_data', 'D+14 sem DPP: o texto sem data');
select is((select r ->> 'retorno_semanas' from t_r where chave = 'd4'), null, 'D+14 sem DPP: nenhuma data de retorno é pedida');
select ok((select r ->> 'texto_base' from t_r where chave = 'd4') !~* 'semanas', 'D+14 sem DPP: o texto não promete o retorno');


-- -----------------------------------------------------------------------------
-- 4. E, I e J
-- -----------------------------------------------------------------------------

-- E: respondeu, mas nunca recebeu o preço
insert into t_r select 'e1', testes.p94_item(3);
select is((select r ->> 'chave_texto' from t_r where chave = 'e1'), 'cadencia_e_toque_1', 'E: parou antes do preço, toque 1');
select ok((select r ->> 'texto_base' from t_r where chave = 'e1') like '%em qual cidade e bairro%', 'E: pergunta o mês, a cidade e o bairro');
select is(testes.p94_enviar((select r from t_r where chave = 'e1'), 'Oi! Ficou faltando eu te explicar.') ->> 'status', 'executada', 'E: toque 1 enviado');
insert into t_r select 'e2', testes.p94_item(3);
select is((select r ->> 'chave_texto' from t_r where chave = 'e2'), 'cadencia_e_d3', 'E: D+3 resume o serviço em uma frase');
select is((select r ->> 'motivo' from t_r where chave = 'e2'), 'apresentar_planos', 'E: motivo é apresentar os planos');

-- I: DPP que já passou, texto ainda em rascunho: nada sai (nem o texto da cadência A)
insert into t_r select 'i0', testes.p94_item(4);
select is((select r from t_r where chave = 'i0'), null, 'I: sem o texto aprovado, nada sai (nunca o texto de pré-reunião para quem já teve o bebê)');
select is((select status::text from automacao_execucao where familia_id = testes.p94_fam(4) and automacao_id = 'followup_d1'), 'agendada',
  'I: a execução espera, não é cancelada (quando o texto for aprovado a família ainda recebe)');
update mensagem_modelo set status = 'aprovado' where chave = 'cadencia_i_dpp_passou';
insert into t_r select 'i1', testes.p94_item(4);
select is((select r ->> 'chave_texto' from t_r where chave = 'i1'), 'cadencia_i_dpp_passou', 'I: DPP que já passou recebe a mensagem única');
select is((select r ->> 'motivo' from t_r where chave = 'i1'), 'dpp_passou', 'I: motivo');
select is(testes.p94_enviar((select r from t_r where chave = 'i1'), 'Oi! Imagino que o bebê já chegou. Parabéns!') ->> 'status', 'executada', 'I: enviada');
select is(testes.p94_item(4), null, 'I: sem segunda mensagem, não insiste');
select is((select motivo_aborto from automacao_execucao where familia_id = testes.p94_fam(4) and status = 'cancelada' order by criado_em desc limit 1), 'mensagem_unica_ja_enviada',
  'I: a etapa seguinte é cancelada, a mensagem é única');

-- J: fora da área
insert into t_r select 'j1', testes.p94_item(5);
select is((select r ->> 'chave_texto' from t_r where chave = 'j1'), 'cadencia_j_fora_area', 'J: fora da área recebe a mensagem única');
select ok((select r ->> 'texto_base' from t_r where chave = 'j1') like '%ainda não chegamos em Cidade Distante%', 'J: a cidade da família entra no texto');


-- D+7 sem texto aprovado (família 8): a cadência daquele silêncio para na etapa 3, sem chegar ao D+14.
-- É a precondição de ligar [1,3,7,14]: aprovar cadencia_a_d7 e cadencia_a_d7_sem_dpp antes.
update mensagem_modelo set status = 'rascunho' where chave in ('cadencia_a_d7', 'cadencia_a_d7_sem_dpp');
insert into t_r select 'g1', testes.p94_item(8);
select is(testes.p94_enviar((select r from t_r where chave = 'g1'), 'Oi! Conseguiu dar uma olhada nos planos?') ->> 'status', 'executada', 'família 8: etapa 1 enviada');
insert into t_r select 'g2', testes.p94_item(8);
select is(testes.p94_enviar((select r from t_r where chave = 'g2'), 'Oi! A Edilaine faz uma reunião online.') ->> 'status', 'executada', 'família 8: etapa 2 enviada');
select is(testes.p94_item(8), null, 'D+7 sem texto aprovado: nada sai na etapa 3');
select is((select motivo_aborto from automacao_execucao where familia_id = testes.p94_fam(8) and status = 'cancelada'), 'texto_nao_aprovado',
  'D+7 sem texto aprovado: a execução é cancelada com o motivo');
select is(testes.p94_item(8), null, 'D+7 sem texto aprovado: o encerramento não sai (por isso o parâmetro não muda antes da aprovação)');
update mensagem_modelo set status = 'aprovado' where chave in ('cadencia_a_d7', 'cadencia_a_d7_sem_dpp');


-- -----------------------------------------------------------------------------
-- 4b. Lote por rodada e expiração da reserva presa (famílias 9 e 10)
-- -----------------------------------------------------------------------------

-- esvazia o que as outras famílias ainda têm devido, para contar só as duas novas
update parametro set valor = '0' where chave = 'agente_proativos_lote_max';
select agente.followups_devidos();

insert into familia (id, nome_exibicao, dpp, cidade_informada, estado_sensivel) values
  ('c9400000-0000-4000-8000-000000000009', 'Família Teste Proativos 9', '2033-12-10', 'São Paulo', 'normal'),
  ('c9400000-0000-4000-8000-000000000010', 'Família Teste Proativos 10', '2033-12-11', 'São Paulo', 'normal');
insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal)
select ('d9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       ('c9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'mae', 'Mãe Teste Proativos ' || n, '+55119000094' || lpad(n::text, 2, '0'), true
from generate_series(9, 10) n;
insert into conversa (id, wa_jid, telefone_e164, familia_id, pessoa_id, classificacao, iniciada_por, ultima_entrada_em, ultima_saida_em)
select ('f9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       '55119000094' || lpad(n::text, 2, '0') || '-teste@s.whatsapp.net', '+55119000094' || lpad(n::text, 2, '0'),
       ('c9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       ('d9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid,
       'lead', 'cliente', now() - interval '20 days', now() - interval '19 days'
from generate_series(9, 10) n;
insert into oportunidade (familia_id, pipeline, estagio_p1, pdf_enviado_em, responsavel_id)
select ('c9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 1, 'qualificado'::estagio_p1, now() - interval '30 days', null
from generate_series(9, 10) n;
insert into mensagem (conversa_id, direcao, enviado_por, conteudo)
select ('f9400000-0000-4000-8000-0000000000' || lpad(n::text, 2, '0'))::uuid, 'entrada', 'cliente', t
from generate_series(9, 10) n, unnest(array['Oi', 'Tenho 30 semanas']) t;
select privado.agendar_followup_d1();

update parametro set valor = '1' where chave = 'agente_proativos_lote_max';
insert into t_r select 'l1', agente.followups_devidos();
select is((select (r ->> 'reservadas')::integer from t_r where chave = 'l1'), 1, 'lote de 1: só uma execução é reservada');
select is((select jsonb_array_length(r -> 'itens') from t_r where chave = 'l1'), 1, 'lote de 1: só um item é devolvido');
insert into t_r select 'l2', agente.followups_devidos();
select is((select (r ->> 'reservadas')::integer from t_r where chave = 'l2'), 1, 'lote de 1: a rodada seguinte pega o que sobrou');
insert into t_r select 'l3', agente.followups_devidos();
select is((select (r ->> 'reservadas')::integer from t_r where chave = 'l3'), 0, 'lote de 1: nada mais é devido');

-- reserva presa: a de 30 minutos volta (sem gastar tentativa), a de 5 minutos não
update parametro set valor = '0' where chave = 'agente_proativos_lote_max';
update automacao_execucao set payload = jsonb_set(payload, '{reservada_em}', to_jsonb(now() - interval '30 minutes'))
 where familia_id = testes.p94_fam(9) and automacao_id = 'followup_d1';
update automacao_execucao set payload = jsonb_set(payload, '{reservada_em}', to_jsonb(now() - interval '5 minutes'))
 where familia_id = testes.p94_fam(10) and automacao_id = 'followup_d1';
insert into t_r select 'l4', agente.followups_devidos();
select ok((select exists (select 1 from jsonb_array_elements(r -> 'itens') i where i ->> 'conversa_id' = testes.p94_conv(9)::text)
           from t_r where chave = 'l4'), 'reserva presa há 30 minutos volta a ser devida');
select ok((select not exists (select 1 from jsonb_array_elements(r -> 'itens') i where i ->> 'conversa_id' = testes.p94_conv(10)::text)
           from t_r where chave = 'l4'), 'reserva de 5 minutos continua reservada (a rodada pode estar rodando)');

-- [revisão de segurança] marco de envio: a reserva que expira depois de o envio começar não volta
select ok(has_function_privilege('n8n_agente', 'agente.marcar_envio_proativo(uuid, uuid, boolean)', 'execute')
          and not has_function_privilege('authenticated', 'agente.marcar_envio_proativo(uuid, uuid, boolean)', 'execute')
          and not has_function_privilege('anon', 'agente.marcar_envio_proativo(uuid, uuid, boolean)', 'execute'),
  'marcar_envio_proativo: só o papel do agente executa');
select is(agente.marcar_envio_proativo(gen_random_uuid(), null) ->> 'ok', 'false', 'marco de envio: execução que não existe devolve ok falso (o app não envia)');
select is(agente.marcar_envio_proativo((select e.id from automacao_execucao e where e.familia_id = testes.p94_fam(9) and e.automacao_id = 'followup_d1'), null) ->> 'ok',
  'true', 'marco de envio: execução reservada aceita o marco');
select ok((select (e.payload ->> 'enviando_em')::timestamptz >= (e.payload ->> 'reservada_em')::timestamptz
             from automacao_execucao e where e.familia_id = testes.p94_fam(9) and e.automacao_id = 'followup_d1'),
  'marco de envio: enviando_em fica no payload, depois da reserva');
-- família 9: a função do app morreu entre o envio e o registro (reserva e marco de 30 minutos atrás)
update automacao_execucao set payload = payload || jsonb_build_object('reservada_em', now() - interval '30 minutes', 'enviando_em', now() - interval '29 minutes')
 where familia_id = testes.p94_fam(9) and automacao_id = 'followup_d1';
-- família 10: reserva presa de 30 minutos, com um marco velho de uma tentativa anterior (o envio daquela vez falhou e foi registrado)
update automacao_execucao set payload = payload || jsonb_build_object('reservada_em', now() - interval '30 minutes', 'enviando_em', now() - interval '2 hours')
 where familia_id = testes.p94_fam(10) and automacao_id = 'followup_d1';
insert into t_r select 'l5', agente.followups_devidos();
select is((select e.status::text from automacao_execucao e where e.familia_id = testes.p94_fam(9) and e.automacao_id = 'followup_d1'), 'falhou',
  'reserva expirada com marco de envio: a execução vira falhou, não volta a agendada');
select is((select e.erro from automacao_execucao e where e.familia_id = testes.p94_fam(9) and e.automacao_id = 'followup_d1'), 'envio_sem_registro',
  'reserva expirada com marco de envio: erro envio_sem_registro');
select ok((select not exists (select 1 from jsonb_array_elements(r -> 'itens') i where i ->> 'conversa_id' = testes.p94_conv(9)::text)
           from t_r where chave = 'l5'), 'reserva expirada com marco de envio: nunca é reenviada');
select is((select count(*)::integer from tarefa t where t.familia_id = testes.p94_fam(9) and t.titulo = 'followup_d1_envio_sem_registro'
             and t.tipo = 'followup_comercial' and t.papel_responsavel = 'comercial' and t.prioridade = 'alta'
             and t.payload ->> 'conversa_id' = testes.p94_conv(9)::text), 1,
  'reserva expirada com marco de envio: nasce uma tarefa de prioridade alta para o comercial conferir a conversa');
select ok((select exists (select 1 from jsonb_array_elements(r -> 'itens') i where i ->> 'conversa_id' = testes.p94_conv(10)::text)
           from t_r where chave = 'l5'), 'marco de uma tentativa anterior (antes da reserva atual) não segura: a reserva presa volta a ser devida');
insert into t_r select 'l6', agente.followups_devidos();
select is((select count(*)::integer from tarefa t where t.familia_id = testes.p94_fam(9) and t.titulo = 'followup_d1_envio_sem_registro'), 1,
  'a tarefa do envio sem registro nasce uma vez só');
select is(agente.marcar_envio_proativo((select e.id from automacao_execucao e where e.familia_id = testes.p94_fam(9) and e.automacao_id = 'followup_d1'), null) ->> 'ok',
  'false', 'marco de envio: execução que já não está reservada devolve ok falso');

-- o mesmo na consulta à equipe (devolutiva): o marco é reservada_em = infinity
insert into consulta_equipe (id, conversa_id, familia_id, tipo, pergunta, resposta, status, respondida_em, reservada_em)
values ('e9400000-0000-4000-8000-000000000001', testes.p94_conv(9), testes.p94_fam(9), 'area', 'Pergunta de teste do marco de envio',
        'Resposta de teste da equipe.', 'respondida', now(), now());
select is(agente.marcar_envio_proativo(null, 'e9400000-0000-4000-8000-000000000001') ->> 'ok', 'true', 'marco de envio: consulta reservada aceita o marco');
select is((select q.reservada_em from consulta_equipe q where q.id = 'e9400000-0000-4000-8000-000000000001'), 'infinity'::timestamptz,
  'marco de envio na consulta: reservada_em = infinity (a 0028 nunca serve de novo)');
select is(agente.marcar_envio_proativo(null, 'e9400000-0000-4000-8000-000000000001', false) ->> 'ok', 'true', 'marco de envio: desfazer (o envio não saiu)');
select ok((select q.reservada_em < 'infinity'::timestamptz from consulta_equipe q where q.id = 'e9400000-0000-4000-8000-000000000001'),
  'marco desfeito: a consulta volta à reserva comum e o banco a serve de novo depois da espera');
select agente.marcar_envio_proativo(null, 'e9400000-0000-4000-8000-000000000001');
select privado.liberar_reservas_proativos();
select is((select count(*)::integer from tarefa t where t.titulo = 'devolutiva_envio_sem_registro'), 0,
  'consulta com marco recente: ainda pode estar em envio, nenhuma tarefa');
-- o marco envelhece sem registro (a função morreu): atualizado_em é o instante do marco
set local session_replication_role = replica;
update consulta_equipe set atualizado_em = now() - interval '30 minutes' where id = 'e9400000-0000-4000-8000-000000000001';
set local session_replication_role = origin;
select privado.liberar_reservas_proativos();
select privado.liberar_reservas_proativos();
select is((select count(*)::integer from tarefa t where t.titulo = 'devolutiva_envio_sem_registro' and t.prioridade = 'alta'
             and t.papel_responsavel = 'comercial' and t.payload ->> 'consulta_id' = 'e9400000-0000-4000-8000-000000000001'), 1,
  'consulta com marco de envio e sem registro: uma tarefa só, de prioridade alta, para o comercial');
select is((select q.reservada_em from consulta_equipe q where q.id = 'e9400000-0000-4000-8000-000000000001'), 'infinity'::timestamptz,
  'consulta com marco de envio e sem registro: continua fora da fila (nunca reenvia sozinha)');
select is(agente.fechar_consulta('e9400000-0000-4000-8000-000000000001', 'devolvida', null) ->> 'ok', 'true',
  'a equipe (ou um registro tardio) ainda consegue fechar a consulta');
select is(agente.marcar_envio_proativo(null, 'e9400000-0000-4000-8000-000000000001') ->> 'ok', 'false', 'marco de envio: consulta já devolvida devolve ok falso');


-- -----------------------------------------------------------------------------
-- 5. Textos-base do v4: rascunho, sem depoimento real, sem palavra evitada
-- -----------------------------------------------------------------------------

select is((select count(*)::integer from mensagem_modelo
            where chave in ('cadencia_a_d1', 'cadencia_a_d3_prova_social', 'cadencia_a_d7', 'cadencia_a_d7_sem_dpp', 'cadencia_a_d14',
                            'cadencia_b_na_hora', 'cadencia_b_d1', 'cadencia_b_d3', 'cadencia_b_d7', 'cadencia_e_toque_1', 'cadencia_e_d3',
                            'cadencia_g_toque_1', 'cadencia_g_26_semanas', 'cadencia_h_abertura', 'cadencia_h_followup',
                            'cadencia_i_dpp_passou', 'cadencia_j_fora_area', 'cadencia_a_d14_sem_data')), 18,
  'os dezoito textos-base do capítulo 9 estão em mensagem_modelo');
select is((select count(*)::integer from mensagem_modelo where chave like 'cadencia\_%' and status = 'aprovado'
              and chave not in ('cadencia_a_d1', 'cadencia_a_d7', 'cadencia_a_d7_sem_dpp', 'cadencia_a_d14', 'cadencia_e_toque_1', 'cadencia_e_d3',
                                'cadencia_j_fora_area', 'cadencia_a_d3_prova_social', 'cadencia_i_dpp_passou', 'cadencia_a_d14_sem_data',
                                'cadencia_h_followup',
                                -- [0134] B, H e G de 20 semanas: aprovados pelo Gabriel em 17/12
                                'cadencia_b_na_hora','cadencia_b_d1','cadencia_b_d3','cadencia_b_d7','cadencia_h_abertura','cadencia_b_d1_sem_parceiro','cadencia_h_followup_sem_gestante','cadencia_g_20_semanas')), 0,
  'nenhum texto novo nasce aprovado: quem aprova é o Leonardo (ou o Gabriel, 0134)');
select is((select count(*)::integer from mensagem_modelo where chave like 'cadencia\_%' and (texto like '%—%' or texto like '%–%')), 0, 'nenhum texto com travessão');
select is((select count(*)::integer from mensagem_modelo where chave like 'cadencia\_%' and texto ~* '\m(amiga|amigas|mamãe|mãezinha|papai|aguardo seu contato)\M'), 0,
  'nenhum texto com palavra que a marca evita');
select is((select count(*)::integer from mensagem_modelo where chave like 'cadencia\_%' and texto ~* 'foi tudo maravilhoso|praticidade de estar no meu lar'), 0,
  'o depoimento do treinamento não mora no repositório: a prova social lê a variável');
select ok((select texto like '%{depoimento}%' from mensagem_modelo where chave = 'cadencia_a_d3_prova_social'), 'a prova social entra pela variável depoimento');
select is((select count(*)::integer from mensagem_modelo where chave like 'cadencia\_%' and destinatario <> 'familia'), 0, 'todos falam com a família');


-- -----------------------------------------------------------------------------
-- 6. Rotas do app pelo pg_cron e pg_net
-- -----------------------------------------------------------------------------

select is((select count(*)::integer from cron.job where jobname in ('agente_proativos_followup', 'agente_proativos_agenda',
                                                                      'agente_proativos_transcricao', 'agente_varredura')), 4,
  'os quatro jobs do pg_cron existem');
select is((select schedule from cron.job where jobname = 'agente_proativos_followup'), '*/30 * * * *', 'follow-up a cada 30 minutos');
select is((select schedule from cron.job where jobname = 'agente_proativos_transcricao'), '*/10 * * * *', 'transcrição a cada 10 minutos');
select is((select schedule from cron.job where jobname = 'agente_varredura'), '*/3 * * * *', 'varredura a cada 3 minutos');

insert into parametro (chave, valor) values
  ('agente_rota_proativos', '"http://localhost:3000/api/agente/proativos"'),
  ('agente_rota_varredura', '"http://localhost:3000/api/agente/varredura"')
on conflict (chave) do update set valor = excluded.valor;
select vault.create_secret('segredo-de-teste-094', 'agente_rotas_segredo', 'teste 094');

create temp table antes_net on commit drop as select count(*)::integer as n from net._chamadas;
grant all on antes_net to public;
select is(privado.chamar_rota_agente('proativos', '{"tarefa":"followup"}'::jsonb), null, 'agente_motor = n8n: nada é chamado');
select is((select count(*)::integer from net._chamadas) - (select n from antes_net), 0, 'agente_motor = n8n: nada chega em net._chamadas');

update parametro set valor = '"nativo"' where chave = 'agente_motor';
select ok(privado.chamar_rota_agente('proativos', '{"tarefa":"followup"}'::jsonb) is not null, 'agente_motor = nativo: a chamada sai');
select is((select count(*)::integer from net._chamadas) - (select n from antes_net), 1, 'agente_motor = nativo: exatamente uma chamada em net._chamadas');
select is((select cabecalhos ->> 'Authorization' from net._chamadas order by id desc limit 1), 'Bearer segredo-de-teste-094', 'a chamada leva o segredo do Vault');
select is((select url from net._chamadas order by id desc limit 1), 'http://localhost:3000/api/agente/proativos', 'a chamada vai para a URL do parametro');
select is((select corpo ->> 'tarefa' from net._chamadas order by id desc limit 1), 'followup', 'o corpo diz qual tarefa roda');
select ok(privado.chamar_rota_agente('varredura') is not null, 'a varredura sai pela própria URL');
select is((select url from net._chamadas order by id desc limit 1), 'http://localhost:3000/api/agente/varredura', 'a varredura vai para a URL dela');
select is(privado.chamar_rota_agente('outra_coisa'), null, 'rota desconhecida: nada sai');

update parametro set valor = '""' where chave = 'agente_rota_proativos';
select is(privado.chamar_rota_agente('proativos', '{}'::jsonb), null, 'URL vazia: nada sai e nada quebra');
update parametro set valor = '"http://localhost:3000/api/agente/proativos"' where chave = 'agente_rota_proativos';
delete from vault.secrets where name = 'agente_rotas_segredo';
select is(privado.chamar_rota_agente('proativos', '{}'::jsonb), null, 'sem o segredo no Vault: nada sai e nada quebra');

select is(has_function_privilege('n8n_agente', 'privado.chamar_rota_agente(text, jsonb)', 'execute'), false, 'n8n_agente não chama a rota do app');
select is(has_function_privilege('authenticated', 'privado.chamar_rota_agente(text, jsonb)', 'execute'), false, 'authenticated não chama a rota do app');
select is(has_function_privilege('service_role', 'privado.chamar_rota_agente(text, jsonb)', 'execute'), false, 'service_role não chama a rota do app');

select * from finish();
rollback;
