-- 0089 (R6c, ação 59): caixa de solicitações do suporte. Estados, quem vê, quem
-- muda o estado, histórico que só cresce, avisos sem o texto e auditoria.
begin;
select plan(95);

insert into auth.users (id, email) values
  ('a8900000-0000-4000-8000-000000000001', 'comercial.p89@exemplo.invalid'),
  ('a8900000-0000-4000-8000-000000000002', 'comercial2.p89@exemplo.invalid'),
  ('a8900000-0000-4000-8000-000000000003', 'financeiro.p89@exemplo.invalid'),
  ('a8900000-0000-4000-8000-000000000004', 'marketing.p89@exemplo.invalid'),
  ('a8900000-0000-4000-8000-000000000005', 'coordenacao.p89@exemplo.invalid'),
  ('a8900000-0000-4000-8000-000000000006', 'diretoria.p89@exemplo.invalid'),
  ('a8900000-0000-4000-8000-000000000007', 'enfermeira.p89@exemplo.invalid'),
  ('a8900000-0000-4000-8000-000000000008', 'contadora.p89@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a8900000-0000-4000-8000-000000000001', 'Comercial Teste 089',   'comercial.p89@exemplo.invalid', true),
  ('a8900000-0000-4000-8000-000000000002', 'Comercial Dois 089',    'comercial2.p89@exemplo.invalid', true),
  ('a8900000-0000-4000-8000-000000000003', 'Financeiro Teste 089',  'financeiro.p89@exemplo.invalid', true),
  ('a8900000-0000-4000-8000-000000000004', 'Marketing Teste 089',   'marketing.p89@exemplo.invalid', true),
  ('a8900000-0000-4000-8000-000000000005', 'Coordenação Teste 089', 'coordenacao.p89@exemplo.invalid', true),
  ('a8900000-0000-4000-8000-000000000006', 'Diretoria Teste 089',   'diretoria.p89@exemplo.invalid', true),
  ('a8900000-0000-4000-8000-000000000007', 'Enfermeira Teste 089',  'enfermeira.p89@exemplo.invalid', true),
  ('a8900000-0000-4000-8000-000000000008', 'Contadora Teste 089',   'contadora.p89@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a8900000-0000-4000-8000-000000000001', 'comercial'),
  ('a8900000-0000-4000-8000-000000000002', 'comercial'),
  ('a8900000-0000-4000-8000-000000000003', 'financeiro'),
  ('a8900000-0000-4000-8000-000000000004', 'marketing'),
  ('a8900000-0000-4000-8000-000000000005', 'coordenacao'),
  ('a8900000-0000-4000-8000-000000000006', 'diretoria'),
  ('a8900000-0000-4000-8000-000000000007', 'enfermeira'),
  ('a8900000-0000-4000-8000-000000000008', 'contadora');

-- =============================================================================
-- Tipos, parâmetro e o que o banco expõe
-- =============================================================================
select is(
  (select array_agg(e.enumlabel::text order by e.enumsortorder) from pg_enum e
    where e.enumtypid = 'public.estado_solicitacao_suporte'::regtype),
  array['aberta', 'aguardando', 'resolvida'], 'o estado é um enum de três valores');
select is(
  (select array_agg(e.enumlabel::text order by e.enumsortorder) from pg_enum e
    where e.enumtypid = 'public.prioridade_solicitacao_suporte'::regtype),
  array['baixa', 'normal', 'alta'], 'a prioridade é um enum de três valores');
select is((select jsonb_typeof(valor) from parametro where chave = 'solicitacoes_suporte'), 'object',
  'limites e textos dos avisos moram em parametro.solicitacoes_suporte');
select ok(not has_function_privilege('anon', 'api.abrir_solicitacao_suporte(text, text, text, public.prioridade_solicitacao_suporte)', 'execute')
      and not has_function_privilege('anon', 'api.solicitacoes_suporte(public.estado_solicitacao_suporte)', 'execute'),
  'anon não executa as funções da caixa');
select ok(has_function_privilege('authenticated', 'api.comentar_solicitacao_suporte(uuid, text)', 'execute')
      and not has_function_privilege('authenticated', 'privado.solicitacao_avisar(uuid, text)', 'execute'),
  'authenticated executa só as funções de api, nunca as de apoio');
select is(
  (select count(*)::integer from pg_trigger g
    where g.tgrelid in ('public.solicitacao_suporte'::regclass, 'public.solicitacao_suporte_comentario'::regclass)
      and g.tgfoid = 'privado.auditar()'::regprocedure),
  2, 'as duas tabelas têm o gatilho de auditoria');
select ok(
  has_table_privilege('authenticated', 'public.solicitacao_suporte', 'select')
  and not has_table_privilege('authenticated', 'public.solicitacao_suporte', 'insert')
  and not has_table_privilege('authenticated', 'public.solicitacao_suporte', 'update')
  and not has_table_privilege('authenticated', 'public.solicitacao_suporte', 'delete')
  and not has_table_privilege('authenticated', 'public.solicitacao_suporte_comentario', 'insert')
  and not has_table_privilege('authenticated', 'public.solicitacao_suporte_comentario', 'update')
  and not has_table_privilege('authenticated', 'public.solicitacao_suporte_comentario', 'delete'),
  'ninguém grava pela tabela: só leitura, filtrada pela RLS');

-- =============================================================================
-- Quem abre
-- =============================================================================
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000007', 'aal2');
select lives_ok($s$ select api.solicitacoes_suporte() $s$, 'a enfermeira usa a caixa (lista vazia por enquanto)');
reset role;
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000008', 'aal2');
select lives_ok($s$ select api.solicitacoes_suporte() $s$, 'a contadora usa a caixa (lista vazia por enquanto)');
reset role;
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000003', 'aal1');
select throws_ok($s$ select api.abrir_solicitacao_suporte('Título', 'Descrição') $s$, '42501', null,
  'o financeiro sem MFA (aal1) é recusado, como nas demais telas');
reset role;
select testes.autenticar_anon();
select throws_ok($s$ select api.solicitacoes_suporte() $s$, '42501', null, 'sem login nada abre');
reset role;

select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.abrir_solicitacao_suporte('   ', 'Descrição') $s$, 'P0001', null, 'título em branco é recusado');
select throws_ok($s$ select api.abrir_solicitacao_suporte('Título', '') $s$, 'P0001', null, 'descrição vazia é recusada');
select throws_ok($s$ select api.abrir_solicitacao_suporte(repeat('x', 121), 'Descrição') $s$, 'P0001', null,
  'título acima do limite do parâmetro é recusado');
select throws_ok($s$ select api.abrir_solicitacao_suporte('Título', repeat('x', 2001)) $s$, 'P0001', null,
  'descrição acima do limite do parâmetro é recusada');
select throws_ok($s$ select api.abrir_solicitacao_suporte('Título', 'Descrição', '//outro.site/x') $s$, 'P0001', null,
  'tela de origem com duas barras é recusada');
select throws_ok($s$ select api.abrir_solicitacao_suporte('Título', 'Descrição', 'https://outro.site') $s$, 'P0001', null,
  'tela de origem que não é caminho do sistema é recusada');
select throws_ok($s$ select api.abrir_solicitacao_suporte('Título', 'Descrição', null, null) $s$, 'P0001', null,
  'prioridade nula é recusada');
select is((select count(*)::integer from solicitacao_suporte), 0, 'as recusas não gravaram nada');

select lives_ok($s$ select set_config('testes.sol1',
  (api.abrir_solicitacao_suporte('Tela de agenda não abre', 'Ao tocar em Agenda a tela fica em branco. CPF 529.982.247-25 colado por engano.',
                                 '/agenda', 'alta') ->> 'id'), true) $s$,
  'o comercial abre uma solicitação');
reset role;

select is((select estado::text from solicitacao_suporte where id = current_setting('testes.sol1')::uuid), 'aberta',
  'nasce no estado aberta');
select is((select aberta_por from solicitacao_suporte where id = current_setting('testes.sol1')::uuid),
  'a8900000-0000-4000-8000-000000000001'::uuid, 'guarda quem abriu');
select is((select tela_origem from solicitacao_suporte where id = current_setting('testes.sol1')::uuid), '/agenda',
  'guarda a tela de origem');
select ok((select descricao not like '%529.982.247-25%' from solicitacao_suporte where id = current_setting('testes.sol1')::uuid),
  'o CPF digitado sai mascarado da descrição');
select is((select count(*)::integer from notificacao
            where link = '/mais/solicitacoes/' || current_setting('testes.sol1') and papel = 'diretoria' and usuario_id is null
              and prioridade = 'alta'),
  1, 'abrir avisa a diretoria (prioridade da solicitação alta)');
select is((select count(*)::integer from notificacao
            where link = '/mais/solicitacoes/' || current_setting('testes.sol1')
              and (titulo || coalesce(corpo, '')) like '%agenda%'),
  0, 'o aviso não leva o título nem o texto da solicitação');
select is((select area from notificacao where link = '/mais/solicitacoes/' || current_setting('testes.sol1')), null,
  'o aviso da caixa não tem área: nunca se desliga');

-- uma segunda, de outro comercial e de prioridade normal, para a visibilidade e a ordem
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000002', 'aal1');
select lives_ok($s$ select set_config('testes.sol2',
  (api.abrir_solicitacao_suporte('Pedido de ajuda com o filtro', 'Não acho o filtro de conversas.') ->> 'id'), true) $s$,
  'outro comercial abre a dele (prioridade normal por padrão)');
reset role;

-- =============================================================================
-- Quem vê
-- =============================================================================
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000001', 'aal1');
select is((select count(*)::integer from solicitacao_suporte), 1, 'quem abriu lê só a própria (select direto)');
select is(jsonb_array_length(api.solicitacoes_suporte() -> 'itens'), 1, 'a lista de quem abriu traz só a própria');
select is((api.solicitacoes_suporte() -> 've_todas')::text, 'false', 'a lista diz que não vê as de todos');
select is((api.solicitacoes_suporte() -> 'pode_mudar_estado')::text, 'false', 'a lista diz que o comercial não muda o estado');
select is((api.solicitacoes_suporte() -> 'limites' ->> 'titulo_max'), '120', 'a lista devolve o limite de tamanho do parâmetro');
select throws_ok(format($s$ select api.solicitacao_suporte(%L) $s$, current_setting('testes.sol2')), 'P0002', null,
  'não abre a solicitação de outra pessoa');
select throws_ok(format($s$ select api.comentar_solicitacao_suporte(%L, 'Oi') $s$, current_setting('testes.sol2')), 'P0002', null,
  'não comenta a de outra pessoa');
select throws_ok(format($s$ select api.mudar_estado_solicitacao_suporte(%L, 'resolvida') $s$, current_setting('testes.sol2')), 'P0002', null,
  'não muda o estado da de outra pessoa');
reset role;

select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000004', 'aal1');
select is((select count(*)::integer from solicitacao_suporte), 0, 'marketing sem solicitação própria não lê nenhuma');
reset role;

select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000005', 'aal2');
select is((select count(*)::integer from solicitacao_suporte), 2, 'a coordenação lê todas');
select is(jsonb_array_length(api.solicitacoes_suporte() -> 'itens'), 2, 'a lista da coordenação traz todas');
select is((api.solicitacoes_suporte() -> 'itens' -> 0 ->> 'id'), current_setting('testes.sol1'),
  'a de prioridade alta vem primeiro');
select is((api.solicitacoes_suporte() -> 'pode_mudar_estado')::text, 'false', 'a coordenação não muda o estado');
reset role;

select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000005', 'aal1');
select is((select count(*)::integer from solicitacao_suporte), 0, 'a coordenação sem MFA (aal1) não lê nada pela RLS');
reset role;

-- =============================================================================
-- Comentários e avisos
-- =============================================================================
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000005', 'aal2');
select lives_ok(format($s$ select api.comentar_solicitacao_suporte(%L, 'Pode dizer a hora em que aconteceu?') $s$, current_setting('testes.sol1')),
  'a coordenação comenta a solicitação de outra pessoa');
select throws_ok(format($s$ select api.comentar_solicitacao_suporte(%L, '   ') $s$, current_setting('testes.sol1')), 'P0001', null,
  'comentário em branco é recusado');
select throws_ok(format($s$ select api.comentar_solicitacao_suporte(%L, repeat('x', 1001)) $s$, current_setting('testes.sol1')), 'P0001', null,
  'comentário acima do limite do parâmetro é recusado');
reset role;
select is((select respondida_por from solicitacao_suporte where id = current_setting('testes.sol1')::uuid), null,
  'o comentário da coordenação não conta como resposta do suporte (só a diretoria)');
select is((select count(*)::integer from notificacao
            where link = '/mais/solicitacoes/' || current_setting('testes.sol1')
              and usuario_id = 'a8900000-0000-4000-8000-000000000001' and titulo like 'Há um comentário novo%'),
  1, 'o comentário de outra pessoa avisa quem abriu');

select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000001', 'aal1');
select lives_ok(format($s$ select api.comentar_solicitacao_suporte(%L, 'Foi às nove da manhã.') $s$, current_setting('testes.sol1')),
  'quem abriu comenta a própria solicitação');
reset role;
select is((select count(*)::integer from notificacao
            where link = '/mais/solicitacoes/' || current_setting('testes.sol1')
              and papel = 'diretoria' and usuario_id is null and titulo like 'Há um comentário novo%'),
  1, 'o comentário de quem abriu, sem resposta da diretoria ainda, avisa a diretoria (não a coordenação)');
select is((select count(*)::integer from notificacao
            where link = '/mais/solicitacoes/' || current_setting('testes.sol1')
              and usuario_id = 'a8900000-0000-4000-8000-000000000005'),
  0, 'a coordenação que comentou não recebe o aviso da resposta de quem abriu');

select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000001', 'aal1');
select is(jsonb_array_length(api.solicitacao_suporte(current_setting('testes.sol1')::uuid) -> 'comentarios'), 2,
  'o histórico traz os dois comentários');
select is((select array_agg(c ->> 'autor_nome' order by c ->> 'autor_nome')
             from jsonb_array_elements(api.solicitacao_suporte(current_setting('testes.sol1')::uuid) -> 'comentarios') c),
  array['Comercial Teste 089', 'Coordenação Teste 089']::text[], 'o histórico diz quem escreveu');
select is((select count(*)::integer from solicitacao_suporte_comentario), 2, 'quem abriu lê o histórico da própria (select direto)');
reset role;
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000002', 'aal1');
select is((select count(*)::integer from solicitacao_suporte_comentario), 0, 'outra pessoa não lê o histórico alheio');
reset role;

-- =============================================================================
-- Estado
-- =============================================================================
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(format($s$ select api.mudar_estado_solicitacao_suporte(%L, 'aguardando') $s$, current_setting('testes.sol1')),
  'P0001', null, 'quem abriu não põe a própria em aguardando');
select throws_ok(format($s$ select api.mudar_estado_solicitacao_suporte(%L, 'resolvida') $s$, current_setting('testes.sol1')),
  'P0001', null, 'quem abriu não encerra a própria');
reset role;
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000005', 'aal2');
select throws_ok(format($s$ select api.mudar_estado_solicitacao_suporte(%L, 'resolvida') $s$, current_setting('testes.sol1')),
  'P0001', null, 'a coordenação não muda o estado');
reset role;

select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000006', 'aal2');
select is((api.solicitacoes_suporte() -> 'pode_mudar_estado')::text, 'true', 'a diretoria muda o estado');
select is((api.mudar_estado_solicitacao_suporte(current_setting('testes.sol1')::uuid, 'aguardando', 'Preciso do aparelho usado.') ->> 'alterado'),
  'true', 'a diretoria põe em aguardando, com um texto');
select is((api.mudar_estado_solicitacao_suporte(current_setting('testes.sol1')::uuid, 'aguardando') ->> 'alterado'),
  'false', 'o mesmo estado não grava de novo');
select throws_ok(format($s$ select api.mudar_estado_solicitacao_suporte(%L, null) $s$, current_setting('testes.sol1')),
  'P0001', null, 'estado nulo é recusado');
reset role;
select is((select estado::text from solicitacao_suporte where id = current_setting('testes.sol1')::uuid), 'aguardando', 'o estado mudou');
select is((select respondida_por from solicitacao_suporte where id = current_setting('testes.sol1')::uuid),
  'a8900000-0000-4000-8000-000000000006'::uuid, 'a diretoria passa a constar como quem respondeu');
select is((select count(*)::integer from solicitacao_suporte_comentario
            where solicitacao_id = current_setting('testes.sol1')::uuid and estado_para = 'aguardando'
              and autor_id = 'a8900000-0000-4000-8000-000000000006' and texto is not null),
  1, 'a mudança de estado entra no histórico, com quem mudou e o texto');
select is((select count(*)::integer from notificacao
            where link = '/mais/solicitacoes/' || current_setting('testes.sol1')
              and usuario_id = 'a8900000-0000-4000-8000-000000000001' and titulo like 'Uma solicitação sua mudou%'),
  1, 'a mudança de estado avisa quem abriu');

select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000006', 'aal2');
select lives_ok(format($s$ select api.mudar_estado_solicitacao_suporte(%L, 'resolvida') $s$, current_setting('testes.sol1')),
  'a diretoria resolve');
reset role;
select ok((select resolvida_em is not null from solicitacao_suporte where id = current_setting('testes.sol1')::uuid),
  'resolver grava quando foi resolvida');

select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000001', 'aal1');
select throws_ok(format($s$ select api.comentar_solicitacao_suporte(%L, 'Ainda não resolveu.') $s$, current_setting('testes.sol1')),
  'P0001', null, 'solicitação resolvida não recebe comentário: reabra antes');
select is((api.solicitacao_suporte(current_setting('testes.sol1')::uuid) ->> 'pode_reabrir'), 'true', 'a tela sabe que quem abriu pode reabrir');
select is((api.solicitacoes_suporte('resolvida') -> 'itens' -> 0 ->> 'id'), current_setting('testes.sol1'), 'o filtro por estado traz a resolvida');
select is((api.solicitacoes_suporte('resolvida') -> 'contagem' ->> 'aberta'), '0', 'a contagem não depende do filtro e conta só as visíveis');
select is((api.mudar_estado_solicitacao_suporte(current_setting('testes.sol1')::uuid, 'aberta', 'Voltou a acontecer.') ->> 'estado'),
  'aberta', 'quem abriu reabre a resolvida');
reset role;
select ok((select resolvida_em is null from solicitacao_suporte where id = current_setting('testes.sol1')::uuid),
  'reabrir limpa a data de resolução');
select is((select count(*)::integer from notificacao
            where link = '/mais/solicitacoes/' || current_setting('testes.sol1')
              and usuario_id = 'a8900000-0000-4000-8000-000000000006' and titulo like 'Uma solicitação sua mudou%'),
  1, 'reabrir avisa quem respondeu por último');

-- =============================================================================
-- O histórico só cresce; ninguém grava pela tabela
-- =============================================================================
select throws_ok($s$ update solicitacao_suporte_comentario set texto = 'trocado' $s$, '42501', null,
  'o histórico não se edita nem para o dono do banco');
select throws_ok($s$ delete from solicitacao_suporte_comentario $s$, '42501', null, 'o histórico não se apaga');
select throws_ok(format($s$ update solicitacao_suporte set aberta_por = 'a8900000-0000-4000-8000-000000000002' where id = %L $s$,
  current_setting('testes.sol1')), '42501', null, 'quem abriu não muda');
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000006', 'aal2');
select throws_ok($s$ insert into solicitacao_suporte (titulo, descricao, aberta_por)
                     values ('x', 'y', 'a8900000-0000-4000-8000-000000000006') $s$, '42501', null,
  'nem a diretoria grava pela tabela');
select throws_ok($s$ update solicitacao_suporte set estado = 'resolvida' $s$, '42501', null, 'nem muda o estado pela tabela');
reset role;

-- =============================================================================
-- Auditoria: o log prova a mudança sem copiar o que foi escrito
-- =============================================================================
select is((select count(*)::integer from log_auditoria
            where entidade = 'solicitacao_suporte' and acao = 'insert'
              and (valor_depois ->> 'titulo') like '[oculto]%' and (valor_depois ->> 'descricao') like '[oculto]%'),
  2, 'título e descrição entram no log como [oculto]');
select is((select count(*)::integer from log_auditoria
            where entidade = 'solicitacao_suporte_comentario' and acao = 'insert' and valor_depois ->> 'texto' like '[oculto]%'),
  4, 'o texto de cada comentário entra no log como [oculto]');
select is((select count(*)::integer from log_auditoria
            where entidade in ('solicitacao_suporte', 'solicitacao_suporte_comentario')
              and (valor_antes::text || valor_depois::text) like '%agenda não abre%'), 0,
  'nenhum título aparece em claro no log');
select is((select count(*)::integer from log_auditoria
            where entidade = 'solicitacao_suporte' and acao = 'update' and valor_depois ->> 'estado' = 'resolvida'
              and usuario_id = 'a8900000-0000-4000-8000-000000000006'),
  1, 'a mudança de estado fica no log com quem mudou');

-- =============================================================================
-- Enfermeira e contadora abrem e veem só as próprias (T-21)
-- =============================================================================
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000007', 'aal1');
select throws_ok($s$ select api.abrir_solicitacao_suporte('Título', 'Descrição') $s$, '42501', null,
  'a enfermeira sem MFA (aal1) é recusada, como nas demais telas');
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000007', 'aal2');
select lives_ok($s$ select api.abrir_solicitacao_suporte('Pedido da enfermeira', 'Não consigo abrir o Hoje.') $s$,
  'a enfermeira abre uma solicitação');
select is(jsonb_array_length(api.solicitacoes_suporte() -> 'itens'), 1, 'a enfermeira vê só a própria');
reset role;
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000008', 'aal2');
select lives_ok($s$ select api.abrir_solicitacao_suporte('Pedido da contadora', 'Não acho a fila de notas.') $s$,
  'a contadora abre uma solicitação');
select is(jsonb_array_length(api.solicitacoes_suporte() -> 'itens'), 1, 'a contadora vê só a própria');
reset role;

-- A lista corta em lista_max e avisa que há mais (a contagem por estado vem completa)
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000006', 'aal2');
select is((api.solicitacoes_suporte() ->> 'truncada')::boolean, false, 'com poucas solicitações a lista não é truncada');
reset role;
update parametro set valor = jsonb_set(valor, '{lista_max}', '1') where chave = 'solicitacoes_suporte';
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000006', 'aal2');
select is((api.solicitacoes_suporte() ->> 'truncada')::boolean, true, 'passando de lista_max a lista avisa que foi truncada');
select is(jsonb_array_length(api.solicitacoes_suporte() -> 'itens'), 1, 'e traz só lista_max itens');
reset role;
update parametro set valor = jsonb_set(valor, '{lista_max}', '100') where chave = 'solicitacoes_suporte';

-- =============================================================================
-- Parâmetro incompleto não grava nada
-- =============================================================================
update parametro set valor = valor - 'avisos' where chave = 'solicitacoes_suporte';
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.abrir_solicitacao_suporte('Outra', 'Outra descrição') $s$, 'P0001', null,
  'sem o texto do aviso no parâmetro, a solicitação não é aberta');
reset role;
select is((select count(*)::integer from solicitacao_suporte), 4, 'o aborto desfez a gravação');
update parametro set valor = valor - 'titulo_max' where chave = 'solicitacoes_suporte';
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.abrir_solicitacao_suporte('Outra', 'Outra descrição') $s$, 'P0001', null,
  'sem o limite no parâmetro, a solicitação não é aberta');
reset role;
delete from parametro where chave = 'solicitacoes_suporte';
select testes.autenticar_authenticated('a8900000-0000-4000-8000-000000000001', 'aal1');
select throws_ok($s$ select api.solicitacoes_suporte() $s$, 'P0001', null, 'sem o parâmetro, a lista é recusada com motivo');
reset role;

select * from finish();
rollback;
