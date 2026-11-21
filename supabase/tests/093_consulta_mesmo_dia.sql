-- =============================================================================
-- supabase/tests/093_consulta_mesmo_dia.sql
--
-- Migrations 0093a e 0093b (R7, agenda da Isadora nativa; treinamento v4 cap.
-- 5.1, PRD D-34): o pedido da família para conversar no mesmo dia não é
-- marcado pela Isadora.
--   1. Enum e textos: `mesmo_dia` existe e os textos nascem em rascunho.
--   2. registrar_consulta_equipe(mesmo_dia): destino coordenacao_clinica,
--      tarefa de prioridade alta, aviso direto à coordenadora (telefone e
--      texto do banco, sem nome), instrução ao modelo, sem pausar a Isadora,
--      sem handoff, uma por conversa em cada dia.
--   3. Sem telefone válido ou sem texto, não há aviso direto e nada quebra.
--   4. A consulta de mesmo dia não vira oferta de horário nos proativos; a
--      resposta da equipe volta como devolutiva.
--   5. Tipos antigos seguem como eram (aviso_coordenacao nulo).
--   6. parametros_agenda devolve o motor (n8n por padrão) e os textos internos.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(32);

insert into auth.users (id, email) values
  ('a9300000-0000-4000-8000-000000000001', 'comercial.p93@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a9300000-0000-4000-8000-000000000001', 'Perfil Teste Comercial 093', 'comercial.p93@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a9300000-0000-4000-8000-000000000001', 'comercial');

insert into parametro (chave, valor) values
  ('agente_modo', '"producao"'),
  ('agente_janela_envio', '{"inicio":"00:00","fim":"23:59"}'),
  ('agenda_bloco_minutos', '30'),
  ('agenda_faixas', '{"seg":[["09:00","12:00"]],"ter":[["09:00","12:00"]],"qua":[["09:00","12:00"]],"qui":[["09:00","12:00"]],"sex":[["09:00","12:00"]]}'),
  ('agenda_janela_dias', '14'),
  ('coordenacao_clinica_telefone', '"+5511900009300"'),
  ('link_ficha_modelo', '"http://localhost:3000/familias/{familia_id}"'),
  ('grupo_whatsapp_por_destino', '{"coordenacao_clinica":"120363000000009300@g.us","comercial":"120363000000009301@g.us"}')
on conflict (chave) do update set valor = excluded.valor;

insert into familia (id, nome_exibicao, dpp, estado_sensivel) values
  ('c9300000-0000-4000-8000-000000000001', 'Família Teste 093 A', '2033-01-10', 'normal'),
  ('c9300000-0000-4000-8000-000000000002', 'Família Teste 093 B', '2033-01-11', 'normal');
insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal) values
  ('d9300000-0000-4000-8000-000000000001', 'c9300000-0000-4000-8000-000000000001', 'mae', 'Mãe Teste 093 A', '+5511900009301', true),
  ('d9300000-0000-4000-8000-000000000002', 'c9300000-0000-4000-8000-000000000002', 'mae', 'Mãe Teste 093 B', '+5511900009302', true);
insert into conversa (id, wa_jid, telefone_e164, familia_id, pessoa_id, classificacao, iniciada_por, ultima_entrada_em, ultima_saida_em) values
  ('f9300000-0000-4000-8000-000000000001', '5511900009301-teste@s.whatsapp.net', '+5511900009301',
   'c9300000-0000-4000-8000-000000000001', 'd9300000-0000-4000-8000-000000000001', 'lead', 'cliente', now() - interval '10 minutes', now() - interval '9 minutes'),
  ('f9300000-0000-4000-8000-000000000002', '5511900009302-teste@s.whatsapp.net', '+5511900009302',
   'c9300000-0000-4000-8000-000000000002', 'd9300000-0000-4000-8000-000000000002', 'lead', 'cliente', now() - interval '10 minutes', now() - interval '9 minutes');
insert into oportunidade (familia_id, pipeline, estagio_p1, pdf_enviado_em, responsavel_id) values
  ('c9300000-0000-4000-8000-000000000001', 1, 'qualificado', now() - interval '1 hour', 'a9300000-0000-4000-8000-000000000001'),
  ('c9300000-0000-4000-8000-000000000002', 1, 'qualificado', now() - interval '1 hour', 'a9300000-0000-4000-8000-000000000001');

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- 1. Enum e textos --------------------------------------------------------------
select ok('mesmo_dia' = any (enum_range(null::public.tipo_consulta_equipe)::text[]), 'o enum tipo_consulta_equipe tem mesmo_dia');
select is((select count(*)::integer from mensagem_modelo
            where chave in ('coordenacao_mesmo_dia', 'instrucao_mesmo_dia', 'agenda_pergunta_horario',
                            'agenda_pergunta_reuniao_equipe', 'agenda_pergunta_mesmo_dia') and status = 'rascunho'), 5,
  'os cinco textos novos nascem em rascunho');
select ok((select bool_and(texto !~ '[–—]') from mensagem_modelo
            where chave in ('coordenacao_mesmo_dia', 'instrucao_mesmo_dia', 'agenda_pergunta_horario',
                            'agenda_pergunta_reuniao_equipe', 'agenda_pergunta_mesmo_dia')),
  'nenhum texto novo tem travessão nem meia-risca');

-- 2. Pedido de mesmo dia ----------------------------------------------------------
insert into t_r select 'a', agente.registrar_consulta_equipe('f9300000-0000-4000-8000-000000000001', 'mesmo_dia', 'Podemos conversar ainda hoje?', '{}');
select is((select r ->> 'ok' from t_r where chave = 'a'), 'true', 'registrar_consulta_equipe aceita mesmo_dia');
select is((select r ->> 'destino' from t_r where chave = 'a'), 'coordenacao_clinica', 'vai à coordenação clínica');
select is((select tipo::text || '/' || destino::text from consulta_equipe where id = (select (r ->> 'consulta_id')::uuid from t_r where chave = 'a')),
  'mesmo_dia/coordenacao_clinica', 'a consulta fica gravada como mesmo_dia');
select is((select prioridade::text from tarefa where tipo = 'responder_consulta_isadora' and payload ->> 'consulta_id' = (select r ->> 'consulta_id' from t_r where chave = 'a')),
  'alta', 'a tarefa nasce com prioridade alta');
select is((select r -> 'aviso_coordenacao' ->> 'telefone' from t_r where chave = 'a'), '+5511900009300', 'o aviso direto leva o telefone da coordenadora');
select ok((select r -> 'aviso_coordenacao' ->> 'mensagem' like '%Podemos conversar ainda hoje?%'
              and r -> 'aviso_coordenacao' ->> 'mensagem' like '%/familias/c9300000-0000-4000-8000-000000000001%'
              and r -> 'aviso_coordenacao' ->> 'mensagem' like E'%\n%' from t_r where chave = 'a'),
  'o aviso leva a pergunta, o link da ficha e quebra as linhas');
select ok((select r -> 'aviso_coordenacao' ->> 'mensagem' not like '%Teste 093%' from t_r where chave = 'a'), 'o aviso direto não leva o nome da família');
select ok((select r ->> 'instrucao_agente' like '%Não ofereça horário%' from t_r where chave = 'a'),
  'a instrução ao modelo manda não oferecer horário nem marcar');
select ok((select r ->> 'mensagem_grupo' like '%Pedido para o mesmo dia%' from t_r where chave = 'a'), 'o grupo da coordenação recebe o aviso com o tipo legível');
select is(agente.pode_responder('f9300000-0000-4000-8000-000000000001') ->> 'modo', 'vendas', 'o pedido não muda o modo da conversa');
select is((select count(*)::integer from handoff where conversa_id = 'f9300000-0000-4000-8000-000000000001'), 0, 'o pedido não abre transferência');
select ok((select agente_pausado_ate is null and agente_encerrado_em is null from conversa where id = 'f9300000-0000-4000-8000-000000000001'), 'o pedido não pausa a Isadora');

-- o servidor marca a consulta como notificada depois do aviso ao grupo (fechar_consulta);
-- isso não a fecha: continua aberta, sem reavisar, e a equipe ainda pode responder
select is(agente.fechar_consulta((select (r ->> 'consulta_id')::uuid from t_r where chave = 'a'), 'notificada', null) ->> 'ok', 'true',
  'fechar_consulta notificada funciona no mesmo dia');
select is((select status::text from consulta_equipe where id = (select (r ->> 'consulta_id')::uuid from t_r where chave = 'a')), 'aberta',
  'notificada não tira a consulta de aberta');

-- uma por conversa em cada dia
select is(agente.registrar_consulta_equipe('f9300000-0000-4000-8000-000000000001', 'mesmo_dia', 'Outra frase, mesmo pedido', '{}') ->> 'duplicado', 'true',
  'segundo pedido no mesmo dia não reavisa');
select is(agente.registrar_consulta_equipe('f9300000-0000-4000-8000-000000000001', 'mesmo_dia', 'Outra frase, mesmo pedido', '{}') -> 'aviso_coordenacao', null,
  'o duplicado não traz aviso direto');
select ok(agente.registrar_consulta_equipe('f9300000-0000-4000-8000-000000000001', 'mesmo_dia', 'Outra frase, mesmo pedido', '{}') ->> 'instrucao_agente' like '%Não ofereça horário%',
  'o duplicado traz a instrução ao modelo: a família que insiste não recebe horário');
update consulta_equipe set criado_em = now() - interval '1 day' where conversa_id = 'f9300000-0000-4000-8000-000000000001';
select is(agente.registrar_consulta_equipe('f9300000-0000-4000-8000-000000000001', 'mesmo_dia', 'Hoje de novo', '{}') ->> 'duplicado', 'false',
  'pedido aberto ontem não impede o de hoje');

-- 3. Sem telefone válido, sem aviso direto ---------------------------------------
update parametro set valor = '""' where chave = 'coordenacao_clinica_telefone';
insert into t_r select 'b', agente.registrar_consulta_equipe('f9300000-0000-4000-8000-000000000002', 'mesmo_dia', 'Hoje à tarde?', '{}');
select is((select r ->> 'ok' from t_r where chave = 'b'), 'true', 'sem telefone, a consulta abre do mesmo jeito');
select is((select r -> 'aviso_coordenacao' from t_r where chave = 'b'), 'null'::jsonb, 'sem telefone, não há aviso direto');
update parametro set valor = '"+5511900009300"' where chave = 'coordenacao_clinica_telefone';

-- 4. Proativos --------------------------------------------------------------------
select ok((select not exists (select 1 from jsonb_array_elements(agente.proativos_agenda_devidos() -> 'itens') i
                               where i ->> 'conversa_id' = 'f9300000-0000-4000-8000-000000000002')),
  'consulta aberta de mesmo dia não vira oferta de horário nos proativos');
select testes.autenticar_authenticated('a9300000-0000-4000-8000-000000000001', 'aal1');
select is((api.responder_consulta_equipe((select (r ->> 'consulta_id')::uuid from t_r where chave = 'b'), 'A Edilaine tem 15h30 hoje.') ->> 'ok')::boolean, true,
  'a equipe responde ao pedido de mesmo dia');
select testes.encerrar();
select ok((select exists (select 1 from jsonb_array_elements(agente.proativos_agenda_devidos() -> 'itens') i
                          where i ->> 'tipo' = 'devolutiva' and i ->> 'conversa_id' = 'f9300000-0000-4000-8000-000000000002'
                            and i ->> 'resposta' = 'A Edilaine tem 15h30 hoje.')),
  'a resposta da equipe volta à família como devolutiva');

-- 5. Tipos antigos ---------------------------------------------------------------
select is(agente.registrar_consulta_equipe('f9300000-0000-4000-8000-000000000002', 'duvida', 'Aceitam plano de saúde?', '{}') -> 'aviso_coordenacao', 'null'::jsonb,
  'dúvida não leva aviso direto à coordenadora');
select is(agente.registrar_consulta_equipe('f9300000-0000-4000-8000-000000000002', 'fofoca', 'x', '{}') ->> 'erro', 'tipo_invalido', 'tipo fora da lista segue recusado');

-- 6. parametros_agenda ------------------------------------------------------------
select is(agente.parametros_agenda() ->> 'motor', 'n8n', 'sem parametro.agente_motor, o motor é o n8n');
insert into parametro (chave, valor) values ('agente_motor', '"nativo"') on conflict (chave) do update set valor = excluded.valor;
select is(agente.parametros_agenda() ->> 'motor', 'nativo', 'com parametro.agente_motor = nativo, o motor é o nativo');
select ok((select (agente.parametros_agenda() -> 'textos' ->> 'pergunta_horario') is not null
              and (agente.parametros_agenda() -> 'textos' ->> 'pergunta_reuniao_equipe') is not null
              and (agente.parametros_agenda() -> 'textos' ->> 'pergunta_mesmo_dia') is not null),
  'parametros_agenda devolve os textos internos da agenda');
select is(agente.parametros_agenda() ->> 'configurada', 'true', 'parametros_agenda segue configurada');

select * from finish();
rollback;
