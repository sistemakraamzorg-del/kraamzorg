-- =============================================================================
-- supabase/tests/112_mensagens_curtas_pdf_diario.sql
--
-- Teste de 12/12/2026 pelo WhatsApp (PRD D-33, C-18 e C-54): o que a 0112 entrega.
--   1. agente_envio com até seis mensagens de cerca de 160 letras, e a
--      apresentação sem reenvio por valor dentro de 24 horas.
--   2. privado.resetar_conversa_teste começa um contato novo: a conversa antiga
--      perde telefone, jid e lid, a pessoa perde o telefone, e a mensagem
--      seguinte do número abre conversa e família novas, sem a data do PDF.
--   3. O reset continua só em agente_modo teste e para número da whitelist.
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;

select plan(14);

select is((agente.config_motor() -> 'envio' ->> 'max_blocos')::int, 6, 'agente_envio: até seis mensagens por resposta');
select is((agente.config_motor() -> 'envio' ->> 'tamanho_alvo')::int, 160, 'agente_envio: cerca de 160 letras por mensagem');
select is((select valor from parametro where chave = 'pdf_reenvio_janela_horas'), '24'::jsonb,
  'pdf_reenvio_janela_horas: a apresentação não sai de novo por valor dentro de 24 horas');

update parametro set valor = '"teste"' where chave = 'agente_modo';
update parametro set valor = '["+5511900011201"]' where chave = 'agente_whitelist';

create temp table t_r (chave text primary key, r jsonb) on commit drop;
grant all on t_r to public;

set local role n8n_agente;
insert into t_r values ('ent1', agente.registrar_mensagem('5511900011201@s.whatsapp.net', 'entrada', 'cliente', 'oi, quero saber mais',
                                                          'texto', 'P112-E1', 'Familia Teste 112', '5511900011201', '11200000000001@lid', null));
reset role;

create temp table t_ids (chave text primary key, id uuid) on commit drop;
grant all on t_ids to public;
insert into t_ids values ('c1', (select (r ->> 'conversa_id')::uuid from t_r where chave = 'ent1'));
insert into t_ids values ('f1', privado.agente_garantir_familia((select id from t_ids where chave = 'c1'), true, 'Teste'));
update oportunidade set pdf_enviado_em = now() - interval '1 hour'
 where id = (privado.agente_oportunidade_aberta((select id from t_ids where chave = 'f1'))).id;

select ok(exists (select 1 from pessoa where familia_id = (select id from t_ids where chave = 'f1') and telefone_e164 is not null),
  'antes do reset, a família de teste tem a pessoa com o telefone');

select is(privado.resetar_conversa_teste('+55 11 90001-1201'), 1, 'reset devolve quantas conversas soltou');

select ok((select wa_jid is null and wa_lid is null and telefone_e164 is null and historico_desde is not null
             from conversa where id = (select id from t_ids where chave = 'c1')),
  'a conversa antiga fica sem telefone, jid e lid, e com o histórico escondido');
select ok(not exists (select 1 from pessoa where privado.telefone_normalizado(telefone_e164) = privado.telefone_normalizado('+5511900011201')),
  'nenhuma pessoa fica com o telefone do número de teste');
select ok((select pdf_enviado_em is not null from oportunidade
            where id = (privado.agente_oportunidade_aberta((select id from t_ids where chave = 'f1'))).id),
  'a oportunidade antiga fica no CRM como estava');

set local role n8n_agente;
insert into t_r values ('ent2', agente.registrar_mensagem('5511900011201@s.whatsapp.net', 'entrada', 'cliente', 'oi de novo',
                                                          'texto', 'P112-E2', 'Familia Teste 112', '5511900011201', '11200000000001@lid', null));
reset role;
insert into t_ids values ('c2', (select (r ->> 'conversa_id')::uuid from t_r where chave = 'ent2'));

select isnt((select id from t_ids where chave = 'c2'), (select id from t_ids where chave = 'c1'),
  'a mensagem seguinte do número abre conversa nova');
select ok((select familia_id is null from conversa where id = (select id from t_ids where chave = 'c2')),
  'a conversa nova não herda a família antiga');

insert into t_ids values ('f2', privado.agente_garantir_familia((select id from t_ids where chave = 'c2'), true, null));
select isnt((select id from t_ids where chave = 'f2'), (select id from t_ids where chave = 'f1'),
  'a conversa nova ganha família nova');
select ok((privado.agente_oportunidade_aberta((select id from t_ids where chave = 'f2'))).pdf_enviado_em is null,
  'a oportunidade nova começa sem a data do PDF');

select throws_ok($$ select privado.resetar_conversa_teste('+5511900011299') $$, '42501',
  'resetar_conversa_teste: número fora de agente_whitelist', 'reset recusa número fora da whitelist');
update parametro set valor = '"producao"' where chave = 'agente_modo';
select throws_ok($$ select privado.resetar_conversa_teste('+5511900011201') $$, '42501',
  'resetar_conversa_teste: só em agente_modo teste', 'reset recusa fora do modo teste');

select * from finish();
rollback;
