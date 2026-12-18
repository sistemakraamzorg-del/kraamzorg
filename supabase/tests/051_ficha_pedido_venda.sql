-- =============================================================================
-- supabase/tests/051_ficha_pedido_venda.sql
--
-- Migration 0051_ficha_pedido_venda (ficha de pedido de venda):
--   1. Estrutura: colunas, auditoria, transições, parâmetros, modelo.
--   2. api.gerar_link_ficha_pedido: P1 direto para ganho, gestante e
--      presenteador criados, contrato com ficha, recusas.
--   3. Formulário com a ficha: abrir devolve os pacotes, enviar valida a
--      ficha antes de consumir o token, grava estado civil, profissão, DPP e
--      recalcula o contrato (Pix com desconto, cartão em até N vezes).
--   4. Pedido: leitura com CPF mascarado, revisão, aprovação, etapa e
--      dados do contrato.
--   5. Cobrança antes da assinatura: pago antes de assinar não realiza a
--      venda; a assinatura realiza (nota pendente, P2 pagamento_confirmado,
--      tarefa).
--   6. Privilégios.
--
-- Só dado sintético, criado aqui e desfeito no rollback. DPPs perto de hoje
-- (a ficha aceita de hoje menos 60 a hoje mais 300 dias), telefones próprios.
-- =============================================================================

begin;

select plan(72);

-- -----------------------------------------------------------------------------
-- 0. Preparação
-- -----------------------------------------------------------------------------

insert into auth.users (id, email) values
  ('a5100000-0000-4000-8000-000000000001', 'comercial.ficha@exemplo.invalid'),
  ('a5100000-0000-4000-8000-000000000002', 'enfermeira.ficha@exemplo.invalid'),
  ('a5100000-0000-4000-8000-000000000003', 'diretoria.ficha@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a5100000-0000-4000-8000-000000000001', 'Perfil Teste Comercial Ficha', 'comercial.ficha@exemplo.invalid', true),
  ('a5100000-0000-4000-8000-000000000002', 'Perfil Teste Enfermeira Ficha', 'enfermeira.ficha@exemplo.invalid', true),
  ('a5100000-0000-4000-8000-000000000003', 'Perfil Teste Diretoria Ficha', 'diretoria.ficha@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a5100000-0000-4000-8000-000000000001', 'comercial'),
  ('a5100000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a5100000-0000-4000-8000-000000000003', 'diretoria');

insert into parametro (chave, valor) values
  ('formulario_contrato', '{"validade_horas":72,"duracao_minutos":3,"tentativas_max":10,"tentativas_janela_minutos":15}'),
  ('termo_lgpd_contrato_versao', '"lgpd-teste-1"'),
  ('contrato_template_versao', '"C-11 teste"'),
  ('contrato_kraamzorg', '{"signatario_nome":"Representante Teste","signatario_email":"assina.ficha@exemplo.invalid"}'),
  ('cobranca', '{"vencimento_dias":3,"descricao_item":"Cuidado domiciliar pós-parto"}'),
  ('ficha_pedido', '{"pix_desconto_pct": 5}')
on conflict (chave) do update set valor = excluded.valor;
update automacao set ativa = true where id in ('pos_assinatura', 'pagamento_confirmado');
insert into mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('link_pagamento', 'whatsapp', 'familia', 'Aqui está o link de pagamento: {link}.', array['link'], 'rascunho'),
  ('pagamento_confirmado', 'whatsapp', 'familia', 'Pagamento confirmado, {nome}.', array['nome'], 'rascunho'),
  ('pagamento_confirmado_34s', 'whatsapp', 'familia', 'Pagamento confirmado, {nome}. {semanas} semanas.', array['nome','semanas'], 'rascunho')
on conflict (chave) do update set texto = excluded.texto;

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

-- pacotes próprios, vigentes desde ontem
insert into pacote (id, nome, dias, gemelar, ordem, ativo) values
  ('95100000-0000-4000-8000-000000000001', 'Pacote Teste Ficha Seis', 6, false, 90, true),
  ('95100000-0000-4000-8000-000000000002', 'Pacote Teste Ficha Doze', 12, false, 91, true);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, parcelas_max_sem_juros, vigencia_inicio) values
  ('96100000-0000-4000-8000-000000000001', '95100000-0000-4000-8000-000000000001', 390000, 3, 4, current_date - 1),
  ('96100000-0000-4000-8000-000000000002', '95100000-0000-4000-8000-000000000002', 810000, 3, 4, current_date - 1);

insert into cidade (id, nome, uf, atendida, requer_confirmacao, taxa_deslocamento_centavos)
values ('c5190000-0000-4000-8000-000000000001', 'Cidade Teste Ficha', 'SP', true, false, 35000);

insert into familia (id, nome_exibicao, dpp, estado_sensivel, cidade_id) values
  ('c5100000-0000-4000-8000-000000000001', 'Família Teste Ficha',    current_date + 60, 'normal', 'c5190000-0000-4000-8000-000000000001'),
  ('c5100000-0000-4000-8000-000000000002', 'Família Teste Sem Mae',  current_date + 70, 'normal', null),
  ('c5100000-0000-4000-8000-000000000003', 'Família Teste Freio',    current_date + 80, 'bloqueio_total', null);
insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal) values
  ('d5100000-0000-4000-8000-000000000001', 'c5100000-0000-4000-8000-000000000001', 'mae', 'Bruna Teste Ficha', '+5511900005101', true),
  ('d5100000-0000-4000-8000-000000000003', 'c5100000-0000-4000-8000-000000000003', 'mae', 'Carla Teste Freio', '+5511900005103', true);
insert into oportunidade (id, familia_id, pipeline, estagio_p1, estagio_p2, desconto_pct, responsavel_id, plano_interesse_pacote_id) values
  ('e5100000-0000-4000-8000-000000000001', 'c5100000-0000-4000-8000-000000000001', 1, 'qualificado', null, 0,
   'a5100000-0000-4000-8000-000000000001', '95100000-0000-4000-8000-000000000002'),
  ('e5100000-0000-4000-8000-000000000002', 'c5100000-0000-4000-8000-000000000002', 1, 'novo', null, 0, null, null),
  ('e5100000-0000-4000-8000-000000000003', 'c5100000-0000-4000-8000-000000000003', 1, 'qualificado', null, 0, null, null);


-- -----------------------------------------------------------------------------
-- 1. Estrutura
-- -----------------------------------------------------------------------------

select has_column('public', 'contrato', 'ficha', 'contrato.ficha existe');
select has_column('public', 'contrato', 'condicoes_especiais', 'contrato.condicoes_especiais existe');
select has_column('public', 'pessoa_dados_contrato', 'estado_civil', 'pessoa_dados_contrato.estado_civil existe');
select is((select count(*)::integer from privado.auditoria_coluna_sensivel
           where (entidade, coluna) in (('pessoa_dados_contrato', 'estado_civil'), ('pessoa_dados_contrato', 'profissao'),
                                        ('contrato', 'condicoes_especiais'))),
  3, 'estado civil, profissão e condições especiais auditados como sensíveis');
select is((select count(*)::integer from privado.transicao_permitida
           where maquina = 'p2' and para = 'ganho' and not automatica and papel_minimo = 'comercial'
             and de in ('novo', 'em_conversa_ia', 'qualificado', 'sessao_venda_agendada', 'sessao_venda_realizada', 'nutricao')),
  6, 'seis estágios do P1 levam direto ao pedido de venda (ganho), manual e comercial');
select is((select valor ->> 'aprovado' from parametro where chave = 'contrato_modelo'), 'true',
  'modelo de contrato aprovado pela Kraamzorg (0150)');
select ok((select valor::text !~ '[—–]' from parametro where chave = 'contrato_modelo'),
  'modelo de contrato sem travessão nem meia-risca');
select ok((select valor::text !~ '[0-9]{3}\.[0-9]{3}\.[0-9]{3}-[0-9]{2}' from parametro where chave = 'contrato_modelo'),
  'modelo de contrato sem CPF');
select ok((select valor::text like '%{total_extenso}%{dias_extenso}%{horas_por_visita_hm}%' from parametro where chave = 'contrato_modelo'),
  '0058: valor e dias por extenso e carga em horas e minutos, como nos modelos da Kraamzorg');


-- -----------------------------------------------------------------------------
-- 2. Link da ficha
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated('a5100000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.gerar_link_ficha_pedido('e5100000-0000-4000-8000-000000000001') $s$, '42501', null,
  'link: comercial em aal1 é recusado');
select testes.encerrar();

select testes.autenticar_authenticated('a5100000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($s$ select api.gerar_link_ficha_pedido('e5100000-0000-4000-8000-000000000001') $s$, '42501', null,
  'link: enfermeira é recusada');
select testes.encerrar();

select testes.autenticar_authenticated('a5100000-0000-4000-8000-000000000001', 'aal2');
select throws_like($s$ select api.gerar_link_ficha_pedido('e5100000-0000-4000-8000-000000000003') $s$,
  'venda:familia_em_estado_sensivel%', 'link: família com freio é recusada');
select throws_like($s$ select api.gerar_link_ficha_pedido('e5100000-0000-4000-8000-000000000002') $s$,
  'venda:sem_gestante%', 'link: família sem gestante e sem nome é recusada');
select throws_like($s$ select api.gerar_link_ficha_pedido('e5100000-0000-4000-8000-000000000001', 'presente') $s$,
  'venda:presente_sem_pagador%', 'link: presente sem quem presenteia é recusado');

insert into t_r values ('link', api.gerar_link_ficha_pedido('e5100000-0000-4000-8000-000000000001'));
select ok((select length(r ->> 'token') >= 40 from t_r where chave = 'link'), 'link: token devolvido uma vez');
select is((select estagio_p2::text from oportunidade where id = 'e5100000-0000-4000-8000-000000000001'), 'ganho',
  'link: P1 qualificado vai direto ao pedido de venda (ganho)');
select is((select pipeline from oportunidade where id = 'e5100000-0000-4000-8000-000000000001'), 2, 'link: oportunidade no pipeline 2');
select ok((select ficha and status = 'aguardando_dados' and modelo = 'padrao'
             and pacote_versao_id = '96100000-0000-4000-8000-000000000002'
           from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'),
  'link: contrato da ficha aguardando dados, com o pacote de interesse como provisório');
select ok(exists (select 1 from tarefa where familia_id = 'c5100000-0000-4000-8000-000000000001'
                  and tipo = 'enviar_formulario_contrato' and payload::text not like '%' || (select r ->> 'token' from t_r where chave = 'link') || '%'),
  'link: tarefa de envio criada, sem o token');

insert into t_r values ('link2', api.gerar_link_ficha_pedido('e5100000-0000-4000-8000-000000000002', 'presente', null,
  'Tio Teste Presenteador', 'Daniela Teste Sem Mae'));
select ok(exists (select 1 from pessoa where familia_id = 'c5100000-0000-4000-8000-000000000002' and papel = 'mae'
                  and nome = 'Daniela Teste Sem Mae'), 'link: gestante criada com o nome dado');
select ok((select k.pagador_pessoa_id = p.id from contrato k join pessoa p on p.familia_id = k.familia_id and p.papel = 'presenteador'
           where k.familia_id = 'c5100000-0000-4000-8000-000000000002'),
  'link: presente cria o presenteador como pagador');
select is((select estagio_p2::text from oportunidade where id = 'e5100000-0000-4000-8000-000000000002'), 'ganho',
  'link: P1 novo (cartão-presente) também vai ao pedido de venda');
select testes.encerrar();


-- -----------------------------------------------------------------------------
-- 3. Formulário com a ficha
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated('a5100000-0000-4000-8000-000000000001', 'aal2');
select throws_ok($s$ select public.formulario_contrato_abrir('x') $s$, '42501', null,
  'formulário: usuário do app não abre o formulário público');
select testes.encerrar();

select testes.autenticar_service_role();
insert into t_r values ('abrir', public.formulario_contrato_abrir((select r ->> 'token' from t_r where chave = 'link'), '203.0.113.51'));
select is((select r ->> 'situacao' from t_r where chave = 'abrir'), 'valido', 'abrir: link válido');
select ok((select jsonb_array_length(r #> '{ficha,pacotes}') >= 2 from t_r where chave = 'abrir'), 'abrir: devolve os pacotes vigentes');
select is((select (r #>> '{ficha,pix_desconto_pct}')::numeric from t_r where chave = 'abrir'), 5::numeric, 'abrir: devolve o desconto do Pix');
select is((select (p ->> 'taxa_centavos')::integer from t_r, jsonb_array_elements(r #> '{ficha,pacotes}') p
           where chave = 'abrir' and p ->> 'pacote_versao_id' = '96100000-0000-4000-8000-000000000001'),
  35000, 'abrir: taxa da cidade por pacote');
select ok((select not (r -> 'gestante' ? 'cpf') and r::text !~ '[0-9]{3}\.[0-9]{3}\.[0-9]{3}' from t_r where chave = 'abrir'),
  'abrir: nunca devolve CPF');

-- ficha errada: corrigir, sem consumir o token
insert into t_r values ('corrigir', public.formulario_contrato_enviar((select r ->> 'token' from t_r where chave = 'link'),
  '{"gestante":{"nome_completo":"Bruna Teste Ficha Completa","cpf":"111.444.777-35","data_nascimento":"1993-02-11","email":"bruna.ficha@exemplo.invalid",
    "endereco":{"cep":"04567-000","logradouro":"Rua Teste da Ficha","numero":"10","bairro":"Moema","cidade":"São Paulo","uf":"SP"}},
    "consentimento":{"aceito":true,"versao":"lgpd-teste-1"},
    "ficha":{"estado_civil":"noiva","profissao":"","dpp":"2001-01-01","pacote_versao_id":"nao-e-uuid","forma_pagamento":"boleto"}}', '203.0.113.51'));
select is((select r ->> 'situacao' from t_r where chave = 'corrigir'), 'corrigir', 'enviar: ficha errada volta para corrigir');
select ok((select r -> 'erros' ?& array['ficha.estado_civil', 'ficha.profissao', 'ficha.dpp', 'ficha.pacote_versao_id', 'ficha.forma_pagamento']
           from t_r where chave = 'corrigir'), 'enviar: cada campo da ficha vem marcado');
select ok((select formulario_token_hash is not null from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'),
  'enviar: ficha errada não consome o token');

insert into t_r values ('enviar', public.formulario_contrato_enviar((select r ->> 'token' from t_r where chave = 'link'),
  jsonb_build_object(
    'gestante', '{"nome_completo":"Bruna Teste Ficha Completa","cpf":"111.444.777-35","data_nascimento":"1993-02-11","email":"bruna.ficha@exemplo.invalid","endereco":{"cep":"04567-000","logradouro":"Rua Teste da Ficha","numero":"10","bairro":"Moema","cidade":"São Paulo","uf":"SP"}}'::jsonb,
    'consentimento', '{"aceito":true,"versao":"lgpd-teste-1"}'::jsonb,
    'ficha', jsonb_build_object('estado_civil', 'casada', 'profissao', 'Arquiteta', 'dpp', (current_date + 45)::text,
                                'pacote_versao_id', '96100000-0000-4000-8000-000000000001', 'forma_pagamento', 'pix')),
  '203.0.113.51'));
select is((select r ->> 'situacao' from t_r where chave = 'enviar'), 'recebido', 'enviar: ficha recebida');
select is((select estado_civil || '/' || profissao from pessoa_dados_contrato where pessoa_id = 'd5100000-0000-4000-8000-000000000001'),
  'casada/Arquiteta', 'enviar: estado civil e profissão gravados');
select is((select dpp from familia where id = 'c5100000-0000-4000-8000-000000000001'), current_date + 45, 'enviar: DPP atualizada');
select is((select row(pacote_versao_id, valor_centavos, desconto_centavos, parcelas, forma_pagamento, taxa_deslocamento_centavos)::text
           from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'),
  row('96100000-0000-4000-8000-000000000001'::uuid, 390000, 19500, 1, 'pix'::text, 35000)::text,
  'enviar: contrato com o pacote escolhido, Pix com 5% e uma parcela');
select is((select pagamento_preferido from oportunidade where id = 'e5100000-0000-4000-8000-000000000001'), 'pix',
  'enviar: forma espelhada na oportunidade');
select ok(exists (select 1 from notificacao where link = '/familias/c5100000-0000-4000-8000-000000000001/pedido'),
  'enviar: o aviso aponta para a tela do pedido');
select testes.encerrar();
select ok(not exists (select 1 from log_auditoria
                      where coalesce(valor_antes::text, '') || coalesce(valor_depois::text, '') ~ 'Arquiteta'),
  'enviar: profissão nunca em claro no log');


-- -----------------------------------------------------------------------------
-- 4. Pedido: leitura, revisão, aprovação
-- -----------------------------------------------------------------------------

select testes.autenticar_authenticated('a5100000-0000-4000-8000-000000000001', 'aal2');
insert into t_r values ('pedido', api.pedido_venda('c5100000-0000-4000-8000-000000000001'));
select is((select r #>> '{contrato,etapa}' from t_r where chave = 'pedido'), 'aguardando_aprovacao', 'pedido: ficha recebida aguarda aprovação');
select is((select r #>> '{ficha,contratante,cpf}' from t_r where chave = 'pedido'), '***.444.777-**', 'pedido: CPF mascarado');
select is((select r #>> '{ficha,contratante,estado_civil}' from t_r where chave = 'pedido'), 'casada', 'pedido: estado civil na revisão');
select testes.encerrar();
select ok(exists (select 1 from log_auditoria where acao = 'leitura' and entidade = 'pessoa_dados_contrato'
                  and entidade_id = 'd5100000-0000-4000-8000-000000000001'),
  'pedido: a leitura dos dados de contrato fica no log');
select testes.autenticar_authenticated('a5100000-0000-4000-8000-000000000001', 'aal2');
select throws_like($s$ select api.dados_para_contrato((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001')) $s$,
  'venda:pedido_sem_aprovacao%', 'pedido: o contrato não sai sem aprovação');

select throws_like($s$ select api.revisar_pedido_venda((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'),
  '96100000-0000-4000-8000-000000000001', 'cartao', 'padrao', 35000, null, null, null) $s$,
  'venda:revisao_sem_motivo%', 'revisão: sem motivo é recusada');
select throws_like($s$ select api.revisar_pedido_venda((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'),
  '96100000-0000-4000-8000-000000000001', 'cartao', 'padrao', 35000, null, 'Entrada — resto depois', 'teste') $s$,
  'venda:condicoes_com_travessao%', 'revisão: condição com travessão é recusada');

select is(api.aprovar_pedido_venda((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001')) ->> 'ja_aprovado',
  'false', 'aprovação: registrada');
insert into t_r values ('revisao', api.revisar_pedido_venda((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'),
  '96100000-0000-4000-8000-000000000001', 'cartao', 'extensao', 17500, 10000, 'Taxa pela metade combinada com a família.', 'Família pediu cartão'));
select is((select row(forma_pagamento, parcelas, modelo, taxa_deslocamento_centavos, desconto_centavos)::text
           from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'),
  row('cartao'::text, 4, 'extensao'::text, 17500, 10000)::text, 'revisão: cartão em até 4x (do pacote), extensão, taxa e desconto editados');
select ok((select aprovado_em is null from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'),
  'revisão: apaga a aprovação');
select is((select (r #>> '{conta,total_centavos}')::integer from t_r where chave = 'revisao'), 390000 - 10000 + 17500, 'revisão: conta refeita');
select testes.encerrar();
select ok(not exists (select 1 from log_auditoria where coalesce(valor_depois::text, '') like '%Taxa pela metade%'),
  'revisão: condição especial nunca em claro no log');
select testes.autenticar_authenticated('a5100000-0000-4000-8000-000000000001', 'aal2');

select throws_like($s$ select api.aprovar_pedido_venda((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001')) $s$,
  'venda:pedido_precisa_diretoria%', 'aprovação: desconto e taxa fora da tabela, o comercial não aprova sozinho (0056)');
select testes.encerrar();
select testes.autenticar_authenticated('a5100000-0000-4000-8000-000000000003', 'aal2');
select is(api.aprovar_pedido_venda((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001')) ->> 'ja_aprovado',
  'false', 'aprovação: fora da tabela, a diretoria aprova depois da revisão');
select testes.encerrar();
select testes.autenticar_authenticated('a5100000-0000-4000-8000-000000000001', 'aal2');
select is(api.aprovar_pedido_venda((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001')) ->> 'ja_aprovado',
  'true', 'aprovação: idempotente');
insert into t_r values ('dados', api.dados_para_contrato((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001')));
select is((select r #>> '{contrato,modelo}' || '/' || (r #>> '{contrato,forma_pagamento}') || '/' || (r #>> '{contratante,profissao}')
           from t_r where chave = 'dados'), 'extensao/cartao/Arquiteta', 'dados do contrato: modelo, forma e qualificação');
select is((select r #>> '{contrato,condicoes_especiais}' from t_r where chave = 'dados'), 'Taxa pela metade combinada com a família.',
  'dados do contrato: condições especiais');


-- -----------------------------------------------------------------------------
-- 5. Contrato e cobrança juntos; pago antes de assinar
-- -----------------------------------------------------------------------------

select is(api.registrar_contrato_gerado((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'),
  'contratos/' || (select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001') || '.pdf', repeat('c', 64)) ->> 'status',
  'gerado', 'contrato gerado depois da aprovação');
select throws_like($s$ select api.revisar_pedido_venda((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'),
  '96100000-0000-4000-8000-000000000001', 'pix', 'padrao', 0, null, null, 'tarde') $s$,
  'venda:pedido_fora_de_revisao%', 'revisão: recusada depois de gerar o contrato');
select ok(api.reservar_envio_contrato((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001')) ->> 'ok' = 'true',
  'envio reservado');
select is(api.concluir_envio_contrato((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001'), 'doc-ficha-00001') ->> 'status',
  'enviado', 'contrato enviado');

insert into t_r values ('cobranca', api.pedido_cobranca((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001')));
select is((select (r ->> 'valor_centavos')::integer from t_r where chave = 'cobranca'), 390000 - 10000 + 17500,
  'cobrança: nasce antes da assinatura, com o total do pedido');
select is((select (r ->> 'parcelas')::integer from t_r where chave = 'cobranca'), 4, 'cobrança: cartão em até 4x');
select is(api.pedido_cobranca((select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001')) ->> 'cobranca_id',
  (select r ->> 'cobranca_id' from t_r where chave = 'cobranca'), 'cobrança: idempotente');
select is(api.pedido_registrar_link((select (r ->> 'cobranca_id')::uuid from t_r where chave = 'cobranca'),
  'https://checkout.exemplo.invalid/ficha-1', 'slug-ficha-1') ->> 'ok', 'true', 'cobrança: link registrado pelo comercial');
select testes.encerrar();

select testes.autenticar_service_role();
insert into t_r values ('baixa', public.cobranca_baixar((select r ->> 'cobranca_id' from t_r where chave = 'cobranca'),
  397500, 4, 'credit_card', 'nsu-ficha-1', 'slug-ficha-1', null));
select is((select r ->> 'aguardando_assinatura' from t_r where chave = 'baixa'), 'true', 'pago antes de assinar: baixa fica, venda espera');
select ok(not exists (select 1 from nota_fiscal where cobranca_id = (select (r ->> 'cobranca_id')::uuid from t_r where chave = 'cobranca')),
  'pago antes de assinar: a nota fiscal não entra na fila');
select is((select estagio_p2::text from oportunidade where id = 'e5100000-0000-4000-8000-000000000001'), 'aguardando_assinatura',
  'pago antes de assinar: o P2 não chega a venda realizada');

select is(public.contrato_registrar_assinatura('doc-ficha-00001',
  'contratos/' || (select id from contrato where familia_id = 'c5100000-0000-4000-8000-000000000001') || '-assinado.pdf') ->> 'mudou',
  'true', 'assinatura registrada');
select is((select estagio_p2::text from oportunidade where id = 'e5100000-0000-4000-8000-000000000001'), 'pagamento_confirmado',
  'assinado e pago: venda realizada (pagamento_confirmado)');
select ok(exists (select 1 from nota_fiscal where status = 'pendente'
                  and cobranca_id = (select (r ->> 'cobranca_id')::uuid from t_r where chave = 'cobranca')),
  'assinado e pago: nota fiscal pendente');
select ok(exists (select 1 from tarefa where familia_id = 'c5100000-0000-4000-8000-000000000001'
                  and payload ->> 'acao' = 'pagamento_confirmado'),
  'assinado e pago: tarefa de avisar a família');
select testes.encerrar();


-- -----------------------------------------------------------------------------
-- 6. Privilégios
-- -----------------------------------------------------------------------------

select ok(not has_function_privilege('service_role', 'privado.formulario_contrato_enviar(text, jsonb, text)', 'execute'),
  'privilégio: a base do formulário em privado não é executável');
select ok(not has_function_privilege('anon', 'public.formulario_contrato_enviar(text, jsonb, text)', 'execute')
          and has_function_privilege('service_role', 'public.formulario_contrato_enviar(text, jsonb, text)', 'execute'),
  'privilégio: o invólucro público só para service_role');

select * from finish();
rollback;
