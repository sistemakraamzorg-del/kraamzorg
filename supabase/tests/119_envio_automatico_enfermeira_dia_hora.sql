-- =============================================================================
-- supabase/tests/119_envio_automatico_enfermeira_dia_hora.sql
--
-- Migration 0119_envio_automatico_enfermeira_dia_hora.sql (R12): o guia de
-- início do acompanhamento (alta_boas_vindas) sai pelo envio automático das
-- tarefas, com {enfermeira}, {dia} e {hora} lidos da próxima visita.
--
--   1. Parâmetro e permissões (checkin_dpp continua fora).
--   2. A tarefa que privado.gerar_visitas cria de verdade: rascunho não sai;
--      aprovado sai com a próxima visita ainda por vir (a que já passou não conta),
--      sem gravar nada na tarefa nem na execução; o registro conclui a tarefa e
--      a conversa guarda o texto sem buraco.
--   3. Recusa (variavel_sem_valor) sem gastar a tentativa: sem visita por vir,
--      visita sem hora prevista, visita cancelada, acompanhamento encerrado.
--   4. Decisões travadas: família sem conversa iniciada por ela não recebe
--      (0009); checkin_dpp nunca vira envio automático (0105, 5.4).
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(29);

insert into parametro (chave, valor) values
  ('agente_modo', '"producao"'),
  ('agente_pausa_humano_horas', '48'),
  ('whatsapp_canal_agente', '"uazapi"'),
  ('agente_janela_envio', jsonb_build_object(
     'inicio', to_char((clock_timestamp() at time zone 'America/Sao_Paulo') - interval '1 hour', 'HH24:MI'),
     'fim',    to_char((clock_timestamp() at time zone 'America/Sao_Paulo') + interval '1 hour', 'HH24:MI')))
on conflict (chave) do update set valor = excluded.valor;
update automacao set ativa = true where id in ('alta', 'nascimento');
-- texto fictício do teste (o de verdade é do Leonardo), em rascunho
insert into mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('alta_boas_vindas', 'whatsapp', 'familia',
   'Bem-vindos, {nome}. A {enfermeira} chega {dia}, às {hora}.', array['enfermeira', 'dia', 'hora'], 'rascunho')
on conflict (chave) do update set texto = excluded.texto, variaveis = excluded.variaveis, status = excluded.status,
                                  aprovado_por = null, aprovado_em = null;

create function testes.p119_hoje() returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;
create function testes.p119_id(prefixo text, n integer) returns uuid language sql immutable as $$
  select (prefixo || '1190000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function testes.p119_dia(p_data date) returns text language sql stable as $$
  select privado.op_dia_da_semana(p_data) || ', ' || to_char(p_data, 'DD/MM')
$$;
-- família com contrato assinado, acompanhamento e conversa dela (se pedida)
create function testes.p119_familia(p_n integer, p_nome text, p_estado estado_acompanhamento default 'ativo',
                                    p_conversa boolean default true)
  returns uuid language plpgsql as $$
declare
  v_f uuid := testes.p119_id('c', p_n);
begin
  insert into familia (id, nome_exibicao, dpp, data_nascimento) values (v_f, p_nome, testes.p119_hoje() - 5, testes.p119_hoje() - 3);
  insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal)
  values (testes.p119_id('d', p_n), v_f, 'mae', 'Marina ' || p_nome, '+55119011900' || lpad(p_n::text, 2, '0'), true);
  insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status, assinado_em)
  values (testes.p119_id('f', p_n), v_f,
          (select pv.id from pacote_versao pv join pacote pc on pc.id = pv.pacote_id
            where pc.dias = 6 and not pc.gemelar order by pv.vigencia_inicio desc limit 1),
          420000, 'teste', 'assinado', now());
  insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, periodo, inicio_efetivo, estado)
  values (testes.p119_id('a', p_n), testes.p119_id('f', p_n), v_f, 3, 4, 'manha', testes.p119_hoje() + 1, p_estado);
  if p_conversa then
    insert into conversa (familia_id, iniciada_por, wa_jid, telefone_e164)
    values (v_f, 'cliente', '55119011900' || lpad(p_n::text, 2, '0') || '@s.whatsapp.net', '+55119011900' || lpad(p_n::text, 2, '0'));
  end if;
  return v_f;
end;
$$;
-- tarefa do guia, no formato que privado.gerar_visitas grava
create function testes.p119_tarefa(p_n integer, p_chave text default 'alta_boas_vindas') returns void language plpgsql as $$
declare
  v_id uuid := testes.p119_id('9', p_n);
begin
  insert into tarefa (id, tipo, familia_id, prioridade, titulo, payload, vence_em)
  values (v_id, 'enviar_guia', testes.p119_id('c', p_n), 'alta', 'Enviar o guia de início do acompanhamento',
          jsonb_build_object('mensagemChave', p_chave, 'categoria', 'operacional',
                             'telefoneE164', '+55119011900' || lpad(p_n::text, 2, '0'),
                             'acompanhamento_id', testes.p119_id('a', p_n)), now());
end;
$$;
create function testes.p119_visita(p_n integer, p_dia_numero integer, p_dias_a_frente integer, p_hora time,
                                   p_estado estado_visita default 'agendada', p_prof uuid default null)
  returns void language sql as $$
  insert into visita (acompanhamento_id, profissional_id, dia_numero, data, hora_prevista, estado)
  values (testes.p119_id('a', p_n), coalesce(p_prof, testes.p119_id('b', 1)), p_dia_numero,
          testes.p119_hoje() + p_dias_a_frente, p_hora, p_estado)
$$;
create temp table t_r (chave text primary key, r jsonb) on commit drop;

insert into profissional (id, nome, funcao) values
  (testes.p119_id('b', 1), 'Ana Teste P119', 'enfermeira_obstetrica'),
  (testes.p119_id('b', 2), 'Bia Teste P119', 'enfermeira_obstetrica');

-- 1: o guia do jeito que a alta cria (privado.gerar_visitas, com a titular aceita)
do $$
begin
  perform testes.p119_familia(1, 'Família Teste Guia P119');
  delete from acompanhamento where id = testes.p119_id('a', 1);
  insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, periodo, inicio_efetivo, estado)
  values (testes.p119_id('a', 1), testes.p119_id('f', 1), testes.p119_id('c', 1), 3, 4, 'manha', testes.p119_hoje() + 1, 'aguardando');
  update familia set data_alta = testes.p119_hoje() where id = testes.p119_id('c', 1);
  insert into designacao (acompanhamento_id, profissional_id, papel, status)
  values (testes.p119_id('a', 1), testes.p119_id('b', 1), 'titular', 'aceita');
  perform privado.gerar_visitas(testes.p119_id('c', 1));
  -- 2 a 6: cada recusa em uma família
  perform testes.p119_familia(2, 'Família Teste Passada P119');
  perform testes.p119_familia(3, 'Família Teste Sem Hora P119');
  perform testes.p119_familia(4, 'Família Teste Cancelada P119');
  perform testes.p119_familia(5, 'Família Teste Encerrada P119', 'encerrado');
  perform testes.p119_familia(6, 'Família Teste Sem Conversa P119', 'ativo', false);
  perform testes.p119_familia(7, 'Família Teste Check-in P119');
end $$;

-- -----------------------------------------------------------------------------
-- 1. Parâmetro e permissões
-- -----------------------------------------------------------------------------
select is((select valor ->> 'alta_boas_vindas' from parametro where chave = 'envio_automatico_tarefas'),
  'alta', 'alta_boas_vindas sai pela automação alta');
select is((select valor ->> 'pagamento_confirmado' from parametro where chave = 'envio_automatico_tarefas'),
  'pagamento_confirmado', 'as chaves da 0118 continuam no parâmetro');
select ok(not (select valor ? 'checkin_dpp' from parametro where chave = 'envio_automatico_tarefas'),
  'checkin_dpp continua fora do envio automático (0105, 5.4)');
select ok(not has_function_privilege('service_role', 'privado.envio_tarefa_variaveis(uuid, text)', 'execute')
          and not has_function_privilege('authenticated', 'privado.envio_tarefa_variaveis(uuid, text)', 'execute'),
  'as variáveis do texto continuam sem grant');
select ok(has_function_privilege('service_role', 'public.envio_tarefa_preparar(uuid)', 'execute')
          and not has_function_privilege('authenticated', 'public.envio_tarefa_preparar(uuid)', 'execute')
          and not has_function_privilege('anon', 'public.envio_tarefa_preparar(uuid)', 'execute'),
  'o preparo continua só do service_role');

-- -----------------------------------------------------------------------------
-- 2. A tarefa que a alta cria: rascunho não sai; aprovado sai com a próxima visita
-- -----------------------------------------------------------------------------
select is((select count(*)::integer from tarefa where familia_id = testes.p119_id('c', 1) and tipo = 'enviar_guia'
            and payload ->> 'mensagemChave' = 'alta_boas_vindas'
            and payload ->> 'acompanhamento_id' = testes.p119_id('a', 1)::text), 1,
  'privado.gerar_visitas criou a tarefa do guia, ligada ao acompanhamento');
select is((select count(*)::integer from visita where acompanhamento_id = testes.p119_id('a', 1)), 3,
  'e as três visitas, a partir de amanhã, às 09:00');

create temp table t_guia as
  select id from tarefa where familia_id = testes.p119_id('c', 1) and tipo = 'enviar_guia';

select is(public.envio_tarefa_preparar((select id from t_guia)) ->> 'motivo', 'texto_nao_aprovado',
  'texto em rascunho não sai sozinho');
select is((select count(*)::integer from automacao_execucao e where e.payload ->> 'tarefa_id' = (select id from t_guia)::text), 0,
  'e a tentativa não é gasta');

update mensagem_modelo set status = 'aprovado', aprovado_em = now() where chave = 'alta_boas_vindas';
-- a primeira visita já ficou para trás: vale a próxima ainda por vir
update visita set data = testes.p119_hoje() - 1 where acompanhamento_id = testes.p119_id('a', 1) and dia_numero = 1;

insert into t_r select 'g1', public.envio_tarefa_preparar((select id from t_guia));
select is((select r ->> 'enviar' from t_r where chave = 'g1'), 'true', 'aprovado: o preparo libera');
select is((select r ->> 'texto' from t_r where chave = 'g1'),
  'Bem-vindos, Marina. A Ana chega ' || testes.p119_dia(testes.p119_hoje() + 2) || ', às 09:00.',
  'o texto sai com a enfermeira, o dia e a hora da próxima visita (a que já passou não conta)');
select is((select r -> 'variaveis' from t_r where chave = 'g1'),
  jsonb_build_object('enfermeira', 'Ana', 'dia', testes.p119_dia(testes.p119_hoje() + 2), 'hora', '09:00'),
  'as três variáveis vão ao modelo da Meta');
select ok(not (select payload ? 'enfermeira' or payload ? 'dia' or payload ? 'hora' from tarefa where id = (select id from t_guia))
          and not exists (select 1 from automacao_execucao e
                           where e.familia_id = testes.p119_id('c', 1) and (e.payload ? 'dia' or e.payload ? 'hora' or e.payload ? 'enfermeira')),
  'nada disso é gravado na tarefa nem na execução');
select is(public.envio_tarefa_preparar((select id from t_guia)) ->> 'motivo', 'ja_tentado', 'uma tentativa só');

-- -----------------------------------------------------------------------------
-- 3. Registro: conclui a tarefa e a conversa guarda o texto sem buraco
-- -----------------------------------------------------------------------------
select is(public.envio_tarefa_liberado(((select r ->> 'execucao_id' from t_r where chave = 'g1'))::uuid) ->> 'pode', 'true',
  'o freio, reconsultado no instante do envio, deixa sair');
select is(public.envio_tarefa_registrar(((select r ->> 'execucao_id' from t_r where chave = 'g1'))::uuid, true, null) ->> 'enviado',
  'true', 'o envio é registrado');
select is((select status::text from tarefa where id = (select id from t_guia)), 'concluida', 'a tarefa humana é concluída');
select is((select m.conteudo from mensagem m join conversa c on c.id = m.conversa_id
            where c.familia_id = testes.p119_id('c', 1) and m.enviado_por = 'sistema'),
  'Bem-vindos, Marina. A Ana chega ' || testes.p119_dia(testes.p119_hoje() + 2) || ', às 09:00.',
  'a conversa guarda o texto com as três variáveis');

-- -----------------------------------------------------------------------------
-- 4. Variável sem valor: nada sai, a tentativa não é gasta, a tarefa segue aberta
-- -----------------------------------------------------------------------------
-- 2: só visita que já passou
select testes.p119_tarefa(2);
select testes.p119_visita(2, 1, -1, '09:00');
select is(public.envio_tarefa_preparar(testes.p119_id('9', 2)) ->> 'motivo', 'variavel_sem_valor',
  'sem visita por vir: nada sai com buraco no texto');
-- 3: visita por vir, sem hora prevista
select testes.p119_tarefa(3);
select testes.p119_visita(3, 1, 1, null);
select is(public.envio_tarefa_preparar(testes.p119_id('9', 3)) ->> 'motivo', 'variavel_sem_valor',
  'visita sem hora prevista: nada sai com buraco no texto');
-- 4: a única visita por vir foi cancelada (nasce cancelada: o estado só muda por transicionar)
select testes.p119_tarefa(4);
select testes.p119_visita(4, 1, 1, '09:00', 'cancelada');
select is(public.envio_tarefa_preparar(testes.p119_id('9', 4)) ->> 'motivo', 'variavel_sem_valor',
  'visita cancelada não conta');
-- 5: acompanhamento encerrado
select testes.p119_tarefa(5);
select testes.p119_visita(5, 1, 1, '09:00');
select is(public.envio_tarefa_preparar(testes.p119_id('9', 5)) ->> 'motivo', 'variavel_sem_valor',
  'acompanhamento que terminou não tem próxima visita');
select is((select count(*)::integer from automacao_execucao e
            where e.payload ->> 'tarefa_id' = any (array[testes.p119_id('9', 2)::text, testes.p119_id('9', 3)::text,
                                                         testes.p119_id('9', 4)::text, testes.p119_id('9', 5)::text])), 0,
  'nenhuma recusa gastou a tentativa');
select is((select count(*)::integer from tarefa where id = any (array[testes.p119_id('9', 2), testes.p119_id('9', 3),
                                                                      testes.p119_id('9', 4), testes.p119_id('9', 5)])
            and status = 'aberta'), 4,
  'e as quatro tarefas humanas seguem abertas');

-- a agenda ganhou hora: a mesma tarefa agora sai, com a profissional da visita
update visita set hora_prevista = '14:30', profissional_id = testes.p119_id('b', 2)
 where acompanhamento_id = testes.p119_id('a', 3);
select is(public.envio_tarefa_preparar(testes.p119_id('9', 3)) ->> 'texto',
  'Bem-vindos, Marina. A Bia chega ' || testes.p119_dia(testes.p119_hoje() + 1) || ', às 14:30.',
  'depois da hora prevista e da profissional, a mesma tarefa sai com a agenda de agora');

-- -----------------------------------------------------------------------------
-- 5. Decisões travadas
-- -----------------------------------------------------------------------------
select testes.p119_tarefa(6);
select testes.p119_visita(6, 1, 1, '09:00');
select is(public.envio_tarefa_preparar(testes.p119_id('9', 6)) ->> 'motivo', 'conversa_nao_iniciada_pela_familia',
  'família que não começou a conversa não recebe o envio automático (0009)');

insert into mensagem_modelo (chave, canal, destinatario, texto, variaveis, status)
values ('checkin_dpp', 'whatsapp', 'familia', 'Oi, {nome}. Teste.', array['nome'], 'aprovado')
on conflict (chave) do update set texto = excluded.texto, variaveis = excluded.variaveis, status = excluded.status;
select testes.p119_tarefa(7, 'checkin_dpp');
select is(public.envio_tarefa_preparar(testes.p119_id('9', 7)) ->> 'motivo', 'nao_automatico',
  'checkin_dpp, mesmo com texto aprovado, nunca vira envio automático (0105, 5.4)');
select ok(exists (select 1 from tarefa where id = testes.p119_id('9', 7) and status = 'aberta'),
  'e a tarefa segue com a pessoa');

-- o texto de pagamento (0118) não pede estas variáveis e continua igual
select is(privado.envio_tarefa_variaveis(testes.p119_id('9', 7), '@@LINK@@') ->> 'link', '@@LINK@@',
  'o link padrão continua valendo quando a tarefa não tem cobrança');

select * from finish();
rollback;
