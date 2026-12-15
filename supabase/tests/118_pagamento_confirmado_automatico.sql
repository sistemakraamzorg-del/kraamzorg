-- =============================================================================
-- supabase/tests/118_pagamento_confirmado_automatico.sql
--
-- Migration 0118_pagamento_confirmado_automatico.sql (R12): o aviso de
-- pagamento confirmado segue o caminho do envio automático das tarefas.
--
--   1. Parâmetro e permissões.
--   2. A baixa de verdade (public.cobranca_baixar) cria a tarefa; rascunho
--      não sai; aprovado sai com {semanas} calculado na hora e nunca gravado.
--   3. Uma tentativa só; registro conclui a tarefa e grava a conversa.
--   4. Freio entre a reserva e o envio; família sem conversa iniciada por ela;
--      texto que pede semanas sem gestação em curso; marcador no texto fora da
--      coluna variaveis; DPP vencida; bebê já nascido (0120); idade da tarefa.
--   5. O link de pagamento (0095) continua igual.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(40);

insert into parametro (chave, valor) values
  ('cobranca', '{"vencimento_dias":3,"descricao_item":"Cuidado domiciliar pós-parto","prenatal_urgente_semanas":34}'),
  ('agente_modo', '"producao"'),
  ('agente_pausa_humano_horas', '48'),
  ('whatsapp_canal_agente', '"uazapi"'),
  ('agente_janela_envio', jsonb_build_object(
     'inicio', to_char((clock_timestamp() at time zone 'America/Sao_Paulo') - interval '1 hour', 'HH24:MI'),
     'fim',    to_char((clock_timestamp() at time zone 'America/Sao_Paulo') + interval '1 hour', 'HH24:MI')))
on conflict (chave) do update set valor = excluded.valor;
update automacao set ativa = true where id in ('pos_assinatura', 'pagamento_confirmado', 'prenatal_urgente');
-- textos fictícios do teste (os de verdade são do Leonardo)
insert into mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('link_pagamento', 'whatsapp', 'familia', 'Link de teste: {link}.', array['link'], 'aprovado'),
  ('pagamento_confirmado', 'whatsapp', 'familia', 'Pagamento confirmado, {nome}.', array['nome'], 'rascunho'),
  ('pagamento_confirmado_34s', 'whatsapp', 'familia', 'Pagamento confirmado, {nome}. Você está com {semanas} semanas.', array['nome', 'semanas'], 'rascunho')
on conflict (chave) do update set texto = excluded.texto, variaveis = excluded.variaveis, status = excluded.status;

create function testes.p118_hoje() returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;
create function testes.p118_id(prefixo text, n integer) returns uuid language sql immutable as $$
  select (prefixo || '1180000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
-- família com contrato assinado e cobrança aberta; conversa dela só se pedido
create function testes.p118_familia(p_n integer, p_nome text, p_dpp date, p_conversa boolean default true)
  returns uuid language plpgsql as $$
declare
  v_f uuid := testes.p118_id('c', p_n);
begin
  insert into familia (id, nome_exibicao, dpp) values (v_f, p_nome, p_dpp);
  insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal)
  values (testes.p118_id('d', p_n), v_f, 'mae', 'Marina ' || p_nome, '+55119011800' || lpad(p_n::text, 2, '0'), true);
  insert into oportunidade (id, familia_id, pipeline, estagio_p1, estagio_p2)
  values (testes.p118_id('e', p_n), v_f, 2, 'qualificado', 'cobranca_gerada');
  insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status, assinado_em)
  values (testes.p118_id('f', p_n), v_f,
          (select pv.id from pacote_versao pv join pacote pc on pc.id = pv.pacote_id
            where pc.dias = 6 and not pc.gemelar order by pv.vigencia_inicio desc limit 1),
          420000, 'teste', 'assinado', now());
  insert into cobranca (id, contrato_id, valor_centavos, vencimento, external_id, status, link_pagamento)
  values (testes.p118_id('b', p_n), testes.p118_id('f', p_n), 420000, current_date + 3, 'p118-cobranca-' || p_n, 'aberta',
          'https://pagamento.exemplo.invalid/p118-' || p_n);
  if p_conversa then
    insert into conversa (familia_id, iniciada_por, wa_jid, telefone_e164)
    values (v_f, 'cliente', '55119011800' || lpad(p_n::text, 2, '0') || '@s.whatsapp.net', '+55119011800' || lpad(p_n::text, 2, '0'));
  end if;
  return v_f;
end;
$$;
create function testes.p118_pagar(p_n integer) returns jsonb language sql as $$
  select public.cobranca_baixar('p118-cobranca-' || p_n, 420000, 1, 'pix', 'tx-p118-' || p_n, 'inv-p118-' || p_n, null)
$$;
create function testes.p118_tarefa(p_n integer) returns uuid language sql as $$
  select t.id from public.tarefa t
   where t.familia_id = testes.p118_id('c', p_n) and t.payload ->> 'acao' = 'pagamento_confirmado'
$$;
create temp table t_r (chave text primary key, r jsonb) on commit drop;

do $$
begin
  perform testes.p118_familia(1, 'Família Teste Urgente P118', testes.p118_hoje() + 35);   -- 35 semanas
  perform testes.p118_familia(2, 'Família Teste Normal P118', testes.p118_hoje() + 120);
  perform testes.p118_familia(3, 'Família Teste Sem Conversa P118', testes.p118_hoje() + 120, false);
  perform testes.p118_familia(4, 'Família Teste Sem DPP P118', null);
  perform testes.p118_familia(5, 'Família Teste Link P118', testes.p118_hoje() + 120);
  perform testes.p118_familia(6, 'Família Teste Marcador P118', null);
  perform testes.p118_familia(7, 'Família Teste DPP Vencida P118', testes.p118_hoje() - 20);
  perform testes.p118_familia(8, 'Família Teste Nascido P118', testes.p118_hoje() - 5);
  update familia set data_nascimento = testes.p118_hoje() - 3 where id = testes.p118_id('c', 8);
end $$;

-- -----------------------------------------------------------------------------
-- 1. Parâmetro e permissões
-- -----------------------------------------------------------------------------
select is((select valor ->> 'pagamento_confirmado' from parametro where chave = 'envio_automatico_tarefas'),
  'pagamento_confirmado', 'pagamento_confirmado sai pela automação pagamento_confirmado');
select is((select valor ->> 'pagamento_confirmado_34s' from parametro where chave = 'envio_automatico_tarefas'),
  'pagamento_confirmado', 'pagamento_confirmado_34s sai pela mesma automação');
select is((select valor ->> 'link_pagamento' from parametro where chave = 'envio_automatico_tarefas'),
  'pos_assinatura', 'as chaves da 0095 continuam no parâmetro');
select ok(not (select valor ? 'checkin_dpp' from parametro where chave = 'envio_automatico_tarefas'),
  'checkin_dpp continua fora do envio automático (0105, 5.4)');
select ok(has_function_privilege('service_role', 'public.envio_tarefas_pagamento_confirmado(uuid, uuid)', 'execute')
          and not has_function_privilege('authenticated', 'public.envio_tarefas_pagamento_confirmado(uuid, uuid)', 'execute')
          and not has_function_privilege('anon', 'public.envio_tarefas_pagamento_confirmado(uuid, uuid)', 'execute'),
  'a busca das tarefas é só do service_role');
select ok(not has_function_privilege('service_role', 'privado.envio_tarefa_variaveis(uuid, text)', 'execute')
          and not has_function_privilege('authenticated', 'privado.envio_tarefa_variaveis(uuid, text)', 'execute'),
  'as variáveis do texto não têm grant');

-- -----------------------------------------------------------------------------
-- 2. A baixa cria a tarefa; rascunho não sai; aprovado sai com as semanas
-- -----------------------------------------------------------------------------
select is(testes.p118_pagar(1) ->> 'mudou', 'true', 'urgente: a baixa do webhook confirma o pagamento');
select is((select payload ->> 'mensagemChave' from tarefa where id = testes.p118_tarefa(1)),
  'pagamento_confirmado_34s', 'com 35 semanas a tarefa usa o texto pagamento_confirmado_34s');
select is(array(select public.envio_tarefas_pagamento_confirmado(null, testes.p118_id('b', 1))),
  array[testes.p118_tarefa(1)], 'a tarefa é achada pela cobrança');
select is(array(select public.envio_tarefas_pagamento_confirmado(testes.p118_id('f', 1))),
  array[testes.p118_tarefa(1)], 'e pelo contrato');
select is((select count(*)::integer from public.envio_tarefas_pagamento_confirmado(null, null)), 0,
  'sem contrato nem cobrança, nenhuma tarefa');

select is(public.envio_tarefa_preparar(testes.p118_tarefa(1)) ->> 'motivo', 'texto_nao_aprovado',
  'texto em rascunho não sai sozinho');
select is((select count(*)::integer from automacao_execucao e
            where e.payload ->> 'tarefa_id' = testes.p118_tarefa(1)::text), 0,
  'e a tentativa não é gasta: aprovado depois, ainda pode sair');

update mensagem_modelo set status = 'aprovado', aprovado_em = now()
 where chave in ('pagamento_confirmado', 'pagamento_confirmado_34s');

insert into t_r select 'p1', public.envio_tarefa_preparar(testes.p118_tarefa(1));
select is((select r ->> 'enviar' from t_r where chave = 'p1'), 'true',
  'aprovado: o preparo libera, mesmo com a execução que a baixa já concluiu');
select is((select r ->> 'texto' from t_r where chave = 'p1'),
  'Pagamento confirmado, Marina. Você está com '
    || (select (ig(testes.p118_hoje() + 35, testes.p118_hoje())).semanas) || ' semanas.',
  'o texto sai com as semanas de public.ig(dpp, hoje)');
select is((select r -> 'variaveis' from t_r where chave = 'p1'), '{"semanas": "35"}'::jsonb,
  'as semanas vão ao modelo da Meta como variável');
select ok(not exists (select 1 from automacao_execucao e where e.familia_id = testes.p118_id('c', 1) and e.payload ? 'semanas')
          and not (select payload ? 'semanas' from tarefa where id = testes.p118_tarefa(1)),
  'a idade gestacional não é gravada na execução nem na tarefa');

-- -----------------------------------------------------------------------------
-- 3. Uma tentativa só; o registro conclui a tarefa e grava a conversa
-- -----------------------------------------------------------------------------
select is(public.envio_tarefa_preparar(testes.p118_tarefa(1)) ->> 'motivo', 'ja_tentado', 'segunda chamada não envia de novo');
select is(public.envio_tarefa_liberado(((select r ->> 'execucao_id' from t_r where chave = 'p1'))::uuid) ->> 'pode', 'true',
  'o freio, reconsultado no instante do envio, deixa sair');
select is(public.envio_tarefa_registrar(((select r ->> 'execucao_id' from t_r where chave = 'p1'))::uuid, true, null) ->> 'enviado',
  'true', 'o envio é registrado');
select is((select status::text from tarefa where id = testes.p118_tarefa(1)), 'concluida', 'a tarefa humana é concluída');
select is((select m.conteudo from mensagem m join conversa c on c.id = m.conversa_id
            where c.familia_id = testes.p118_id('c', 1) and m.enviado_por = 'sistema'),
  'Pagamento confirmado, Marina. Você está com 35 semanas.',
  'a conversa guarda o texto com as semanas, sem buraco');

-- -----------------------------------------------------------------------------
-- 4. Freio, conversa não iniciada pela família e variável sem valor
-- -----------------------------------------------------------------------------
select is(testes.p118_pagar(2) ->> 'mudou', 'true', 'normal: pagamento confirmado');
insert into t_r select 'p2', public.envio_tarefa_preparar(testes.p118_tarefa(2));
select is((select r ->> 'texto' from t_r where chave = 'p2'), 'Pagamento confirmado, Marina.',
  'longe das 34 semanas sai o texto pagamento_confirmado');
select is((select r -> 'variaveis' from t_r where chave = 'p2'), '{}'::jsonb,
  'e só vai ao modelo a variável que o texto declara');
update familia set estado_sensivel = 'bloqueio_total', estado_sensivel_motivo = 'teste p118' where id = testes.p118_id('c', 2);
select is(public.envio_tarefa_liberado(((select r ->> 'execucao_id' from t_r where chave = 'p2'))::uuid) ->> 'pode', 'false',
  'freio puxado entre a reserva e o envio: nada sai');
select is(public.envio_tarefa_registrar(((select r ->> 'execucao_id' from t_r where chave = 'p2'))::uuid, false, 'freio') ->> 'enviado',
  'false', 'o não envio é registrado');
select is((select status::text from tarefa where id = testes.p118_tarefa(2)), 'aberta', 'e a tarefa humana segue aberta');

select is(testes.p118_pagar(3) ->> 'mudou', 'true', 'sem conversa: pagamento confirmado');
select is(public.envio_tarefa_preparar(testes.p118_tarefa(3)) ->> 'motivo', 'conversa_nao_iniciada_pela_familia',
  'família que não começou a conversa não recebe o envio automático (0009)');

select is(testes.p118_pagar(4) ->> 'mudou', 'true', 'sem DPP: pagamento confirmado');
update tarefa set payload = payload || '{"mensagemChave": "pagamento_confirmado_34s"}' where id = testes.p118_tarefa(4);
select is(public.envio_tarefa_preparar(testes.p118_tarefa(4)) ->> 'motivo', 'variavel_sem_valor',
  'texto que pede semanas, sem gestação em curso: nada sai com buraco');

-- [0120] marcador que está no texto mas não na coluna variaveis (edição direta)
select is(testes.p118_pagar(6) ->> 'mudou', 'true', 'marcador: pagamento confirmado, sem DPP');
update mensagem_modelo set texto = 'Como você já está com {semanas} semanas, falamos em breve.', variaveis = array['nome']
 where chave = 'pagamento_confirmado';
select is(public.envio_tarefa_preparar(testes.p118_tarefa(6)) ->> 'motivo', 'variavel_sem_valor',
  '{semanas} no texto e fora da coluna variaveis: nada sai com buraco');
update mensagem_modelo set texto = 'Pagamento confirmado, {nome}.', variaveis = array['nome']
 where chave = 'pagamento_confirmado';

-- [0120] DPP vencida e nascimento não lançado: a DPP é estimativa, semanas não sai
select is(testes.p118_pagar(7) ->> 'mudou', 'true', 'DPP vencida: pagamento confirmado');
update tarefa set payload = payload || '{"mensagemChave": "pagamento_confirmado_34s"}' where id = testes.p118_tarefa(7);
select is(public.envio_tarefa_preparar(testes.p118_tarefa(7)) ->> 'motivo', 'variavel_sem_valor',
  'DPP vencida sem nascimento lançado: o texto das semanas não sai sozinho');

-- [0120] bebê já nascido: o aviso promete o pré-natal online, então fica com a pessoa
select is(testes.p118_pagar(8) ->> 'mudou', 'true', 'bebê nascido: pagamento confirmado');
select is(public.envio_tarefa_preparar(testes.p118_tarefa(8)) ->> 'motivo', 'bebe_ja_nasceu',
  'com o bebê já nascido o aviso não sai sozinho, e a tarefa humana segue aberta');

-- [0120] idade da tarefa: passou do limite do parâmetro, a busca não devolve
update tarefa set criado_em = now() - interval '100 hours' where id = testes.p118_tarefa(2);
select is((select count(*)::integer from public.envio_tarefas_pagamento_confirmado(null, testes.p118_id('b', 2))), 0,
  'tarefa mais velha que o parâmetro de idade não é devolvida');

-- -----------------------------------------------------------------------------
-- 5. O link de pagamento (0095) continua igual
-- -----------------------------------------------------------------------------
insert into tarefa (id, tipo, familia_id, prioridade, titulo, payload, vence_em)
values (testes.p118_id('9', 5), 'outro', testes.p118_id('c', 5), 'normal', 'Enviar link de teste',
        jsonb_build_object('acao', 'link_pagamento', 'mensagemChave', 'link_pagamento', 'categoria', 'operacional',
                           'cobranca_id', testes.p118_id('b', 5), 'contrato_id', testes.p118_id('f', 5)), now());
select is(public.envio_tarefa_preparar(testes.p118_id('9', 5)) ->> 'texto',
  'Link de teste: https://pagamento.exemplo.invalid/p118-5.', 'o link de pagamento sai com o link da cobrança');

select * from finish();
rollback;
