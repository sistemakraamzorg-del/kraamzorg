-- =============================================================================
-- supabase/tests/107_parabens_nascimento.sql
--
-- Migration 0107_parabens_nascimento_automatico.sql (Isadora v5, item 6.3,
-- D-38): os parabéns pelo nascimento saem sozinhos com o card da enfermeira
-- designada, sempre pela porta de saída.
--
--   1. A tarefa dos parabéns nasce na designação (nascimento já registrado),
--      uma vez por família, sem pedir a previsão de alta.
--   2. Preparo: papel, texto aprovado, estado sensível, não contatar, uma
--      tentativa só.
--   3. Freio puxado entre a reserva e o envio: nada sai.
--   4. Registro: enviado conclui a tarefa e grava a mensagem do sistema;
--      não enviado deixa a tarefa da coordenação aberta.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(32);

insert into auth.users (id, email) values
  ('a1070000-0000-4000-8000-000000000001', 'coordenacao.p107@exemplo.invalid'),
  ('a1070000-0000-4000-8000-000000000002', 'comercial.p107@exemplo.invalid'),
  ('a1070000-0000-4000-8000-000000000011', 'enfa.p107@exemplo.invalid'),
  ('a1070000-0000-4000-8000-000000000012', 'enfb.p107@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1070000-0000-4000-8000-000000000001', 'Perfil Teste Coordenação P107', 'coordenacao.p107@exemplo.invalid', true),
  ('a1070000-0000-4000-8000-000000000002', 'Perfil Teste Comercial P107', 'comercial.p107@exemplo.invalid', true),
  ('a1070000-0000-4000-8000-000000000011', 'Alba Teste Enfermeira', 'enfa.p107@exemplo.invalid', true),
  ('a1070000-0000-4000-8000-000000000012', 'Berta Teste Enfermeira', 'enfb.p107@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1070000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a1070000-0000-4000-8000-000000000002', 'comercial'),
  ('a1070000-0000-4000-8000-000000000011', 'enfermeira'),
  ('a1070000-0000-4000-8000-000000000012', 'enfermeira');
insert into profissional (id, usuario_id, nome, funcao, telefone_e164, regioes, ativa) values
  ('d1070000-0000-4000-8000-000000000011', 'a1070000-0000-4000-8000-000000000011', 'Alba Teste Enfermeira',
   'enfermeira_obstetrica', '+5511900107011', array[(select id from regiao where nome = 'São Paulo')], true),
  ('d1070000-0000-4000-8000-000000000012', 'a1070000-0000-4000-8000-000000000012', 'Berta Teste Enfermeira',
   'enfermeira_neonatal', '+5511900107012', array[(select id from regiao where nome = 'São Paulo')], true);

-- o teste não depende de o seed ter rodado
insert into parametro (chave, valor) values
  ('designacao_oferta_app_ativa', 'false'),
  ('designacao_exige_nascimento', 'true'),
  ('parabens_nascimento_automatico', 'true'),
  ('agente_modo', '"producao"'),
  ('agente_pausa_humano_horas', '48'),
  ('agente_janela_envio', jsonb_build_object(
     'inicio', to_char((clock_timestamp() at time zone 'America/Sao_Paulo') - interval '1 hour', 'HH24:MI'),
     'fim',    to_char((clock_timestamp() at time zone 'America/Sao_Paulo') + interval '1 hour', 'HH24:MI')))
on conflict (chave) do update set valor = excluded.valor;
update automacao set ativa = true where id in ('nascimento', 'alta');
-- textos fictícios do teste (os de verdade são do Leonardo, em outra migration)
insert into mensagem_modelo (chave, canal, destinatario, texto, variaveis, status) values
  ('parabens_nascimento', 'whatsapp', 'familia', 'Parabéns pela chegada de {bebe}, {nome}. A {enfermeira} vai falar com vocês.',
   array['nome', 'bebe', 'enfermeira'], 'rascunho'),
  ('card_enfermeira_titulo', 'whatsapp', 'familia', 'Título de teste', '{}', 'aprovado'),
  ('card_enfermeira_apresentacao_padrao', 'whatsapp', 'familia', 'Apresentação de teste', '{}', 'aprovado'),
  ('arte_boas_vindas_marca', 'whatsapp', 'familia', 'Marca de teste', '{}', 'aprovado'),
  ('arte_boas_vindas_slogan', 'whatsapp', 'familia', 'Slogan de teste', '{}', 'aprovado')
on conflict (chave) do update set texto = excluded.texto, variaveis = excluded.variaveis, status = excluded.status;

create function testes.p107_hoje() returns date language sql stable as $$
  select (now() at time zone 'America/Sao_Paulo')::date
$$;
create function testes.p107_id(prefixo text, n integer) returns uuid language sql immutable as $$
  select (prefixo || '1070000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
create function testes.p107_como(p_uid uuid, p_sql text) returns jsonb language plpgsql as $$
declare
  v_r jsonb;
begin
  perform testes.autenticar_authenticated(p_uid, 'aal2');
  execute p_sql into v_r;
  perform testes.encerrar();
  return v_r;
end;
$$;
create function testes.p107_coord(p_sql text) returns jsonb language sql as $$
  select testes.p107_como('a1070000-0000-4000-8000-000000000001', p_sql)
$$;
-- família com contrato pago (abre o acompanhamento, gatilho da 0021) e uma
-- conversa que ela mesma começou
create function testes.p107_familia(p_n integer, p_nome text) returns uuid language plpgsql as $$
declare
  v_f uuid := testes.p107_id('c', p_n);
begin
  insert into familia (id, nome_exibicao, dpp, regiao_id, bairro)
  values (v_f, p_nome, testes.p107_hoje() - 2, (select id from regiao where nome = 'São Paulo'), 'Bairro Teste');
  insert into pessoa (id, familia_id, papel, nome, telefone_e164, contato_principal)
  values (testes.p107_id('d', 100 + p_n), v_f, 'mae', 'Marina ' || p_nome, '+55119010700' || lpad(p_n::text, 2, '0'), true);
  insert into oportunidade (id, familia_id, pipeline, estagio_p1, estagio_p2)
  values (testes.p107_id('e', p_n), v_f, 2, null, 'pagamento_confirmado');
  insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status)
  values (testes.p107_id('f', p_n), v_f,
          (select pv.id from pacote_versao pv join pacote pc on pc.id = pv.pacote_id
            where pc.dias = 6 and not pc.gemelar order by pv.vigencia_inicio desc limit 1),
          420000, 'teste', 'assinado');
  insert into cobranca (id, contrato_id, valor_centavos, vencimento, external_id, status)
  values (testes.p107_id('b', p_n), testes.p107_id('f', p_n), 420000, current_date + 5, 'p107-cobranca-' || p_n, 'aberta');
  update cobranca set status = 'paga' where id = testes.p107_id('b', p_n);
  insert into conversa (familia_id, iniciada_por, wa_jid, telefone_e164)
  values (v_f, 'cliente', '55119010700' || lpad(p_n::text, 2, '0') || '@s.whatsapp.net', '+55119010700' || lpad(p_n::text, 2, '0'));
  return v_f;
end;
$$;
create function testes.p107_nascer(p_n integer) returns jsonb language sql as $$
  select testes.p107_coord(format($f$ select api.registrar_nascimento(%L, %L, '[{"nome": "Bebê Teste P107"}]'::jsonb) $f$,
                                  testes.p107_id('c', p_n), testes.p107_hoje() - 1))
$$;
create function testes.p107_designar(p_n integer, p_prof integer, p_motivo text default null) returns jsonb language sql as $$
  select testes.p107_coord(format($f$ select api.atribuir_designacao(%L, %L, 'titular', %L) $f$,
                                  testes.p107_id('c', p_n), testes.p107_id('d', p_prof), p_motivo))
$$;
create function testes.p107_preparar(p_n integer) returns jsonb language sql as $$
  select testes.p107_coord(format($f$ select api.preparar_parabens_nascimento(%L) $f$, testes.p107_id('c', p_n)))
$$;
create function testes.p107_tarefas(p_n integer, p_status text default null) returns integer language sql as $$
  select count(*)::integer from public.tarefa t
   where t.familia_id = testes.p107_id('c', p_n) and t.payload ->> 'mensagemChave' = 'parabens_nascimento'
     and (p_status is null or t.status::text = p_status)
$$;
create temp table t_r (chave text primary key, r jsonb);
grant all on t_r to authenticated;

do $$
begin
  perform testes.p107_familia(1, 'Família Teste Parabéns P107');
  perform testes.p107_familia(2, 'Família Teste Freio P107');
  perform testes.p107_familia(3, 'Família Teste Atenção P107');
  perform testes.p107_familia(4, 'Família Teste Não Contatar P107');
end $$;

-- -----------------------------------------------------------------------------
-- 1. A tarefa nasce na designação, uma vez, sem pedir a previsão de alta
-- -----------------------------------------------------------------------------

select is(has_function_privilege('anon', 'api.preparar_parabens_nascimento(uuid)', 'execute'), false,
  'anônimo não prepara o envio dos parabéns');
select is(has_function_privilege('service_role', 'api.registrar_parabens_nascimento(uuid, boolean, text)', 'execute'), false,
  'o envio é de uma pessoa logada, não do service_role');
select is(has_function_privilege('authenticated', 'privado.parabens_nascimento_tarefa(uuid)', 'execute'), false,
  'a tarefa só nasce pelo banco');

select testes.p107_nascer(1);
select is(testes.p107_tarefas(1), 0, 'nascimento sem enfermeira designada: os parabéns esperam o card dela');
select is(testes.p107_preparar(1) ->> 'motivo', 'sem_titular', 'sem titular nada é preparado');
select testes.p107_designar(1, 11);
select results_eq(
  $$ select titulo, papel_responsavel::text, origem_automacao_id, payload ? 'pedir_previsao_alta',
            payload ->> 'textoSugerido'
       from tarefa where familia_id = testes.p107_id('c', 1) and payload ->> 'mensagemChave' = 'parabens_nascimento' $$,
  $$ values ('Dar os parabéns pelo nascimento e enviar o card da enfermeira'::text, 'coordenacao'::text, 'nascimento'::text, false,
             'Parabéns pela chegada de Bebê Teste P107, Marina. A Alba vai falar com vocês.'::text) $$,
  'a designação depois do nascimento abre a tarefa, com o bebê e a enfermeira no texto e sem pedir a previsão de alta');
select is((select count(*)::integer from mensagem m join conversa c on c.id = m.conversa_id
            where c.familia_id = testes.p107_id('c', 1)), 0, 'o banco sozinho não manda nada à família');

-- -----------------------------------------------------------------------------
-- 2. Preparo: quem, texto aprovado, uma tentativa
-- -----------------------------------------------------------------------------

select throws_ok(format($f$ select testes.p107_como('a1070000-0000-4000-8000-000000000002',
  $s$ select api.preparar_parabens_nascimento(%L) $s$) $f$, testes.p107_id('c', 1)),
  '42501', null, 'o comercial não dispara os parabéns (coordenação e diretoria)');
select is(testes.p107_preparar(1) ->> 'motivo', 'texto_nao_aprovado', 'texto em rascunho não sai sozinho');
select is((select count(*)::integer from automacao_execucao where familia_id = testes.p107_id('c', 1)
            and payload ->> 'etapa' = 'parabens_nascimento'), 0, 'e a recusa por texto não gasta a tentativa');
update mensagem_modelo set status = 'aprovado', aprovado_em = now() where chave = 'parabens_nascimento';

update parametro set valor = 'false' where chave = 'parabens_nascimento_automatico';
select is(testes.p107_preparar(1) ->> 'motivo', 'nao_automatico', 'com o parâmetro desligado, fica a tarefa humana');
update parametro set valor = 'true' where chave = 'parabens_nascimento_automatico';

insert into t_r select 'p1', testes.p107_preparar(1);
select is((select r ->> 'enviar' from t_r where chave = 'p1'), 'true', 'tudo certo: o envio é liberado');
select is((select r ->> 'legenda' from t_r where chave = 'p1'),
  'Parabéns pela chegada de Bebê Teste P107, Marina. A Alba vai falar com vocês.', 'a legenda é o texto aprovado, com as variáveis de agora');
select is((select r ->> 'telefone' from t_r where chave = 'p1'), '+5511901070001', 'para o telefone do contato principal');
select is(testes.p107_preparar(1) ->> 'motivo', 'ja_tentado', 'uma tentativa por tarefa: a segunda chamada não envia de novo');
select is((testes.p107_coord(format($f$ select api.parabens_nascimento_liberado(%L) $f$,
            (select r ->> 'execucao_id' from t_r where chave = 'p1'))) ->> 'pode')::boolean, true,
  'no instante de sair, a porta continua aberta');

-- -----------------------------------------------------------------------------
-- 4a. Registro do envio feito
-- -----------------------------------------------------------------------------

select is((testes.p107_coord(format($f$ select api.registrar_parabens_nascimento(%L, true) $f$,
            (select r ->> 'execucao_id' from t_r where chave = 'p1'))) ->> 'enviado')::boolean, true, 'envio registrado');
select is(testes.p107_tarefas(1, 'concluida'), 1, 'a tarefa dos parabéns é concluída');
select results_eq(
  $$ select m.direcao::text, m.enviado_por::text, m.tipo::text, m.conteudo
       from mensagem m join conversa c on c.id = m.conversa_id where c.familia_id = testes.p107_id('c', 1) $$,
  $$ values ('saida'::text, 'sistema'::text, 'imagem'::text,
             'Parabéns pela chegada de Bebê Teste P107, Marina. A Alba vai falar com vocês.'::text) $$,
  'a conversa guarda a mensagem do sistema (só a legenda; a imagem nunca vai ao banco)');
select is((select status::text from automacao_execucao where id = (select (r ->> 'execucao_id')::uuid from t_r where chave = 'p1')),
  'executada', 'a execução fica como executada');
select is((select count(*)::integer from evento_familia where familia_id = testes.p107_id('c', 1)
            and titulo = 'Parabéns pelo nascimento enviados com o card da enfermeira'), 1, 'a linha do tempo mostra o envio');
-- troca de enfermeira não dá os parabéns de novo
select testes.p107_designar(1, 12, 'Troca combinada por telefone');
select is(testes.p107_tarefas(1), 1, 'trocar a enfermeira não abre outra tarefa de parabéns');
select is(testes.p107_preparar(1) ->> 'motivo', 'sem_tarefa', 'e nada sai de novo');

-- -----------------------------------------------------------------------------
-- 3. Freio puxado entre a reserva e o envio (invariante 3)
-- -----------------------------------------------------------------------------

select testes.p107_nascer(2);
select testes.p107_designar(2, 11);
insert into t_r select 'p2', testes.p107_preparar(2);
select is((select r ->> 'enviar' from t_r where chave = 'p2'), 'true', 'família 2: reserva feita');
update familia set estado_sensivel = 'bloqueio_total' where id = testes.p107_id('c', 2);
select is((testes.p107_coord(format($f$ select api.parabens_nascimento_liberado(%L) $f$,
            (select r ->> 'execucao_id' from t_r where chave = 'p2'))) ->> 'pode')::boolean, false,
  'freio puxado depois da reserva: no instante de sair, a porta fecha');
-- 4b. Registro do envio que não saiu
select is((testes.p107_coord(format($f$ select api.registrar_parabens_nascimento(%L, false, 'familia_em_estado_sensivel') $f$,
            (select r ->> 'execucao_id' from t_r where chave = 'p2'))) ->> 'enviado')::boolean, false, 'não enviado fica registrado');
select is(testes.p107_tarefas(2, 'aberta'), 1, 'e a tarefa da coordenação continua aberta');
select is((select count(*)::integer from mensagem m join conversa c on c.id = m.conversa_id
            where c.familia_id = testes.p107_id('c', 2)), 0, 'nenhuma mensagem foi gravada para a família em bloqueio');

-- estado de atenção: a porta operacional deixaria, a comemoração automática não
select testes.p107_nascer(3);
select testes.p107_designar(3, 11);
update familia set estado_sensivel = 'atencao' where id = testes.p107_id('c', 3);
select is(testes.p107_preparar(3) ->> 'motivo', 'freio_atencao', 'família em atenção: os parabéns ficam com a coordenação');
select is(testes.p107_tarefas(3, 'aberta'), 1, 'com a tarefa aberta para ela decidir');

-- não contatar: nem a tarefa nasce (privado.venda_criar_tarefa), nem o envio
update familia set nao_contatar = true where id = testes.p107_id('c', 4);
select testes.p107_nascer(4);
select testes.p107_designar(4, 12);
select is(testes.p107_tarefas(4), 0, 'família que pediu para não ser contatada não ganha tarefa de parabéns');
select is(testes.p107_preparar(4) ->> 'motivo', 'sem_tarefa', 'e nada é preparado');

select * from finish();
rollback;
