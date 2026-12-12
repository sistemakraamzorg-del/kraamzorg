-- =============================================================================
-- supabase/tests/109_canais_captacao_tela.sql
--
-- Migration 0109 (PRD D-39, item 5): canais de captação na tela de
-- Configurações e UTM do formulário do site.
--   1. Os canais continuam editados só por marketing e diretoria
--      (api.marketing_canal_salvar, que a aba de Configurações usa); comercial,
--      coordenação, financeiro e enfermeira são recusados. Validação do código,
--      do nome e da origem; ativar e desativar.
--   2. privado.captacao_origem_por_utm: mapa de parametro.site_lead.utm_origem,
--      sem caixa, meio pago para a Meta, Google com qualquer meio, origem fora
--      do enum ignorada, sem grant.
--   3. public.site_lead_receber com UTM: limpa, grava na família e na
--      conversa_origem, mapeia a origem (UTM antes do "como conheceu"), põe o
--      evento de origem com os UTM e não sobrescreve quem já existe.
--   4. A página de captação leva os UTM ao evento de origem.
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;
select plan(28);

insert into auth.users (id, email)
select ('a1090000-0000-4000-8000-00000000000' || n)::uuid, 'papel' || n || '.t109@exemplo.invalid' from generate_series(1, 6) n;
insert into perfil (id, nome, email, ativo)
select ('a1090000-0000-4000-8000-00000000000' || n)::uuid, 'Perfil Teste 109 ' || n, 'papel' || n || '.t109@exemplo.invalid', true from generate_series(1, 6) n;
insert into usuario_papel (usuario_id, papel) values
  ('a1090000-0000-4000-8000-000000000001', 'comercial'),
  ('a1090000-0000-4000-8000-000000000002', 'enfermeira'),
  ('a1090000-0000-4000-8000-000000000003', 'financeiro'),
  ('a1090000-0000-4000-8000-000000000004', 'marketing'),
  ('a1090000-0000-4000-8000-000000000005', 'coordenacao'),
  ('a1090000-0000-4000-8000-000000000006', 'diretoria');

create temp table t_r (chave text primary key, j jsonb);
grant all on t_r to public;

-- 1. permissões e validação -----------------------------------------------------

set local role authenticated;
select set_config('request.jwt.claims', '{"sub": "a1090000-0000-4000-8000-000000000001", "aal": "aal2", "role": "authenticated"}', true);
select throws_ok($s$ select api.marketing_canal_salvar(null, 'CAMP01', 'Campanha de teste', 'meta_ads') $s$, '42501', null,
  'comercial não cria canal (PRD 13: configurações sem acesso para o comercial)');
select throws_ok($s$ select api.marketing_canais() $s$, '42501', null, 'comercial não lista os canais');
select set_config('request.jwt.claims', '{"sub": "a1090000-0000-4000-8000-000000000005", "aal": "aal2", "role": "authenticated"}', true);
select throws_ok($s$ select api.marketing_canal_salvar(null, 'CAMP01', 'Campanha de teste', 'meta_ads') $s$, '42501', null,
  'coordenação não cria canal');
select set_config('request.jwt.claims', '{"sub": "a1090000-0000-4000-8000-000000000003", "aal": "aal2", "role": "authenticated"}', true);
select throws_ok($s$ select api.marketing_canal_salvar(null, 'CAMP01', 'Campanha de teste', 'meta_ads') $s$, '42501', null,
  'financeiro não cria canal');
select set_config('request.jwt.claims', '{"sub": "a1090000-0000-4000-8000-000000000002", "aal": "aal2", "role": "authenticated"}', true);
select throws_ok($s$ select api.marketing_canais() $s$, '42501', null, 'enfermeira não lista os canais');

select set_config('request.jwt.claims', '{"sub": "a1090000-0000-4000-8000-000000000006", "aal": "aal2", "role": "authenticated"}', true);
insert into t_r select 'novo', api.marketing_canal_salvar(null, ' camp01 ', 'Meta, campanha de dezembro', 'meta_ads');
select is((select j ->> 'codigo' from t_r where chave = 'novo'), 'CAMP01', 'diretoria cria o canal; o código vira maiúsculas sem espaço');
select ok(exists (select 1 from jsonb_array_elements(api.marketing_canais() -> 'canais') c where c ->> 'codigo' = 'CAMP01' and (c ->> 'ativo')::boolean),
  'o canal novo aparece na lista, ativo');
select throws_ok($s$ select api.marketing_canal_salvar(null, 'CAMP01', 'Repetido', 'meta_ads') $s$, 'P0001', null, 'código repetido é recusado');
select throws_ok($s$ select api.marketing_canal_salvar(null, 'CA', 'Curto', 'meta_ads') $s$, 'P0001', null, 'código curto é recusado');
select throws_ok($s$ select api.marketing_canal_salvar(null, 'CAMP-02', 'Hífen', 'meta_ads') $s$, 'P0001', null, 'código com hífen é recusado');
select throws_ok($s$ select api.marketing_canal_salvar(null, 'CAMP02', 'X', 'meta_ads') $s$, 'P0001', null, 'nome curto é recusado');
select throws_ok($s$ select api.marketing_canal_salvar(null, 'CAMP02', 'Sem origem', 'desconhecida') $s$, 'P0001', null, 'origem desconhecida é recusada');
select is((api.marketing_canal_salvar((select (j ->> 'id')::uuid from t_r where chave = 'novo'), 'CAMP01', 'Meta, dezembro', 'instagram_organico', false) ->> 'ativo')::boolean,
  false, 'editar nome e origem e desativar');

select set_config('request.jwt.claims', '{"sub": "a1090000-0000-4000-8000-000000000004", "aal": "aal2", "role": "authenticated"}', true);
select is((api.marketing_canal_salvar((select (j ->> 'id')::uuid from t_r where chave = 'novo'), 'CAMP01', 'Meta, dezembro', 'meta_ads', true) ->> 'ativo')::boolean,
  true, 'marketing reativa o canal');
reset role;

-- 2. mapa do UTM -----------------------------------------------------------------

select is(privado.captacao_origem_por_utm('{"utm_source": "Facebook", "utm_medium": "PAID"}'), 'meta_ads'::origem_lead, 'facebook com meio pago vira meta_ads, sem caixa');
select is(privado.captacao_origem_por_utm('{"utm_source": "instagram", "utm_medium": "bio"}'), null::origem_lead, 'instagram sem meio pago não casa a regra da Meta');
select is(privado.captacao_origem_por_utm('{"utm_source": "google", "utm_medium": "organic"}'), 'google'::origem_lead, 'google com qualquer meio vira google');
select is(privado.captacao_origem_por_utm('{"utm_campaign": "sem fonte"}'), null::origem_lead, 'sem utm_source, nada');
update parametro set valor = jsonb_set(valor, '{utm_origem}', '[{"fontes": ["tiktok"], "origem": "tiktok_inexistente"}, {"fontes": ["tiktok"], "origem": "outro"}]') where chave = 'site_lead';
select is(privado.captacao_origem_por_utm('{"utm_source": "tiktok"}'), 'outro'::origem_lead, 'regra com origem fora do enum é pulada; a próxima vale');
update parametro set valor = jsonb_set(valor, '{utm_origem}', '[{"fontes": ["meta", "facebook", "fb", "instagram", "ig"], "meios": ["paid", "paid_social", "cpc", "ppc", "ads", "anuncio"], "origem": "meta_ads"}, {"fontes": ["google"], "origem": "google"}]') where chave = 'site_lead';
select is(has_function_privilege('authenticated', 'privado.captacao_origem_por_utm(jsonb)', 'execute'), false, 'o app não chama o mapa direto');

-- 3. formulário do site com UTM ------------------------------------------------------

select is(public.site_lead_receber('{"nome":"Bia Sintética","whatsapp":"(11) 97777-1091","origem":"indicacao_amigo","utm":{"utm_source":"meta","utm_medium":"paid","utm_campaign":"dezembro_2026","utm_content":"video<script>","utm_term":"x"}}', '10.9.0.1') ->> 'situacao',
  'ok', 'formulário com UTM aceito');
select is((select f.origem::text from familia f join pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977771091'), 'meta_ads',
  'UTM mapeado vale antes do "como conheceu"');
select is((select f.utm from familia f join pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977771091'),
  '{"utm_source":"meta","utm_medium":"paid","utm_campaign":"dezembro_2026","utm_term":"x"}'::jsonb,
  'UTM limpo na família (valor com caractere estranho cai)');
select is((select o.utm ->> 'utm_campaign' from privado.conversa_origem o join conversa c on c.id = o.conversa_id where c.telefone_e164 = '+5511977771091'),
  'dezembro_2026', 'UTM também na origem da conversa');
select ok(exists (select 1 from evento_familia e join pessoa p on p.familia_id = e.familia_id
                  where p.telefone_e164 = '+5511977771091' and e.tipo = 'origem' and e.dados -> 'utm' ->> 'utm_campaign' = 'dezembro_2026'),
  'evento de origem com os UTM na linha do tempo');

select public.site_lead_receber('{"nome":"Nome Trocado","whatsapp":"11977771091","utm":{"utm_source":"google","utm_campaign":"outra"}}', '10.9.0.2');
select is((select f.utm ->> 'utm_campaign' from familia f join pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977771091'), 'dezembro_2026',
  'telefone já conhecido não tem UTM nem origem sobrescritos');

select public.site_lead_receber('{"nome":"Caio Sintético","whatsapp":"(11) 97777-1092","origem":"google"}', '10.9.0.3');
select is((select f.origem::text from familia f join pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977771092'), 'google',
  'sem UTM, o "como conheceu" continua valendo');

-- 4. página de captação: UTM no evento -----------------------------------------------

insert into conversa (id, canal, telefone_e164, wa_jid, iniciada_por)
values ('a1090000-0000-4000-8000-0000000000c1', 'whatsapp', '+5511977771093', '5511977771093@s.whatsapp.net', 'cliente');
insert into privado.conversa_origem (conversa_id, canal_id, codigo, utm)
select 'a1090000-0000-4000-8000-0000000000c1', k.id, 'KZ-META', '{"utm_source":"meta","utm_campaign":"bio_dez"}' from privado.canal_captacao k where k.codigo = 'META';
insert into familia (id, nome_exibicao) values ('a1090000-0000-4000-8000-0000000000f1', 'Família Teste 109');
update conversa set familia_id = 'a1090000-0000-4000-8000-0000000000f1' where id = 'a1090000-0000-4000-8000-0000000000c1';
select ok(exists (select 1 from evento_familia e where e.familia_id = 'a1090000-0000-4000-8000-0000000000f1'
                  and e.tipo = 'origem' and e.dados -> 'utm' ->> 'utm_campaign' = 'bio_dez' and e.dados ->> 'canal' = 'META'),
  'link do canal grava os UTM da visita no evento de origem');

select * from finish();
rollback;
