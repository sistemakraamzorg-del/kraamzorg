-- =============================================================================
-- supabase/tests/074_evolucao_avisos_audio.sql
--
-- Migration 0074_evolucao_avisos_audio (Revisão 2 da interface, frente
-- assistencial). ESCRITO, NÃO RODADO: outra etapa roda o pgTAP.
--   1. Textos dos dois avisos em mensagem_modelo, em rascunho.
--   2. Entrega: aviso à coordenação com app, push e whatsapp_interno, texto do
--      modelo, sem nome de paciente; a função devolve o aviso.
--   3. Aprovação: aviso à enfermeira do documento, app e push; a função
--      devolve o aviso com o usuário. Sem texto, a aprovação vale sem aviso.
--   4. PDF só de documento aprovado.
--   5. Áudios do acompanhamento: leitura com log, sem caminho de arquivo,
--      recorte por papel; transcrição só com o parâmetro ligado.
--   6. Transcrição desligada recusa iniciar e gravar; ligada, grava.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select * from no_plan();

-- -----------------------------------------------------------------------------
-- 0. Preparação
-- -----------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('a7400000-0000-4000-8000-000000000001', 'enfermeira.a.r6@exemplo.invalid'),
  ('a7400000-0000-4000-8000-000000000002', 'enfermeira.b.r6@exemplo.invalid'),
  ('a7400000-0000-4000-8000-000000000003', 'coordenacao.r6@exemplo.invalid'),
  ('a7400000-0000-4000-8000-000000000004', 'diretoria.r6@exemplo.invalid'),
  ('a7400000-0000-4000-8000-000000000005', 'comercial.r6@exemplo.invalid');

insert into perfil (id, nome, email, ativo) values
  ('a7400000-0000-4000-8000-000000000001', 'Enfermeira A Teste R6', 'enfermeira.a.r6@exemplo.invalid', true),
  ('a7400000-0000-4000-8000-000000000002', 'Enfermeira B Teste R6', 'enfermeira.b.r6@exemplo.invalid', true),
  ('a7400000-0000-4000-8000-000000000003', 'Coordenação Teste R6',  'coordenacao.r6@exemplo.invalid', true),
  ('a7400000-0000-4000-8000-000000000004', 'Diretoria Teste R6',    'diretoria.r6@exemplo.invalid', true),
  ('a7400000-0000-4000-8000-000000000005', 'Comercial Teste R6',    'comercial.r6@exemplo.invalid', true);

insert into usuario_papel (usuario_id, papel) values
  ('a7400000-0000-4000-8000-000000000001', 'enfermeira'),
  ('a7400000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a7400000-0000-4000-8000-000000000003', 'coordenacao'),
  ('a7400000-0000-4000-8000-000000000004', 'diretoria'),
  ('a7400000-0000-4000-8000-000000000005', 'comercial');

insert into parametro (chave, valor) values
  ('acesso_enfermeira_pos_encerramento_dias', '7')
on conflict (chave) do update set valor = excluded.valor;

insert into pacote (id, nome, dias) values ('b7400000-0000-4000-8000-000000000003', 'Pacote Teste R6', 2);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, vigencia_inicio)
  values ('b7400000-0000-4000-8000-000000000004', 'b7400000-0000-4000-8000-000000000003', 100, 6, '2020-01-01');

insert into profissional (id, usuario_id, nome, funcao, conselho, conselho_uf, conselho_numero) values
  ('d7400000-0000-4000-8000-000000000001', 'a7400000-0000-4000-8000-000000000001', 'Enfermeira A Teste R6', 'enfermeira_obstetrica', 'COREN', 'SP', 'TESTE-R6-01'),
  ('d7400000-0000-4000-8000-000000000002', 'a7400000-0000-4000-8000-000000000002', 'Enfermeira B Teste R6', 'enfermeira_neonatal', 'COREN', 'SP', 'TESTE-R6-02');

insert into familia (id, nome_exibicao, dpp, data_nascimento, data_alta)
  values ('c7400000-0000-4000-8000-000000000101', 'Família Teste Girassol', current_date - 30, current_date - 12, current_date - 10);
insert into pessoa (id, familia_id, papel, nome, telefone_e164, email, idade, contato_principal)
  values ('97400000-0000-4000-8000-000000000101', 'c7400000-0000-4000-8000-000000000101', 'mae', 'Marina Teste Girassol',
          '+5511900740001', 'marina.girassol@exemplo.invalid', 29, true);
insert into bebe (id, familia_id, ordem, nome, sexo, tipo_parto, data_nascimento, peso_nascimento_g)
  values ('e7400000-0000-4000-8000-000000000101', 'c7400000-0000-4000-8000-000000000101', 1, 'Bebê Teste Girassol',
          'feminino', 'cesarea', current_date - 12, 3300);
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status)
  values ('b7400000-0000-4000-8000-000000000101', 'c7400000-0000-4000-8000-000000000101', 'b7400000-0000-4000-8000-000000000004', 100, 'teste', 'assinado');
insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, estado, inicio_efetivo)
  values ('d7400000-0000-4000-8000-000000000101', 'b7400000-0000-4000-8000-000000000101', 'c7400000-0000-4000-8000-000000000101',
          2, 6, 'em_execucao', current_date - 5);
insert into designacao (acompanhamento_id, profissional_id, papel, status)
  values ('d7400000-0000-4000-8000-000000000101', 'd7400000-0000-4000-8000-000000000001', 'titular', 'aceita');
insert into visita (id, acompanhamento_id, profissional_id, dia_numero, data, estado) values
  ('f7400000-0000-4000-8000-000000000101', 'd7400000-0000-4000-8000-000000000101', 'd7400000-0000-4000-8000-000000000001', 1, current_date - 5, 'ficha_entregue'),
  ('f7400000-0000-4000-8000-000000000102', 'd7400000-0000-4000-8000-000000000101', 'd7400000-0000-4000-8000-000000000001', 2, current_date - 4, 'iniciada');
insert into registro_atendimento (visita_id, profissional_id, instrumento_versao, dados, resumo_descritivo, assinado_em, assinatura) values
  ('f7400000-0000-4000-8000-000000000101', 'd7400000-0000-4000-8000-000000000001', 'v1-2026-09',
   '{"2.1":{"temperatura":36.6,"frequencia_cardiaca":78}}', 'Dia 1 sintético', now() - interval '5 days', 'a1'),
  ('f7400000-0000-4000-8000-000000000102', 'd7400000-0000-4000-8000-000000000001', 'v1-2026-09',
   '{"2.1":{"temperatura":36.7,"frequencia_cardiaca":80}}', 'Dia 2 sintético', now() - interval '4 days', 'a2');
insert into medico (id, familia_id, especialidade, nome, telefone_e164, email) values
  ('17400000-0000-4000-8000-000000000001', 'c7400000-0000-4000-8000-000000000101', 'obstetra', 'Dra. Helena Teste Obstetra R6', '+5511900740002', null);

-- Dois áudios: um no D1 (com transcrição já guardada) e um no D2.
insert into anexo_audio (id, visita_id, arquivo_path, duracao_seg, transcricao, status, criado_por) values
  ('27400000-0000-4000-8000-000000000001', 'f7400000-0000-4000-8000-000000000101',
   'visitas/f7400000-0000-4000-8000-000000000101/27400000-0000-4000-8000-000000000001.webm', 40, 'Texto sintético do dia 1.', 'transcrito',
   'a7400000-0000-4000-8000-000000000001'),
  ('27400000-0000-4000-8000-000000000002', 'f7400000-0000-4000-8000-000000000102',
   'visitas/f7400000-0000-4000-8000-000000000102/27400000-0000-4000-8000-000000000002.webm', 55, null, 'pendente',
   'a7400000-0000-4000-8000-000000000001');

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- -----------------------------------------------------------------------------
-- 1. Textos dos avisos
-- -----------------------------------------------------------------------------
select is((select count(*)::integer from mensagem_modelo
            where chave in ('coordenacao_evolucao_entregue', 'enfermeira_evolucao_aprovada')
              and destinatario = 'equipe' and status = 'rascunho'), 2,
  'os dois avisos nascem em mensagem_modelo, para a equipe, em rascunho');
select is_empty(
  $$ select chave from mensagem_modelo
      where chave in ('coordenacao_evolucao_entregue', 'enfermeira_evolucao_aprovada')
        and (texto ~ '[–—]' or texto ~ '\{') $$,
  'os textos não têm travessão, meia-risca nem variável (nenhum nome entra no aviso)');
select ok(not privado.transcricao_audio_ativa(), 'a transcrição do áudio clínico nasce desligada (L-04)');

-- -----------------------------------------------------------------------------
-- 2. Entrega avisa a coordenação
-- -----------------------------------------------------------------------------
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000001', 'aal2');
insert into t_r select 'doc', api.salvar_evolucao('d7400000-0000-4000-8000-000000000101', 'puerperal', null,
  '{"dados":{"id":"x"},"conteudo":{"secoes":[]}}'::jsonb, '[]'::jsonb);
select throws_like(
  format($s$ select api.pdf_evolucao(%L) $s$, (select (r ->> 'id')::uuid from t_r where chave = 'doc')),
  'evolucao:nao_aprovada%', 'rascunho não tem PDF');
insert into t_r select 'entrega', api.enviar_evolucao_para_revisao((select (r ->> 'id')::uuid from t_r where chave = 'doc'));
select testes.encerrar();

select is((select r ->> 'status' from t_r where chave = 'entrega'), 'em_revisao', 'a entrega põe o documento em revisão');
select is((select r -> 'aviso' ->> 'titulo' from t_r where chave = 'entrega'),
  (select texto from mensagem_modelo where chave = 'coordenacao_evolucao_entregue'),
  'a entrega devolve o aviso com o texto de mensagem_modelo');
select is((select r -> 'aviso' -> 'canais' from t_r where chave = 'entrega'), '["app","push","whatsapp_interno"]'::jsonb,
  'o aviso da entrega sai no app, no aparelho e no WhatsApp interno');
select ok((select r -> 'aviso' ->> 'usuario_id' is null from t_r where chave = 'entrega'),
  'o aviso da entrega é da coordenação inteira, sem pessoa');
select is((select count(*)::integer from notificacao
            where papel = 'coordenacao' and link = '/evolucoes'
              and canais = array['app', 'push', 'whatsapp_interno']
              and titulo = (select texto from mensagem_modelo where chave = 'coordenacao_evolucao_entregue')), 1,
  'a notificação da coordenação fica gravada com os três canais');
select is_empty(
  $$ select 1 from notificacao
      where papel = 'coordenacao' and link = '/evolucoes'
        and (titulo ilike '%Girassol%' or titulo ilike '%Marina%' or coalesce(corpo, '') ilike '%Girassol%') $$,
  'nenhum nome de paciente no aviso da entrega');

-- -----------------------------------------------------------------------------
-- 3. Aprovação avisa a enfermeira; PDF só depois dela
-- -----------------------------------------------------------------------------
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000001', 'aal2');
select throws_like(
  format($s$ select api.pdf_evolucao(%L) $s$, (select (r ->> 'id')::uuid from t_r where chave = 'doc')),
  'evolucao:nao_aprovada%', 'documento em revisão não tem PDF');
select testes.encerrar();

select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000003', 'aal2');
insert into t_r select 'aprovacao', api.aprovar_evolucao((select (r ->> 'id')::uuid from t_r where chave = 'doc'));
select testes.encerrar();

select is((select r ->> 'status' from t_r where chave = 'aprovacao'), 'aprovado', 'a coordenação aprova');
select is((select r -> 'aviso' ->> 'usuario_id' from t_r where chave = 'aprovacao'), 'a7400000-0000-4000-8000-000000000001',
  'a aprovação devolve o aviso para a enfermeira do documento');
select is((select r -> 'aviso' -> 'canais' from t_r where chave = 'aprovacao'), '["app","push"]'::jsonb,
  'o aviso da aprovação sai no app e no aparelho');
select is((select count(*)::integer from notificacao
            where usuario_id = 'a7400000-0000-4000-8000-000000000001' and link = '/minhas-evolucoes'
              and canais = array['app', 'push']
              and titulo = (select texto from mensagem_modelo where chave = 'enfermeira_evolucao_aprovada')), 1,
  'a enfermeira recebe a notificação de que a evolução foi aprovada');
select is((select count(*)::integer from notificacao where usuario_id = 'a7400000-0000-4000-8000-000000000002'), 0,
  'a outra enfermeira não recebe nada');

-- aprovado e ainda sem arquivo: o caminho não existe, mas a recusa já não é a da aprovação
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000001', 'aal2');
select throws_like(
  format($s$ select api.pdf_evolucao(%L) $s$, (select (r ->> 'id')::uuid from t_r where chave = 'doc')),
  'evolucao:sem_pdf%', 'aprovado e ainda não compartilhado: falta só o arquivo');
select testes.encerrar();

-- sem texto cadastrado, a aprovação vale e não avisa; a entrega cai no aviso de sempre
update mensagem_modelo set texto = ' ' where chave in ('coordenacao_evolucao_entregue', 'enfermeira_evolucao_aprovada');
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000001', 'aal2');
insert into t_r select 'doc2', api.salvar_evolucao('d7400000-0000-4000-8000-000000000101', 'neonatal', 'e7400000-0000-4000-8000-000000000101',
  '{"dados":{"id":"y"},"conteudo":{"secoes":[]}}'::jsonb, '[]'::jsonb);
insert into t_r select 'entrega2', api.enviar_evolucao_para_revisao((select (r ->> 'id')::uuid from t_r where chave = 'doc2'));
select testes.encerrar();
select ok((select not (r ? 'aviso') from t_r where chave = 'entrega2'), 'sem texto, a entrega não devolve aviso para despachar');
select is((select count(*)::integer from notificacao
            where papel = 'coordenacao' and titulo = 'Evolução de enfermagem aguardando aprovação' and canais = array['app']), 1,
  'sem texto, a coordenação recebe o aviso de sempre, só no app');
insert into medico (id, familia_id, especialidade, nome, telefone_e164, email) values
  ('17400000-0000-4000-8000-000000000002', 'c7400000-0000-4000-8000-000000000101', 'pediatra', 'Dr. Rodrigo Teste Pediatra R6', '+5511900740003', null);
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000003', 'aal2');
insert into t_r select 'aprovacao2', api.aprovar_evolucao((select (r ->> 'id')::uuid from t_r where chave = 'doc2'));
select testes.encerrar();
select ok((select r ->> 'status' = 'aprovado' and not (r ? 'aviso') from t_r where chave = 'aprovacao2'),
  'sem texto, a aprovação vale do mesmo jeito, sem aviso');

-- -----------------------------------------------------------------------------
-- 4. Áudios do acompanhamento
-- -----------------------------------------------------------------------------
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000004', 'aal2');
insert into t_r select 'audios', api.audios_do_acompanhamento('d7400000-0000-4000-8000-000000000101');
select testes.encerrar();

select is((select jsonb_array_length(r -> 'audios') from t_r where chave = 'audios'), 2,
  'a diretoria vê os dois áudios gravados nas visitas');
select is((select r -> 'audios' -> 0 ->> 'dia_numero' from t_r where chave = 'audios'), '1', 'os áudios vêm na ordem dos dias');
select is((select r ->> 'transcricao_ativa' from t_r where chave = 'audios'), 'false', 'a lista diz que a transcrição está desligada');
select ok((select r -> 'audios' -> 0 ->> 'transcricao' is null from t_r where chave = 'audios'),
  'com o parâmetro desligado, a transcrição guardada não sai');
select ok((select r::text not like '%arquivo_path%' and r::text not like '%.webm%' from t_r where chave = 'audios'),
  'a lista nunca devolve o caminho do arquivo');
select is((select count(*)::integer from log_auditoria
            where acao = 'leitura' and entidade = 'anexo_audio' and entidade_id = 'd7400000-0000-4000-8000-000000000101'), 1,
  'a leitura dos áudios fica no log');

select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($s$ select api.audios_do_acompanhamento('d7400000-0000-4000-8000-000000000101') $s$, '42501', null,
  'enfermeira de outra família não lista os áudios');
select testes.encerrar();
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000005', 'aal2');
select throws_ok($s$ select api.audios_do_acompanhamento('d7400000-0000-4000-8000-000000000101') $s$, '42501', null,
  'comercial não lista os áudios');
select testes.encerrar();
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000003', 'aal1');
select throws_ok($s$ select api.audios_do_acompanhamento('d7400000-0000-4000-8000-000000000101') $s$, '42501', null,
  'sem AAL2 ninguém lista os áudios');
select testes.encerrar();
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000003', 'aal2');
select throws_ok($s$ select assistencial.ler_audios_acompanhamento('d7400000-0000-4000-8000-000000000101') $s$, '42501', null,
  'a função de leitura não tem grant: só por api');
select testes.encerrar();

-- -----------------------------------------------------------------------------
-- 5. Transcrição: desligada recusa; ligada grava
-- -----------------------------------------------------------------------------
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000003', 'aal2');
select throws_like($s$ select api.iniciar_transcricao_audio('27400000-0000-4000-8000-000000000002') $s$,
  'audio:transcricao_desligada%', 'desligada: o áudio não sai para transcrever');
select throws_like($s$ select api.gravar_transcricao_audio('27400000-0000-4000-8000-000000000002', 'texto') $s$,
  'audio:transcricao_desligada%', 'desligada: nenhuma transcrição é gravada');
select testes.encerrar();
select is((select status::text from anexo_audio where id = '27400000-0000-4000-8000-000000000002'), 'pendente',
  'a recusa não mexe no áudio');

insert into parametro (chave, valor) values ('transcricao_audio_ativa', 'true')
on conflict (chave) do update set valor = excluded.valor;

select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000001', 'aal2');
select throws_ok($s$ select api.iniciar_transcricao_audio('27400000-0000-4000-8000-000000000002') $s$, '42501', null,
  'mesmo ligada, a enfermeira não pede transcrição');
select testes.encerrar();

select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000003', 'aal2');
select throws_like($s$ select api.gravar_transcricao_audio('27400000-0000-4000-8000-000000000002', 'texto') $s$,
  'audio:fora_da_transcricao%', 'só grava transcrição de áudio que foi aberto para transcrever');
select throws_like($s$ select api.iniciar_transcricao_audio('27400000-0000-4000-8000-000000000001') $s$,
  'audio:ja_transcrito%', 'áudio já transcrito não é enviado de novo');
select is((select api.iniciar_transcricao_audio('27400000-0000-4000-8000-000000000002') ->> 'arquivo_path'),
  'visitas/f7400000-0000-4000-8000-000000000102/27400000-0000-4000-8000-000000000002.webm',
  'ligada: a coordenação abre a transcrição e recebe o caminho do arquivo');
select is((select api.gravar_transcricao_audio('27400000-0000-4000-8000-000000000002', '  Texto sintético do dia 2.  ') ->> 'status'),
  'transcrito', 'a transcrição é gravada');
insert into t_r select 'audios2', api.audios_do_acompanhamento('d7400000-0000-4000-8000-000000000101');
select testes.encerrar();

select is((select r -> 'audios' -> 1 ->> 'transcricao' from t_r where chave = 'audios2'), 'Texto sintético do dia 2.',
  'com o parâmetro ligado, a transcrição aparece na lista, sem espaços nas pontas');
select is_empty(
  $$ select 1 from log_auditoria
      where entidade = 'anexo_audio' and acao <> 'leitura'
        and (valor_antes::text like '%Texto sintético%' or valor_depois::text like '%Texto sintético%') $$,
  'o texto da transcrição não vai para o log de auditoria');

-- texto vazio é a falha do provedor: fica em erro e pode tentar de novo
update anexo_audio set status = 'pendente', transcricao = null where id = '27400000-0000-4000-8000-000000000002';
select testes.autenticar_authenticated('a7400000-0000-4000-8000-000000000003', 'aal2');
select lives_ok($s$ select api.iniciar_transcricao_audio('27400000-0000-4000-8000-000000000002') $s$, 'abre de novo');
select is((select api.gravar_transcricao_audio('27400000-0000-4000-8000-000000000002', '  ') ->> 'status'), 'erro',
  'texto vazio marca o áudio com erro');
select lives_ok($s$ select api.iniciar_transcricao_audio('27400000-0000-4000-8000-000000000002') $s$,
  'áudio com erro pode ser aberto de novo');
select testes.encerrar();

-- -----------------------------------------------------------------------------
-- 6. Permissões
-- -----------------------------------------------------------------------------
select ok(
  not has_function_privilege('anon', 'api.audios_do_acompanhamento(uuid)', 'execute')
  and not has_function_privilege('anon', 'api.iniciar_transcricao_audio(uuid)', 'execute')
  and not has_function_privilege('anon', 'api.gravar_transcricao_audio(uuid, text)', 'execute')
  and not has_function_privilege('service_role', 'api.iniciar_transcricao_audio(uuid)', 'execute')
  and not has_function_privilege('authenticated', 'privado.transcricao_audio_ativa()', 'execute')
  and has_function_privilege('authenticated', 'api.audios_do_acompanhamento(uuid)', 'execute'),
  'anon e service_role fora; authenticated só nas funções de api');

-- Bucket do áudio (ação 34): existe e é privado, e ninguém logado tem política
-- em storage.objects para ele. Só onde há o schema storage.
create function pg_temp.bucket_audio_privado() returns boolean language plpgsql as $f$
declare v boolean;
begin
  if to_regclass('storage.buckets') is null then return true; end if;
  execute $q$
    select exists (select 1 from storage.buckets b where b.id = 'audios-visita' and b.public = false)
       and not exists (select 1 from pg_catalog.pg_policies p
                        where p.schemaname = 'storage' and p.tablename = 'objects'
                          and (coalesce(p.qual, '') || coalesce(p.with_check, '')) like '%audios-visita%')
  $q$ into v;
  return v;
end $f$;
select ok(pg_temp.bucket_audio_privado(), 'bucket audios-visita privado e sem política para quem está logado');

select * from finish();

rollback;
