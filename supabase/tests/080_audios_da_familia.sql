-- =============================================================================
-- supabase/tests/080_audios_da_familia.sql
--
-- Migration 0080_audios_da_familia (R6b, ação 34): os áudios do atendimento
-- pela ficha do cliente, com o atendimento concluído ou em curso.
--   1. Coordenação e diretoria listam; a lista traz o em curso e o concluído.
--   2. Leitura no log, sem caminho de arquivo, transcrição só com o parâmetro.
--   3. Enfermeira, comercial, sem AAL2 e família inexistente: recusados.
--   4. Permissões.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select * from no_plan();

insert into auth.users (id, email) values
  ('a8000000-0000-4000-8000-000000000001', 'enfermeira.r6b@exemplo.invalid'),
  ('a8000000-0000-4000-8000-000000000002', 'coordenacao.r6b@exemplo.invalid'),
  ('a8000000-0000-4000-8000-000000000003', 'diretoria.r6b@exemplo.invalid'),
  ('a8000000-0000-4000-8000-000000000004', 'comercial.r6b@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a8000000-0000-4000-8000-000000000001', 'Enfermeira Teste R6b', 'enfermeira.r6b@exemplo.invalid', true),
  ('a8000000-0000-4000-8000-000000000002', 'Coordenação Teste R6b', 'coordenacao.r6b@exemplo.invalid', true),
  ('a8000000-0000-4000-8000-000000000003', 'Diretoria Teste R6b', 'diretoria.r6b@exemplo.invalid', true),
  ('a8000000-0000-4000-8000-000000000004', 'Comercial Teste R6b', 'comercial.r6b@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a8000000-0000-4000-8000-000000000001', 'enfermeira'),
  ('a8000000-0000-4000-8000-000000000002', 'coordenacao'),
  ('a8000000-0000-4000-8000-000000000003', 'diretoria'),
  ('a8000000-0000-4000-8000-000000000004', 'comercial');

insert into pacote (id, nome, dias) values ('b8000000-0000-4000-8000-000000000003', 'Pacote Teste R6b', 2);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, vigencia_inicio)
  values ('b8000000-0000-4000-8000-000000000004', 'b8000000-0000-4000-8000-000000000003', 100, 6, '2020-01-01');
insert into profissional (id, usuario_id, nome, funcao, conselho, conselho_uf, conselho_numero)
  values ('d8000000-0000-4000-8000-000000000001', 'a8000000-0000-4000-8000-000000000001', 'Enfermeira Teste R6b',
          'enfermeira_obstetrica', 'COREN', 'SP', 'TESTE-R6B-01');

-- Família A: atendimento em curso, dois áudios. Família B: atendimento encerrado, um áudio.
-- Família C: sem acompanhamento nem áudio.
insert into familia (id, nome_exibicao, dpp, data_nascimento, data_alta) values
  ('c8000000-0000-4000-8000-000000000101', 'Família Teste Alfa R6b', current_date - 30, current_date - 12, current_date - 10),
  ('c8000000-0000-4000-8000-000000000102', 'Família Teste Beta R6b', current_date - 90, current_date - 70, current_date - 68),
  ('c8000000-0000-4000-8000-000000000103', 'Família Teste Gama R6b', current_date + 30, null, null);
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status) values
  ('b8000000-0000-4000-8000-000000000101', 'c8000000-0000-4000-8000-000000000101', 'b8000000-0000-4000-8000-000000000004', 100, 'teste', 'assinado'),
  ('b8000000-0000-4000-8000-000000000102', 'c8000000-0000-4000-8000-000000000102', 'b8000000-0000-4000-8000-000000000004', 100, 'teste', 'assinado');
insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, estado, inicio_efetivo) values
  ('d8000000-0000-4000-8000-000000000101', 'b8000000-0000-4000-8000-000000000101', 'c8000000-0000-4000-8000-000000000101', 2, 6, 'em_execucao', current_date - 5),
  ('d8000000-0000-4000-8000-000000000102', 'b8000000-0000-4000-8000-000000000102', 'c8000000-0000-4000-8000-000000000102', 2, 6, 'encerrado', current_date - 60);
insert into visita (id, acompanhamento_id, profissional_id, dia_numero, data, estado) values
  ('f8000000-0000-4000-8000-000000000101', 'd8000000-0000-4000-8000-000000000101', 'd8000000-0000-4000-8000-000000000001', 1, current_date - 5, 'ficha_entregue'),
  ('f8000000-0000-4000-8000-000000000102', 'd8000000-0000-4000-8000-000000000101', 'd8000000-0000-4000-8000-000000000001', 2, current_date - 4, 'iniciada'),
  ('f8000000-0000-4000-8000-000000000201', 'd8000000-0000-4000-8000-000000000102', 'd8000000-0000-4000-8000-000000000001', 1, current_date - 60, 'ficha_entregue');
insert into anexo_audio (id, visita_id, arquivo_path, duracao_seg, transcricao, status, criado_por) values
  ('28000000-0000-4000-8000-000000000001', 'f8000000-0000-4000-8000-000000000101',
   'visitas/f8000000-0000-4000-8000-000000000101/28000000-0000-4000-8000-000000000001.webm', 40, 'Texto sintético do dia 1.', 'transcrito',
   'a8000000-0000-4000-8000-000000000001'),
  ('28000000-0000-4000-8000-000000000002', 'f8000000-0000-4000-8000-000000000102',
   'visitas/f8000000-0000-4000-8000-000000000102/28000000-0000-4000-8000-000000000002.webm', 55, null, 'pendente',
   'a8000000-0000-4000-8000-000000000001'),
  ('28000000-0000-4000-8000-000000000003', 'f8000000-0000-4000-8000-000000000201',
   'visitas/f8000000-0000-4000-8000-000000000201/28000000-0000-4000-8000-000000000003.webm', 30, null, 'pendente',
   'a8000000-0000-4000-8000-000000000001');

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- 1. Coordenação lista a família com atendimento em curso
select testes.autenticar_authenticated('a8000000-0000-4000-8000-000000000002', 'aal2');
insert into t_r select 'alfa', api.audios_da_familia('c8000000-0000-4000-8000-000000000101');
insert into t_r select 'beta', api.audios_da_familia('c8000000-0000-4000-8000-000000000102');
insert into t_r select 'gama', api.audios_da_familia('c8000000-0000-4000-8000-000000000103');
select testes.encerrar();

select is((select jsonb_array_length(r -> 'audios') from t_r where chave = 'alfa'), 2,
  'a coordenação vê os dois áudios do atendimento em curso');
select is((select r -> 'audios' -> 0 ->> 'dia_numero' from t_r where chave = 'alfa'), '1', 'os áudios vêm na ordem dos dias');
select ok((select (r -> 'audios' -> 0 ->> 'em_curso')::boolean from t_r where chave = 'alfa'),
  'o atendimento em andamento vem marcado como em curso');
select ok((select not (r -> 'audios' -> 0 ->> 'em_curso')::boolean from t_r where chave = 'beta'),
  'o atendimento encerrado não vem como em curso');
select is((select jsonb_array_length(r -> 'audios') from t_r where chave = 'beta'), 1, 'o encerrado também lista o áudio');
select is((select r -> 'audios' from t_r where chave = 'gama'), '[]'::jsonb, 'família sem áudio devolve lista vazia');
select ok((select r -> 'audios' -> 0 ->> 'acompanhamento_id' = 'd8000000-0000-4000-8000-000000000101' from t_r where chave = 'alfa'),
  'cada áudio diz de qual acompanhamento é');
select is((select r ->> 'transcricao_ativa' from t_r where chave = 'alfa'), 'false', 'a transcrição segue desligada (L-04)');
select ok((select r -> 'audios' -> 0 ->> 'transcricao' is null from t_r where chave = 'alfa'),
  'com o parâmetro desligado, a transcrição guardada não sai');
select ok((select r::text not like '%arquivo_path%' and r::text not like '%.webm%' and r::text not like '%visitas/%' from t_r where chave = 'alfa'),
  'a lista nunca devolve o caminho do arquivo');
select is((select count(*)::integer from log_auditoria
            where acao = 'leitura' and entidade = 'anexo_audio' and entidade_id = 'c8000000-0000-4000-8000-000000000101'), 1,
  'a leitura dos áudios fica no log');

-- Com o parâmetro ligado a transcrição sai
update parametro set valor = 'true'::jsonb where chave = 'transcricao_audio_ativa';
select testes.autenticar_authenticated('a8000000-0000-4000-8000-000000000003', 'aal2');
select is((select api.audios_da_familia('c8000000-0000-4000-8000-000000000101') -> 'audios' -> 0 ->> 'transcricao'),
  'Texto sintético do dia 1.', 'a diretoria lê e, ligada a transcrição, o texto vem');
select testes.encerrar();
update parametro set valor = 'false'::jsonb where chave = 'transcricao_audio_ativa';

-- 3. Recusas
select testes.autenticar_authenticated('a8000000-0000-4000-8000-000000000001', 'aal2');
select throws_ok($s$ select api.audios_da_familia('c8000000-0000-4000-8000-000000000101') $s$, '42501', null,
  'enfermeira não lista pela ficha do cliente');
select testes.encerrar();
select testes.autenticar_authenticated('a8000000-0000-4000-8000-000000000004', 'aal2');
select throws_ok($s$ select api.audios_da_familia('c8000000-0000-4000-8000-000000000101') $s$, '42501', null,
  'comercial não lista os áudios');
select testes.encerrar();
select testes.autenticar_authenticated('a8000000-0000-4000-8000-000000000002', 'aal1');
select throws_ok($s$ select api.audios_da_familia('c8000000-0000-4000-8000-000000000101') $s$, '42501', null,
  'sem AAL2 ninguém lista');
select testes.encerrar();
select testes.autenticar_authenticated('a8000000-0000-4000-8000-000000000002', 'aal2');
select throws_like($s$ select api.audios_da_familia('c8000000-0000-4000-8000-00000000dead') $s$, '%familia_inexistente%',
  'família que não existe é recusada com o código');
select throws_ok($s$ select assistencial.ler_audios_familia('c8000000-0000-4000-8000-000000000101') $s$, '42501', null,
  'a função de leitura não tem grant: só por api');
select testes.encerrar();

-- 4. Permissões
select ok(
  not has_function_privilege('anon', 'api.audios_da_familia(uuid)', 'execute')
  and not has_function_privilege('service_role', 'api.audios_da_familia(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'assistencial.ler_audios_familia(uuid)', 'execute')
  and has_function_privilege('authenticated', 'api.audios_da_familia(uuid)', 'execute'),
  'anon e service_role fora; authenticated só na função de api');

select * from finish();
rollback;
