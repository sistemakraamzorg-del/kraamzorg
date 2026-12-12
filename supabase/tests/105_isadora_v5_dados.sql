-- =============================================================================
-- supabase/tests/105_isadora_v5_dados.sql
--
-- Migration 0105 (Isadora v5, documento rev. 4 de 10/12/2026, PRD D-38): os
-- dados do treinamento v5.
--   2.1 a 2.4  Curitiba e a região metropolitana, taxa por bloco de 6 dias
--   3.1 e 3.2  agenda a partir de 20 semanas, retorno para as 20
--   4.x        base de conhecimento (enfermeira designada, candidatas, pré-natal
--              depois das 34 semanas, vagas limitadas, laserterapia)
--   5.1 a 5.4  "em torno de 20 minutos", cadência H e J, sem mensagem
--              automática na DPP
--   6.2, 6.3   parcelamento em até 4x; parabéns do nascimento
--   7.1, 7.3 a 7.5  dez termos fora do alerta; as três mensagens de alerta
--   1.2, 1.5, 1.6   áudio sem SAMU, "plano" no lugar de "pacote", páginas 7, 8 e 9
-- Só dado do seed e sintético desfeito no rollback.
-- =============================================================================

begin;
select plan(90);

-- -----------------------------------------------------------------------------
-- 1. Curitiba (2.1 a 2.4)
-- -----------------------------------------------------------------------------

select results_eq(
  $$ select r.nome, r.praca, r.taxa_deslocamento_centavos, r.limite_familias_semana, r.ativa
       from regiao r where r.praca = 'Curitiba' $$,
  $$ values ('Curitiba'::text, 'Curitiba'::text, 0, 3, true) $$,
  'região Curitiba: ativa, sem taxa própria, limite semanal 3 [confirmar: Leonardo]');

select results_eq(
  $$ select c.nome, c.uf::text, c.atendida, c.requer_confirmacao, c.taxa_deslocamento_centavos
       from cidade c join regiao r on r.id = c.regiao_id where r.praca = 'Curitiba' order by c.nome $$,
  $$ values ('Araucária'::text, 'PR', true, false, 30000),
            ('Campo Largo', 'PR', true, false, 30000),
            ('Colombo', 'PR', true, false, 25000),
            ('Curitiba', 'PR', true, false, 0),
            ('Pinhais', 'PR', true, false, 20000),
            ('São José dos Pinhais', 'PR', true, false, 25000) $$,
  'Curitiba sem taxa e as cinco da região metropolitana com a taxa de 10/12, atendidas e sem confirmar');

select results_eq(
  $$ select codigo_ibge, nome, regiao_intermediaria from municipio where regiao_intermediaria = 'Curitiba' order by codigo_ibge $$,
  $$ values (4101804, 'Araucária'::text, 'Curitiba'::text), (4104204, 'Campo Largo', 'Curitiba'),
            (4105805, 'Colombo', 'Curitiba'), (4106902, 'Curitiba', 'Curitiba'),
            (4119152, 'Pinhais', 'Curitiba'), (4125506, 'São José dos Pinhais', 'Curitiba') $$,
  'municípios do IBGE das seis cidades, na região intermediária Curitiba');

select is((select count(*)::integer from regiao where praca = 'Curitiba'), 1, 'uma região Curitiba só');
select is((select count(*)::integer from regiao), 4, 'São Paulo, Londrina, Futuro e Curitiba');

-- a taxa vale por bloco de 6 dias: em 12 dias, duas vezes (2.3 e 2.4)
select is(privado.taxa_deslocamento((select id from cidade where nome = 'São José dos Pinhais'), 6), 25000, 'São José dos Pinhais: R$ 250 em 6 dias');
select is(privado.taxa_deslocamento((select id from cidade where nome = 'São José dos Pinhais'), 12), 50000, 'São José dos Pinhais: duas vezes em 12 dias');
select is(privado.taxa_deslocamento((select id from cidade where nome = 'Pinhais'), 12), 40000, 'Pinhais: R$ 200 duas vezes em 12 dias');
select is(privado.taxa_deslocamento((select id from cidade where nome = 'Curitiba'), 12), 0, 'Curitiba capital: sem taxa em 12 dias');

-- cobertura que a Isadora consulta
select results_eq(
  $$ select r ->> 'status', r ->> 'praca', (r ->> 'tem_taxa')::boolean, r ? 'taxa'
       from (select agente.verificar_cobertura('Curitiba', null, null) r) x $$,
  $$ values ('atendida'::text, 'Curitiba'::text, false, false) $$,
  'Curitiba: atendida, sem taxa (2.2 e teste 2.5)');
select is(agente.verificar_cobertura('Curitiba', null, 'PR') ->> 'status', 'atendida', 'Curitiba/PR: atendida');
select is(agente.verificar_cobertura('São José dos Pinhais', null, null) ->> 'status', 'atendida', 'São José dos Pinhais: atendida');
select is(agente.verificar_cobertura('SJP', null, null) ->> 'status', 'atendida', 'SJP: atendida pelo apelido');
select is(agente.verificar_cobertura('Fazenda Rio Grande', null, null) ->> 'status', 'desconhecida',
  'outra cidade em volta de Curitiba: não confirmada, a Isadora consulta a equipe sem transferir (2.3)');
select is(agente.verificar_cobertura('Londrina', null, null) ->> 'status', 'atendida', 'Londrina segue atendida');
select is(agente.verificar_cobertura('Campinas', null, null) ->> 'status', 'nao_atendida', 'Campinas segue fora');

select is((select valor from parametro where chave = 'taxa_visivel_agente'), 'true'::jsonb,
  '2.4: a Isadora vê o valor da taxa (taxa_visivel_agente ligado)');
select is((select agente.verificar_cobertura('Pinhais', null, null) ->> 'taxa'), 'R$ 200', '2.4: Pinhais, R$ 200, sem ligar nada no teste');
update parametro set valor = 'false' where chave = 'taxa_visivel_agente';
select results_eq(
  $$ select (r ->> 'tem_taxa')::boolean, r ? 'taxa' from (select agente.verificar_cobertura('Pinhais', null, null) r) x $$,
  $$ values (true, false) $$,
  'desligado o parâmetro, a taxa existe mas o valor não aparece (volta ao C-17)');

-- com o valor da taxa visível (documento v5, 2.4; C-37): o valor da cidade e a cada quantos dias
update parametro set valor = 'true' where chave = 'taxa_visivel_agente';
select results_eq(
  $$ select c.nome, a ->> 'taxa', (a ->> 'taxa_a_cada_dias')::integer
       from (values ('Pinhais'), ('São José dos Pinhais'), ('Colombo'), ('Araucária'), ('Campo Largo')) c(nome),
            lateral (select agente.verificar_cobertura(c.nome, null, null) a) x
      order by c.nome $$,
  $$ values ('Araucária'::text, 'R$ 300', 6), ('Campo Largo', 'R$ 300', 6), ('Colombo', 'R$ 250', 6),
            ('Pinhais', 'R$ 200', 6), ('São José dos Pinhais', 'R$ 250', 6) $$,
  'taxa de cada cidade da região metropolitana, a cada 6 dias (2.4, T1b)');
select is(agente.verificar_cobertura('Curitiba', null, null) ->> 'taxa', null, 'Curitiba capital: nada de taxa');

-- a ficha da Isadora diz a cada quantos dias vale a taxa
update familia set cidade_informada = 'São José dos Pinhais', bairro = null
 where id = (select familia_id from conversa where familia_id is not null order by id limit 1);
create temp table t_ficha on commit drop as
  select agente.ficha_para_agente((select id from conversa where familia_id is not null order by id limit 1)) as r;
select ok((select r ->> 'ficha' like '%cobertura: atendida, com taxa de R$ 250 a cada 6 dias%' from t_ficha),
  'ficha: com o valor visível, a taxa sai "a cada 6 dias"');
select ok((select r ->> 'valores_permitidos' like '%Taxa de deslocamento (a cada 6 dias): R$ 250%' from t_ficha),
  'ficha: valores permitidos com a taxa de São José dos Pinhais, a cada 6 dias');
update parametro set valor = 'false' where chave = 'taxa_visivel_agente';
select ok((select (agente.ficha_para_agente((select id from conversa where familia_id is not null order by id limit 1)) ->> 'ficha')
                  like '%cobertura: atendida, com taxa%'
              and (agente.ficha_para_agente((select id from conversa where familia_id is not null order by id limit 1)) ->> 'ficha')
                  not like '%R$ 250%'),
  'ficha: com o valor oculto, só diz que há taxa');

-- -----------------------------------------------------------------------------
-- 2. Parâmetros e planos (3.1, 3.2, 5.1, 1.6, 6.2)
-- -----------------------------------------------------------------------------

select is((select valor from parametro where chave = 'agente_retorno_longo_prazo_semanas'), '20'::jsonb,
  'retorno de longo prazo: 20 semanas (3.2), não mais 26');
select is((select valor from parametro where chave = 'agenda_duracao_reuniao_texto'), '"em torno de 20 minutos"'::jsonb,
  'duração da reunião inicial dita à família: em torno de 20 minutos (5.1)');
select is((select valor from parametro where chave = 'agenda_bloco_minutos'), '30'::jsonb,
  'o bloco reservado na agenda da Edilaine não mudou');
select ok((select r ->> 'ficha' like '%Reunião inicial: online, com a Edilaine, em torno de 20 minutos, sem compromisso%' from t_ficha),
  'ficha: linha da reunião inicial com "em torno de 20 minutos"');
select ok((select r ->> 'ficha' not like '%30 minutos%' from t_ficha), 'ficha: nenhuma duração de 30 minutos');

select is((select valor ->> 'path' from parametro where chave = 'pdf_apresentacao'),
  'apresentacao/Kraamzorg_Apresentacao_Compacta_2026.pdf', 'PDF enviado: apresentação compacta de 27/11 (1.6)');
select is((select valor -> 'paginas' from parametro where chave = 'pdf_apresentacao'),
  '{"filho_unico": 7, "gemelar": 8, "areas_e_reserva": 9}'::jsonb, 'páginas: filho único 7, gemelares 8, áreas e reserva 9');
select ok((select not (valor ? 'tamanho_mb') from parametro where chave = 'pdf_apresentacao'), 'pdf_apresentacao: sem o tamanho da versão antiga');
select ok((select not (valor ? 'url') from parametro where chave = 'pdf_apresentacao'), 'pdf_apresentacao: sem o link antigo do Google Drive; o endereço vem de AGENTE_URL_PUBLICA_MARKETING + path');
select results_eq(
  $$ select (r -> 'pagina' ->> 'filho_unico')::integer, (r -> 'pagina' ->> 'gemelar')::integer, (r -> 'pagina' ->> 'areas_reserva')::integer from t_ficha $$,
  $$ values (7, 8, 9) $$,
  'ficha: pagina.filho_unico 7, pagina.gemelar 8 e pagina.areas_reserva 9');
select is((select count(*)::integer from pacote where pagina_pdf in (11, 12)), 0, 'nenhum plano aponta para as páginas 11 e 12 da versão antiga');
select ok((select valor -> 'palavras_evitadas' ? 'pacote' and valor -> 'palavras_evitadas' ? 'pacotes' and valor -> 'palavras_evitadas' ? 'mamãe'
             from parametro where chave = 'validador_listas'), '1.5: o validador barra "pacote" e "pacotes" e mantém as palavras de antes');
select is((select count(*)::integer from pacote where not gemelar and pagina_pdf is distinct from 7), 0, 'filho único: página 7');
select is((select count(*)::integer from pacote where gemelar and pagina_pdf is distinct from 8), 0, 'gemelares: página 8');

select results_eq(
  $$ select nome, tipo, valor from condicao_comercial where tipo = 'parcelamento' $$,
  $$ values ('4x sem juros no cartão'::text, 'parcelamento'::text, 4.00::numeric) $$,
  'condição comercial de parcelamento: até 4x sem juros (6.2)');
select is((select max(parcelas_max_sem_juros)::integer from pacote_versao where vigencia_fim is null), 4, 'versões vigentes dos planos: 4 parcelas sem juros');
select ok((select texto like '%até 4x sem juros%' from mensagem_modelo where chave = 'link_pagamento'), 'link de pagamento: até 4x sem juros');

select is((select objetivo from regua_faixa where mensagem_chave = 'regua_28_34'),
  'Reserva da agenda (aberta a partir de 20 semanas, vagas limitadas)', 'régua 28 a 34: sem "janela ideal" (3.1)');

-- -----------------------------------------------------------------------------
-- 3. Mensagens palavra por palavra do documento: aprovadas
-- -----------------------------------------------------------------------------

select results_eq(
  $$ select texto, status::text from mensagem_modelo where chave = 'alerta_saude' $$,
  $$ values ('{nome}, pelo que você está me contando, isso precisa ser avaliado por um profissional de saúde. Entre em contato com seu médico ou pediatra, ou procure um serviço de urgência. Se for uma emergência, ligue para o SAMU pelo 192. Estou avisando a nossa equipe.'::text, 'aprovado'::text) $$,
  '7.3: alerta de saúde para a família, aprovado');
select results_eq(
  $$ select texto, status::text from mensagem_modelo where chave = 'alerta_saude_sensivel' $$,
  $$ values ('{nome}, isso precisa ser avaliado por um profissional de saúde. Procure um serviço de urgência ou ligue para o SAMU pelo 192. A equipe já está sabendo.'::text, 'aprovado'::text) $$,
  '7.4: alerta para família em estado sensível, aprovado');
select results_eq(
  $$ select texto, status::text from mensagem_modelo where chave = 'alerta_emocional' $$,
  $$ values ('{nome}, obrigada por me contar. O que você está sentindo merece cuidado, e você não precisa passar por isso sozinha. Se houver risco, ligue para o SAMU no 192 ou procure um serviço de urgência. Você também pode falar com o CVV pelo 188, a qualquer hora. Estou avisando a nossa equipe.'::text, 'aprovado'::text) $$,
  '7.5: alerta de sofrimento emocional, aprovado');
select results_eq(
  $$ select texto, status::text from mensagem_modelo where chave = 'audio_nao_transcrito' $$,
  $$ values ('Não consegui ouvir o seu áudio agora. Pode me escrever?'::text, 'aprovado'::text) $$,
  '1.2: áudio que não deu para ouvir, sem SAMU, aprovado');
select results_eq(
  $$ select texto, status::text from mensagem_modelo where chave = 'nao_lead_candidata' $$,
  $$ values ('Que bom saber do seu interesse! Você pode enviar o seu currículo para contato@kraamzorgbrasil.com.br.'::text, 'aprovado'::text) $$,
  '4.3: enfermeira que quer trabalhar na Kraamzorg, aprovado');
select results_eq(
  $$ select texto, status::text, variaveis from mensagem_modelo where chave = 'cadencia_h_followup' $$,
  $$ values ('Oi, {nome}! Conseguiu ver a data da {gestante}? Assim que tiver, me manda que eu já confiro a disponibilidade 🤍'::text, 'aprovado'::text, array['nome','gestante']) $$,
  '5.2: cadência H, sem oferecer falar com a presenteada, aprovado');
select results_eq(
  $$ select texto, status::text, variaveis from mensagem_modelo where chave = 'cadencia_j_fora_area' $$,
  $$ values ('{nome}, hoje atendemos São Paulo, Londrina e Curitiba, então ainda não chegamos em {cidade}. Se tiver alguém conhecida nessas cidades, vamos adorar ajudar.'::text, 'aprovado'::text, array['nome','cidade']) $$,
  '5.3: cadência J, sem "posso te avisar", com Curitiba, aprovado');

-- áudio que falhou: nada de SAMU nem de urgência na mensagem
select ok((select texto !~* 'samu|urgência|192' from mensagem_modelo where chave = 'audio_nao_transcrito'), '1.2: sem SAMU nem urgência');
-- a Isadora entrega a mensagem do áudio (precisa estar aprovada)
select is((select agente.mensagem_sistema((select id from conversa order by id limit 1), 'audio_nao_transcrito') ->> 'texto'),
  'Não consegui ouvir o seu áudio agora. Pode me escrever?', 'agente.mensagem_sistema devolve o texto novo do áudio');

-- -----------------------------------------------------------------------------
-- 4. Texto que a programação escreveu: rascunho, para o Leonardo aprovar
-- -----------------------------------------------------------------------------

select results_eq(
  $$ select texto, status::text, variaveis from mensagem_modelo where chave = 'parabens_nascimento' $$,
  $$ values ('Que alegria, parabéns pela chegada de {bebe}! 🤍 A {enfermeira} vai entrar em contato com vocês para combinar o início do atendimento.'::text, 'rascunho'::text, array['bebe','enfermeira']) $$,
  '6.3: parabéns do nascimento, sem pedir previsão de alta, mantém {bebe} e {enfermeira}, em rascunho');
select ok((select texto !~* 'previs' from mensagem_modelo where chave = 'parabens_nascimento'), '6.3: sem pedir previsão de alta');
select results_eq(
  $$ select status::text, texto like '%em torno de 20 minutos%', texto ~* 'janela ideal|15 minutos|28 e 36' from mensagem_modelo where chave = 'regua_28_34' $$,
  $$ values ('rascunho'::text, true, false) $$,
  'régua 28 a 34: sem janela ideal e sem 15 minutos, em rascunho');
select results_eq(
  $$ select status::text, texto like '%20 semanas%', texto ~* '26' from mensagem_modelo where chave = 'cadencia_g_26_semanas' $$,
  $$ values ('rascunho'::text, true, false) $$,
  'cadência G: retorno nas 20 semanas, em rascunho');
select results_eq(
  $$ select status::text, texto like '%a enfermeira vai te chamar%', texto like '%Edilaine%' from mensagem_modelo where chave in ('pagamento_confirmado') $$,
  $$ values ('rascunho'::text, true, false) $$,
  '4.5: pagamento confirmado, quem chama para o pré-natal é a enfermeira');
select ok((select texto like '%a enfermeira vai te chamar%' and texto not like '%Edilaine%' from mensagem_modelo where chave = 'pagamento_confirmado_34s'),
  '4.5: pagamento confirmado depois das 34 semanas, quem chama é a enfermeira');
select ok((select texto like '%em torno de 20 minutos%' and texto !~ '30 minutos' from mensagem_modelo where chave = 'followup_d3'),
  '5.1: retorno de 3 dias, reunião em torno de 20 minutos');
select ok((select texto like '%em torno de 20 minutos%' and texto !~ '15 minutos' from privado.modelo_whatsapp where mensagem_chave = 'regua_28_34'),
  '5.1: modelo da Meta da faixa 28 a 34 sem a janela ideal e sem 15 minutos');

-- 5.1: nenhuma mensagem para a família diz outra duração de reunião
select is_empty(
  $$ select chave from mensagem_modelo where destinatario = 'familia' and texto ~* '(15|30) minutos' and chave !~ '^(formulario|pesquisa|portal)_' $$,
  '5.1: nenhuma mensagem para a família cita a reunião de 15 ou 30 minutos');

-- -----------------------------------------------------------------------------
-- 5. "Pacote" vira "plano" (1.5) e escrita da marca
-- -----------------------------------------------------------------------------

select is_empty($$ select chave from mensagem_modelo where destinatario = 'familia' and texto ~* '(^|[^{_a-z])pacotes?' $$,
  '1.5: nenhuma mensagem para a família diz "pacote"');
select is_empty($$ select titulo from agente.base_conhecimento where texto ~* '(^|[^{_a-z])pacotes?' $$,
  '1.5: nenhum item da base de conhecimento diz "pacote"');
select is((select texto from mensagem_modelo where chave = 'formulario_ajuda_pacote'),
  'O plano que vocês escolheram com a equipe já vem marcado. Se quiser trocar, escolha outro; a equipe confere tudo antes do contrato.',
  '1.5: ajuda do formulário com "plano"');
select ok(exists (select 1 from agente.base_conhecimento where titulo = 'Posso parcelar o pagamento?' and texto like 'Sim. Todos os planos podem ser parcelados em até 4 vezes sem juros%'),
  '6.2: base de conhecimento do parcelamento, planos e até 4 vezes sem juros');
select is_empty(
  $$ select chave from mensagem_modelo
      where chave in ('alerta_saude','alerta_saude_sensivel','alerta_emocional','audio_nao_transcrito','nao_lead_candidata',
                      'cadencia_h_followup','cadencia_j_fora_area','parabens_nascimento','regua_28_34','cadencia_g_26_semanas',
                      'followup_d3','pagamento_confirmado','pagamento_confirmado_34s')
        and texto ~ '[–—]' $$,
  'nenhum travessão nem meia-risca nos textos desta rodada');
select is_empty(
  $$ select titulo from agente.base_conhecimento
      where titulo !~ '^Conversa modelo' and (texto ~ '[–—]' or texto ~* 'mãezinha|mamãe|papai') $$,
  'nenhum travessão, mãezinha, mamãe ou papai na base de conhecimento (fora as conversas modelo)');
select is_empty(
  $$ select chave from mensagem_modelo
      where chave in ('alerta_saude','alerta_saude_sensivel','alerta_emocional','audio_nao_transcrito','nao_lead_candidata',
                      'cadencia_h_followup','cadencia_j_fora_area','parabens_nascimento','regua_28_34','cadencia_g_26_semanas')
        and texto ~* 'mãezinha|mamãe|papai' $$,
  'nenhuma "mãezinha", "mamãe" ou "papai" nos textos desta rodada');

-- -----------------------------------------------------------------------------
-- 6. Alerta de saúde: dez termos fora do alerta automático (7.1)
-- -----------------------------------------------------------------------------

select results_eq(
  $$ select count(*)::integer, bool_and(not ativo) from termo_alerta
      where termo in ('desmaiei', 'ficou roxa', 'ficou roxinho', 'nasceu morta', 'nasceu morto',
                      'natimorta', 'não está respirando', 'parou de respirar', 'sangrando', 'sem batimentos') $$,
  $$ values (10, true) $$,
  '7.1: os dez termos existem e estão desativados (nunca apagados)');
select is((select count(*)::integer from termo_alerta), 30, '7.1: nenhum termo foi apagado');
select is((select count(*)::integer from termo_alerta where ativo), 20, '7.1: os outros 20 seguem ativos');
select is((select count(*)::integer from termo_alerta where termo in ('febre', 'convulsão', 'perdi o bebê', 'sangramento', 'não respira') and ativo), 5,
  '7.1: termos fora da lista do documento seguem ativos');

-- -----------------------------------------------------------------------------
-- 7. 5.4: conferência do nascimento na DPP é do atendimento humano
-- -----------------------------------------------------------------------------

select is((select executor::text from automacao where id = 'checkin_dpp'), 'humano_tarefa', '5.4: check-in da DPP é tarefa humana, não mensagem do agente');
select ok((select not coalesce(valor ? 'checkin_dpp', false) from parametro where chave = 'envio_automatico_tarefas'),
  '5.4: o check-in da DPP não está nos envios automáticos');
select ok((select not (acoes::text ~* 'mensagem') from automacao where id = 'checkin_dpp'), '5.4: o check-in da DPP não tem ação de mensagem');

-- -----------------------------------------------------------------------------
-- 8. Base de conhecimento (4.1, 4.3, 4.4, 4.5, 4.6, 4.7, 3.1, 3.3, 2.1)
-- -----------------------------------------------------------------------------

select results_eq(
  $$ select status::text, texto like 'Como a data do parto pode variar, nós só designamos a enfermeira que fará o seu atendimento quando você interna para ganhar o bebê. Esse modelo é o que garante que vamos conseguir atendê-la independente da data do parto. Todas as enfermeiras são especializadas e seguem o mesmo protocolo.%'
       from agente.base_conhecimento where tipo = 'objecao' and titulo = 'Objeção: "qual enfermeira vai atender a gente?"' $$,
  $$ values ('aprovado'::text, true) $$,
  '4.1: enfermeira designada só na internação, texto do documento, aprovado');
select ok((select texto !~* 'nome da enfermeira|Sarah|Juliane|Inaiê|Wanessa|Jéssica' from agente.base_conhecimento where titulo like 'Objeção: "qual enfermeira%'),
  '4.1: sem citar nomes');
select results_eq(
  $$ select tipo::text, status::text, texto like 'Que bom saber do seu interesse! Você pode enviar o seu currículo para contato@kraamzorgbrasil.com.br.%',
            texto like '%Não existe outro banco de candidatas%'
       from agente.base_conhecimento where titulo = 'Enfermeira que quer trabalhar na Kraamzorg' $$,
  $$ values ('politica'::text, 'aprovado'::text, true, true) $$,
  '4.3 e 4.4: candidatas só pelo e-mail, sem outro banco, aprovado');
select results_eq(
  $$ select status::text, texto from agente.base_conhecimento where titulo = 'Cliente que já contratou: quando é a consulta pré-natal?' $$,
  $$ values ('aprovado'::text, 'Depois que você completar 34 semanas, a enfermeira vai entrar em contato para agendar a consulta pré-natal online.'::text) $$,
  '4.5: pré-natal depois das 34 semanas com a enfermeira, aprovado');
select results_eq(
  $$ select status::text, texto like 'A agenda para contratação abre a partir de 20 semanas e depois fica sujeita à disponibilidade de vagas. Nós trabalhamos com vagas limitadas.%',
            texto like '%nunca invente número de vagas%'
       from agente.base_conhecimento where titulo = 'Quando reservar e vagas limitadas' $$,
  $$ values ('aprovado'::text, true, true) $$,
  '3.1 e 3.3: agenda a partir de 20 semanas e vagas limitadas, sem inventar número, aprovado');
select results_eq(
  $$ select status::text, texto like 'A laserterapia está inclusa nos atendimentos, quando indicada.%',
            texto like '%laserterapia em dias extras%Leonardo vai explicar%'
       from agente.base_conhecimento where titulo = 'Laserterapia' $$,
  $$ values ('aprovado'::text, true, true) $$,
  '4.6 e 4.7: laserterapia inclusa quando indicada; dias extras vão ao Leonardo, aprovado');
select ok((select texto like '%inclusa nos atendimentos quando indicada%' from agente.base_conhecimento where titulo = 'Amamentação: como a Kraamzorg apoia'),
  '4.6: apoio à amamentação com laserterapia inclusa quando indicada');
select results_eq(
  $$ select status::text, texto !~ 'janela ideal|28 e 36', texto like '%a partir de 20 semanas%', texto like '%só é designada quando a mãe interna%'
       from agente.base_conhecimento where titulo = 'Como funciona a reserva' $$,
  $$ values ('rascunho'::text, true, true, true) $$,
  '3.1 e 4.1: reserva sem a janela ideal, a partir de 20 semanas, designação na internação, em rascunho');
select results_eq(
  $$ select status::text, texto like '%São Paulo, Londrina e Curitiba%', texto like '%Curitiba, a capital, sem taxa%',
            texto like '%São José dos Pinhais, Colombo, Pinhais, Araucária e Campo Largo%', texto !~ 'R\$'
       from agente.base_conhecimento where tipo = 'cobertura' and titulo = 'Atendem a minha região?' $$,
  $$ values ('rascunho'::text, true, true, true, true) $$,
  '2.1 a 2.3: cobertura com as três cidades, Curitiba sem taxa e a região metropolitana, sem valor em reais, em rascunho');
select ok((select texto like '%São Paulo, Londrina e Curitiba%' from agente.base_conhecimento where tipo = 'equipe'),
  '2.1: a equipe atua nas três cidades');
select is((select count(*)::integer from agente.base_conhecimento where status = 'aprovado'), 5,
  'aprovados na base: os cinco do documento (enfermeira designada, candidatas, pré-natal, vagas, laserterapia)');
select is_empty($$ select titulo from agente.base_conhecimento where char_length(texto) > 1500 $$, 'todo item da base cabe nos 1500 caracteres');
select ok((select count(*) = 1 from agente.base_conhecimento where titulo = 'Laserterapia'), 'item da laserterapia não duplicado');

-- a Isadora recebe só o aprovado: os cinco entram na base indexável
select ok(exists (select 1 from agente.base_para_indexar() where titulo = 'Laserterapia'), 'base indexável: laserterapia aprovada entra');
select ok(not exists (select 1 from agente.base_para_indexar() where titulo = 'Atendem a minha região?'), 'base indexável: o texto em rascunho não entra');
select ok(exists (select 1 from agente.base_para_indexar() where tipo = 'cobertura' and titulo = 'Curitiba' and texto like '%Pinhais%'),
  'base indexável: Curitiba entra como praça atendida, com as cidades');

select * from finish();
rollback;
