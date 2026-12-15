-- =============================================================================
-- supabase/tests/116_origem_anuncio.sql
--
-- Migration 0116 (PRD D-42): origem do lead pela evidência do anúncio.
--   1. privado.captacao_anuncio e privado.captacao_clique limpam o que entra;
--      privado.captacao_origem_por_clique usa o mapa de
--      parametro.site_lead.clique_origem. Nenhuma tem grant.
--   2. agente.registrar_anuncio: conversa sem canal vai para o METAWPP e a
--      família nasce meta_ads; conversa com código de canal e família que já
--      tem origem só guardam os dados do anúncio; uma vez por conversa; só o
--      n8n_agente executa.
--   3. public.site_lead_receber: fbclid vira meta_ads e gclid vira google sem
--      UTM; UTM mapeado vale antes do clique; clique vale antes do "como
--      conheceu"; sem nada, "site".
--
-- Só dado sintético, criado aqui e desfeito no rollback.
-- =============================================================================

begin;
select plan(30);

create temp table t_r (chave text primary key, j jsonb);
grant all on t_r to public;

-- 1. limpeza e mapa ---------------------------------------------------------------

select is(privado.captacao_anuncio('{"anuncio_id":"120210000000000001","ctwa_clid":"AbC-123_x.y","anuncio_fonte":"FB_Ads","anuncio_url":"https://fb.me/abc123","anuncio_titulo":"Pós-parto {com} cuidado","texto":"não entra"}'),
  '{"anuncio_id":"120210000000000001","ctwa_clid":"AbC-123_x.y","anuncio_fonte":"FB_Ads","anuncio_url":"https://fb.me/abc123","anuncio_titulo":"Pós-parto com cuidado"}'::jsonb,
  'dados do anúncio: só as cinco chaves, título sem chaves');
select is(privado.captacao_anuncio('{"anuncio_id":"1 2<script>","anuncio_url":"javascript:alert(1)","anuncio_titulo":"Só título"}'), '{}'::jsonb,
  'valor fora do formato cai; título sozinho não conta');
select is(privado.captacao_anuncio('"texto"'), '{}'::jsonb, 'o que não é objeto vira vazio');
select is(privado.captacao_clique('{"fbclid":"IwAR0abc_DEF-123","gclid":"com espaço","outro":"x"}'), '{"fbclid":"IwAR0abc_DEF-123"}'::jsonb,
  'identificador de clique: só as chaves conhecidas e o formato esperado');
select is(privado.captacao_origem_por_clique('{"fbclid":"x"}'), 'meta_ads'::origem_lead, 'fbclid vira meta_ads');
select is(privado.captacao_origem_por_clique('{"wbraid":"x"}'), 'google'::origem_lead, 'wbraid vira google');
select is(privado.captacao_origem_por_clique('{}'), null::origem_lead, 'sem clique, nada');
update parametro set valor = valor - 'clique_origem' where chave = 'site_lead';
select is(privado.captacao_origem_por_clique('{"fbclid":"x"}'), null::origem_lead, 'sem o mapa no parâmetro, o clique não dá origem');
update parametro set valor = valor || '{"clique_origem": [{"chaves": ["gclid", "gbraid", "wbraid"], "origem": "google"}, {"chaves": ["fbclid"], "origem": "meta_ads"}]}'::jsonb where chave = 'site_lead';
select ok(not has_function_privilege('authenticated', 'privado.captacao_anuncio(jsonb)', 'execute')
      and not has_function_privilege('authenticated', 'privado.captacao_clique(jsonb)', 'execute')
      and not has_function_privilege('authenticated', 'privado.captacao_origem_por_clique(jsonb)', 'execute'),
  'o app não chama as funções de limpeza nem o mapa');
select ok(has_function_privilege('n8n_agente', 'agente.registrar_anuncio(uuid, jsonb)', 'execute')
      and not has_function_privilege('authenticated', 'agente.registrar_anuncio(uuid, jsonb)', 'execute')
      and not has_function_privilege('service_role', 'agente.registrar_anuncio(uuid, jsonb)', 'execute'),
  'só o n8n_agente registra o anúncio');
select ok(exists (select 1 from privado.canal_captacao k where k.codigo = 'METAWPP' and k.origem = 'meta_ads' and k.ativo),
  'o canal METAWPP existe, com origem meta_ads');

-- 2. anúncio de clique para o WhatsApp ----------------------------------------------

-- 2a. conversa nova, sem família: o canal entra agora, a origem quando a família nascer
insert into t_r select 'm1', agente.registrar_mensagem('5511977771161@s.whatsapp.net', 'entrada', 'cliente', 'Olá! Quero saber mais', 'texto', 'T116-MSG-1', 'Lead Sintético', '5511977771161', null, null);
insert into t_r select 'a1', agente.registrar_anuncio((select (j ->> 'conversa_id')::uuid from t_r where chave = 'm1'),
  '{"anuncio_id":"120210000000000001","ctwa_clid":"clid_116","anuncio_fonte":"FB_Ads","anuncio_url":"https://fb.me/abc123","anuncio_titulo":"Campanha de dezembro"}');
select is((select j ->> 'ok' from t_r where chave = 'a1'), 'true', 'anúncio registrado na conversa nova');
select is((select o.codigo || ' ' || (o.utm ->> 'anuncio_id') from privado.conversa_origem o where o.conversa_id = (select (j ->> 'conversa_id')::uuid from t_r where chave = 'm1')),
  'METAWPP 120210000000000001', 'a conversa vai para o canal METAWPP, com o id do anúncio');
insert into familia (id, nome_exibicao) values ('a1160000-0000-4000-8000-0000000000f1', 'Família Teste 116 A');
update conversa set familia_id = 'a1160000-0000-4000-8000-0000000000f1' where id = (select (j ->> 'conversa_id')::uuid from t_r where chave = 'm1');
select is((select f.origem::text || ' ' || f.codigo_origem || ' ' || (f.utm ->> 'anuncio_url') from familia f where f.id = 'a1160000-0000-4000-8000-0000000000f1'),
  'meta_ads METAWPP https://fb.me/abc123', 'a família nasce meta_ads, com o canal e o link do anúncio');
select ok(exists (select 1 from evento_familia e where e.familia_id = 'a1160000-0000-4000-8000-0000000000f1' and e.tipo = 'origem'
                  and e.titulo = 'Origem registrada pelo anúncio que abre o WhatsApp'
                  and e.dados ->> 'origem' = 'meta_ads' and e.dados -> 'utm' ->> 'anuncio_titulo' = 'Campanha de dezembro'),
  'evento de origem na linha do tempo, com o anúncio');
select is((agente.registrar_anuncio((select (j ->> 'conversa_id')::uuid from t_r where chave = 'm1'), '{"anuncio_id":"999"}') ->> 'repetido'), 'true',
  'segundo anúncio na mesma conversa não troca nada');
select is((select count(*)::integer from evento_familia e where e.familia_id = 'a1160000-0000-4000-8000-0000000000f1' and e.tipo = 'origem'), 1,
  'um evento de origem só');

-- 2b. código de canal na primeira mensagem vale; o anúncio só é guardado
insert into privado.canal_captacao (codigo, nome, origem) values ('T116IG', 'Canal de teste 116', 'instagram_organico');
insert into t_r select 'm2', agente.registrar_mensagem('5511977771162@s.whatsapp.net', 'entrada', 'cliente',
  'Oi (' || (select valor ->> 'prefixo' from parametro where chave = 'captacao') || '-T116IG)', 'texto', 'T116-MSG-2', 'Lead Sintético', '5511977771162', null, null);
insert into t_r select 'a2', agente.registrar_anuncio((select (j ->> 'conversa_id')::uuid from t_r where chave = 'm2'), '{"ctwa_clid":"clid_116_b","anuncio_fonte":"ctwa_ad"}');
insert into familia (id, nome_exibicao) values ('a1160000-0000-4000-8000-0000000000f2', 'Família Teste 116 B');
update conversa set familia_id = 'a1160000-0000-4000-8000-0000000000f2' where id = (select (j ->> 'conversa_id')::uuid from t_r where chave = 'm2');
select is((select f.origem::text || ' ' || f.codigo_origem || ' ' || (f.utm ->> 'ctwa_clid') from familia f where f.id = 'a1160000-0000-4000-8000-0000000000f2'),
  'instagram_organico T116IG clid_116_b', 'o código do canal dá a origem; o anúncio fica guardado junto');
select is((select j ->> 'canal_novo' from t_r where chave = 'a2'), 'false', 'a conversa não troca de canal');

-- 2c. família que já tem origem: fica, com o anúncio guardado e o evento
insert into familia (id, nome_exibicao, origem) values ('a1160000-0000-4000-8000-0000000000f3', 'Família Teste 116 C', 'indicacao_obstetra');
insert into conversa (id, canal, telefone_e164, wa_jid, iniciada_por, familia_id)
values ('a1160000-0000-4000-8000-0000000000c3', 'whatsapp', '+5511977771163', '5511977771163@s.whatsapp.net', 'cliente', 'a1160000-0000-4000-8000-0000000000f3');
select is((agente.registrar_anuncio('a1160000-0000-4000-8000-0000000000c3', '{"anuncio_id":"120210000000000003","anuncio_fonte":"ad"}') ->> 'origem'), 'indicacao_obstetra',
  'família com origem declarada continua com ela');
select ok(exists (select 1 from familia f where f.id = 'a1160000-0000-4000-8000-0000000000f3' and f.codigo_origem is null and f.utm ->> 'anuncio_id' = '120210000000000003')
      and exists (select 1 from evento_familia e where e.familia_id = 'a1160000-0000-4000-8000-0000000000f3' and e.tipo = 'origem'
                  and e.titulo = 'Mensagem veio de anúncio da Meta' and (e.dados ->> 'origem_mantida')::boolean),
  'o anúncio fica na família e na linha do tempo, sem trocar a origem');

-- 2d. família já ligada e ainda desconhecida: vira meta_ads na hora
insert into familia (id, nome_exibicao) values ('a1160000-0000-4000-8000-0000000000f4', 'Família Teste 116 D');
insert into conversa (id, canal, telefone_e164, wa_jid, iniciada_por, familia_id)
values ('a1160000-0000-4000-8000-0000000000c4', 'whatsapp', '+5511977771164', '5511977771164@s.whatsapp.net', 'cliente', 'a1160000-0000-4000-8000-0000000000f4');
select is((agente.registrar_anuncio('a1160000-0000-4000-8000-0000000000c4', '{"ctwa_clid":"clid_116_d"}') ->> 'origem'), 'meta_ads',
  'família sem origem vira meta_ads na hora');

select is((agente.registrar_anuncio('a1160000-0000-4000-8000-0000000000c4', '{"anuncio_titulo":"só título"}') ->> 'motivo'), 'sem_anuncio', 'sem dado válido, nada é gravado');
select is((agente.registrar_anuncio('a1160000-0000-4000-8000-00000000dead', '{"ctwa_clid":"x"}') ->> 'motivo'), 'conversa_inexistente', 'conversa que não existe é recusada');

-- 3. formulário do site com identificador de clique ---------------------------------

select public.site_lead_receber('{"nome":"Dora Sintética","whatsapp":"(11) 97777-1165","clique":{"fbclid":"IwAR0abc_DEF-123"}}', '10.116.0.1');
select is((select f.origem::text || ' ' || (f.utm ->> 'fbclid') from familia f join pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977771165'),
  'meta_ads IwAR0abc_DEF-123', 'fbclid sem UTM vira meta_ads e fica guardado');
select ok(exists (select 1 from evento_familia e join pessoa p on p.familia_id = e.familia_id
                  where p.telefone_e164 = '+5511977771165' and e.tipo = 'origem' and e.dados ->> 'origem' = 'meta_ads' and e.dados -> 'utm' ? 'fbclid'),
  'evento de origem do formulário com o clique');
select public.site_lead_receber('{"nome":"Elis Sintética","whatsapp":"(11) 97777-1166","origem":"indicacao_amigo","clique":{"gclid":"Cj0KCQ_abc"}}', '10.116.0.2');
select is((select f.origem::text from familia f join pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977771166'), 'google',
  'gclid vale antes do "como conheceu"');
select public.site_lead_receber('{"nome":"Fabi Sintética","whatsapp":"(11) 97777-1167","utm":{"utm_source":"google","utm_medium":"cpc"},"clique":{"fbclid":"abc"}}', '10.116.0.3');
select is((select f.origem::text from familia f join pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977771167'), 'google',
  'UTM mapeado vale antes do clique');
select public.site_lead_receber('{"nome":"Gabi Sintética","whatsapp":"(11) 97777-1168","clique":{"fbclid":"<script>"}}', '10.116.0.4');
select is((select f.origem::text || ' ' || coalesce(f.utm::text, 'sem utm') from familia f join pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977771168'),
  'site sem utm', 'clique fora do formato é descartado e o lead fica "site"');
select public.site_lead_receber('{"nome":"Hilda Sintética","whatsapp":"(11) 97777-1169","origem":"indicacao_pediatra"}', '10.116.0.5');
select is((select f.origem::text from familia f join pessoa p on p.familia_id = f.id where p.telefone_e164 = '+5511977771169'), 'indicacao_pediatra',
  'sem UTM e sem clique, o "como conheceu" continua valendo');

select * from finish();
rollback;
