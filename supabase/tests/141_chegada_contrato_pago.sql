-- =============================================================================
-- supabase/tests/141_chegada_contrato_pago.sql
--
-- Migration 0141 (ata 17/12, item 21): api.registrar_chegada só inicia a
-- visita com contrato assinado E cobrança paga do contrato do acompanhamento
-- da MESMA família. Sem isso, recusa "equipe:aguardando_liberacao". Saída
-- manual: api.liberar_chegada, coordenação ou diretoria em AAL2, com
-- justificativa registrada.
--
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(29);

insert into auth.users (id, email) values
  ('a1410000-0000-4000-8000-000000000001', 'coord.p141@exemplo.invalid'),
  ('a1410000-0000-4000-8000-000000000002', 'dir.p141@exemplo.invalid'),
  ('a1410000-0000-4000-8000-000000000003', 'enf.p141@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1410000-0000-4000-8000-000000000001', 'Coordenação P141', 'coord.p141@exemplo.invalid', true),
  ('a1410000-0000-4000-8000-000000000002', 'Diretoria P141', 'dir.p141@exemplo.invalid', true),
  ('a1410000-0000-4000-8000-000000000003', 'Enfermeira P141', 'enf.p141@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1410000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a1410000-0000-4000-8000-000000000002', 'diretoria'),
  ('a1410000-0000-4000-8000-000000000003', 'enfermeira');
insert into parametro (chave, valor) values
  ('visita_registro_horario', '{"tolerancia_futuro_minutos":5,"max_atraso_horas":48}')
on conflict (chave) do update set valor = excluded.valor;
insert into regiao (id, nome, praca, limite_familias_semana)
  values ('b1410000-0000-4000-8000-000000000001', 'Região P141', 'Praça P141', 5);
insert into profissional (id, usuario_id, nome, funcao, regioes, vinculo) values
  ('d1410000-0000-4000-8000-000000000001', 'a1410000-0000-4000-8000-000000000003', 'Profissional P141',
   'enfermeira_obstetrica', array['b1410000-0000-4000-8000-000000000001'::uuid], 'mei');
update perfil set profissional_id = 'd1410000-0000-4000-8000-000000000001' where id = 'a1410000-0000-4000-8000-000000000003';

-- famílias 1 a 6, cada uma com contrato, acompanhamento ativo e visita D1 hoje
--   1 rascunho, sem cobrança         -> recusa
--   2 assinado, cobrança aberta      -> recusa
--   3 rascunho, cobrança paga        -> recusa
--   4 assinado, cobrança paga de OUTRA família (a 5) -> recusa
--   5 assinado, cobrança paga        -> inicia
--   6 rascunho, sem cobrança, liberada pela coordenação -> inicia
insert into familia (id, nome_exibicao, dpp, estado_sensivel)
select ('c1410000-0000-4000-8000-00000000000' || g)::uuid, 'Família P141 ' || g,
       (now() at time zone 'America/Sao_Paulo')::date, 'normal'
from generate_series(1, 6) g;
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status)
select ('c1420000-0000-4000-8000-00000000000' || g)::uuid, ('c1410000-0000-4000-8000-00000000000' || g)::uuid,
       (select id from pacote_versao order by id limit 1), 100, 'teste',
       (case when g in (2, 4, 5) then 'assinado' else 'rascunho' end)::status_contrato
from generate_series(1, 6) g;
insert into cobranca (contrato_id, parcela, valor_centavos, vencimento, external_id, status, pago_em) values
  ('c1420000-0000-4000-8000-000000000002', 1, 100, current_date, 'p141-2', 'aberta', null),
  ('c1420000-0000-4000-8000-000000000003', 1, 100, current_date, 'p141-3', 'paga', now()),
  ('c1420000-0000-4000-8000-000000000005', 1, 100, current_date, 'p141-5', 'paga', now());
insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, periodo, estado)
select ('e1410000-0000-4000-8000-00000000000' || g)::uuid, ('c1420000-0000-4000-8000-00000000000' || g)::uuid,
       ('c1410000-0000-4000-8000-00000000000' || g)::uuid, 6, 3.0, 'manha', 'ativo'
from generate_series(1, 6) g;
insert into designacao (acompanhamento_id, profissional_id, papel, status, oferecida_em)
select ('e1410000-0000-4000-8000-00000000000' || g)::uuid, 'd1410000-0000-4000-8000-000000000001', 'titular', 'aceita', now() - interval '2 days'
from generate_series(1, 6) g;
insert into visita (acompanhamento_id, profissional_id, dia_numero, data, hora_prevista)
select ('e1410000-0000-4000-8000-00000000000' || g)::uuid, 'd1410000-0000-4000-8000-000000000001', 1,
       (now() at time zone 'America/Sao_Paulo')::date, time '08:00'
from generate_series(1, 6) g;

create function testes.p141_visita(n integer) returns uuid language sql stable as $$
  select id from public.visita where acompanhamento_id = ('e1410000-0000-4000-8000-00000000000' || n)::uuid and dia_numero = 1
$$;
create function testes.p141_erro(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;
create function testes.p141_estado(n integer) returns text language sql stable security definer set search_path = '' as $$
  select estado::text from public.visita where acompanhamento_id = ('e1410000-0000-4000-8000-00000000000' || n)::uuid and dia_numero = 1
$$;

-- família 7: acompanhamento já encerrado (não pode ser liberado)
insert into familia (id, nome_exibicao, dpp, estado_sensivel) values
  ('c1410000-0000-4000-8000-000000000007', 'Família P141 7', (now() at time zone 'America/Sao_Paulo')::date, 'normal');
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status) values
  ('c1420000-0000-4000-8000-000000000007', 'c1410000-0000-4000-8000-000000000007',
   (select id from pacote_versao order by id limit 1), 100, 'teste', 'rascunho');
insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, periodo, estado) values
  ('e1410000-0000-4000-8000-000000000007', 'c1420000-0000-4000-8000-000000000007',
   'c1410000-0000-4000-8000-000000000007', 6, 3.0, 'manha', 'encerrado');

-- recusas
select testes.autenticar_authenticated('a1410000-0000-4000-8000-000000000003', 'aal2');
select matches(testes.p141_erro(format($$ select api.registrar_chegada(%L) $$, testes.p141_visita(1))),
  '^equipe:aguardando_liberacao', 'contrato em rascunho e sem cobrança: chegada recusada');
select matches(testes.p141_erro(format($$ select api.registrar_chegada(%L) $$, testes.p141_visita(2))),
  '^equipe:aguardando_liberacao', 'contrato assinado com cobrança aberta: chegada recusada');
select matches(testes.p141_erro(format($$ select api.registrar_chegada(%L) $$, testes.p141_visita(3))),
  '^equipe:aguardando_liberacao', 'cobrança paga com contrato em rascunho: chegada recusada');
select matches(testes.p141_erro(format($$ select api.registrar_chegada(%L) $$, testes.p141_visita(4))),
  '^equipe:aguardando_liberacao', 'contrato assinado mas o pagamento é de outra família: chegada recusada');
select matches(testes.p141_erro(format($$ select api.registrar_chegada(%L, null, true) $$, testes.p141_visita(1))),
  '^equipe:aguardando_liberacao', 'a chegada que vem da fila do aparelho também é recusada');
select testes.encerrar();
select is(testes.p141_estado(1), 'agendada', 'a visita recusada continua agendada');

-- caminho normal
select testes.autenticar_authenticated('a1410000-0000-4000-8000-000000000003', 'aal2');
select is(api.registrar_chegada(testes.p141_visita(5)) ->> 'estado', 'iniciada',
  'contrato assinado e cobrança paga da mesma família: a visita inicia');

-- [revisão] o mesmo bloqueio vale para api.transicionar('visita', id, 'iniciada')
select lives_ok(format($$ select api.transicionar('visita', %L, 'confirmada') $$, testes.p141_visita(2)),
  'sem liberação a enfermeira ainda confirma a visita pela máquina');
select lives_ok(format($$ select api.transicionar('visita', %L, 'a_caminho') $$, testes.p141_visita(2)),
  'sem liberação a enfermeira ainda sai a caminho pela máquina');
select matches(testes.p141_erro(format($$ select api.transicionar('visita', %L, 'iniciada') $$, testes.p141_visita(2))),
  '^equipe:aguardando_liberacao', 'api.transicionar para iniciada sem contrato pago: recusado');
select testes.encerrar();
select is(testes.p141_estado(2), 'a_caminho', 'a visita recusada pela máquina continua a caminho');
select testes.autenticar_authenticated('a1410000-0000-4000-8000-000000000003', 'aal2');

-- liberação manual
select throws_ok($$ select api.liberar_chegada('e1410000-0000-4000-8000-000000000006', 'Pagamento conferido no banco pela diretoria') $$,
  '42501', null, 'a enfermeira não libera a chegada');
select testes.autenticar_authenticated('a1410000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($$ select api.liberar_chegada('e1410000-0000-4000-8000-000000000006', 'Pagamento conferido no banco pela diretoria') $$,
  '42501', null, 'coordenação sem segundo fator não libera');
select testes.autenticar_authenticated('a1410000-0000-4000-8000-000000000001', 'aal2');
select matches(testes.p141_erro($$ select api.liberar_chegada('e1410000-0000-4000-8000-000000000006', '  curta ') $$),
  '^equipe:justificativa_obrigatoria', 'liberação sem justificativa de verdade é recusada');
select is(api.liberar_chegada('e1410000-0000-4000-8000-000000000006', 'Pagamento conferido no banco pela diretoria') ->> 'ok', 'true',
  'coordenação em AAL2 libera com justificativa');
select is(api.liberar_chegada('e1410000-0000-4000-8000-000000000006', 'Outra justificativa qualquer aqui') ->> 'ja_liberada', 'true',
  'liberar de novo não duplica');
select testes.autenticar_authenticated('a1410000-0000-4000-8000-000000000002', 'aal2');
select is(api.liberar_chegada('e1410000-0000-4000-8000-000000000003', 'Contrato assinado em papel, anexar amanhã') ->> 'ok', 'true',
  'diretoria em AAL2 também libera');

select matches(testes.p141_erro($$ select api.liberar_chegada('e1410000-0000-4000-8000-000000000007', 'Pagamento conferido no banco pela diretoria') $$),
  '^equipe:acompanhamento_inexistente', 'acompanhamento encerrado não recebe liberação');
select matches(testes.p141_erro($$ select api.liberar_chegada('e1410000-0000-4000-8000-0000000000ff', 'Pagamento conferido no banco pela diretoria') $$),
  '^equipe:acompanhamento_inexistente', 'acompanhamento que não existe não recebe liberação');
select testes.autenticar_authenticated('a1410000-0000-4000-8000-000000000001', 'aal2');
select lives_ok(format($$ select api.transicionar('visita', %L, s) from unnest(array['confirmada', 'a_caminho', 'iniciada']) s $$, testes.p141_visita(4)),
  'coordenação inicia pela máquina mesmo sem contrato pago (fica com ela a decisão)');

select testes.autenticar_authenticated('a1410000-0000-4000-8000-000000000003', 'aal2');
select lives_ok(format($$ select api.transicionar('visita', %L, s) from unnest(array['confirmada', 'a_caminho', 'iniciada']) s $$, testes.p141_visita(3)),
  'depois da liberação a enfermeira inicia pela máquina');
select is(api.registrar_chegada(testes.p141_visita(6)) ->> 'estado', 'iniciada', 'depois da liberação a chegada inicia');
select testes.encerrar();
select is(testes.p141_estado(3), 'iniciada', 'a visita liberada ficou iniciada');
select is(testes.p141_estado(4), 'iniciada', 'a visita da coordenação ficou iniciada');
select ok(not exists (select 1 from privado.chegada_liberacao where acompanhamento_id = 'e1410000-0000-4000-8000-000000000007'),
  'nada fica gravado para o acompanhamento encerrado');

select results_eq(
  $$ select autor, justificativa from privado.chegada_liberacao where acompanhamento_id = 'e1410000-0000-4000-8000-000000000006' $$,
  $$ values ('a1410000-0000-4000-8000-000000000001'::uuid, 'Pagamento conferido no banco pela diretoria'::text) $$,
  'a liberação guarda quem liberou e a justificativa (a primeira)');
select is((select count(*)::integer from log_auditoria where acao = 'chegada_liberada'
             and entidade_id = 'e1410000-0000-4000-8000-000000000006'), 1, 'a liberação fica no log de auditoria');
select ok(not exists (select 1 from log_auditoria where acao = 'chegada_liberada' and valor_depois::text ~* 'Pagamento conferido'),
  'o log não copia o texto livre da justificativa');
select ok(has_function_privilege('authenticated', 'api.liberar_chegada(uuid,text)', 'EXECUTE')
          and not has_function_privilege('anon', 'api.liberar_chegada(uuid,text)', 'EXECUTE'),
  'liberar_chegada: só authenticated executa');

select * from finish();
rollback;
