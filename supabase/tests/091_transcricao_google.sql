-- 0091: transcrição do Google Meet chega sozinha à sessão de orientação (R6d).
--
-- Prova: nasce desligada e, desligada, não lista nem grava; a lista leva só
-- ids, só de reunião passada, com evento, com consentimento e sem
-- transcrição, e espaça as procuras pelo intervalo; a gravação só escreve,
-- confere o evento pelo id do banco, não grava sem consentimento nem por cima
-- de texto já guardado, é idempotente, marca a origem google e não copia o
-- texto no log; o app não chama as funções do agente; a tela recebe a origem
-- e se a transcrição chega sozinha, nunca o id do evento; a origem da colada
-- e do arquivo vem do app e não muda quando o texto volta igual.
begin;
select plan(40);

insert into auth.users (id, email) values
  ('a9100000-0000-4000-8000-000000000001', 'comercial.p91@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a9100000-0000-4000-8000-000000000001', 'Comercial Teste 091', 'comercial.p91@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a9100000-0000-4000-8000-000000000001', 'comercial');

insert into parametro (chave, valor) values
  ('sessao_gravacao', '{"termo_versao":"1-teste","transcricao_max_caracteres":300}'),
  ('agenda_bloco_minutos', '30'),
  ('transcricao_google', '{"intervalo_minutos": 30, "espera_minutos": 15, "janela_dias": 3, "lote": 20, "termos_titulo": ["Transcrição"]}')
on conflict (chave) do update set valor = excluded.valor;

insert into familia (id, nome_exibicao, dpp) values
  ('c9100000-0000-4000-8000-000000000001', 'Família Teste 091', current_date + 60);
-- 1: passada, com evento e consentimento, sem texto (a que chega)
-- 2: passada, com evento, sem consentimento
-- 3: passada, com evento, texto colado à mão
-- 4: ainda não acabou
-- 5: passada, sem evento (marcada pela equipe)
-- 6: passada fora da janela
-- 7: remarcada (o evento passou para outra sessão)
insert into sessao_venda (id, familia_id, conduzida_por, agendada_para, evento_calendar_id, agendada_por, status) values
  ('d9100000-0000-4000-8000-000000000001', 'c9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000001', now() - interval '2 hours',   'evento091um',     'isadora', 'realizada'),
  ('d9100000-0000-4000-8000-000000000002', 'c9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000001', now() - interval '2 hours',   'evento091dois',   'isadora', 'realizada'),
  ('d9100000-0000-4000-8000-000000000003', 'c9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000001', now() - interval '2 hours',   'evento091tres',   'isadora', 'realizada'),
  ('d9100000-0000-4000-8000-000000000004', 'c9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000001', now() - interval '20 minutes', 'evento091quatro', 'isadora', 'realizada'),
  ('d9100000-0000-4000-8000-000000000005', 'c9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000001', now() - interval '2 hours',   null,              'humano',  'realizada'),
  ('d9100000-0000-4000-8000-000000000006', 'c9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000001', now() - interval '5 days',    'evento091seis',   'isadora', 'realizada'),
  ('d9100000-0000-4000-8000-000000000007', 'c9100000-0000-4000-8000-000000000001', 'a9100000-0000-4000-8000-000000000001', now() - interval '2 hours',   'evento091sete',   'isadora', 'remarcada');
insert into sessao_venda_gravacao (sessao_id, consentimento_gravacao, consentimento_versao, consentimento_em, transcricao) values
  ('d9100000-0000-4000-8000-000000000001', true,  '1-teste', now(), null),
  ('d9100000-0000-4000-8000-000000000002', false, null,      null,  null),
  ('d9100000-0000-4000-8000-000000000003', true,  '1-teste', now(), 'Texto colado à mão 091.'),
  ('d9100000-0000-4000-8000-000000000004', true,  '1-teste', now(), null),
  ('d9100000-0000-4000-8000-000000000005', true,  '1-teste', now(), null),
  ('d9100000-0000-4000-8000-000000000006', true,  '1-teste', now(), null),
  ('d9100000-0000-4000-8000-000000000007', true,  '1-teste', now(), null);

-- 1. Estrutura e padrão ------------------------------------------------------------
select is((select valor from parametro where chave = 'transcricao_google_ativa'), 'false'::jsonb,
  'o recurso nasce desligado');
select has_column('public', 'sessao_venda_gravacao', 'transcricao_origem', 'a gravação guarda a origem da transcrição');
select throws_ok(
  $s$ update sessao_venda_gravacao set transcricao_origem = 'gemini' where sessao_id = 'd9100000-0000-4000-8000-000000000001' $s$,
  '23514', null, 'origem só colada, arquivo ou google');
select ok(exists (select 1 from privado.auditoria_coluna_sensivel where entidade = 'sessao_venda_gravacao' and coluna = 'transcricao'),
  'a transcrição continua oculta no log de auditoria');

-- 2. Desligado -----------------------------------------------------------------------
set local role n8n_agente;
select is(agente.reunioes_sem_transcricao() -> 'itens', '[]'::jsonb, 'desligado: nenhuma reunião listada');
select is(agente.reunioes_sem_transcricao() ->> 'ativa', 'false', 'desligado: a lista diz que está desligado');
select is(agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-000000000001', 'evento091um', 'Texto do Meet 091.') ->> 'motivo',
  'desligada', 'desligado: não grava');
reset role;
select is((select transcricao from sessao_venda_gravacao where sessao_id = 'd9100000-0000-4000-8000-000000000001'), null,
  'desligado: a transcrição segue vazia');
select is((select transcricao_google_buscada_em from sessao_venda_gravacao where sessao_id = 'd9100000-0000-4000-8000-000000000001'), null,
  'desligado: nenhuma procura marcada');

-- 3. Lista ---------------------------------------------------------------------------
update parametro set valor = 'true' where chave = 'transcricao_google_ativa';
create temp table t_l (r jsonb) on commit drop;
grant select, insert on t_l to n8n_agente;
set local role n8n_agente;
insert into t_l select agente.reunioes_sem_transcricao();
reset role;
select is((select (r -> 'itens') from t_l),
  '[{"tipo": "sessao_venda", "reuniao_id": "d9100000-0000-4000-8000-000000000001", "evento_id": "evento091um"}]'::jsonb,
  'lista só a reunião passada, com evento, consentimento e sem texto; só ids');
select is((select r -> 'termos_titulo' from t_l), '["Transcrição"]'::jsonb, 'os termos do título vêm do parâmetro');
select isnt((select transcricao_google_buscada_em from sessao_venda_gravacao where sessao_id = 'd9100000-0000-4000-8000-000000000001'), null,
  'a procura fica marcada');
set local role n8n_agente;
select is(agente.reunioes_sem_transcricao() -> 'itens', '[]'::jsonb, 'dentro do intervalo a mesma reunião não volta');
reset role;
update sessao_venda_gravacao set transcricao_google_buscada_em = now() - interval '31 minutes'
 where sessao_id = 'd9100000-0000-4000-8000-000000000001';
set local role n8n_agente;
select is(jsonb_array_length(agente.reunioes_sem_transcricao() -> 'itens'), 1, 'passado o intervalo, volta à lista');
reset role;

-- 4. Gravação --------------------------------------------------------------------------
set local role n8n_agente;
select is(agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-000000000001', 'evento091outro', 'Texto do Meet 091.') ->> 'motivo',
  'outro_evento', 'evento diferente do guardado: não grava');
select is(agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-000000000002', 'evento091dois', 'Texto do Meet 091.') ->> 'motivo',
  'sem_consentimento', 'sem consentimento: não grava');
select is(agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-000000000003', 'evento091tres', 'Texto do Meet 091.') ->> 'motivo',
  'ja_tem_transcricao', 'transcrição colada à mão: não sobrescreve');
select is(agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-000000000007', 'evento091sete', 'Texto do Meet 091.') ->> 'motivo',
  'fora_de_estado', 'sessão remarcada: não grava');
select is(agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-000000000001', 'evento091um', repeat('a', 301)) ->> 'motivo',
  'longa', 'acima do limite do parâmetro: não grava');
select is(agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-000000000001', 'evento091um', '   ') ->> 'motivo',
  'vazia', 'texto vazio: não grava');
select is(agente.gravar_transcricao_google('consulta_prenatal', 'd9100000-0000-4000-8000-000000000001', 'evento091um', 'x') ->> 'erro',
  'tipo_nao_coberto', 'consulta pré-natal ainda não é coberta');
select is(agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-0000000000ff', 'evento091um', 'x') ->> 'erro',
  'reuniao_nao_encontrada', 'reunião inexistente: erro, sem exceção');
select is(agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-000000000001', 'evento091um', ' Texto do Meet 091. '),
  '{"ok": true, "gravada": true}'::jsonb, 'grava e devolve só ok e gravada, sem texto');
select is(agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-000000000001', 'evento091um', 'Outro texto 091.') ->> 'motivo',
  'ja_tem_transcricao', 'idempotente: a segunda entrega não troca o texto');
select is(agente.reunioes_sem_transcricao() -> 'itens', '[]'::jsonb, 'com texto, a reunião sai da lista');
select throws_ok($s$ select count(*) from public.sessao_venda_gravacao $s$, '42501', null, 'n8n_agente não lê a tabela da gravação');
reset role;
select is((select transcricao || '|' || transcricao_origem from sessao_venda_gravacao where sessao_id = 'd9100000-0000-4000-8000-000000000001'),
  'Texto do Meet 091.|google', 'texto guardado com a origem google');
select is((select transcricao from sessao_venda_gravacao where sessao_id = 'd9100000-0000-4000-8000-000000000003'),
  'Texto colado à mão 091.', 'a colada à mão ficou');
select ok((select count(*) = 1 and bool_and(valor_depois = '{"origem": "google", "gravada": true}'::jsonb and origem = 'agente')
             from log_auditoria where acao = 'transcricao_google' and entidade_id = 'd9100000-0000-4000-8000-000000000001'
              and valor_depois ->> 'gravada' = 'true'),
  'log da entrega com origem agente e sem o texto');
select is_empty($$ select 1 from log_auditoria
                   where coalesce(valor_antes::text, '') || coalesce(valor_depois::text, '') like '%Texto do Meet%' $$,
  'o texto não aparece em nenhuma linha do log (nem na do gatilho de auditoria)');
select ok(exists (select 1 from log_auditoria l join sessao_venda_gravacao g on g.id::text = l.entidade_id
                  where l.entidade = 'sessao_venda_gravacao' and g.sessao_id = 'd9100000-0000-4000-8000-000000000001'
                    and l.valor_depois ->> 'transcricao' like '[oculto]%'),
  'o gatilho de auditoria registra a transcrição do Google como oculta');

-- 5. Permissões ---------------------------------------------------------------------------
select testes.autenticar_authenticated('a9100000-0000-4000-8000-000000000001', 'aal2');
select throws_ok($s$ select agente.reunioes_sem_transcricao() $s$, '42501', null, 'o app não lista reuniões do agente');
select throws_ok($s$ select agente.gravar_transcricao_google('sessao_venda', 'd9100000-0000-4000-8000-000000000001', 'evento091um', 'x') $s$,
  '42501', null, 'o app não grava pela função do agente');

-- 6. Tela -------------------------------------------------------------------------------
select is(api.sessao_venda_gravacao('d9100000-0000-4000-8000-000000000001') ->> 'transcricao_origem', 'google',
  'a tela recebe a origem google');
select ok(not (api.sessao_venda_gravacao('d9100000-0000-4000-8000-000000000001') ? 'evento_id')
          and (api.sessao_venda_gravacao('d9100000-0000-4000-8000-000000000004') ->> 'transcricao_google_ativa')::boolean
          and not (api.sessao_venda_gravacao('d9100000-0000-4000-8000-000000000005') ->> 'transcricao_google_ativa')::boolean,
  'a tela sabe se a transcrição chega sozinha (ligado e com evento), sem receber o id do evento');
select is(api.sessao_venda_gravacao('d9100000-0000-4000-8000-000000000003') ->> 'transcricao_origem', 'colada',
  'texto anterior à 0091 vale como colado');
select lives_ok(
  $s$ select api.registrar_gravacao_sessao_venda('d9100000-0000-4000-8000-000000000001', true, 'Texto do Meet 091.', 'colada') $s$,
  'guardar o formulário com o mesmo texto');
select is(api.sessao_venda_gravacao('d9100000-0000-4000-8000-000000000001') ->> 'transcricao_origem', 'google',
  'texto igual: a origem google fica');
select lives_ok(
  $s$ select api.registrar_gravacao_sessao_venda('d9100000-0000-4000-8000-000000000004', true, 'Texto do arquivo 091.', 'arquivo') $s$,
  'guardar texto de arquivo');
select is(api.sessao_venda_gravacao('d9100000-0000-4000-8000-000000000004') ->> 'transcricao_origem', 'arquivo',
  'a tela recebe a origem arquivo');
select testes.encerrar();

select * from finish();
rollback;
