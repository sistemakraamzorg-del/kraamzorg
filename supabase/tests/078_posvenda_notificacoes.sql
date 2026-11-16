-- 0078 (R6, frente F8): notificações por área (ação 46), envio automático da
-- pesquisa (ação 47) e todas as respostas da pesquisa (ação 48).
-- ESCRITO, NÃO RODADO nesta sessão (a etapa seguinte roda o pgTAP).
begin;
select plan(58);

insert into auth.users (id, email) values
  ('a7800000-0000-4000-8000-000000000001', 'comercial.p78@exemplo.invalid'),
  ('a7800000-0000-4000-8000-000000000002', 'coordenacao.p78@exemplo.invalid'),
  ('a7800000-0000-4000-8000-000000000003', 'financeiro.p78@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a7800000-0000-4000-8000-000000000001', 'Comercial Teste 078',   'comercial.p78@exemplo.invalid', true),
  ('a7800000-0000-4000-8000-000000000002', 'Coordenação Teste 078', 'coordenacao.p78@exemplo.invalid', true),
  ('a7800000-0000-4000-8000-000000000003', 'Financeiro Teste 078',  'financeiro.p78@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a7800000-0000-4000-8000-000000000001', 'comercial'),
  ('a7800000-0000-4000-8000-000000000002', 'coordenacao'),
  ('a7800000-0000-4000-8000-000000000003', 'financeiro');

-- os valores da migration, para o teste não depender do que o seed gravou
insert into parametro (chave, valor) values
  ('pesquisa_envio_automatico', 'true'),
  ('whatsapp_canal_agente', '"uazapi"'),
  ('notificacao_areas', '[
     {"chave": "clinico", "rotulo": "Alertas clínicos", "clinica": true, "links": ["/alertas-clinicos", "/conversas", "/transferencias", "/ocorrencias"]},
     {"chave": "comercial", "rotulo": "Comercial", "links": ["/pipeline", "/sessoes-venda"]},
     {"chave": "financeiro", "rotulo": "Financeiro", "links": ["/financeiro", "/cobrancas"]},
     {"chave": "torta", "rotulo": "Marca mal escrita", "clinica": "sim", "links": ["/torta"]}
   ]')
on conflict (chave) do update set valor = excluded.valor;

-- =============================================================================
-- Ação 46: a área de cada aviso
-- =============================================================================
select is(privado.notificacao_area('/pipeline', 'normal'), 'comercial', 'link da área vira a área');
select is(privado.notificacao_area('/cobrancas/abc?x=1', 'alta'), 'financeiro', 'link de dentro da área também');
select is(privado.notificacao_area('/pipelines', 'normal'), null, 'começo parecido não é a mesma tela: sem área');
select is(privado.notificacao_area('/pipeline', 'maxima'), null, 'prioridade máxima nunca tem área: não se desliga');
select is(privado.notificacao_area(null, 'normal'), null, 'aviso sem link fica sem área');
select is(privado.notificacao_area('/alertas-clinicos?alerta=1', 'alta'), null, 'alerta clínico fica sem área');
select is(privado.notificacao_area('/conversas/abc', 'alta'), null, 'aviso de transferência (saúde) fica sem área');
select is(privado.notificacao_area('/familias/abc', 'alta'), null, 'link fora de qualquer área fica sem área');
select is(privado.notificacao_area('/torta', 'normal'), null, 'marca de clínica mal escrita conta como clínica');
select is(privado.notificacao_area('/alertas-clinicos', 'normal'), null,
  'o link real do alerta do checklist (0023), mesmo com prioridade normal, fica sem área');

select is(privado.notificacao_area('/ocorrencias/abc', 'alta'), null,
  'ocorrência (pode ser intercorrência) fica sem área: não se desliga');
select is((select automatica from privado.transicao_permitida
            where maquina = 'p4' and de = 'protocolo_ultimo_dia_concluido' and para = 'pesquisa_enviada'),
  true, 'o sistema pode andar o pipeline 4 para pesquisa enviada (senão o registro do envio seria recusado)');

-- uma origem por tipo, pelo gatilho
insert into notificacao (id, papel, prioridade, titulo, link) values
  ('b7800000-0000-4000-8000-000000000001', 'financeiro', 'normal', 'Aviso financeiro 078', '/cobrancas'),
  ('b7800000-0000-4000-8000-000000000002', 'coordenacao', 'maxima', 'Alerta clínico imediato 078', '/alertas-clinicos?alerta=1'),
  ('b7800000-0000-4000-8000-000000000003', 'comercial', 'alta', 'handoff_aviso_reenviado', '/conversas/abc'),
  ('b7800000-0000-4000-8000-000000000004', 'comercial', 'normal', 'Aviso comercial 078', '/pipeline'),
  ('b7800000-0000-4000-8000-000000000005', 'diretoria', 'alta', 'agente_n8n_tabela_inesperada', null);
insert into notificacao (id, papel, prioridade, titulo, link, area) values
  ('b7800000-0000-4000-8000-000000000006', 'comercial', 'normal', 'Área clínica forçada 078', '/pipeline', 'clinico'),
  ('b7800000-0000-4000-8000-000000000007', 'comercial', 'maxima', 'Área forçada em máxima 078', '/pipeline', 'comercial');
select is((select area from notificacao where id = 'b7800000-0000-4000-8000-000000000001'), 'financeiro', 'gatilho: aviso financeiro ganha a área');
select is((select area from notificacao where id = 'b7800000-0000-4000-8000-000000000002'), null, 'gatilho: alerta clínico fica sem área');
select is((select area from notificacao where id = 'b7800000-0000-4000-8000-000000000003'), null, 'gatilho: aviso de transferência fica sem área');
select is((select area from notificacao where id = 'b7800000-0000-4000-8000-000000000005'), null, 'gatilho: aviso do sistema sem link fica sem área');
select is((select area from notificacao where id = 'b7800000-0000-4000-8000-000000000006'), null, 'gatilho: área clínica informada por quem insere não vale');
select is((select area from notificacao where id = 'b7800000-0000-4000-8000-000000000007'), null, 'gatilho: prioridade máxima perde a área informada');

-- preferência por pessoa
select testes.autenticar_authenticated('a7800000-0000-4000-8000-000000000001', 'aal1');
select is(jsonb_array_length(api.minhas_preferencias_notificacao()), 4, 'a pessoa vê as áreas cadastradas');
select ok((select bool_and((a ->> 'ativa')::boolean) from jsonb_array_elements(api.minhas_preferencias_notificacao()) a),
  'sem linha gravada, tudo ligado');
select lives_ok($s$ select api.definir_preferencia_notificacao('comercial', false) $s$, 'a pessoa desliga uma área comum');
select throws_ok($s$ select api.definir_preferencia_notificacao('clinico', false) $s$,
  'P0001', null, 'área clínica não se desliga');
select throws_ok($s$ select api.definir_preferencia_notificacao('torta', false) $s$,
  'P0001', null, 'marca de clínica mal escrita também não se desliga');
select throws_ok($s$ select api.definir_preferencia_notificacao('inventada', false) $s$,
  'P0001', null, 'área que não existe é recusada');
select throws_ok($s$ insert into notificacao_preferencia (usuario_id, area, ativa)
                     values ('a7800000-0000-4000-8000-000000000001', 'clinico', false) $s$,
  'P0001', null, 'gravação direta de área clínica desligada também é recusada pelo banco');
select throws_ok($s$ insert into notificacao_preferencia (usuario_id, area, ativa)
                     values ('a7800000-0000-4000-8000-000000000003', 'financeiro', false) $s$,
  '42501', null, 'ninguém grava a preferência de outra pessoa');
select is((select count(*)::integer from notificacao_preferencia), 1, 'a pessoa lê só a própria linha');
select is((select criado_por from notificacao_preferencia), 'a7800000-0000-4000-8000-000000000001'::uuid,
  'a preferência guarda quem a criou (coluna padrão do PRD 5.2)');
-- a central é select direto em notificacao (RLS da 0007); o app tira as áreas desligadas pela coluna area
select is((select area from notificacao where titulo = 'Aviso comercial 078'), 'comercial',
  'a pessoa lê a área do aviso que pode ver: é por ela que a tela esconde o que foi desligado');
reset role;

select testes.autenticar_authenticated('a7800000-0000-4000-8000-000000000003', 'aal2');
select is((select count(*)::integer from notificacao_preferencia), 0, 'outra pessoa não lê a preferência alheia');
reset role;

select testes.autenticar_service_role();
select is(public.notificacao_area_ligada('a7800000-0000-4000-8000-000000000001', 'comercial'), false, 'despacho: área desligada pela pessoa');
select is(public.notificacao_area_ligada('a7800000-0000-4000-8000-000000000001', 'clinico'), true, 'despacho: área clínica sempre ligada');
select is(public.notificacao_area_ligada('a7800000-0000-4000-8000-000000000001', null), true, 'despacho: aviso sem área sempre sai');
reset role;

-- o piso clínico não mora no parâmetro: alguém tira a marca de clínica e leva
-- o link do alerta clínico para uma área comum, pela tela de Configurações
update parametro set valor = '[
     {"chave": "clinico", "rotulo": "Alertas clínicos", "links": ["/conversas"]},
     {"chave": "comercial", "rotulo": "Comercial", "links": ["/pipeline", "/alertas-clinicos", "/ocorrencias", "/familias"]},
     {"chave": "financeiro", "rotulo": "Financeiro", "links": ["/financeiro", "/cobrancas"]}
   ]' where chave = 'notificacao_areas';
select is(privado.notificacao_area('/alertas-clinicos', 'normal'), null,
  'parâmetro adulterado: o link do alerta clínico continua sem área, mesmo movido para uma área comum');
select is(privado.notificacao_area('/ocorrencias/abc', 'alta'), null,
  'parâmetro adulterado: ocorrência continua sem área');
select is(privado.notificacao_area('/familias/abc', 'alta'), null,
  'parâmetro adulterado: aviso que aponta para a ficha da família continua sem área');
select is(privado.notificacao_area('/pipeline', 'normal'), 'comercial',
  'parâmetro adulterado: a área comum continua valendo para os links dela');
select testes.autenticar_authenticated('a7800000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.definir_preferencia_notificacao('clinico', false) $s$,
  'P0001', null, 'parâmetro adulterado: a área clínica sem a marca continua sem poder ser desligada');
reset role;

-- =============================================================================
-- Ações 47 e 48: pós-venda
-- =============================================================================
insert into pacote (id, nome, dias) values ('c7800000-0000-4000-8000-000000000001', 'Pacote Teste 078', 2);
insert into pacote_versao (id, pacote_id, valor_centavos, horas_por_visita, vigencia_inicio)
  values ('c7800000-0000-4000-8000-000000000002', 'c7800000-0000-4000-8000-000000000001', 100, 6, '2020-01-01');

create function testes.caso78(p_n integer, p_estado text default 'normal') returns uuid language plpgsql as $$
declare
  v_s   text := lpad(p_n::text, 2, '0');
  v_fam uuid := ('d7800000-0000-4000-8000-0000000001' || v_s)::uuid;
  v_ac  uuid := ('d7800000-0000-4000-8000-0000000002' || v_s)::uuid;
  v_pv  uuid := ('d7800000-0000-4000-8000-0000000003' || v_s)::uuid;
begin
  insert into familia (id, nome_exibicao, dpp, data_nascimento, data_alta, estado_sensivel)
    values (v_fam, 'Família Teste 078 ' || v_s, current_date - 30, current_date - 12, current_date - 10, p_estado::estado_sensivel);
  insert into pessoa (familia_id, papel, nome, telefone_e164, contato_principal)
    values (v_fam, 'mae', 'Marina Teste 078 ' || v_s, '+551190078' || lpad(p_n::text, 4, '0'), true);
  insert into conversa (familia_id, telefone_e164, iniciada_por, ultima_entrada_em)
    values (v_fam, '+551190078' || lpad(p_n::text, 4, '0'), 'cliente', now());
  insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status)
    values (('d7800000-0000-4000-8000-0000000004' || v_s)::uuid, v_fam, 'c7800000-0000-4000-8000-000000000002', 100, 'teste', 'assinado');
  insert into acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, estado, inicio_efetivo)
    values (v_ac, ('d7800000-0000-4000-8000-0000000004' || v_s)::uuid, v_fam, 2, 6, 'em_execucao', current_date - 5);
  -- o gatilho pedir_envio_pesquisa roda aqui: sem rota nem segredo, o pedido falha calado
  insert into pos_venda (id, acompanhamento_id) values (v_pv, v_ac);
  insert into tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload)
    values ('enviar_pesquisa', v_fam, 'coordenacao', 'normal', 'Enviar a pesquisa (teste 078)',
            jsonb_build_object('acao', 'pesquisa', 'pos_venda_id', v_pv));
  return v_pv;
end $$;

update automacao set ativa = true where id = 'pesquisa';
update parametro set valor = '{"inicio":"00:00","fim":"23:59"}' where chave = 'agente_janela_envio';
update mensagem_modelo set status = 'rascunho' where chave = 'pesquisa_convite';

select lives_ok($s$ select testes.caso78(1) $s$, 'o pós-venda nasce mesmo sem a rota interna configurada: o pedido de envio nunca desfaz a transação');

select testes.autenticar_service_role();
select is(public.pesquisa_envio_preparar('d7800000-0000-4000-8000-000000000301') ->> 'motivo', 'texto_nao_aprovado',
  'texto do convite em rascunho não sai sozinho');
reset role;
update mensagem_modelo set status = 'aprovado', aprovado_em = now() where chave = 'pesquisa_convite';

select testes.caso78(2, 'atencao');
select testes.caso78(3);

select testes.autenticar_service_role();
select is(public.pesquisa_envio_preparar('d7800000-0000-4000-8000-000000000302') ->> 'enviar', 'false',
  'família em atenção não recebe a pesquisa automática (categoria marketing)');
create temp table preparo78 as
  select public.pesquisa_envio_preparar('d7800000-0000-4000-8000-000000000303') as r;
select is((select r ->> 'enviar' from preparo78), 'true', 'família em normal, texto aprovado: o envio é preparado');
select is(public.pesquisa_envio_preparar('d7800000-0000-4000-8000-000000000303') ->> 'motivo', 'ja_tentado',
  'uma tentativa automática por pós-venda: a segunda chamada não prepara de novo');
reset role;

-- o freio sobe entre o preparo e o envio: a reconsulta barra
update familia set estado_sensivel = 'bloqueio_total' where id = 'd7800000-0000-4000-8000-000000000103';
select testes.autenticar_service_role();
select is(public.pesquisa_envio_liberado((select (r ->> 'execucao_id')::uuid from preparo78)) ->> 'pode', 'false',
  'o freio é reconsultado no instante de sair e barra o envio');
select lives_ok($s$ select public.pesquisa_envio_registrar((select (r ->> 'execucao_id')::uuid from preparo78), false, 'freio') $s$,
  'o envio que não saiu é registrado');
reset role;
select is((select count(*)::integer from tarefa t
            where t.tipo = 'enviar_pesquisa' and t.status = 'aberta'
              and t.payload ->> 'pos_venda_id' = 'd7800000-0000-4000-8000-000000000303'),
  1, 'envio barrado: a tarefa humana continua aberta, como reserva');
select is((select pesquisa_token_hash from pos_venda where id = 'd7800000-0000-4000-8000-000000000303'), null,
  'envio barrado: o link gerado deixa de valer');

-- ninguém além do servidor chama as funções do envio
select testes.autenticar_authenticated('a7800000-0000-4000-8000-000000000002', 'aal2');
select throws_ok($s$ select public.pesquisa_envio_preparar('d7800000-0000-4000-8000-000000000301') $s$,
  '42501', null, 'usuário logado não chama o preparo do envio automático');
reset role;

-- o caminho feliz: preparado, enviado e registrado
select testes.caso78(4);
select testes.autenticar_service_role();
create temp table preparo78b as
  select public.pesquisa_envio_preparar('d7800000-0000-4000-8000-000000000304') as r;
reset role;
-- o motor de automações (pg_cron, a cada 5 minutos) roda entre o preparo e o
-- registro, enquanto a rota do app ainda está enviando: não pode fechar a reserva
select lives_ok($s$ select privado.processar_automacoes() $s$, 'o motor de automações roda no meio do envio');
select is((select status::text from automacao_execucao where id = (select (r ->> 'execucao_id')::uuid from preparo78b)),
  'agendada', 'o motor não marca como executada a reserva de um envio em andamento');
select testes.autenticar_service_role();
select is(public.pesquisa_envio_liberado((select (r ->> 'execucao_id')::uuid from preparo78b)) ->> 'pode', 'true',
  'depois do motor, a reconsulta do freio ainda libera o envio');
select is(public.pesquisa_envio_registrar((select (r ->> 'execucao_id')::uuid from preparo78b), true) ->> 'enviado', 'true',
  'envio que saiu é registrado como enviado');
reset role;
select ok((select status = 'executada' and agendada_para < 'infinity'::timestamptz from automacao_execucao
            where id = (select (r ->> 'execucao_id')::uuid from preparo78b)),
  'registrado o envio, a execução fica executada e com a data real');
select is((select estagio::text from pos_venda where id = 'd7800000-0000-4000-8000-000000000304'), 'pesquisa_enviada',
  'envio que saiu anda o pipeline 4 para pesquisa enviada');
select is((select count(*)::integer from tarefa t
            where t.tipo = 'enviar_pesquisa' and t.status = 'concluida'
              and t.payload ->> 'pos_venda_id' = 'd7800000-0000-4000-8000-000000000304'),
  1, 'envio que saiu conclui a tarefa humana');
select ok(not exists (select 1 from mensagem m join conversa c on c.id = m.conversa_id
                       where c.familia_id = 'd7800000-0000-4000-8000-000000000104'
                         and m.conteudo like '%' || (select r ->> 'token' from preparo78b) || '%'),
  'a mensagem gravada na conversa não traz o token do link');

-- ação 48: todas as respostas, só coordenação e diretoria
update pos_venda set respostas = '{"destaque": "Tudo certo.", "pergunta_antiga": "Sim"}', pesquisa_respondida_em = now()
 where id = 'd7800000-0000-4000-8000-000000000304';
select testes.autenticar_authenticated('a7800000-0000-4000-8000-000000000002', 'aal2');
select is(api.respostas_pos_venda('d7800000-0000-4000-8000-000000000304') -> 'respostas' ->> 'pergunta_antiga', 'Sim',
  'a coordenação lê todas as respostas, inclusive a de pergunta que saiu do formulário');
reset role;
select testes.autenticar_authenticated('a7800000-0000-4000-8000-000000000001', 'aal2');
select throws_ok($s$ select api.respostas_pos_venda('d7800000-0000-4000-8000-000000000304') $s$,
  '42501', null, 'comercial não lê as respostas da pesquisa');
reset role;

select * from finish();
rollback;
