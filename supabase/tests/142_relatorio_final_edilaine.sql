-- =============================================================================
-- supabase/tests/142_relatorio_final_edilaine.sql
--
-- Liga do relatório final (ata 17/12, item 8): supabase/ligar/0142 roda
-- junto com KZ_RELATORIO_130=1. Depois dele, só a revisora designada
-- (coordenação, AAL2, privado.kz_designacao) aprova; as quatro vias antigas
-- (aprovar, compartilhar e enviar por e-mail sem a Edilaine) fecham.
-- O arquivo de liga não está em migrations/ de propósito: aplicado sem o
-- deploy com a flag, ele trava a aprovação do app atual.
--
-- Só dado sintético, desfeito no rollback.
-- =============================================================================

begin;
select plan(13);

insert into auth.users (id, email) values
  ('a1420000-0000-4000-8000-000000000001', 'edilaine.p142@exemplo.invalid'),
  ('a1420000-0000-4000-8000-000000000002', 'outra.coord.p142@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a1420000-0000-4000-8000-000000000001', 'Edilaine', 'edilaine.p142@exemplo.invalid', true),
  ('a1420000-0000-4000-8000-000000000002', 'Outra Coordenação P142', 'outra.coord.p142@exemplo.invalid', true);
insert into usuario_papel (usuario_id, papel) values
  ('a1420000-0000-4000-8000-000000000001', 'coordenacao'),
  ('a1420000-0000-4000-8000-000000000002', 'coordenacao');

create function testes.p142_erro(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlstate;
end;
$$;

-- antes da liga: o estado que está em produção
select ok(has_function_privilege('authenticated', 'api.aprovar_evolucao(uuid,integer)', 'EXECUTE'),
  'antes da liga a via antiga de aprovação está aberta');

\ir ../ligar/0142_relatorio_final_edilaine.sql

select is((select uid from privado.kz_designacao), 'a1420000-0000-4000-8000-000000000001'::uuid,
  'a liga designa a Edilaine (o único perfil ativo de coordenação com esse nome)');
select ok(not has_function_privilege('authenticated', f, 'EXECUTE'), 'fechada: ' || f)
  from unnest(array['api.aprovar_evolucao(uuid,integer)', 'api.compartilhar_evolucao(uuid,text)',
                    'api.dados_envio_evolucao(uuid)', 'api.registrar_envio_evolucao(uuid,text,jsonb,text)']) f;
select ok(has_function_privilege('authenticated', 'api.kz_aprovar130(uuid,integer)', 'EXECUTE')
          and has_function_privilege('authenticated', 'api.kz_destinos(uuid,integer,uuid,text,text,text,uuid)', 'EXECUTE')
          and has_function_privilege('authenticated', 'api.kz_pre_envio(uuid,integer,uuid,text,text,uuid)', 'EXECUTE'),
  'a aprovação nova, os destinos e a conferência ficam abertos para authenticated (o banco confere quem)');
select ok(not has_function_privilege('anon', 'api.kz_aprovar130(uuid,integer)', 'EXECUTE'), 'anon continua fora');
select is((select tgenabled::text from pg_trigger where tgrelid = 'public.pessoa'::regclass and tgname = 'kz_mudanca_vinculo'), 'O',
  'a invalidação da autorização por troca de vínculo fica ligada');
select is((select count(*)::integer from privado.kz_config130), 0, 'o alerta de 34 semanas continua desligado');

-- quem aprova
select testes.autenticar_authenticated('a1420000-0000-4000-8000-000000000002', 'aal2');
select is(testes.p142_erro($$ select api.kz_aprovar130(gen_random_uuid(), 1) $$), '42501',
  'outra pessoa da coordenação não aprova');
select testes.autenticar_authenticated('a1420000-0000-4000-8000-000000000001', 'aal1');
select is(testes.p142_erro($$ select api.kz_aprovar130(gen_random_uuid(), 1) $$), '42501',
  'a Edilaine sem segundo fator não aprova');
select testes.autenticar_authenticated('a1420000-0000-4000-8000-000000000001', 'aal2');
select is(testes.p142_erro($$ select api.kz_aprovar130(gen_random_uuid(), 1) $$), 'P0002',
  'a Edilaine em AAL2 passa da trava (o documento inexistente é que falha)');
select testes.encerrar();

select * from finish();
rollback;
