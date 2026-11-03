-- =============================================================================
-- supabase/tests/052_ficha_visita_evolucao_final.sql
--
-- Migration 0052_ficha_visita_evolucao_final (reunião de 15/10):
--   1. Seções da ficha no DOC 2 v1, sem mexer nos blocos.
--   2. privado.link_evolucao sem grant; grants de api.compartilhar_evolucao e
--      public.evolucao_por_link.
--   3. Aprovação com telefone do médico (sem e-mail) e recusa sem contato.
--   4. Compartilhar: só aprovado, caminho pelo id, token só em hash, texto
--      com @@LINK@@, enfermeira de outro caso recusada.
--   5. Abrir o link: válido, vencido, token errado, limite de tentativas.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(35);

-- -----------------------------------------------------------------------------
-- 0. Preparação
-- -----------------------------------------------------------------------------

insert into auth.users (id, email) values
  ('a5200000-0000-4000-8000-000000000001', 'enfermeira.a.0052@exemplo.invalid'),
  ('a5200000-0000-4000-8000-000000000002', 'enfermeira.b.0052@exemplo.invalid'),
  ('a5200000-0000-4000-8000-000000000003', 'coordenacao.0052@exemplo.invalid');

insert into perfil (id, nome, email, ativo) values
  ('a5200000-0000-4000-8000-000000000001', 'Enfermeira A Teste 0052', 'enfermeira.a.0052@exemplo.invalid', true),
  ('a5200000-0000-4000-8000-000000000002', 'Enfermeira B Teste 0052', 'enfermeira.b.0052@exemplo.invalid', true),
  ('a5200000-0000-4000-8000-000000000003', 'Coordenação Teste 0052',  'coordenacao.0052@exemplo.invalid', true);

insert into usuario_papel (usuario_id, papel) values
  ('a5200000-0000-4000-8000-000000000001', 'enfermeira'),
  ('a5200000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a5200000-0000-4000-8000-000000000003', 'coordenacao');

insert into pacote (id, nome, dias) values ('b5200000-0000-4000-8000-000000000003', 'Pacote Teste 0052', 2);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, vigencia_inicio)
  values ('b5200000-0000-4000-8000-000000000004', 'b5200000-0000-4000-8000-000000000003', 100, 6, '2020-01-01');

insert into profissional (id, usuario_id, nome, funcao, conselho, conselho_uf, conselho_numero) values
  ('d5200000-0000-4000-8000-000000000001', 'a5200000-0000-4000-8000-000000000001', 'Enfermeira A Teste 0052', 'enfermeira_obstetrica', 'COREN', 'SP', 'TESTE-5201'),
  ('d5200000-0000-4000-8000-000000000002', 'a5200000-0000-4000-8000-000000000002', 'Enfermeira B Teste 0052', 'enfermeira_neonatal', 'COREN', 'SP', 'TESTE-5202');

insert into familia (id, nome_exibicao, dpp, data_nascimento, data_alta) values
  ('c5200000-0000-4000-8000-000000000001', 'Família Teste 0052', current_date - 30, current_date - 12, current_date - 10);
insert into pessoa (id, familia_id, papel, nome, telefone_e164, idade, contato_principal) values
  ('95200000-0000-4000-8000-000000000001', 'c5200000-0000-4000-8000-000000000001', 'mae', 'Marina Teste 0052', '+5511900052001', 29, true);
insert into bebe (id, familia_id, ordem, nome, sexo, tipo_parto, data_nascimento, peso_nascimento_g) values
  ('e5200000-0000-4000-8000-000000000001', 'c5200000-0000-4000-8000-000000000001', 1, 'Bebê Teste 0052', 'feminino', 'cesarea', current_date - 12, 3300);
insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status) values
  ('b5200000-0000-4000-8000-000000000101', 'c5200000-0000-4000-8000-000000000001', 'b5200000-0000-4000-8000-000000000004', 100, 'teste', 'assinado');
insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, estado, inicio_efetivo) values
  ('d5200000-0000-4000-8000-000000000101', 'b5200000-0000-4000-8000-000000000101', 'c5200000-0000-4000-8000-000000000001', 2, 6, 'em_execucao', current_date - 5);
insert into designacao (acompanhamento_id, profissional_id, papel, status) values
  ('d5200000-0000-4000-8000-000000000101', 'd5200000-0000-4000-8000-000000000001', 'titular', 'aceita');

-- Obstetra só com telefone; pediatra sem contato nenhum.
insert into medico (id, familia_id, especialidade, nome, telefone_e164, email) values
  ('15200000-0000-4000-8000-000000000001', 'c5200000-0000-4000-8000-000000000001', 'obstetra', 'Dra. Teste Obstetra 0052', '+5511900052002', null),
  ('15200000-0000-4000-8000-000000000002', 'c5200000-0000-4000-8000-000000000001', 'pediatra', 'Dr. Teste Pediatra 0052', null, null);

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- Os dois documentos vão para revisão pela enfermeira do caso.
select testes.autenticar_authenticated('a5200000-0000-4000-8000-000000000001', 'aal2');
insert into t_r select 'pue', api.salvar_evolucao('d5200000-0000-4000-8000-000000000101', 'puerperal', null,
  '{"dados":{"formato":"texto_livre","texto":"Evolução sintética."},"conteudo":{"secoes":[]}}'::jsonb, '[]'::jsonb);
insert into t_r select 'neo', api.salvar_evolucao('d5200000-0000-4000-8000-000000000101', 'neonatal', 'e5200000-0000-4000-8000-000000000001',
  '{"dados":{"formato":"texto_livre","texto":"Evolução sintética."},"conteudo":{"secoes":[]}}'::jsonb, '[]'::jsonb);
select api.enviar_evolucao_para_revisao((select (r ->> 'id')::uuid from t_r where chave = 'pue'));
select api.enviar_evolucao_para_revisao((select (r ->> 'id')::uuid from t_r where chave = 'neo'));
select testes.encerrar();

create function testes.rel(p_chave text) returns uuid language sql stable as
  $$ select (r ->> 'id')::uuid from t_r where chave = p_chave $$;
grant execute on function testes.rel(text) to public;

-- -----------------------------------------------------------------------------
-- 1. Seções do DOC 2
-- -----------------------------------------------------------------------------

select is((select jsonb_array_length(definicao -> 'secoes') from instrumento
            where codigo = 'DOC2_CHECKLIST' and versao = 'v1-2026-09'), 5,
  'o DOC 2 v1 ganha as cinco seções da ficha');
select is((select definicao #>> '{secoes,0,lugar}' from instrumento
            where codigo = 'DOC2_CHECKLIST' and versao = 'v1-2026-09'), 'abertura',
  'a primeira seção é a abertura');
select ok((select jsonb_array_length(definicao -> 'blocos') > 0 from instrumento
            where codigo = 'DOC2_CHECKLIST' and versao = 'v1-2026-09'),
  'os blocos do DOC 2 continuam lá');
select is((select count(*)::integer from (
            select jsonb_array_elements_text(s -> 'blocos') b
              from instrumento i, jsonb_array_elements(i.definicao -> 'secoes') s
             where i.codigo = 'DOC2_CHECKLIST' and i.versao = 'v1-2026-09') x
          where x.b not in (select bl ->> 'id' from instrumento i, jsonb_array_elements(i.definicao -> 'blocos') bl
                             where i.codigo = 'DOC2_CHECKLIST' and i.versao = 'v1-2026-09')
            and x.b not in ('ultimo_dia', 'resumo', 'assinatura')), 0,
  'toda seção cita só blocos que existem no DOC 2');

-- -----------------------------------------------------------------------------
-- 2. Tabela e grants
-- -----------------------------------------------------------------------------

select ok((select relrowsecurity from pg_class where oid = 'privado.link_evolucao'::regclass),
  'link_evolucao tem RLS ligada');
select ok(not has_table_privilege('authenticated', 'privado.link_evolucao', 'select')
          and not has_table_privilege('anon', 'privado.link_evolucao', 'select')
          and not has_table_privilege('service_role', 'privado.link_evolucao', 'select'),
  'link_evolucao sem select para anon, authenticated e service_role');
select ok(has_function_privilege('authenticated', 'api.compartilhar_evolucao(uuid, text)', 'execute'),
  'authenticated chama api.compartilhar_evolucao');
select ok(not has_function_privilege('anon', 'api.compartilhar_evolucao(uuid, text)', 'execute'),
  'anon não chama api.compartilhar_evolucao');
select ok(has_function_privilege('service_role', 'public.evolucao_por_link(text, text)', 'execute'),
  'service_role abre o link');
select ok(not has_function_privilege('anon', 'public.evolucao_por_link(text, text)', 'execute')
          and not has_function_privilege('authenticated', 'public.evolucao_por_link(text, text)', 'execute'),
  'anon e authenticated não abrem o link direto');
select is((select (valor ->> 'validade_dias')::integer from parametro where chave = 'evolucao_link'), 30,
  'a validade do link mora em parametro.evolucao_link');

-- -----------------------------------------------------------------------------
-- 3. Aprovação com telefone
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated('a5200000-0000-4000-8000-000000000003', 'aal2');
select is((api.aprovar_evolucao(testes.rel('pue')) ->> 'status'), 'aprovado',
  'obstetra só com telefone basta para aprovar');
select throws_like(format($s$ select api.aprovar_evolucao(%L) $s$, testes.rel('neo')),
  'evolucao:sem_contato_do_medico%', 'pediatra sem telefone nem e-mail trava a aprovação');
select testes.encerrar();
select is((select destinatarios -> 0 ->> 'medico_id' from relatorio_medico where id = testes.rel('pue')),
  '15200000-0000-4000-8000-000000000001', 'o destinatário guardado é o obstetra');

-- -----------------------------------------------------------------------------
-- 4. Compartilhar
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated('a5200000-0000-4000-8000-000000000001', 'aal2');
select throws_like(format($s$ select api.compartilhar_evolucao(%L, %L) $s$, testes.rel('neo'), 'evolucoes/' || testes.rel('neo') || '.pdf'),
  'evolucao:nao_aprovada%', 'documento não aprovado não se compartilha');
select throws_like(format($s$ select api.compartilhar_evolucao(%L, 'evolucoes/nome-da-paciente.pdf') $s$, testes.rel('pue')),
  'evolucao:caminho_invalido%', 'o PDF precisa estar no caminho pelo id');
select testes.encerrar();

select testes.autenticar_authenticated('a5200000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(format($s$ select api.compartilhar_evolucao(%L, %L) $s$, testes.rel('pue'), 'evolucoes/' || testes.rel('pue') || '.pdf'),
  '42501', null, 'sem MFA (AAL1) não compartilha');
select testes.encerrar();
select testes.autenticar_authenticated('a5200000-0000-4000-8000-000000000002', 'aal2');
select throws_ok(format($s$ select api.compartilhar_evolucao(%L, %L) $s$, testes.rel('pue'), 'evolucoes/' || testes.rel('pue') || '.pdf'),
  '42501', null, 'a enfermeira de outro caso não compartilha');
select testes.encerrar();

select testes.autenticar_authenticated('a5200000-0000-4000-8000-000000000001', 'aal2');
insert into t_r select 'link1', api.compartilhar_evolucao(testes.rel('pue'), 'evolucoes/' || testes.rel('pue') || '.pdf');
insert into t_r select 'link2', api.compartilhar_evolucao(testes.rel('pue'), 'evolucoes/' || testes.rel('pue') || '.pdf');
select testes.encerrar();

select ok((select length(r ->> 'token') between 20 and 30 from t_r where chave = 'link1'),
  'o token tem 18 bytes em base64url');
select ok((select r ->> 'texto' like '%@@LINK@@%' and r ->> 'texto' like '%Dra. Teste Obstetra 0052%' from t_r where chave = 'link1'),
  'o texto de encaminhamento traz o médico e o marcador do link');
select ok((select r ->> 'texto' like '%Me chamo Enfermeira A Teste 0052 e sou enfermeira da Kraamzorg Brasil.%'
              and r ->> 'texto' like '%acompanhamento domiciliar especializado%'
              and r ->> 'texto' like '%da paciente Marina Teste 0052 e do recém-nascido Bebê Teste 0052,%'
              and r ->> 'texto' like '%combinado?%Muito obrigada!%instagram.com/kraamzorgbrasil'
              and r ->> 'texto' !~ '[{}]' from t_r where chave = 'link1'),
  'o texto validado da ata sai completo, com paciente, enfermeira e o nome do bebê também no puerperal');
select ok((select count(*) = 2 and count(distinct texto) = 1 and bool_and(status = 'aprovado' and texto !~ '[—–]')
             from mensagem_modelo where chave in ('evolucao_compartilhar_puerperal', 'evolucao_compartilhar_neonatal')),
  'os dois modelos de encaminhamento são o mesmo texto da ata, aprovados e sem travessão');
select is((select status::text from relatorio_medico where id = testes.rel('pue')), 'enviado',
  'compartilhar marca o relatório como enviado');
select is((select pdf_path from relatorio_medico where id = testes.rel('pue')), 'evolucoes/' || testes.rel('pue') || '.pdf',
  'o PDF fica arquivado pelo id');
select is((select count(*)::integer from privado.link_evolucao where relatorio_id = testes.rel('pue')), 2,
  'cada compartilhar gera um link novo');
select is((select count(*)::integer from evento_familia where familia_id = 'c5200000-0000-4000-8000-000000000001' and tipo = 'evolucao'), 1,
  'o evento na ficha nasce uma vez só, restrito');
select is((select count(*)::integer from privado.link_evolucao l, t_r t
            where t.chave = 'link1' and l.token_hash = encode(extensions.digest(t.r ->> 'token', 'sha256'), 'hex')), 1,
  'o banco guarda só o sha256 do token');
select is((select count(*)::integer from privado.link_evolucao l, t_r t
            where t.chave = 'link1' and l.token_hash = t.r ->> 'token'), 0,
  'o token em claro não fica no banco');

update parametro set valor = '{"validade_dias":0}' where chave = 'evolucao_link';
select testes.autenticar_authenticated('a5200000-0000-4000-8000-000000000001', 'aal2');
insert into t_r select 'link3', api.compartilhar_evolucao(testes.rel('pue'), 'evolucoes/' || testes.rel('pue') || '.pdf');
select testes.encerrar();
select ok((select (r ->> 'expira_em')::timestamptz > now() + interval '23 hours' from t_r where chave = 'link3'),
  'validade zero no parâmetro ainda dá ao menos um dia de link');
update parametro set valor = '{"validade_dias":30}' where chave = 'evolucao_link';

-- -----------------------------------------------------------------------------
-- 5. Abrir o link
-- -----------------------------------------------------------------------------

select testes.autenticar_service_role();
insert into t_r select 'abre1', public.evolucao_por_link((select r ->> 'token' from t_r where chave = 'link1'), '203.0.113.1');
select testes.encerrar();
select is((select r ->> 'situacao' from t_r where chave = 'abre1'), 'valido', 'o link dentro da validade abre');
select is((select r ->> 'pdf_path' from t_r where chave = 'abre1'), 'evolucoes/' || testes.rel('pue') || '.pdf',
  'o link devolve só o caminho do PDF pelo id');
select is((select acessos from privado.link_evolucao l, t_r t
            where t.chave = 'link1' and l.token_hash = encode(extensions.digest(t.r ->> 'token', 'sha256'), 'hex')), 1,
  'a abertura conta o acesso');

update privado.link_evolucao l set expira_em = now() - interval '1 minute'
  from t_r t where t.chave = 'link2' and l.token_hash = encode(extensions.digest(t.r ->> 'token', 'sha256'), 'hex');
select testes.autenticar_service_role();
select is((public.evolucao_por_link((select r ->> 'token' from t_r where chave = 'link2'), '203.0.113.2') ->> 'situacao'), 'invalido',
  'o link vencido não abre');
select is((public.evolucao_por_link('token-que-nao-existe-de-jeito-nenhum', '203.0.113.2') ->> 'situacao'), 'invalido',
  'token errado não abre');
select testes.encerrar();

insert into parametro (chave, valor) values ('pesquisa', '{"tentativas_max":2,"tentativas_janela_minutos":10}')
on conflict (chave) do update set valor = parametro.valor || excluded.valor;
select testes.autenticar_service_role();
select is((public.evolucao_por_link((select r ->> 'token' from t_r where chave = 'link1'), '203.0.113.2') ->> 'situacao'), 'limite',
  'depois de muitas tentativas erradas a mesma origem espera, mesmo com token certo');
select testes.encerrar();

select * from finish();
rollback;
