-- =============================================================================
-- supabase/tests/073_operacao_revisao2.sql
--
-- Migration 0073_operacao_revisao2.sql (Revisão 2 da interface, 10/11/2026,
-- frente Operação). ESCRITO, NÃO RODADO nesta sessão: outra etapa roda o pgTAP.
--
--   1. Dados: 80%, limite mensal, oferta desligada, check-in com 0 dias,
--      textos em rascunho.
--   2. Designação só com o nascimento registrado; oferta pelo app desligada.
--   3. Registro da designação sem motivo; troca com motivo, que passa à nova
--      enfermeira as visitas que ainda não começaram e espera a visita em
--      andamento de quem sai. Alta registrada antes da designação: a família
--      continua no radar até ter enfermeira; oferta pendente sai sem motivo.
--      api.prenatal_concluir não abre mais a tarefa de designar.
--   4. Check-in na data da DPP, tarefa da diretoria, sem texto sugerido
--      enquanto o texto está em rascunho.
--   5. Aviso das 34 semanas: texto de mensagem_modelo depois de aprovado,
--      WhatsApp interno da coordenadora só com telefone, rota e segredo, e
--      nada quebra quando falta um deles.
--   6. api.capacidade com a medida do mês.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(48);

-- -----------------------------------------------------------------------------
-- 0. Preparação
-- -----------------------------------------------------------------------------

insert into auth.users (id, email) values
  ('a7300000-0000-4000-8000-000000000001', 'coordenacao.p73@exemplo.invalid'),
  ('a7300000-0000-4000-8000-000000000011', 'enfa.p73@exemplo.invalid'),
  ('a7300000-0000-4000-8000-000000000012', 'enfb.p73@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a7300000-0000-4000-8000-000000000001', 'Perfil Teste Coordenação P73', 'coordenacao.p73@exemplo.invalid', true),
  ('a7300000-0000-4000-8000-000000000011', 'Alba Teste Enfermeira', 'enfa.p73@exemplo.invalid', true),
  ('a7300000-0000-4000-8000-000000000012', 'Berta Teste Enfermeira', 'enfb.p73@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a7300000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a7300000-0000-4000-8000-000000000011', 'enfermeira'),
  ('a7300000-0000-4000-8000-000000000012', 'enfermeira');
insert into profissional (id, usuario_id, nome, funcao, telefone_e164, regioes, ativa) values
  ('d7300000-0000-4000-8000-000000000011', 'a7300000-0000-4000-8000-000000000011', 'Alba Teste Enfermeira',
   'enfermeira_obstetrica', '+5511900073011', array[(select id from regiao where nome = 'São Paulo')], true),
  ('d7300000-0000-4000-8000-000000000012', 'a7300000-0000-4000-8000-000000000012', 'Berta Teste Enfermeira',
   'enfermeira_neonatal', '+5511900073012', array[(select id from regiao where nome = 'São Paulo')], true);

-- os valores que a 0073 e o seed gravam; o teste não depende de o seed ter rodado
insert into parametro (chave, valor) values
  ('prenatal_semanas_alerta', '34'),
  ('designacao_prazo_resposta_horas', '24'),
  ('alta_primeira_visita_dias', '1'),
  ('visita_hora_por_periodo', '{"manha":"09:00","tarde":"14:00"}'),
  ('visitas_maximo_por_dia', '2'),
  ('janela_dpp_dias', '{"antes":21,"depois":14}'),
  ('capacidade_alerta_pct', '80'),
  ('capacidade_limite_familias_mes', '20'),
  ('designacao_oferta_app_ativa', 'false'),
  ('designacao_exige_nascimento', 'true'),
  ('coordenacao_clinica_telefone', '""'),
  ('interno_notificar_rota', '""'),
  ('link_ficha_modelo', '"http://localhost:3000/familias/{familia_id}"')
on conflict (chave) do update set valor = excluded.valor;
-- os da tela de capacidade (gestao_seed.sql), só se ainda não existirem
insert into parametro (chave, valor) values
  ('capacidade_modelo', '"probabilistico"'),
  ('sobrevenda_prob_pct', '10'),
  ('capacidade_semanas_painel', '8'),
  ('backup_reserva_profissionais', '0'),
  ('agenda_visitas_por_dia', '2')
on conflict (chave) do nothing;
update automacao set ativa = true, gatilho = jsonb_set(gatilho, '{dias}', '0') where id = 'checkin_dpp';
update automacao set ativa = true where id in ('alerta_34s', 'nascimento', 'alta', 'dpp_sem_confirmacao', 'dpp_sem_contato');
insert into mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('alerta_34s', 'whatsapp', 'equipe',
   'Gestação com {ig}. Combine com a paciente e agende a consulta pré-natal. Ficha: {link_ficha}',
   array['ig', 'link_ficha'], 'rascunho')
on conflict (chave) do update set texto = excluded.texto, status = 'rascunho';
update mensagem_modelo set status = 'rascunho' where chave = 'checkin_dpp';

create function testes.p73_hoje() returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;
create function testes.p73_id(prefixo text, n integer) returns uuid language sql immutable as $$
  select (prefixo || '7300000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function testes.p73_coord(p_sql text) returns jsonb language plpgsql as $$
declare
  v_r jsonb;
begin
  perform testes.autenticar_authenticated('a7300000-0000-4000-8000-000000000001', 'aal2');
  execute p_sql into v_r;
  perform testes.encerrar();
  return v_r;
end;
$$;
-- família com contrato e oportunidade em pagamento_confirmado; pagar a
-- cobrança abre a consulta pré-natal e o acompanhamento (gatilho da 0021)
create function testes.p73_familia(p_n integer, p_nome text, p_dpp date) returns uuid language plpgsql as $$
declare
  v_f uuid := testes.p73_id('c', p_n);
begin
  insert into familia (id, nome_exibicao, dpp, regiao_id, bairro)
  values (v_f, p_nome, p_dpp, (select id from regiao where nome = 'São Paulo'), 'Bairro Teste');
  insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal)
  values (testes.p73_id('d', 100 + p_n), v_f, 'mae', 'Mãe ' || p_nome, '+551190073' || lpad(p_n::text, 4, '0'), true);
  insert into oportunidade (id, familia_id, pipeline, estagio_p1, estagio_p2)
  values (testes.p73_id('e', p_n), v_f, 2, null, 'pagamento_confirmado');
  insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status)
  values (testes.p73_id('f', p_n), v_f,
          (select pv.id from pacote_versao pv join pacote pc on pc.id = pv.pacote_id
            where pc.dias = 6 and not pc.gemelar order by pv.vigencia_inicio desc limit 1),
          420000, 'teste', 'assinado');
  insert into cobranca (id, contrato_id, valor_centavos, vencimento, external_id, status)
  values (testes.p73_id('b', p_n), testes.p73_id('f', p_n), 420000, current_date + 5, 'p73-cobranca-' || p_n, 'aberta');
  update cobranca set status = 'paga' where id = testes.p73_id('b', p_n);
  return v_f;
end;
$$;
create function testes.p73_atribuir(p_fam integer, p_prof integer, p_motivo text) returns jsonb language sql as $$
  select testes.p73_coord(format($f$ select api.atribuir_designacao(%L, %L, 'titular', %L) $f$,
                                 testes.p73_id('c', p_fam), testes.p73_id('d', p_prof), p_motivo))
$$;

do $$
begin
  perform testes.p73_familia(1, 'Família Teste Antes Do Parto P73', testes.p73_hoje() + 20);
  perform testes.p73_familia(2, 'Família Teste Troca P73',          testes.p73_hoje() - 2);
  perform testes.p73_familia(3, 'Família Teste DPP Hoje P73',       testes.p73_hoje());
  perform testes.p73_familia(4, 'Família Teste DPP Amanhã P73',     testes.p73_hoje() + 1);
  perform testes.p73_familia(5, 'Família Teste Trinta e Cinco P73', testes.p73_hoje() + 35);
  perform testes.p73_familia(6, 'Família Teste Já Agendou P73',     testes.p73_hoje() + 34);
  perform testes.p73_familia(7, 'Família Teste Alta Antes P73',     testes.p73_hoje() - 2);
end $$;

-- -----------------------------------------------------------------------------
-- 1. Dados da migration
-- -----------------------------------------------------------------------------

select has_function('privado', 'whatsapp_interno_enviar', array['text', 'text', 'text'], 'a função do aviso interno existe');
select has_function('privado', 'designacao_exige_nascimento', 'a regra do nascimento é lida de parâmetro');
select is(has_function_privilege('authenticated', 'privado.whatsapp_interno_enviar(text, text, text)', 'execute'), false,
  'o app não chama o envio interno direto');
select is(has_function_privilege('anon', 'api.atribuir_designacao(uuid, uuid, public.papel_designacao, text)', 'execute'), false,
  'anônimo continua sem a designação (os grants da 0021 não mudaram)');
select is((select acoes::text like '%backup%' from automacao where id = 'checkin_dpp'), false,
  'o check-in não tem mais a ação de confirmar backup');

-- -----------------------------------------------------------------------------
-- 2. Designação só depois do nascimento (D-25)
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated('a7300000-0000-4000-8000-000000000001', 'aal2');
select throws_ok(format($f$ select api.atribuir_designacao(%L, %L, 'titular', null) $f$, testes.p73_id('c', 1), testes.p73_id('d', 11)),
  'P0001', 'operacao:sem_nascimento ', 'sem o nascimento registrado, a designação é recusada');
select throws_ok(format($f$ select api.oferecer_designacao(%L, %L, 'titular') $f$, testes.p73_id('c', 1), testes.p73_id('d', 11)),
  'P0001', 'operacao:oferta_desligada ', 'a oferta pelo app está desligada por parâmetro');
select testes.encerrar();
update parametro set valor = 'true' where chave = 'designacao_oferta_app_ativa';
select testes.autenticar_authenticated('a7300000-0000-4000-8000-000000000001', 'aal2');
select throws_ok(format($f$ select api.oferecer_designacao(%L, %L, 'titular') $f$, testes.p73_id('c', 1), testes.p73_id('d', 11)),
  'P0001', 'operacao:sem_nascimento ', 'mesmo ligada, a oferta não sai antes do nascimento');
select testes.encerrar();
update parametro set valor = 'false' where chave = 'designacao_oferta_app_ativa';
select is((select count(*)::integer from designacao d join acompanhamento a on a.id = d.acompanhamento_id
            where a.familia_id = testes.p73_id('c', 1)), 0, 'nenhuma designação nasceu antes do parto');
select is((testes.p73_coord(format($f$ select api.alocacao_familia(%L) $f$, testes.p73_id('c', 1))) ->> 'oferta_app_ativa')::boolean,
  false, 'a tela recebe o parâmetro da oferta desligado');

-- -----------------------------------------------------------------------------
-- 3. Registro da designação e troca no meio do atendimento (ação 26)
-- -----------------------------------------------------------------------------

select is((testes.p73_coord(format($f$ select api.registrar_nascimento(%L, %L, '[{}]'::jsonb) $f$,
                                   testes.p73_id('c', 2), testes.p73_hoje() - 3)) ->> 'estagio_p2'),
  'bebe_nasceu', 'o nascimento é registrado');
select results_eq(
  $$ select prioridade::text, titulo from tarefa
      where familia_id = testes.p73_id('c', 2) and tipo = 'designar_profissional' and status = 'aberta' $$,
  $$ values ('alta'::text, 'O bebê nasceu: registrar a enfermeira que vai atender'::text) $$,
  'depois do nascimento, a tarefa de registrar a enfermeira nasce em prioridade alta');
select results_eq(
  $$ select r ->> 'ok', r ->> 'troca' from (select testes.p73_atribuir(2, 11, null) as r) x $$,
  $$ values ('true'::text, 'false'::text) $$,
  'a primeira designação entra sem motivo: é o registro do que foi combinado');
select results_eq(
  $$ select d.status::text, d.papel::text from designacao d join acompanhamento a on a.id = d.acompanhamento_id
      where a.familia_id = testes.p73_id('c', 2) $$,
  $$ values ('aceita'::text, 'titular'::text) $$, 'a designação nasce aceita');
select is((select count(*)::integer from tarefa where familia_id = testes.p73_id('c', 2)
            and tipo = 'designar_profissional' and status in ('aberta', 'em_andamento')), 0,
  'a tarefa de designar fecha');
select is((select count(*)::integer from notificacao where usuario_id = 'a7300000-0000-4000-8000-000000000011'
            and link = '/minhas-familias' and titulo not like '%Família%'), 1,
  'a enfermeira é avisada, sem nome de família no título');

select is((testes.p73_coord(format($f$ select api.registrar_alta(%L, %L, %L, 'manha') $f$,
                                   testes.p73_id('c', 2), testes.p73_hoje() - 1, testes.p73_hoje())) ->> 'visitas')::integer,
  6, 'a alta gera as seis visitas com a enfermeira designada');
-- D1 já começou: fica com quem a fez
update visita v set checkin_em = now()
  from acompanhamento a
 where a.id = v.acompanhamento_id and a.familia_id = testes.p73_id('c', 2) and v.dia_numero = 1;

-- visita de quem sai em andamento: a troca espera (ela perderia o acesso
-- antes de fechar a ficha). O estado é posto direto, com os gatilhos
-- desligados só aqui: o que se testa é a recusa, não a máquina de estados.
alter table visita disable trigger user;
update visita v set estado = 'iniciada'
  from acompanhamento a
 where a.id = v.acompanhamento_id and a.familia_id = testes.p73_id('c', 2) and v.dia_numero = 1;
alter table visita enable trigger user;
select testes.autenticar_authenticated('a7300000-0000-4000-8000-000000000001', 'aal2');
select throws_ok(format($f$ select api.atribuir_designacao(%L, %L, 'titular', 'troca com visita aberta') $f$, testes.p73_id('c', 2), testes.p73_id('d', 12)),
  'P0001', 'operacao:visita_em_andamento ', 'com visita de quem sai em andamento, a troca é recusada');
select testes.encerrar();
alter table visita disable trigger user;
update visita v set estado = 'agendada'
  from acompanhamento a
 where a.id = v.acompanhamento_id and a.familia_id = testes.p73_id('c', 2) and v.dia_numero = 1;
alter table visita enable trigger user;

select testes.autenticar_authenticated('a7300000-0000-4000-8000-000000000001', 'aal2');
select throws_ok(format($f$ select api.atribuir_designacao(%L, %L, 'titular', '  ') $f$, testes.p73_id('c', 2), testes.p73_id('d', 12)),
  'P0001', 'operacao:motivo_obrigatorio ', 'a troca pede o motivo');
select throws_ok(format($f$ select api.atribuir_designacao(%L, %L, 'titular', 'mesma pessoa') $f$, testes.p73_id('c', 2), testes.p73_id('d', 11)),
  'P0001', 'operacao:mesma_profissional ', 'trocar pela mesma enfermeira é recusado');
select testes.encerrar();
select results_eq(
  $$ select r ->> 'troca', r ->> 'visitas_transferidas' from (select testes.p73_atribuir(2, 12, 'Afastamento combinado por telefone') as r) x $$,
  $$ values ('true'::text, '5'::text) $$,
  'a troca passa à nova enfermeira as cinco visitas que ainda não começaram');
select results_eq(
  $$ select d.profissional_id, d.status::text from designacao d join acompanhamento a on a.id = d.acompanhamento_id
      where a.familia_id = testes.p73_id('c', 2) order by d.status::text $$,
  $$ values (testes.p73_id('d', 12), 'aceita'::text), (testes.p73_id('d', 11), 'cancelada') $$,
  'a designação anterior é cancelada e a nova nasce aceita');
select results_eq(
  $$ select v.dia_numero, v.profissional_id from visita v join acompanhamento a on a.id = v.acompanhamento_id
      where a.familia_id = testes.p73_id('c', 2) and v.dia_numero in (1, 2) order by v.dia_numero $$,
  $$ values (1, testes.p73_id('d', 11)), (2, testes.p73_id('d', 12)) $$,
  'a visita já começada fica com quem a fez; a seguinte passa para a nova');
select is((select count(*)::integer from notificacao where usuario_id = 'a7300000-0000-4000-8000-000000000011'
            and titulo = 'Um acompanhamento seu passou para outra enfermeira'), 1, 'quem saiu é avisada');
select is((select valor_depois ->> 'motivo_direta' from log_auditoria where entidade = 'designacao' and acao = 'insert'
            and valor_depois ->> 'profissional_id' = testes.p73_id('d', 12)::text order by id desc limit 1), '[oculto]',
  'o motivo da troca fica oculto no log (HMAC)');

-- alta registrada antes da designação: a família continua no radar, sem titular
select testes.p73_coord(format($f$ select api.registrar_nascimento(%L, %L, '[{}]'::jsonb) $f$,
                               testes.p73_id('c', 7), testes.p73_hoje() - 3));
select testes.p73_coord(format($f$ select api.registrar_alta(%L, %L, %L, 'manha') $f$,
                               testes.p73_id('c', 7), testes.p73_hoje() - 1, testes.p73_hoje()));
select results_eq(
  $$ select n ->> 'estagio_p2', n ->> 'titular'
       from jsonb_array_elements(testes.p73_coord($f$ select api.radar_nascimentos() $f$) -> 'nasceram') n
      where n ->> 'familia_id' = testes.p73_id('c', 7)::text $$,
  $$ values ('atendimento_liberado'::text, null::text) $$,
  'com a alta registrada e sem enfermeira, a família continua na lista de quem nasceu');
-- oferta que ficou pendente (fluxo antigo religado) sai sem motivo
update parametro set valor = 'true' where chave = 'designacao_oferta_app_ativa';
select testes.p73_coord(format($f$ select api.oferecer_designacao(%L, %L, 'titular') $f$, testes.p73_id('c', 7), testes.p73_id('d', 11)));
update parametro set valor = 'false' where chave = 'designacao_oferta_app_ativa';
select results_eq(
  $$ select r ->> 'ok', r ->> 'troca' from (select testes.p73_atribuir(7, 12, null) as r) x $$,
  $$ values ('true'::text, 'false'::text) $$,
  'com oferta pendente, o registro da designação não pede motivo');
select is((select count(*)::integer from visita v join acompanhamento a on a.id = v.acompanhamento_id
            where a.familia_id = testes.p73_id('c', 7) and v.profissional_id = testes.p73_id('d', 12)), 6,
  'a designação depois da alta gera as visitas com a enfermeira registrada');
select is((select count(*)::integer
             from jsonb_array_elements(testes.p73_coord($f$ select api.radar_nascimentos() $f$) -> 'nasceram') n
            where n ->> 'familia_id' = testes.p73_id('c', 7)::text), 0,
  'com enfermeira e alta, a família sai da lista de quem nasceu');

-- a consulta pré-natal concluída não abre mais a tarefa de designar
select is(strpos(pg_get_functiondef('api.prenatal_concluir(uuid)'::regprocedure), 'designar_profissional'), 0,
  'api.prenatal_concluir não cita mais a tarefa de designar');

-- -----------------------------------------------------------------------------
-- 4. Check-in na data da DPP, para a diretoria (D-28)
-- -----------------------------------------------------------------------------

select lives_ok($$ select privado.recalculo_alertas_dpp() $$, 'a etapa dos alertas de DPP roda');
select results_eq(
  $$ select papel_responsavel::text, origem_automacao_id, payload ? 'textoSugerido', payload ? 'confirmar'
       from tarefa where familia_id = testes.p73_id('c', 3) and tipo = 'checkin_dpp' $$,
  $$ values ('diretoria'::text, 'checkin_dpp'::text, false, false) $$,
  'na data da DPP: tarefa interna da diretoria, sem texto sugerido enquanto ele está em rascunho');
select is((select count(*)::integer from tarefa where familia_id = testes.p73_id('c', 4) and tipo = 'checkin_dpp'), 0,
  'um dia antes da DPP: ainda sem check-in');
select is((select count(*)::integer from mensagem m join conversa c on c.id = m.conversa_id
            where c.familia_id = testes.p73_id('c', 3)), 0, 'nada à família pela DPP');
select is((select estagio_p2::text from oportunidade where id = testes.p73_id('e', 3)), 'pagamento_confirmado',
  'a DPP não move estágio');

-- -----------------------------------------------------------------------------
-- 5. Aviso das 34 semanas (D-10 ajustada)
-- -----------------------------------------------------------------------------

select is(privado.whatsapp_interno_enviar('', 'Título de teste', 'Corpo'), null, 'telefone vazio: não envia e não quebra');
select is(privado.whatsapp_interno_enviar('+5511900073099', 'Título de teste', 'Corpo'), null,
  'rota vazia: não envia e não quebra');

select testes.p73_coord(format($f$ select api.agendar_consulta_prenatal(%L, now() + interval '2 days') $f$, testes.p73_id('c', 6)));
update mensagem_modelo set status = 'aprovado' where chave = 'alerta_34s';
delete from automacao_execucao where automacao_id = 'alerta_34s'
  and familia_id in (testes.p73_id('c', 5), testes.p73_id('c', 6));
select is((privado.recalculo_alerta_34s() ->> 'whatsapp_coordenadora')::integer, 0,
  'sem telefone da coordenadora, o aviso sai e nada vai ao WhatsApp');
select results_eq(
  $$ select corpo like 'Gestação com %' and corpo like '%agende a consulta pré-natal%'
            and corpo like '%/familias/' || testes.p73_id('c', 5)::text,
            corpo not like '%Família Teste%' and corpo not like '%titular%'
       from notificacao where link = '/familias/' || testes.p73_id('c', 5)::text $$,
  $$ values (true, true) $$,
  'com o texto aprovado, o aviso pede o agendamento e leva o link, sem nome e sem falar em titular');
select is((select corpo like '%já está agendada%' from notificacao where link = '/familias/' || testes.p73_id('c', 6)::text),
  true, 'quem já agendou a consulta não recebe pedido de agendamento');

-- com telefone, rota e segredo o envio é chamado (pg_net)
update parametro set valor = '"+5511900073099"' where chave = 'coordenacao_clinica_telefone';
update parametro set valor = '"http://localhost:3000/api/interno/notificar"' where chave = 'interno_notificar_rota';
select vault.create_secret('segredo-de-teste-073', 'interno_notificar_segredo')
 where not exists (select 1 from vault.decrypted_secrets where name = 'interno_notificar_segredo');
select isnt(privado.whatsapp_interno_enviar('+5511900073099', 'Título de teste', null), null,
  'com telefone, rota e segredo, a chamada sai pelo pg_net');
delete from automacao_execucao where automacao_id = 'alerta_34s' and familia_id = testes.p73_id('c', 5);
-- [0133] Pela 0130, as famílias que ficaram sem envio por falta de telefone também saem agora.
select ok((privado.recalculo_alerta_34s() ->> 'whatsapp_coordenadora')::integer >= 1,
  'com o telefone preenchido, o aviso das 34 semanas vai também ao WhatsApp interno da coordenadora');
update parametro set valor = '""' where chave = 'coordenacao_clinica_telefone';

-- resumo das 7h15: só o pré-natal conta
delete from notificacao where titulo = 'Prioridades do dia';
select lives_ok($$ select privado.resumo_coordenacao() $$, 'o resumo da coordenação roda');
select is((select corpo like '%titular%' from notificacao where titulo = 'Prioridades do dia' and papel = 'coordenacao'),
  false, 'o resumo não fala mais em família sem titular');

-- -----------------------------------------------------------------------------
-- 6. Capacidade do mês (3.4)
-- -----------------------------------------------------------------------------

create temp table t_cap73 on commit drop as
  select testes.p73_coord($f$ select api.capacidade() $f$) as r;
select is((select (r -> 'limites' ->> 'familias_mes')::integer from t_cap73), 20, 'o limite mensal vem de parâmetro');
select results_eq(
  $$ select (m ->> 'mes')::date, (m ->> 'limite_familias')::integer, m ->> 'nivel' in ('folga', 'atencao', 'acima')
       from t_cap73, jsonb_array_elements(r -> 'meses') with ordinality as x(m, n) where n = 1 $$,
  $$ select date_trunc('month', testes.p73_hoje())::date, 20, true $$,
  'o primeiro mês do recorte é o mês corrente, com limite e nível');
-- a família da troca começou hoje (fato): com limite menor que 1, o mês passa do limite
update parametro set valor = '0.5' where chave = 'capacidade_limite_familias_mes';
select is((select testes.p73_coord($f$ select api.capacidade() $f$) -> 'meses' -> 0 ->> 'nivel'), 'acima',
  'com mais famílias em atendimento no mês do que o limite, o mês fica acima');
delete from parametro where chave = 'capacidade_limite_familias_mes';
select is((select jsonb_array_length(testes.p73_coord($f$ select api.capacidade() $f$) -> 'meses')), 0,
  'sem o parâmetro do limite mensal, a tela recebe só a semana e nada quebra');

select * from finish();
rollback;
