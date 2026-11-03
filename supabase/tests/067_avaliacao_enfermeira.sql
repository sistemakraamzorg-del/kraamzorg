-- 0067: avaliação por enfermeira na pesquisa (itens 42 e 43 da Auditoria 2).
-- A família escolhe a enfermeira entre as designações aceitas; a resposta fica ligada;
-- a enfermeira vê só as próprias, sem família; coordenação e diretoria veem por enfermeira.
begin;
select plan(19);

insert into auth.users (id, email) values
  ('a6700000-0000-4000-8000-000000000001', 'enfermeira.a.p41@exemplo.invalid'),
  ('a6700000-0000-4000-8000-000000000002', 'enfermeira.b.p41@exemplo.invalid'),
  ('a6700000-0000-4000-8000-000000000003', 'coordenacao.p41@exemplo.invalid'),
  ('a6700000-0000-4000-8000-000000000004', 'diretoria.p41@exemplo.invalid'),
  ('a6700000-0000-4000-8000-000000000005', 'financeiro.p41@exemplo.invalid'),
  ('a6700000-0000-4000-8000-000000000006', 'comercial.p41@exemplo.invalid');

insert into perfil (id, nome, email, ativo) values
  ('a6700000-0000-4000-8000-000000000001', 'Enfermeira A Teste 067', 'enfermeira.a.p41@exemplo.invalid', true),
  ('a6700000-0000-4000-8000-000000000002', 'Enfermeira B Teste 067', 'enfermeira.b.p41@exemplo.invalid', true),
  ('a6700000-0000-4000-8000-000000000003', 'Coordenação Teste 067',  'coordenacao.p41@exemplo.invalid', true),
  ('a6700000-0000-4000-8000-000000000004', 'Diretoria Teste 067',    'diretoria.p41@exemplo.invalid', true),
  ('a6700000-0000-4000-8000-000000000005', 'Financeiro Teste 067',   'financeiro.p41@exemplo.invalid', true),
  ('a6700000-0000-4000-8000-000000000006', 'Comercial Teste 067',    'comercial.p41@exemplo.invalid', true);

insert into usuario_papel (usuario_id, papel) values
  ('a6700000-0000-4000-8000-000000000001', 'enfermeira'),
  ('a6700000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a6700000-0000-4000-8000-000000000003', 'coordenacao'),
  ('a6700000-0000-4000-8000-000000000004', 'diretoria'),
  ('a6700000-0000-4000-8000-000000000005', 'financeiro'),
  ('a6700000-0000-4000-8000-000000000006', 'comercial');

insert into parametro (chave, valor) values
  ('acesso_enfermeira_pos_encerramento_dias', '7')
on conflict (chave) do update set valor = excluded.valor;

insert into pacote (id, nome, dias) values ('b6700000-0000-4000-8000-000000000003', 'Pacote Teste 067', 2);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, vigencia_inicio)
  values ('b6700000-0000-4000-8000-000000000004', 'b6700000-0000-4000-8000-000000000003', 100, 6, '2020-01-01');

insert into profissional (id, usuario_id, nome, funcao, conselho, conselho_uf, conselho_numero) values
  ('d6700000-0000-4000-8000-000000000001', 'a6700000-0000-4000-8000-000000000001', 'Enfermeira A Teste 067', 'enfermeira_obstetrica', 'COREN', 'SP', 'TESTE-0001'),
  ('d6700000-0000-4000-8000-000000000002', 'a6700000-0000-4000-8000-000000000002', 'Enfermeira B Teste 067', 'enfermeira_neonatal', 'COREN', 'SP', 'TESTE-0002');

insert into municipio (codigo_ibge, nome, uf, regiao_intermediaria) values (3550308, 'São Paulo', 'SP', 'São Paulo')
on conflict (codigo_ibge) do nothing;

-- Um caso: família, mãe, bebê, contrato, acompanhamento de 2 dias, designação da
-- enfermeira A, D1 com registro. O D2 (último dia) só ganha registro quando o teste
-- manda, para o gatilho disparar na hora certa.
create function testes.caso(p_n integer, p_estado text default 'normal', p_prof uuid default 'd6700000-0000-4000-8000-000000000001',
                            p_bebes integer default 1)
returns void language plpgsql as $$
declare
  v_sufixo text := lpad(p_n::text, 2, '0');
  v_fam uuid := ('c6700000-0000-4000-8000-0000000001' || v_sufixo)::uuid;
  v_ac  uuid := ('d6700000-0000-4000-8000-0000000001' || v_sufixo)::uuid;
begin
  insert into familia (id, nome_exibicao, dpp, data_nascimento, data_alta, estado_sensivel)
    values (v_fam, 'Família Teste Caso ' || v_sufixo, current_date - 30, current_date - 12, current_date - 10, p_estado::estado_sensivel);
  insert into pessoa (id, familia_id, papel, nome, telefone_e164, email, idade, contato_principal)
    values (('96700000-0000-4000-8000-0000000001' || v_sufixo)::uuid, v_fam, 'mae', 'Marina Teste Caso ' || v_sufixo,
            '+551190002' || lpad(p_n::text, 4, '0'), 'marina.caso' || v_sufixo || '@exemplo.invalid', 29, true);
  for i in 1..p_bebes loop
    insert into bebe (id, familia_id, ordem, nome, sexo, tipo_parto, data_nascimento, peso_nascimento_g)
      values (('e6700000-0000-4000-8000-' || lpad(i::text || v_sufixo, 12, '0'))::uuid, v_fam, i, 'Bebê Teste ' || i::text || ' ' || v_sufixo,
              'feminino', 'cesarea', current_date - 12, 3300);
  end loop;
  insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status)
    values (('b6700000-0000-4000-8000-0000000001' || v_sufixo)::uuid, v_fam, 'b6700000-0000-4000-8000-000000000004', 100, 'teste', 'assinado');
  insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, estado, inicio_efetivo)
    values (v_ac, ('b6700000-0000-4000-8000-0000000001' || v_sufixo)::uuid, v_fam, 2, 6, 'em_execucao', current_date - 5);
  insert into designacao (acompanhamento_id, profissional_id, papel, status) values (v_ac, p_prof, 'titular', 'aceita');
  insert into visita (id, acompanhamento_id, profissional_id, dia_numero, data, estado) values
    (('f6700000-0000-4000-8000-0000000001' || v_sufixo)::uuid, v_ac, p_prof, 1, current_date - 5, 'ficha_entregue'),
    (('f6700000-0000-4000-8000-0000000002' || v_sufixo)::uuid, v_ac, p_prof, 2, current_date - 4, 'iniciada');
  insert into registro_atendimento (visita_id, profissional_id, instrumento_versao, dados, resumo_descritivo, assinado_em, assinatura)
    values (('f6700000-0000-4000-8000-0000000001' || v_sufixo)::uuid, p_prof, 'v1-2026-09',
            '{"2.1":{"temperatura":36.6,"frequencia_cardiaca":78}}', 'Dia 1 sintético', now() - interval '5 days', 'a1');
end $$;

-- Registro do último dia (D2): dispara o gatilho de fim do atendimento.
create function testes.ultimo_dia(p_n integer, p_prof uuid default 'd6700000-0000-4000-8000-000000000001', p_data date default null)
returns void language plpgsql as $$
declare
  v_sufixo text := lpad(p_n::text, 2, '0');
begin
  if p_data is not null then
    update visita set data = p_data where id = ('f6700000-0000-4000-8000-0000000002' || v_sufixo)::uuid;
  end if;
  insert into registro_atendimento (visita_id, profissional_id, instrumento_versao, dados, resumo_descritivo, assinado_em, assinatura)
    values (('f6700000-0000-4000-8000-0000000002' || v_sufixo)::uuid, p_prof, 'v1-2026-09',
            '{"2.1":{"temperatura":36.7,"frequencia_cardiaca":80}}', 'Dia 2 sintético', now() - interval '4 days', 'a2');
end $$;

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- (casos abaixo) 01 evolução (normal), 02 pesquisa promotor, 03 pesquisa detrator, 04 pesquisa neutro,
-- 05 encerrado sensível, 06 freio depois do link, 07 outra enfermeira, 08 prazo vencido.


select testes.caso(1);
select testes.caso(2);
-- backup da família 1: a enfermeira B
insert into designacao (acompanhamento_id, profissional_id, papel, status)
  values ('d6700000-0000-4000-8000-000000000101', 'd6700000-0000-4000-8000-000000000002', 'backup', 'aceita');
select testes.ultimo_dia(1);
select testes.ultimo_dia(2);

select testes.autenticar_authenticated('a6700000-0000-4000-8000-000000000003', 'aal2');
insert into t_r select 'l1', api.gerar_link_pesquisa((select id from pos_venda where acompanhamento_id = 'd6700000-0000-4000-8000-000000000101'));
insert into t_r select 'l2', api.gerar_link_pesquisa((select id from pos_venda where acompanhamento_id = 'd6700000-0000-4000-8000-000000000102'));
select api.marcar_pesquisa_enviada((select id from pos_venda where acompanhamento_id = 'd6700000-0000-4000-8000-000000000101'));
select api.marcar_pesquisa_enviada((select id from pos_venda where acompanhamento_id = 'd6700000-0000-4000-8000-000000000102'));
select testes.encerrar();

select testes.autenticar_service_role();
insert into t_r select 'a1', public.pesquisa_abrir((select r ->> 'token' from t_r where chave = 'l1'), '203.0.113.9');
insert into t_r select 'a2', public.pesquisa_abrir((select r ->> 'token' from t_r where chave = 'l2'), '203.0.113.9');
select is((select jsonb_array_length(r -> 'enfermeiras') from t_r where chave = 'a1'), 2, 'a pesquisa mostra titular e backup');
select is((select r -> 'enfermeiras' -> 0 ->> 'papel' from t_r where chave = 'a1'), 'titular', 'a titular vem primeiro');
select is((select jsonb_array_length(r -> 'enfermeiras') from t_r where chave = 'a2'), 1, 'família só com titular mostra uma enfermeira');
select ok(not exists (select 1 from t_r where chave = 'a1' and r::text like '%Família Teste%'), 'a abertura não leva nome de família');
-- enfermeira de outra família é recusada
select is((public.pesquisa_enviar((select r ->> 'token' from t_r where chave = 'l2'),
  '{"nps":9,"depoimento_autorizado":true,"autorizacao_imagem":false,"enfermeiras":["d6700000-0000-4000-8000-000000000002"]}'::jsonb, '203.0.113.9') -> 'erros' ->> 'enfermeiras'),
  'invalido', 'enfermeira que não atendeu a família é recusada');
select is((public.pesquisa_enviar((select r ->> 'token' from t_r where chave = 'l1'),
  '{"nps":10,"destaque":"Acolhimento de todos os dias.","sugestao":"Mais um retorno.","depoimento_autorizado":true,"autorizacao_imagem":false,"enfermeiras":["d6700000-0000-4000-8000-000000000001","d6700000-0000-4000-8000-000000000002"]}'::jsonb,
  '203.0.113.9') ->> 'situacao'), 'recebido', 'resposta com as duas enfermeiras é recebida');
select is((public.pesquisa_enviar((select r ->> 'token' from t_r where chave = 'l2'),
  '{"nps":6,"destaque":"","depoimento_autorizado":false,"autorizacao_imagem":false}'::jsonb, '203.0.113.9') ->> 'situacao'),
  'recebido', 'a escolha da enfermeira é opcional');
select testes.encerrar();

select is((select count(*)::integer from privado.pos_venda_enfermeira), 2, 'o vínculo guarda as duas enfermeiras, só da resposta que escolheu');

-- enfermeira A: só as próprias
select testes.autenticar_authenticated('a6700000-0000-4000-8000-000000000001', 'aal2');
select is((api.avaliacoes_enfermeira() -> 'resumo' -> 0 ->> 'media')::numeric, 10.0, 'a enfermeira vê a própria média');
select is(jsonb_array_length(api.avaliacoes_enfermeira() -> 'resumo'), 1, 'e só a dela');
select is(api.avaliacoes_enfermeira() -> 'itens' -> 0 ->> 'destaque', 'Acolhimento de todos os dias.', 'vê o comentário');
select ok(api.avaliacoes_enfermeira()::text !~ 'Família|Marina|c6700000', 'sem nome nem id de família');
select ok((api.avaliacoes_enfermeira() -> 'itens' -> 0 ->> 'mes') ~ '^\d{4}-\d{2}$', 'só o mês');
select throws_ok($s$ select api.avaliacoes_enfermeira('d6700000-0000-4000-8000-000000000002') $s$, '42501', null, 'não vê as de outra enfermeira');
select testes.encerrar();

-- coordenação: todas; financeiro: nada; AAL1 não passa
select testes.autenticar_authenticated('a6700000-0000-4000-8000-000000000003', 'aal2');
select is((select count(*)::integer from jsonb_array_elements(api.avaliacoes_enfermeira() -> 'resumo') e where e ->> 'profissional_id' in ('d6700000-0000-4000-8000-000000000001', 'd6700000-0000-4000-8000-000000000002')), 2, 'coordenação vê o resumo das duas');
select is(jsonb_array_length(api.avaliacoes_enfermeira('d6700000-0000-4000-8000-000000000002') -> 'itens'), 1, 'coordenação abre os comentários de uma enfermeira');
select testes.encerrar();
select ok(exists (select 1 from log_auditoria where acao = 'avaliacoes_enfermeira_lidas'), 'a leitura entra no log');
select testes.autenticar_authenticated('a6700000-0000-4000-8000-000000000005', 'aal2');
select throws_ok($s$ select api.avaliacoes_enfermeira() $s$, '42501', null, 'financeiro não vê avaliações');
select testes.encerrar();
select testes.autenticar_authenticated('a6700000-0000-4000-8000-000000000003', 'aal1');
select throws_ok($s$ select api.avaliacoes_enfermeira() $s$, '42501', null, 'coordenação em AAL1 não vê');
select testes.encerrar();

select * from finish();
rollback;
