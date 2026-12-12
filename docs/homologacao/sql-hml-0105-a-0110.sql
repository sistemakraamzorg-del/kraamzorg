-- Homologação: migrations 0105 a 0110 numa transação só. Se qualquer parte falhar, nada fica gravado.
-- Antes: PDF em marketing/apresentacao/ (feito) e AGENTE_URL_PUBLICA_MARKETING na Vercel (feito).
begin;

-- ===== 0105_isadora_v5_dados.sql =====
-- =============================================================================
-- 0105 · Isadora v5, parte dos dados (documento "Treinamento v5 · Ajustes para
-- a equipe de programação", rev. 4, aprovado pela Kraamzorg em 10/12/2026;
-- PRD D-38 e tabela 3.3)
--
-- O documento é o registro de aprovação (Leonardo e Edilaine, 10/12). Texto
-- que está no documento palavra por palavra entra 'aprovado'. Troca que o
-- documento manda fazer (pacote vira plano, "em torno de 20 minutos") muda só
-- o texto e mantém o status. Texto que a programação precisou escrever
-- (reserva a partir de 20 semanas, parabéns do nascimento, cobertura com
-- Curitiba) entra 'rascunho', para o Leonardo aprovar. O item 1.1 do documento
-- (ler exames e documentos na imagem) está fora desta rodada (PRD C-52).
--
--   2.1 a 2.4  Curitiba: região, cidades e taxas por bloco de 6 dias;
--              municípios do IBGE para a cobertura de município vizinho
--   3.1 e 3.2  agenda aberta a partir de 20 semanas, retorno para as 20
--   4.x        base de conhecimento: enfermeira designada (4.1), candidatas
--              (4.3, 4.4), pré-natal depois das 34 semanas (4.5), laserterapia
--              (4.6, 4.7), vagas limitadas (3.3), cobertura com Curitiba
--   5.1        reunião inicial "em torno de 20 minutos" em todo texto e na
--              ficha da Isadora (parâmetro novo; agenda_bloco_minutos segue
--              sendo o tamanho do bloco na agenda da Edilaine)
--   5.2, 5.3   cadência H e J com o texto do documento; 5.4 sem mensagem
--              automática na DPP (já é tarefa interna desde a 0073)
--   6.2, 6.3   parcelamento em até 4x; parabéns do nascimento sem previsão de alta
--   7.1, 7.3 a 7.5  dez termos fora do alerta automático; três mensagens de alerta
--   1.2        áudio que não deu para ouvir, sem SAMU
--   1.5        "pacote" vira "plano" em todo texto para a família
--   1.6        apresentação compacta de 27/11: páginas 7, 8 e 9
--
-- Os seeds de dev e hml já chegam com estes valores (seed.sql e dados/), e esta
-- migration leva o mesmo a um banco que já tinha o seed antigo. Tudo é
-- idempotente: rodar de novo não muda nada.
--   2.4        taxa_visivel_agente liga: a Isadora cita a taxa da cidade da família
--              (PRD C-17 revisado; a ficha diz "a cada 6 dias", C-37)
--   1.5        "pacote" e "pacotes" entram nas palavras que o validador barra
-- SQL escrito, não aplicado: depende de revisão humana.
-- =============================================================================


-- =============================================================================
-- 1. Curitiba (2.1 a 2.4, PRD 3.3)
-- =============================================================================

-- Limite de famílias por semana: o documento não traz número; entra 3, a mesma
-- mensagem pública das outras regiões (PRD 3.4) [confirmar: Leonardo].
insert into public.regiao (nome, praca, taxa_deslocamento_centavos, limite_familias_semana, ativa)
select 'Curitiba', 'Curitiba', 0, 3, true
 where not exists (select 1 from public.regiao r where r.praca = 'Curitiba');

-- Taxa por bloco de 6 dias (parametro.taxa_deslocamento_dias_base): em 12 dias
-- a proposta cobra duas vezes (privado.taxa_deslocamento). Valores de 10/12.
insert into public.cidade (nome, uf, regiao_id, atendida, requer_confirmacao, taxa_deslocamento_centavos, aliases, observacao)
select v.nome, 'PR', r.id, true, false, v.taxa, v.aliases, v.observacao
  from (values
    ('Curitiba',              0,     array[]::text[], 'Capital, todos os bairros, sem taxa (apresentação de 27/11; Isadora v5, 2.2)'),
    ('Pinhais',               20000, array[]::text[], 'Região metropolitana de Curitiba; lista da Edilaine (01/12) e valor da Kraamzorg (10/12), por bloco de 6 dias (Isadora v5, 2.3 e 2.4)'),
    ('São José dos Pinhais',  25000, array['SJP'],    'Região metropolitana de Curitiba; lista da Edilaine (01/12) e valor da Kraamzorg (10/12), por bloco de 6 dias (Isadora v5, 2.3 e 2.4)'),
    ('Colombo',               25000, array[]::text[], 'Região metropolitana de Curitiba; lista da Edilaine (01/12) e valor da Kraamzorg (10/12), por bloco de 6 dias (Isadora v5, 2.3 e 2.4)'),
    ('Araucária',             30000, array[]::text[], 'Região metropolitana de Curitiba; lista da Edilaine (01/12) e valor da Kraamzorg (10/12), por bloco de 6 dias (Isadora v5, 2.3 e 2.4)'),
    ('Campo Largo',           30000, array[]::text[], 'Região metropolitana de Curitiba; lista da Edilaine (01/12) e valor da Kraamzorg (10/12), por bloco de 6 dias (Isadora v5, 2.3 e 2.4)')
  ) as v(nome, taxa, aliases, observacao)
  join public.regiao r on r.praca = 'Curitiba'
on conflict do nothing;

-- Códigos do IBGE das seis cidades, na região intermediária 'Curitiba' (o nome
-- da região): a cobertura usa isso para tratar outro município da mesma região
-- como "confirmar". Outras cidades em volta de Curitiba não estão aqui de
-- propósito: ficam "desconhecida" e a Isadora consulta a equipe sem transferir
-- (documento, 2.3). Só entram códigos informados pela Kraamzorg.
insert into public.municipio (codigo_ibge, nome, uf, regiao_intermediaria) values
  (4106902, 'Curitiba', 'PR', 'Curitiba'),
  (4125506, 'São José dos Pinhais', 'PR', 'Curitiba'),
  (4101804, 'Araucária', 'PR', 'Curitiba'),
  (4105805, 'Colombo', 'PR', 'Curitiba'),
  (4119152, 'Pinhais', 'PR', 'Curitiba'),
  (4104204, 'Campo Largo', 'PR', 'Curitiba')
on conflict (codigo_ibge) do nothing;


-- =============================================================================
-- 2. Parâmetros
-- =============================================================================

-- 3.1 e 3.2: a agenda abre a partir de 20 semanas; quem ainda não chegou lá
-- volta para as 20 (antes 26, "janela ideal").
update public.parametro
   set valor = '20',
       descricao = '[v4.9, v5 3.2] Treinamento v4, 9.3 e 9.6: depois do D+14 a conversa vai para a nutrição de longo prazo, com retorno marcado para a semana gestacional deste parâmetro. Isadora v5 (10/12): a agenda para contratação abre a partir de 20 semanas, então o retorno de quem ainda não chegou lá é combinado para as 20 (antes 26, "janela ideal" que saiu). Sem DPP, não há data de retorno [confirmar: Leonardo].',
       atualizado_em = now()
 where chave = 'agente_retorno_longo_prazo_semanas';

update public.parametro
   set descricao = replace(descricao, '(a reunião de 30 minutos)', '(a reunião inicial, em torno de 20 minutos)')
 where chave = 'agente_depoimentos_aprovados' and descricao like '%(a reunião de 30 minutos)%';

update public.automacao
   set descricao = replace(descricao, '(reunião de 30 minutos;', '(reunião inicial, em torno de 20 minutos;')
 where id = 'followup_d3_d14' and descricao like '%(reunião de 30 minutos;%';

-- 5.1: o que a Isadora diz da duração da reunião inicial. O tamanho do bloco
-- na agenda da Edilaine (agenda_bloco_minutos) não muda.
insert into public.parametro (chave, valor, descricao) values
  ('agenda_duracao_reuniao_texto', '"em torno de 20 minutos"',
   '[v5, 5.1] Como a Isadora fala da duração da reunião inicial com a Edilaine, em toda mensagem (linha "Reunião inicial" da ficha e retornos da cadência). Texto, não número: a agenda continua reservando agenda_bloco_minutos. Confirmado por Leonardo em 10/12.')
on conflict (chave) do update set valor = excluded.valor, descricao = excluded.descricao;

-- 1.6: apresentação compacta de 27/11 (10 lâminas, já com "planos" e Curitiba).
-- Bucket público "marketing" (CLAUDE.md: a única exceção a storage privado é o
-- PDF comercial da apresentação). Só onde existe o schema storage.
do $$
begin
  if to_regclass('storage.buckets') is not null then
    insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
    values ('marketing', 'marketing', true, 10485760, array['application/pdf'])
    on conflict (id) do nothing;
  end if;
end $$;

-- ATENÇÃO, nesta ordem: (1) o arquivo já está em marketing/apresentacao/;
-- (2) AGENTE_URL_PUBLICA_MARKETING aponta para .../storage/v1/object/public/marketing;
-- (3) esta migration. O "url" antigo (link do Google Drive) sai: com ele a
-- Isadora continuaria mandando o PDF velho, e trocar só o fim de um link do
-- Drive quebra o link. Sem "url", o motor monta o endereço com a base + "path".
update public.parametro p
   set valor = (p.valor - 'tamanho_mb' - 'url')
               || pg_catalog.jsonb_build_object(
                    'path', 'apresentacao/Kraamzorg_Apresentacao_Compacta_2026.pdf',
                    'nome', 'Apresentação Kraamzorg 2026 (compacta)',
                    'versao', '2026-11',
                    'paginas', pg_catalog.jsonb_build_object('filho_unico', 7, 'gemelar', 8, 'areas_e_reserva', 9)),
       descricao = 'PRD 6.8, 22.1 T-04, Isadora v5 1.6: caminho no storage (bucket público de marketing), nome do arquivo e versão da apresentação compacta de 27/11 (Kraamzorg_Apresentacao_Compacta_2026.pdf, 10 lâminas). "paginas": filho_unico 7, gemelar 8, areas_e_reserva 9. As páginas dos planos também ficam em pacote.pagina_pdf. O arquivo fica no bucket público marketing; o endereço completo é AGENTE_URL_PUBLICA_MARKETING + path.',
       atualizado_em = now()
 where p.chave = 'pdf_apresentacao' and pg_catalog.jsonb_typeof(p.valor) = 'object';

update public.pacote
   set pagina_pdf = case pagina_pdf when 11 then 7 when 12 then 8 end
 where pagina_pdf in (11, 12);
comment on column public.pacote.pagina_pdf is 'Página do plano na apresentação compacta de 27/11 (Isadora v5, 1.6): 7 para filho único, 8 para gemelares. Antes, 11 e 12 da apresentação institucional.';

-- 2.4: a Isadora cita o valor da taxa da cidade da família (Pinhais R$ 200, São José dos
-- Pinhais e Colombo R$ 250, Araucária e Campo Largo R$ 300, por bloco de 6 dias).
-- Antes ela só avisava que havia taxa (C-17). Para desfazer: valor 'false'.
update public.parametro
   set valor = 'true',
       descricao = 'PRD 6.8, 22.2 C-17 revisado pela Isadora v5, 2.4 (10/12/2026): a Isadora informa a taxa de deslocamento da cidade da família, a cada 6 dias, quando ela pergunta ou quando a cobertura é confirmada. Desligar devolve o comportamento anterior: avisa que existe taxa e passa para o comercial.',
       atualizado_em = now()
 where chave = 'taxa_visivel_agente';

-- 1.5: a Isadora nunca usa "pacote": o validador barra a palavra (e a flexão no plural)
update public.parametro p
   set valor = pg_catalog.jsonb_set(
         p.valor, '{palavras_evitadas}',
         (select pg_catalog.jsonb_agg(distinct t.termo)
            from (select pg_catalog.jsonb_array_elements_text(p.valor -> 'palavras_evitadas') as termo
                  union select 'pacote'
                  union select 'pacotes') t)),
       atualizado_em = now()
 where p.chave = 'validador_listas'
   and pg_catalog.jsonb_typeof(p.valor -> 'palavras_evitadas') = 'array';

-- 5.4: a conferência do nascimento na DPP é do atendimento humano. Já é tarefa
-- interna da diretoria (0073, D-28); aqui só garante que nenhum envio
-- automático ao WhatsApp da família cobre essa tarefa.
update public.parametro
   set valor = valor - 'checkin_dpp', atualizado_em = now()
 where chave = 'envio_automatico_tarefas' and pg_catalog.jsonb_typeof(valor) = 'object' and valor ? 'checkin_dpp';

-- 3.1: a faixa 28 a 34 deixa de se chamar "janela ideal"
update public.regua_faixa
   set objetivo = 'Reserva da agenda (aberta a partir de 20 semanas, vagas limitadas)'
 where mensagem_chave = 'regua_28_34' and objetivo = 'Janela ideal de reserva';

-- 6.2: parcelamento em até 4x sem juros (as versões vigentes dos planos já têm 4)
update public.condicao_comercial
   set nome = '4x sem juros no cartão',
       valor = 4.00,
       observacao = 'Padrão de todos os planos (PRD 3.2; Isadora v5, 6.2): até 4x sem juros. Nada além disso sem o Leonardo (C-05).'
 where nome = '3x sem juros no cartão' and tipo = 'parcelamento';


-- =============================================================================
-- 3. Textos da família (mensagem_modelo)
-- =============================================================================

-- 3.1 Palavra por palavra do documento: entram aprovados (Leonardo e Edilaine, 10/12).
--   7.3 alerta_saude; 7.4 alerta_saude_sensivel; 7.5 alerta_emocional;
--   1.2 audio_nao_transcrito (sem SAMU); 4.3 nao_lead_candidata;
--   5.2 cadencia_h_followup; 5.3 cadencia_j_fora_area
update public.mensagem_modelo m
   set texto = v.texto, status = 'aprovado', aprovado_em = now(), atualizado_em = now()
  from (values
    ('alerta_saude',
     '{nome}, pelo que você está me contando, isso precisa ser avaliado por um profissional de saúde. Entre em contato com seu médico ou pediatra, ou procure um serviço de urgência. Se for uma emergência, ligue para o SAMU pelo 192. Estou avisando a nossa equipe.'),
    ('alerta_saude_sensivel',
     '{nome}, isso precisa ser avaliado por um profissional de saúde. Procure um serviço de urgência ou ligue para o SAMU pelo 192. A equipe já está sabendo.'),
    ('alerta_emocional',
     '{nome}, obrigada por me contar. O que você está sentindo merece cuidado, e você não precisa passar por isso sozinha. Se houver risco, ligue para o SAMU no 192 ou procure um serviço de urgência. Você também pode falar com o CVV pelo 188, a qualquer hora. Estou avisando a nossa equipe.'),
    ('audio_nao_transcrito',
     'Não consegui ouvir o seu áudio agora. Pode me escrever?'),
    ('nao_lead_candidata',
     'Que bom saber do seu interesse! Você pode enviar o seu currículo para contato@kraamzorgbrasil.com.br.'),
    ('cadencia_h_followup',
     'Oi, {nome}! Conseguiu ver a data da {gestante}? Assim que tiver, me manda que eu já confiro a disponibilidade 🤍'),
    ('cadencia_j_fora_area',
     '{nome}, hoje atendemos São Paulo, Londrina e Curitiba, então ainda não chegamos em {cidade}. Se tiver alguém conhecida nessas cidades, vamos adorar ajudar.')
  ) as v(chave, texto)
 where m.chave = v.chave;

-- 3.2 Trocas que o documento manda fazer: só o texto muda, o status fica.
--   5.1 followup_d3: "em torno de 20 minutos"
update public.mensagem_modelo
   set texto = replace(texto, 'uma reunião online de 30 minutos, sem compromisso,',
                              'uma reunião online, em torno de 20 minutos, sem compromisso,'),
       atualizado_em = now()
 where chave = 'followup_d3' and texto like '%uma reunião online de 30 minutos, sem compromisso,%';

--   1.5 "pacote" vira "plano" (não mexe em {pacote} nem em nome de chave)
update public.mensagem_modelo
   set texto = pg_catalog.regexp_replace(pg_catalog.regexp_replace(pg_catalog.regexp_replace(pg_catalog.regexp_replace(texto,
                 '(^|[^{_a-zA-Z])pacotes', '\1planos', 'g'),
                 '(^|[^{_a-zA-Z])Pacotes', '\1Planos', 'g'),
                 '(^|[^{_a-zA-Z])pacote', '\1plano', 'g'),
                 '(^|[^{_a-zA-Z])Pacote', '\1Plano', 'g'),
       atualizado_em = now()
 where destinatario = 'familia' and texto ~ '(^|[^{_a-zA-Z])[Pp]acote';

-- 3.3 Texto escrito pela programação a partir do documento: rascunho, o
-- Leonardo aprova.
--   3.1 e 3.3 régua 28 a 34: sem "janela ideal", sem "15 minutos"
--   3.2 cadência G: o retorno é para as 20 semanas
--   6.3 parabéns do nascimento: sem pedir previsão de alta; a enfermeira designada entra em contato
--   4.5 pré-natal depois das 34 semanas é com a enfermeira, não com a Edilaine
update public.mensagem_modelo m
   set texto = v.texto, status = 'rascunho', aprovado_por = null, aprovado_em = null, atualizado_em = now()
  from (values
    ('regua_28_34',
     'Oi, {nome}! A agenda para contratação já está aberta, e nós trabalhamos com vagas limitadas. Se fizer sentido, a Edilaine conversa com vocês em torno de 20 minutos, sem compromisso, e quem for estar com você nesses dias pode participar também. Me passa dois dias e horários que ficam bons para vocês?'),
    ('cadencia_g_26_semanas',
     '{nome}, você está chegando às 20 semanas, quando a agenda para contratação abre. Nós trabalhamos com vagas limitadas. A Edilaine tem {opcao_1} para uma conversa com vocês. Fica bom?'),
    ('parabens_nascimento',
     'Que alegria, parabéns pela chegada de {bebe}! 🤍 A {enfermeira} vai entrar em contato com vocês para combinar o início do atendimento.')
  ) as v(chave, texto)
 where m.chave = v.chave;

update public.mensagem_modelo
   set texto = replace(texto, 'a Edilaine vai te chamar', 'a enfermeira vai te chamar'),
       status = 'rascunho', aprovado_por = null, aprovado_em = null, atualizado_em = now()
 where chave in ('pagamento_confirmado', 'pagamento_confirmado_34s') and texto like '%a Edilaine vai te chamar%';

-- Modelo da Meta (Cloud API) da faixa 28 a 34: ainda não foi submetido
update privado.modelo_whatsapp
   set texto = 'Oi, {{1}}! A agenda para contratação já está aberta, e nós trabalhamos com vagas limitadas. Se fizer sentido, a Edilaine conversa com vocês em torno de 20 minutos, sem compromisso. Me passa dois dias e horários que ficam bons para vocês?',
       atualizado_em = now()
 where mensagem_chave = 'regua_28_34' and status = 'rascunho'
   and texto like '%janela ideal%';


-- =============================================================================
-- 4. Alerta de saúde: dez termos saem do alerta automático (7.1, Edilaine)
-- =============================================================================
-- Desativa, nunca apaga. Quem está numa emergência dessas liga, não manda
-- WhatsApp: a palavra sozinha não trava mais a conversa. A leitura do contexto
-- (regra 7.2) é do classificador.

update public.termo_alerta
   set ativo = false, atualizado_em = now()
 where ativo
   and termo in ('desmaiei', 'ficou roxa', 'ficou roxinho', 'nasceu morta', 'nasceu morto',
                 'natimorta', 'não está respirando', 'parou de respirar', 'sangrando', 'sem batimentos');


-- =============================================================================
-- 5. Base de conhecimento da Isadora (agente.base_conhecimento)
-- =============================================================================
-- Só item aprovado chega à Isadora (agente.base_para_indexar). Palavra por
-- palavra do documento: aprovado. Escrito pela programação: rascunho.

-- 1.5 "pacote" vira "plano" (troca que o documento manda; o status fica)
update agente.base_conhecimento
   set texto = pg_catalog.regexp_replace(pg_catalog.regexp_replace(pg_catalog.regexp_replace(pg_catalog.regexp_replace(texto,
                 '(^|[^{_a-zA-Z])pacotes', '\1planos', 'g'),
                 '(^|[^{_a-zA-Z])Pacotes', '\1Planos', 'g'),
                 '(^|[^{_a-zA-Z])pacote', '\1plano', 'g'),
                 '(^|[^{_a-zA-Z])Pacote', '\1Plano', 'g'),
       atualizado_em = now()
 where texto ~ '(^|[^{_a-zA-Z])[Pp]acote';

-- 4.1 enfermeira designada: texto do documento, sem nomes
update agente.base_conhecimento
   set texto = $kb$Como a data do parto pode variar, nós só designamos a enfermeira que fará o seu atendimento quando você interna para ganhar o bebê. Esse modelo é o que garante que vamos conseguir atendê-la independente da data do parto. Todas as enfermeiras são especializadas e seguem o mesmo protocolo.

Os nomes da equipe não são informados durante a conversa comercial.$kb$,
       fonte = 'Isadora v5, rev. 4 (10/12/2026), item 4.1; n8n/prompts/isadora-system.md, seção Objeções',
       status = 'aprovado', aprovado_em = now(), atualizado_em = now()
 where tipo = 'objecao' and titulo = 'Objeção: "qual enfermeira vai atender a gente?"';

-- Itens novos, aprovados (texto do documento)
insert into agente.base_conhecimento (tipo, titulo, texto, fonte, status, aprovado_em)
select v.tipo::public.tipo_conteudo, v.titulo, v.texto, v.fonte, 'aprovado', now()
  from (values
    ('politica', 'Enfermeira que quer trabalhar na Kraamzorg',
     $kb$Que bom saber do seu interesse! Você pode enviar o seu currículo para contato@kraamzorgbrasil.com.br.

Não transfira para a equipe comercial. Não existe outro banco de candidatas: o único canal para candidatas é o e-mail contato@kraamzorgbrasil.com.br.$kb$,
     'Isadora v5, rev. 4 (10/12/2026), itens 4.3 e 4.4'),
    ('faq', 'Cliente que já contratou: quando é a consulta pré-natal?',
     $kb$Depois que você completar 34 semanas, a enfermeira vai entrar em contato para agendar a consulta pré-natal online.$kb$,
     'Isadora v5, rev. 4 (10/12/2026), item 4.5'),
    ('faq', 'Quando reservar e vagas limitadas',
     $kb$A agenda para contratação abre a partir de 20 semanas e depois fica sujeita à disponibilidade de vagas. Nós trabalhamos com vagas limitadas.

Pode dizer que trabalhamos com vagas limitadas, mas nunca invente número de vagas (nada de "só mais uma vaga"). Para quem ainda não chegou às 20 semanas, combine o retorno para quando a gestante completar 20 semanas.$kb$,
     'Isadora v5, rev. 4 (10/12/2026), itens 3.1, 3.2 e 3.3'),
    ('faq', 'Laserterapia',
     $kb$A laserterapia está inclusa nos atendimentos, quando indicada. Diga sempre assim, nunca sem "quando indicada".

Se a pergunta for sobre laserterapia em dias extras, não responda sozinha: avise que o Leonardo vai explicar e transfira para o atendimento humano dele.$kb$,
     'Isadora v5, rev. 4 (10/12/2026), itens 4.6 e 4.7')
  ) as v(tipo, titulo, texto, fonte)
 where not exists (select 1 from agente.base_conhecimento b where b.tipo = v.tipo::public.tipo_conteudo and b.titulo = v.titulo);

-- Itens que a programação reescreveu: rascunho, o Leonardo aprova pela tela da base
--   3.1 reserva a partir de 20 semanas, sem a janela de 28 a 36; 4.1 a enfermeira só é designada na internação
update agente.base_conhecimento
   set texto = $kb$A reserva é feita antes do parto, pela data provável do parto, a DPP. A agenda para contratação abre a partir de 20 semanas e depois fica sujeita à disponibilidade de vagas. Nós trabalhamos com vagas limitadas. Se o bebê chegar antes ou depois da DPP, a equipe organiza a agenda a partir da reserva já feita e acompanha a família nesse ajuste.

A Kraamzorg atende um número limitado de famílias por semana em cada região, para manter presença total e o mesmo padrão técnico em cada visita. Depois da reserva confirmada, a equipe agenda o pré-natal online, e a enfermeira que fará o atendimento só é designada quando a mãe interna para ganhar o bebê.$kb$,
       status = 'rascunho', aprovado_por = null, aprovado_em = null, atualizado_em = now()
 where tipo = 'faq' and titulo = 'Como funciona a reserva'
   and (texto like '%janela ideal%' or texto like '%é designada.%');

--   2.1 a 2.4 cobertura com Curitiba (o valor da taxa não mora aqui: vem da consulta de cobertura)
update agente.base_conhecimento
   set texto = $kb$A Kraamzorg atende famílias em São Paulo, Londrina e Curitiba (PR). Em São Paulo, a capital e região, incluindo Alphaville. Em Londrina, a cidade e região, incluindo Apucarana e Arapongas. Em Curitiba, a capital, sem taxa de deslocamento, e a região metropolitana: São José dos Pinhais, Colombo, Pinhais, Araucária e Campo Largo, com taxa de deslocamento.

Algumas cidades fora de São Paulo capital, Londrina e Curitiba têm taxa de deslocamento. O valor da tabela cobre cada bloco de 6 dias, e num plano de 12 dias ela conta duas vezes. Quando a família perguntar ou quando confirmar o atendimento, o valor da cidade dela vem da consulta de cobertura. Outras cidades em volta de Curitiba, a equipe confirma antes, sem transferir a conversa. Fora dessas praças, ainda não há atendimento, embora a Kraamzorg esteja de olho em outras regiões para o futuro.

A confirmação da cobertura para o endereço exato da família sempre passa pela equipe, nunca pelo DDD do telefone.$kb$,
       status = 'rascunho', aprovado_por = null, aprovado_em = null, atualizado_em = now()
 where tipo = 'cobertura' and titulo = 'Atendem a minha região?' and texto not like '%Curitiba%';

--   2.1 a equipe atua nas três cidades
update agente.base_conhecimento
   set texto = replace(texto, 'A equipe atua em São Paulo e Londrina,', 'A equipe atua em São Paulo, Londrina e Curitiba,'),
       status = 'rascunho', aprovado_por = null, aprovado_em = null, atualizado_em = now()
 where tipo = 'equipe' and titulo = 'Quem atende: fundadores e equipe técnica' and texto like '%A equipe atua em São Paulo e Londrina,%';

--   4.6 laserterapia sempre "inclusa nos atendimentos, quando indicada"
update agente.base_conhecimento
   set texto = replace(texto, 'e laserterapia para dor e cicatrização do mamilo quando indicada',
                              'e laserterapia, inclusa nos atendimentos quando indicada, para dor e cicatrização do mamilo'),
       status = 'rascunho', aprovado_por = null, aprovado_em = null, atualizado_em = now()
 where tipo = 'institucional' and titulo = 'Amamentação: como a Kraamzorg apoia'
   and texto like '%e laserterapia para dor e cicatrização do mamilo quando indicada%';


-- =============================================================================
-- 6. Funções do agente (create or replace: os grants continuam)
-- =============================================================================

-- ---- agente.ficha_para_agente (base: 0103) -----------------------------------
-- Três mudanças, o resto é a 0103 igual:
--   * linha "Reunião inicial" com a duração do parâmetro agenda_duracao_reuniao_texto
--     ("em torno de 20 minutos", 5.1) em vez dos 30 minutos do bloco da agenda;
--   * quando taxa_visivel_agente está ligado, a taxa sai "a cada 6 dias" (PRD C-37);
--   * pagina.areas_reserva (página 9 da apresentação compacta, 1.6).
create or replace function agente.ficha_para_agente(conversa_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_estado   jsonb;
  v_c        public.conversa;
  v_f        public.familia;
  v_o        public.oportunidade;
  v_p        public.pessoa;
  v_planos   jsonb := privado.agente_planos();
  v_hoje     date := privado.agente_hoje();
  v_ni       constant text := 'não informado';
  v_cob      jsonb;
  v_taxa_vis boolean := privado.agente_parametro_ligado('taxa_visivel_agente');
  v_pdf      jsonb := privado.agente_parametro('pdf_apresentacao');
  v_linhas   text[] := '{}';
  v_sessao   text;
  v_handoff  public.handoff;
  v_plano_nome text;
  v_quer     boolean := false;
  v_taxas    jsonb := '[]'::jsonb;
  v_agenda   jsonb;
  v_sit      text;
  v_ofertas  text;
  v_notas    text;
  v_duracao  text;
  v_dias_taxa integer;
  v_valores  text;
  v_semanas  text;
begin
  perform privado.agente_contexto();
  v_estado := privado.agente_estado_conversa(ficha_para_agente.conversa_id);
  if v_estado is null then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;
  select c.* into v_c from public.conversa c where c.id = ficha_para_agente.conversa_id;
  if (v_estado ->> 'familia_id') is not null then
    select f.* into v_f from public.familia f where f.id = (v_estado ->> 'familia_id')::uuid;
    v_o := privado.agente_oportunidade_aberta(v_f.id);
  end if;
  select p.* into v_p from public.pessoa p where p.id = v_c.pessoa_id;
  select h.* into v_handoff from public.handoff h
  where h.conversa_id = v_c.id and h.status in ('aberto', 'assumido')
  order by h.criado_em desc limit 1;

  if v_f.id is not null and (v_f.cidade_informada is not null or v_f.bairro is not null) then
    v_cob := privado.agente_cobertura(v_f.cidade_informada, v_f.bairro, null);
  end if;
  if v_f.dpp is not null then
    v_semanas := (public.ig(v_f.dpp, v_hoje)).texto;
  end if;
  select pc.nome into v_plano_nome from public.pacote pc where pc.id = v_o.plano_interesse_pacote_id;
  v_quer := v_o.qualificacao ? 'quer_contratar_em';

  -- [v4.3] situação da agenda (PRD 19.4 nó 25): o que a Isadora pode dizer sobre a reunião
  v_agenda := privado.agenda_estado(v_c.id);
  v_sit := case v_agenda ->> 'estado'
             when 'agendada' then case when (v_agenda ->> 'remarcada')::boolean then 'remarcada' else 'agendada' end
             when 'aguardando_email' then 'aguardando e-mail'
             when 'horarios_enviados' then 'horários enviados'
             when 'faltou' then 'faltou'
             else 'sem reunião'
           end;
  v_ofertas := coalesce((select pg_catalog.string_agg((o ->> 'texto') || ' (id_opcao ' || (o ->> 'id_opcao') || ')', ' · ' order by ord)
                         from pg_catalog.jsonb_array_elements(coalesce(v_agenda -> 'opcoes', '[]'::jsonb)) with ordinality as x(o, ord)),
                        'nenhum');
  v_sessao := case when v_agenda ->> 'estado' = 'agendada'
                   then (v_agenda #>> '{reuniao,texto}') || ' · agendada em ' || (v_agenda #>> '{reuniao,agendada_em}')
                        || case when (v_agenda #>> '{reuniao,lembrete_enviado}')::boolean
                                then ' · lembrete enviado em ' || (v_agenda #>> '{reuniao,lembrete_em}') else '' end
                   else 'nenhuma'
              end;
  v_notas := (select pg_catalog.string_agg(n ->> 'texto', '; ' order by i)
              from pg_catalog.jsonb_array_elements(coalesce(v_o.qualificacao -> 'anotacoes_comerciais', '[]'::jsonb))
                     with ordinality as e(n, i));
  -- [0105, v5 5.1] a duração que a Isadora diz da reunião é um texto ("em torno de 20 minutos"); o bloco
  -- reservado na agenda da Edilaine (agenda_bloco_minutos) é outra coisa e não vai à família
  v_duracao := nullif(pg_catalog.btrim(privado.agente_parametro('agenda_duracao_reuniao_texto') #>> '{}'), '');
  -- [0105, C-37] a taxa vale para este número de dias (6), e a ficha diz isso quando o valor está visível
  v_dias_taxa := privado.agente_parametro_numero('taxa_deslocamento_dias_base')::integer;

  v_linhas := array[
    'Nome: ' || coalesce(privado.campo_livre(v_p.nome), privado.campo_livre(v_c.nome_whatsapp), v_ni),
    'Para quem é o cuidado: ' || coalesce(case v_o.para_quem when 'propria' then 'ela mesma'
                                                             when 'presente' then 'presente para outra pessoa'
                                                             when 'outro' then 'outra pessoa' end, v_ni),
    'Semanas hoje: ' || case when v_f.data_nascimento is not null then 'bebê já nasceu'
                             when v_semanas is not null then v_semanas || ' · DPP ' || privado.formatar_data(v_f.dpp)
                                                              || ' (estimativa informada pela família)'
                             else v_ni end,
    'Bebê já nasceu: ' || case when v_f.data_nascimento is not null then 'sim' else 'não' end,
    'Cidade e bairro: ' || coalesce(nullif(pg_catalog.concat_ws(', ', privado.campo_livre(v_f.cidade_informada),
                                                                 privado.campo_livre(v_f.bairro)), ''), v_ni)
      || ' · cobertura: ' || coalesce(v_cob ->> 'status', v_ni)
      || case when v_cob is null then ''
              when coalesce((v_cob ->> 'tem_taxa')::boolean, false)
                then ', com taxa' || case when v_taxa_vis then ' de ' || privado.formatar_reais((v_cob ->> 'taxa_centavos')::bigint)
                                                        || coalesce(' a cada ' || v_dias_taxa::text || ' dias', '') else '' end
              else ', sem taxa' end,
    'Primeiro bebê: ' || case v_f.primeira_gestacao when true then 'sim' when false then 'não' else v_ni end
      || ' · Gemelar: ' || case when v_f.id is null then v_ni when v_f.gemelar then 'sim' else 'não' end,
    'Rede de apoio: ' || coalesce(privado.campo_livre(v_o.qualificacao ->> 'rede_apoio'), v_ni),
    'Principal preocupação: ' || coalesce(privado.campo_livre(v_o.qualificacao ->> 'principal_preocupacao'), v_ni),
    'Histórico sensível informado: ' || case when coalesce(v_f.historico_sensivel, false) then 'sim' else 'não' end,
    'Etapa: ' || coalesce(v_o.estagio_p2::text, v_o.estagio_p1::text, 'novo')
      || ' · apresentação: ' || case when v_o.pdf_enviado_em is not null
                                      then 'enviada em ' || pg_catalog.to_char(v_o.pdf_enviado_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
                                      else 'ainda não enviada' end,
    'Plano de interesse: ' || coalesce(v_plano_nome, v_ni)
      || ' · pagamento preferido: ' || coalesce(privado.campo_livre(v_o.pagamento_preferido), v_ni),
    'Anotações para o Leonardo: ' || coalesce(v_notas, 'nenhuma'),
    'Retorno combinado: ' || coalesce(privado.formatar_data(v_o.proximo_contato_em), 'nenhum'),
    -- [0103] 2: com a Isadora conduzindo, a transferência que ainda está na equipe
    -- não é "aberta" para o agente: a equipe já devolveu a conversa a ele
    case when v_handoff.id is null then 'Transferência aberta: não'
         when v_estado ->> 'modo' in ('vendas', 'cliente')
           then 'Transferência pendente na equipe: sim (' || v_handoff.motivo::text || '), a conversa foi devolvida à Isadora'
         else 'Transferência aberta: sim (' || v_handoff.motivo::text || ')' end,
    -- [v4.3] as quatro linhas da agenda (formato do prompt, PRD 19.4 nó 25)
    'Reunião inicial: online, com a Edilaine' || coalesce(', ' || v_duracao, '') || ', sem compromisso',
    'Situação da reunião: ' || v_sit,
    'Horários oferecidos hoje: ' || v_ofertas,
    'Reunião marcada: ' || v_sessao
  ];

  if v_taxa_vis then
    select coalesce(pg_catalog.jsonb_agg(distinct t.taxa), '[]'::jsonb) into v_taxas
    from (select coalesce(nullif(c.taxa_deslocamento_centavos, 0), r.taxa_deslocamento_centavos) as taxa
          from public.cidade c left join public.regiao r on r.id = c.regiao_id
          where c.atendida) t
    where t.taxa > 0;
  end if;

  select pg_catalog.string_agg(x.p ->> 'nome' || ': ' || (x.p ->> 'valor') || ' ou ' || (x.p ->> 'parcela_texto'), E'\n'
                               order by x.i)
    into v_valores
  from pg_catalog.jsonb_array_elements(v_planos) with ordinality as x(p, i);
  if v_taxa_vis and pg_catalog.jsonb_array_length(v_taxas) > 0 then
    select v_valores || E'\n' || pg_catalog.string_agg('Taxa de deslocamento' || coalesce(' (a cada ' || v_dias_taxa::text || ' dias)', '') || ': ' || privado.formatar_reais(t::bigint), E'\n')
      into v_valores
    from pg_catalog.jsonb_array_elements_text(v_taxas) t;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'ficha', pg_catalog.array_to_string(v_linhas, E'\n'),
    'modo', v_estado ->> 'modo',
    'data_hora', privado.formatar_data_hora(pg_catalog.now()),
    'semanas', v_semanas,
    'historico_sensivel', coalesce(v_f.historico_sensivel, false),
    'cobertura', v_cob ->> 'status',
    'estagio', coalesce(v_o.estagio_p2::text, v_o.estagio_p1::text),
    'planos', (select pg_catalog.string_agg(
                        (p ->> 'nome') || ' · ' || coalesce(p ->> 'linha', '') || ' · ' || (p ->> 'dias') || ' dias · '
                        || pg_catalog.replace(p ->> 'horas_por_visita', '.', ',') || ' h por visita · '
                        || pg_catalog.replace(p ->> 'horas_totais', '.', ',') || ' h no total · '
                        || (p ->> 'valor') || ' · ' || (p ->> 'parcela_texto')
                        || coalesce(' · ' || (p ->> 'destaque'), '')
                        || coalesce(' · página ' || (p ->> 'pagina'), ''),
                        E'\n' order by x.i)
               from pg_catalog.jsonb_array_elements(v_planos) with ordinality as x(p, i)),
    'valores_permitidos', v_valores,
    'pdf_status', case when v_o.pdf_enviado_em is not null
                       then 'enviado em ' || pg_catalog.to_char(v_o.pdf_enviado_em at time zone 'America/Sao_Paulo', 'DD/MM "às" HH24:MI')
                       else 'ainda não enviado' end,
    'agenda_estado', v_agenda ->> 'estado',
    'agenda_opcoes', v_agenda -> 'opcoes',
    'agenda_reuniao', v_agenda -> 'reuniao',
    'agenda_remarcada', coalesce((v_agenda ->> 'remarcada')::boolean, false),
    'valor', (select coalesce(pg_catalog.jsonb_object_agg(p ->> 'chave', p ->> 'valor'), '{}'::jsonb)
              from pg_catalog.jsonb_array_elements(v_planos) p)
             || pg_catalog.jsonb_build_object('minimo',
                  (select privado.formatar_reais(min((p ->> 'valor_centavos')::bigint))
                   from pg_catalog.jsonb_array_elements(v_planos) p where not (p ->> 'gemelar')::boolean)),
    'parcela', (select coalesce(pg_catalog.jsonb_object_agg(p ->> 'chave', p ->> 'parcela_texto'), '{}'::jsonb)
                from pg_catalog.jsonb_array_elements(v_planos) p),
    'pagina', pg_catalog.jsonb_build_object(
                'filho_unico', (select min((p ->> 'pagina')::integer) from pg_catalog.jsonb_array_elements(v_planos) p
                                where not (p ->> 'gemelar')::boolean),
                'gemelar', (select min((p ->> 'pagina')::integer) from pg_catalog.jsonb_array_elements(v_planos) p
                            where (p ->> 'gemelar')::boolean),
                -- [0105, v5 1.6] áreas atendidas e reserva: página 9 da apresentação compacta
                'areas_reserva', nullif(pg_catalog.btrim(v_pdf #>> '{paginas,areas_e_reserva}'), '')::integer),
    'validador', pg_catalog.jsonb_build_object(
                   'planos', (select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
                                       'nome', p ->> 'nome', 'apelidos', '[]'::jsonb,
                                       'valor_centavos', (p ->> 'valor_centavos')::bigint,
                                       'parcelas', (p ->> 'parcelas')::integer,
                                       'parcela_centavos', (p ->> 'valor_parcela_centavos')::bigint)), '[]'::jsonb)
                              from pg_catalog.jsonb_array_elements(v_planos) p),
                   'taxas_centavos', v_taxas,
                   'valor_minimo_centavos', (select min((p ->> 'valor_centavos')::bigint)
                                             from pg_catalog.jsonb_array_elements(v_planos) p
                                             where not (p ->> 'gemelar')::boolean),
                   'listas', privado.agente_parametro('validador_listas'),
                   'motivo_em_curso', v_handoff.motivo,
                   'quer_contratar', v_quer),
    'pdf', pg_catalog.jsonb_build_object(
             'url', coalesce(v_pdf ->> 'url', v_pdf ->> 'path'),
             'nome_arquivo', v_pdf ->> 'nome',
             'reenvio_janela_horas', coalesce(privado.agente_parametro_numero('pdf_reenvio_janela_horas'), 0),
             'enviado_em', v_o.pdf_enviado_em));
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;

-- ---- agente.verificar_cobertura (base: 0013) ---------------------------------
-- Com o valor da taxa visível, a resposta diz a cada quantos dias ele vale (PRD C-37, 2.3 e 2.4).
create or replace function agente.verificar_cobertura(cidade text, bairro text, uf text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v       jsonb;
  v_taxa  boolean := privado.agente_parametro_ligado('taxa_visivel_agente');
  v_saida jsonb;
begin
  perform privado.agente_contexto();
  if privado.normalizar_local(verificar_cobertura.cidade) is null
     and privado.normalizar_local(verificar_cobertura.bairro) is null then
    raise exception 'verificar_cobertura: informe a cidade ou o bairro' using errcode = '22023';
  end if;
  v := privado.agente_cobertura(verificar_cobertura.cidade, verificar_cobertura.bairro, verificar_cobertura.uf);
  v_saida := pg_catalog.jsonb_build_object(
    'ok', true,
    'status', v ->> 'status',
    'praca', v -> 'praca',
    'localidade', v -> 'localidade',
    'tem_taxa', coalesce((v ->> 'tem_taxa')::boolean, false));
  if v_taxa and coalesce((v ->> 'tem_taxa')::boolean, false) then
    v_saida := v_saida || pg_catalog.jsonb_build_object(
      'taxa_centavos', (v ->> 'taxa_centavos')::integer,
      'taxa', privado.formatar_reais((v ->> 'taxa_centavos')::bigint),
      'taxa_a_cada_dias', privado.agente_parametro_numero('taxa_deslocamento_dias_base')::integer);
  end if;
  return v_saida;
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;


-- ===== 0106_contrato_forma_pagamento.sql =====
-- =============================================================================
-- 0106_contrato_forma_pagamento.sql · [v5 6.1, D-38] Forma de pagamento antes do contrato
--
-- A forma de pagamento (Pix à vista ou cartão) muda o valor escrito no
-- contrato, então é definida antes de o contrato ser gerado:
--   escolhe a forma -> gera o contrato com o valor certo -> Autentique ->
--   link de pagamento da mesma forma.
--
-- No pedido de venda (ficha, 0051) isso já valia: a família escolhe a forma na
-- ficha, o comercial revisa e aprova (api.aprovar_pedido_venda recusa sem
-- forma) e api.dados_para_contrato recusa sem aprovação. A cobrança e o link
-- saem do mesmo contrato (valor com o desconto da forma, parcelas da forma).
--
-- Faltava o caminho da proposta (0018/0050, contrato.ficha = false): o
-- formulário chegava e "Gerar o contrato" saía com forma_pagamento nula; o PDF
-- deduzia a forma pelas parcelas. Agora todo contrato passa pela mesma porta:
-- formulário recebido -> revisão do pedido (forma) -> aprovação -> contrato.
--
--   1. privado.contrato_etapa: aguardando_aprovacao para qualquer contrato
--      com o formulário recebido e sem aprovação (não só os da ficha).
--   2. api.dados_para_contrato: recusa sem aprovação e sem forma também fora
--      da ficha. Contrato da proposta que já estava gerado antes desta
--      migration (status gerado) continua podendo ser refeito e enviado.
--
-- Nenhuma tabela nem coluna nova. Corpos copiados da 0051 e da 0065.
-- =============================================================================

create or replace function privado.contrato_etapa(p_k public.contrato) returns text
  language sql
  stable
  set search_path = ''
  as $$
  select case
           when p_k.id is null then 'sem_proposta'
           when p_k.status = 'rascunho' then 'sem_formulario'
           when p_k.status = 'aguardando_dados' and p_k.formulario_token_hash is not null
                and p_k.formulario_expira_em > pg_catalog.now() then 'aguardando_dados'
           when p_k.status = 'aguardando_dados' and p_k.formulario_token_hash is not null then 'formulario_vencido'
           when p_k.status = 'aguardando_dados' and (p_k.aprovado_em is null or p_k.forma_pagamento is null)
             then 'aguardando_aprovacao'
           when p_k.status = 'aguardando_dados' then 'pronto_para_gerar'
           when p_k.status = 'gerado' and p_k.enviado_em is not null and p_k.autentique_doc_id is null then 'envio_em_andamento'
           when p_k.status = 'gerado' then 'gerado'
           when p_k.status = 'enviado' then 'aguardando_assinatura'
           when p_k.status = 'assinado' then 'assinado'
           else p_k.status::text
         end
$$;
comment on function privado.contrato_etapa(public.contrato) is '[P31; ficha 0051; 0106] Etapa do contrato para a tela: sem_proposta, sem_formulario, aguardando_dados, formulario_vencido, aguardando_aprovacao (formulário recebido, pedido sem forma de pagamento ou sem aprovação, da ficha ou da proposta), pronto_para_gerar, gerado, envio_em_andamento, aguardando_assinatura, assinado. Sem grant.';

create or replace function api.dados_para_contrato(contrato_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k       public.contrato;
  v_f       public.familia;
  v_o       public.oportunidade;
  v_pv      public.pacote_versao;
  v_pa      public.pacote;
  v_g       public.pessoa;
  v_gd      public.pessoa_dados_contrato;
  v_p       public.pessoa;
  v_pd      public.pessoa_dados_contrato;
  v_t       public.pessoa;
  v_modelo  jsonb := privado.venda_parametro('contrato_modelo');
  v_kz      jsonb := privado.venda_parametro('contrato_kraamzorg');
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);

  select k.* into v_k from public.contrato k where k.id = dados_para_contrato.contrato_id;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  if v_k.status not in ('aguardando_dados', 'gerado') or not privado.contrato_formulario_recebido(v_k) then
    perform privado.venda_recusar('formulario_pendente');
  end if;
  if v_k.enviado_em is not null then
    perform privado.venda_recusar('contrato_ja_enviado');
  end if;
  -- [0106, v5 6.1] A forma de pagamento vem antes do contrato, em todo caminho:
  -- a aprovação do pedido (que exige a forma) é a porta. Só o contrato da
  -- proposta que já estava gerado antes desta regra segue sem ela.
  if v_k.ficha or v_k.status = 'aguardando_dados' then
    if v_k.aprovado_em is null then
      perform privado.venda_recusar('pedido_sem_aprovacao');
    end if;
    if v_k.forma_pagamento is null then
      perform privado.venda_recusar('pedido_sem_forma');
    end if;
  end if;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;
  if v_modelo is null or pg_catalog.jsonb_typeof(v_modelo -> 'clausulas') <> 'array' then
    perform privado.venda_recusar('modelo_sem_cadastro');
  end if;

  v_o := privado.venda_oportunidade(v_f.id);
  select pv.* into v_pv from public.pacote_versao pv where pv.id = v_k.pacote_versao_id;
  select pa.* into v_pa from public.pacote pa where pa.id = v_pv.pacote_id;

  select p.* into v_g from public.pessoa p where p.id = v_k.contratante_pessoa_id;
  select d.* into v_gd from public.pessoa_dados_contrato d where d.pessoa_id = v_g.id;
  if v_g.id is null or v_gd.cpf is null or v_gd.data_nascimento is null or v_gd.endereco_residencial is null
     or v_g.email is null then
    perform privado.venda_recusar('dados_incompletos');
  end if;
  if v_k.pagador_pessoa_id is not null then
    select p.* into v_p from public.pessoa p where p.id = v_k.pagador_pessoa_id;
    select d.* into v_pd from public.pessoa_dados_contrato d where d.pessoa_id = v_p.id;
    if v_pd.cpf is null or v_pd.endereco_residencial is null then
      perform privado.venda_recusar('dados_incompletos');
    end if;
  end if;
  if v_k.testemunha_pessoa_id is not null then
    select p.* into v_t from public.pessoa p where p.id = v_k.testemunha_pessoa_id;
  end if;

  perform privado.registrar_leitura('pessoa_dados_contrato', v_g.id::text,
    pg_catalog.jsonb_build_object('funcao', 'api.dados_para_contrato', 'completo', true));
  if v_p.id is not null then
    perform privado.registrar_leitura('pessoa_dados_contrato', v_p.id::text,
      pg_catalog.jsonb_build_object('funcao', 'api.dados_para_contrato', 'completo', true));
  end if;

  return pg_catalog.jsonb_build_object(
    'contrato', pg_catalog.jsonb_build_object(
      'id', v_k.id,
      'variante', case when v_o.para_quem = 'presente' then 'presente' else 'completa' end,
      'modelo', coalesce(v_k.modelo, case when v_pa.gemelar then 'gemelar' else 'padrao' end),
      'forma_pagamento', v_k.forma_pagamento,
      'condicoes_especiais', v_k.condicoes_especiais,
      'clausulas_alteradas', v_k.clausulas_alteradas,
      'valor_centavos', v_k.valor_centavos,
      'taxa_centavos', v_k.taxa_deslocamento_centavos,
      'desconto_centavos', v_k.desconto_centavos,
      'parcelas', v_k.parcelas,
      'conta', privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas),
      'parcelas_max_sem_juros', v_pv.parcelas_max_sem_juros),
    'pacote', pg_catalog.jsonb_build_object('nome', v_pa.nome, 'linha', v_pa.linha, 'dias', v_pa.dias,
      'gemelar', v_pa.gemelar, 'horas_por_visita', v_pv.horas_por_visita),
    'familia', pg_catalog.jsonb_build_object('id', v_f.id, 'endereco_atendimento', v_f.endereco_atendimento),
    'contratante', pg_catalog.jsonb_build_object('nome', v_g.nome, 'email', v_g.email, 'cpf', v_gd.cpf,
      'data_nascimento', v_gd.data_nascimento, 'endereco', v_gd.endereco_residencial,
      'estado_civil', v_gd.estado_civil, 'profissao', v_gd.profissao),
    'pagador', case when v_p.id is not null then pg_catalog.jsonb_build_object('nome', v_p.nome, 'email', v_p.email,
      'cpf', v_pd.cpf, 'endereco', v_pd.endereco_residencial) end,
    'testemunha', case when v_t.id is not null then pg_catalog.jsonb_build_object('nome', v_t.nome, 'email', v_t.email) end,
    'modelo', v_modelo,
    'kraamzorg', v_kz,
    'template_versao_atual', v_modelo ->> 'versao');
end;
$$;
comment on function api.dados_para_contrato(uuid) is '[P31 item 1; ficha 0051; 0065; 0106] Tudo o que o PDF do contrato imprime, com CPF e endereço completos, mais modelo (padrao, gemelar ou extensao), forma de pagamento, condições especiais, cláusulas alteradas só neste contrato, estado civil e profissão: só depois do formulário seguro recebido e do pedido aprovado com a forma de pagamento escolhida (venda:pedido_sem_aprovacao, venda:pedido_sem_forma; vale para a ficha e para a proposta), antes do envio, em família sem freio. Grava a leitura de pessoa_dados_contrato no log de auditoria. Comercial e diretoria, AAL2.';


-- =============================================================================
-- [v5 1.5, D-38] "Pacote" vira "plano" no que a família lê: o rótulo do valor
-- no contrato. A chave do JSON (valores.pacote) e as tabelas pacote não mudam.
-- =============================================================================
update public.parametro p
   set valor = pg_catalog.jsonb_set(p.valor, '{valores,pacote}', '"Valor do plano"'::jsonb)
 where p.chave = 'contrato_modelo'
   and p.valor #>> '{valores,pacote}' = 'Valor do pacote';


-- ===== 0107_parabens_nascimento_automatico.sql =====
-- =============================================================================
-- 0107_parabens_nascimento_automatico.sql · [v5 6.3, D-38] Parabéns pelo nascimento
--
-- Os parabéns pelo nascimento saem sozinhos, junto com o card da enfermeira
-- designada. A mensagem não pede mais a previsão de alta: só avisa que a
-- enfermeira vai entrar em contato para combinar o início do atendimento (o
-- texto mora em mensagem_modelo parabens_nascimento, com aprovação do
-- Leonardo; esta migration não mexe em texto).
--
-- A enfermeira é designada depois do nascimento (D-25), então o momento é o
-- registro da designação com o nascimento já registrado (ou o registro do
-- nascimento com a titular já designada). As duas ações são da coordenação,
-- na tela do Radar, e é nela que o card é montado (o card é desenhado no
-- navegador, 0090: a imagem nunca vai ao banco nem ao storage).
--
--   1. A tarefa dos parabéns nasce com nascimento e titular (não mais só com o
--      nascimento), sem pedir a previsão de alta. É ela o caminho humano:
--      se nada sair sozinho, continua aberta, com o texto e o card na tela.
--   2. api.preparar_parabens_nascimento, api.parabens_nascimento_liberado e
--      api.registrar_parabens_nascimento: o mesmo desenho do envio automático
--      (0095): uma tentativa por tarefa, só texto aprovado, freio e porta de
--      saída conferidos na reserva e de novo no instante de sair.
--
-- Nunca sai por fora da porta: privado.pode_executar (automação nascimento),
-- privado.pode_enviar_mensagem (freio, não contatar, conversa iniciada pela
-- família, janela de horário) e, por ser comemoração, só com a família em
-- estado normal (em atenção fica com a coordenação, como o card no Radar).
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('parabens_nascimento_automatico', 'true',
   '[0107, D-38] Verdadeiro: os parabéns pelo nascimento saem sozinhos pelo WhatsApp, com o card da enfermeira, quando a coordenação registra a designação (nascimento já registrado). Falso devolve o envio à tarefa humana. Só sai com os textos aprovados (parabens_nascimento e os do card) e pela porta de saída.')
on conflict (chave) do nothing;


-- =============================================================================
-- 1. A tarefa dos parabéns: com nascimento e titular
-- =============================================================================

create function privado.parabens_nascimento_texto(p_familia_id uuid) returns text
  language sql
  stable
  set search_path = ''
  as $$
  select privado.aplicar_texto(
           m.texto,
           privado.venda_primeiro_nome((privado.venda_contato(p_familia_id)).nome),
           pg_catalog.jsonb_build_object(
             'bebe', coalesce((select pg_catalog.string_agg(coalesce(nullif(pg_catalog.btrim(b.nome), ''), 'seu bebê'), ' e '
                                                            order by b.ordem)
                                 from public.bebe b where b.familia_id = p_familia_id), 'seu bebê'),
             'enfermeira', coalesce(privado.venda_primeiro_nome(privado.op_nome_profissional(
                             (privado.op_designada(p_familia_id, 'titular')).profissional_id)), 'equipe')))
    from public.mensagem_modelo m
   where m.chave = 'parabens_nascimento'
$$;
comment on function privado.parabens_nascimento_texto(uuid) is '[0107] Texto de mensagem_modelo parabens_nascimento com as variáveis de agora: primeiro nome do contato, nome do bebê (ou dos bebês) e primeiro nome da enfermeira titular. Sem grant.';

create function privado.parabens_nascimento_tarefa(p_familia_id uuid) returns uuid
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_f  public.familia;
  v_id uuid;
begin
  select f.* into v_f from public.familia f where f.id = p_familia_id;
  if v_f.id is null or v_f.data_nascimento is null
     or (privado.op_designada(v_f.id, 'titular')).id is null
     or not coalesce((select a.ativa from public.automacao a where a.id = 'nascimento'), false) then
    return null;
  end if;

  -- tarefa aberta (a que nasceu pela regra antiga, ou depois de uma troca de
  -- enfermeira) ganha o título e o texto de agora
  update public.tarefa t
     set titulo = 'Dar os parabéns pelo nascimento e enviar o card da enfermeira',
         payload = (t.payload - 'pedir_previsao_alta')
                   || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
                        'textoSugerido', privado.parabens_nascimento_texto(v_f.id)))
   where t.familia_id = v_f.id and t.status in ('aberta', 'em_andamento')
     and t.payload ->> 'mensagemChave' = 'parabens_nascimento';
  -- uma vez por família: trocar a enfermeira não dá os parabéns de novo
  if exists (select 1 from public.tarefa t
              where t.familia_id = v_f.id and t.payload ->> 'mensagemChave' = 'parabens_nascimento') then
    return null;
  end if;

  -- o freio decide dentro de venda_criar_tarefa (operacional, não contatar)
  v_id := privado.venda_criar_tarefa(v_f.id, 'outro', 'Dar os parabéns pelo nascimento e enviar o card da enfermeira',
            null, 'alta', pg_catalog.clock_timestamp() + interval '2 hours',
            null, null, 'operacional', '{}'::jsonb);
  if v_id is not null then
    update public.tarefa t
       set papel_responsavel = 'coordenacao', origem_automacao_id = 'nascimento',
           payload = t.payload || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
                       'mensagemChave', 'parabens_nascimento',
                       'textoSugerido', privado.parabens_nascimento_texto(v_f.id)))
     where t.id = v_id;
  end if;
  return v_id;
end;
$$;
comment on function privado.parabens_nascimento_tarefa(uuid) is '[0107, v5 6.3] Tarefa dos parabéns pelo nascimento (texto parabens_nascimento, coordenação): nasce uma vez por família, com o nascimento registrado e a enfermeira titular designada, sob o freio. Tarefa já aberta ganha o título e o texto de agora (sem pedir a previsão de alta, com o nome da titular). É o caminho humano quando o envio automático não sai. Sem grant.';

-- Designação da titular aceita (registro da coordenação ou aceite pelo app):
-- com o nascimento já registrado, é a hora dos parabéns.
create function privado.ao_aceitar_titular() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  perform privado.parabens_nascimento_tarefa(
    (select a.familia_id from public.acompanhamento a where a.id = new.acompanhamento_id));
  return null;
end;
$$;
comment on function privado.ao_aceitar_titular() is '[0107] Gatilho AFTER INSERT OR UPDATE de designacao: titular aceita chama privado.parabens_nascimento_tarefa (que só age com o nascimento registrado). Não fala com a família: só abre ou atualiza a tarefa interna.';

create trigger parabens_ao_aceitar_titular
  after insert or update of status on public.designacao
  for each row when (new.papel = 'titular' and new.status = 'aceita')
  execute function privado.ao_aceitar_titular();


-- Corpo copiado da 0073; muda só o bloco dos parabéns.
create or replace function privado.aplicar_nascimento(familia_id uuid) returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
declare
  v_f       public.familia;
  v_o       public.oportunidade;
  v_a       public.acompanhamento;
  v_t       public.designacao;
  v_cp      public.consulta_prenatal;
  v_exec    uuid;
  v_tarefa  uuid;
begin
  select f.* into v_f from public.familia f where f.id = aplicar_nascimento.familia_id;
  v_o := privado.venda_oportunidade(aplicar_nascimento.familia_id);
  -- lead que ainda não contratou: o nascimento é fato de venda (P1), não de operação
  if v_f.id is null or v_f.data_nascimento is null or v_o.id is null
     or privado.op_posicao_p2(v_o.estagio_p2::text) is null then
    return pg_catalog.jsonb_build_object('aplicado', false);
  end if;

  if privado.op_posicao_p2(v_o.estagio_p2::text) < privado.op_posicao_p2('bebe_nasceu') then
    perform privado.op_avancar_p2(v_o.id, 'bebe_nasceu', 'Nascimento registrado');
  end if;

  v_a := privado.op_acompanhamento(v_f.id);
  if v_a.id is not null and v_a.previsao_alta is not null then
    perform privado.op_avancar_p2(v_o.id, 'aguardando_alta', 'Previsão de alta informada');
  end if;

  -- o que ficou para trás (PRD 7.2): pré-natal não realizado e designação
  select cp.* into v_cp from public.consulta_prenatal cp
  where cp.familia_id = v_f.id and cp.status in ('pendente', 'agendada');
  if found then
    update public.consulta_prenatal cp set urgente = true where cp.id = v_cp.id and not cp.urgente;
    v_tarefa := privado.op_tarefa_aberta(v_f.id, 'agendar_prenatal');
    if v_tarefa is null then
      insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload)
      values ('agendar_prenatal', v_f.id, 'coordenacao', 'maxima',
              'O bebê nasceu e o pré-natal não foi feito: decidir o que fazer',
              pg_catalog.jsonb_build_object('consulta_prenatal_id', v_cp.id, 'motivo', 'nascimento'));
    else
      update public.tarefa t set prioridade = 'maxima' where t.id = v_tarefa;
    end if;
  end if;

  -- [0073] D-25: designar é o passo normal depois do nascimento, não uma
  -- urgência por atraso. A tarefa nasce alta (não máxima) e sem "titular".
  v_t := privado.op_designada(v_f.id, 'titular');
  if v_t.id is null then
    v_tarefa := privado.op_tarefa_aberta(v_f.id, 'designar_profissional');
    if v_tarefa is null then
      insert into public.tarefa (tipo, familia_id, papel_responsavel, prioridade, titulo, payload)
      values ('designar_profissional', v_f.id, 'coordenacao', 'alta',
              'O bebê nasceu: registrar a enfermeira que vai atender',
              pg_catalog.jsonb_build_object('motivo', 'nascimento'));
    else
      -- tarefa aberta pela regra antiga (depois do pré-natal): ganha o texto novo
      update public.tarefa t
         set titulo = 'O bebê nasceu: registrar a enfermeira que vai atender', prioridade = 'alta'
       where t.id = v_tarefa;
    end if;
  end if;

  v_exec := privado.op_iniciar_automacao('nascimento', v_f.id, true);
  if v_exec is not null then
    -- avisa a operação e a titular (título sem nome de família)
    perform privado.op_notificar('coordenacao', null, 'alta',
      'Um bebê nasceu', v_f.nome_exibicao || ': nascimento em ' || privado.formatar_data(v_f.data_nascimento) || '.',
      '/radar/' || v_f.id::text);
    if v_t.id is not null then
      perform privado.op_notificar('enfermeira', privado.op_usuario_profissional(v_t.profissional_id), 'alta',
        'O bebê de uma das suas famílias nasceu', 'Confira em Minhas famílias.', '/minhas-familias');
    end if;

    -- [0107, v5 6.3] os parabéns vão com o card da enfermeira e não pedem mais
    -- a previsão de alta: a tarefa nasce aqui se a titular já está designada;
    -- sem titular, nasce na designação (privado.ao_aceitar_titular)
    perform privado.parabens_nascimento_tarefa(v_f.id);
  end if;

  perform privado.op_evento(v_f.id, 'nascimento', 'Nascimento registrado em ' || privado.formatar_data(v_f.data_nascimento),
    pg_catalog.jsonb_build_object('data_nascimento', v_f.data_nascimento), false);
  return pg_catalog.jsonb_build_object('aplicado', true, 'estagio_p2',
    (select o.estagio_p2 from public.oportunidade o where o.id = v_o.id));
end;
$$;
comment on function privado.aplicar_nascimento(uuid) is '[P36 item 4] Efeitos do nascimento de uma família com contrato: P2 para bebe_nasceu (e aguardando_alta se a previsão veio), tarefa para o pré-natal que ficou para trás, [0073, D-25] tarefa de registrar a enfermeira (prioridade alta: é o passo normal depois do nascimento), aviso à operação e à enfermeira já designada, se houver, e [0107, v5 6.3] a tarefa dos parabéns (privado.parabens_nascimento_tarefa) quando a titular já está designada; sem titular, ela nasce na designação. A mensagem não pede mais a previsão de alta. A agenda se recalcula sozinha: public.ocupacao_projetada passa a usar a data do nascimento. Lead sem contrato: nada. Sem grant.';

-- Corpo copiado da 0021; muda só o filtro da tarefa que a previsão conclui.
create or replace function api.registrar_previsao_alta(familia_id uuid, previsao_alta date) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_f public.familia;
  v_o public.oportunidade;
  v_a public.acompanhamento;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if registrar_previsao_alta.familia_id is null or registrar_previsao_alta.previsao_alta is null then
    perform privado.operacao_recusar('dados_obrigatorios', 'familia_id e previsao_alta');
  end if;

  select f.* into v_f from public.familia f where f.id = registrar_previsao_alta.familia_id and f.mesclada_em_id is null for update;
  if not found then
    perform privado.operacao_recusar('familia_inexistente');
  end if;
  if v_f.data_nascimento is null then
    perform privado.operacao_recusar('sem_nascimento');
  end if;
  if v_f.data_alta is not null then
    perform privado.operacao_recusar('alta_ja_registrada');
  end if;
  if registrar_previsao_alta.previsao_alta < v_f.data_nascimento then
    perform privado.operacao_recusar('previsao_antes_do_nascimento');
  end if;
  v_o := privado.venda_oportunidade(v_f.id);
  v_a := privado.op_acompanhamento(v_f.id);
  if v_o.id is null or v_a.id is null then
    perform privado.operacao_recusar('sem_contrato');
  end if;

  update public.acompanhamento a set previsao_alta = registrar_previsao_alta.previsao_alta where a.id = v_a.id;
  perform privado.op_avancar_p2(v_o.id, 'aguardando_alta', 'Previsão de alta informada');
  update public.tarefa t
     set status = 'concluida', concluida_em = pg_catalog.now(), concluida_por = auth.uid()
   where t.familia_id = v_f.id and t.status in ('aberta', 'em_andamento')
     and t.payload ->> 'mensagemChave' = 'parabens_nascimento'
     -- [0107] só a tarefa antiga pedia a previsão; a de agora são os parabéns
     -- com o card e continua aberta até alguém mandar
     and t.payload ->> 'pedir_previsao_alta' = 'true';
  perform privado.op_evento(v_f.id, 'nascimento', 'Previsão de alta: ' || privado.formatar_data(registrar_previsao_alta.previsao_alta),
    pg_catalog.jsonb_build_object('previsao_alta', registrar_previsao_alta.previsao_alta), false);
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;
comment on function api.registrar_previsao_alta(uuid, date) is '[P36 item 4] Previsão de alta (estimativa, guardada em acompanhamento.previsao_alta): depois do nascimento e antes da alta, leva o P2 a aguardando_alta e conclui a tarefa antiga que pedia a previsão (a tarefa dos parabéns da 0107 não pede e segue aberta). Coordenação e diretoria, AAL2. Não é a data_alta.';


-- =============================================================================
-- 2. O envio automático, pela porta de saída
-- =============================================================================

-- Confere tudo e reserva a tentativa (uma por tarefa). A imagem do card é
-- montada no aparelho de quem registrou a designação e nunca passa por aqui.
create function api.preparar_parabens_nascimento(p_familia_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_f    public.familia;
  v_t    public.tarefa;
  v_p    public.pessoa;
  v_tel  text;
  v_exec uuid;
  v_pode jsonb;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  if p_familia_id is null or not privado.tem_acesso_familia(p_familia_id) then
    raise exception 'api.preparar_parabens_nascimento: só quem vê a família envia os parabéns (PRD 13)'
      using errcode = '42501';
  end if;

  if privado.venda_parametro('parabens_nascimento_automatico') is distinct from 'true'::jsonb then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'nao_automatico');
  end if;
  select f.* into v_f from public.familia f where f.id = p_familia_id and f.mesclada_em_id is null;
  if v_f.id is null or v_f.data_nascimento is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_nascimento');
  end if;
  if (privado.op_designada(v_f.id, 'titular')).id is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_titular');
  end if;

  -- a tarefa aberta é a prova de que os parabéns ainda não foram dados; com a
  -- linha travada, uma segunda chamada (outra aba, outra pessoa) espera e cai
  -- na reserva
  select t.* into v_t from public.tarefa t
   where t.familia_id = v_f.id and t.status in ('aberta', 'em_andamento')
     and t.payload ->> 'mensagemChave' = 'parabens_nascimento'
   order by t.criado_em, t.id limit 1
   for update;
  if not found then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_tarefa');
  end if;
  if exists (select 1 from public.automacao_execucao e
              where e.automacao_id = 'nascimento'
                and e.payload ->> 'tarefa_id' = v_t.id::text
                and e.payload ->> 'etapa' = 'parabens_nascimento') then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'ja_tentado');
  end if;

  -- só texto aprovado sai sozinho: a mensagem e os quatro textos do card
  if (select pg_catalog.count(*) from public.mensagem_modelo m
       where m.status = 'aprovado'
         and m.chave in ('parabens_nascimento', 'card_enfermeira_titulo', 'card_enfermeira_apresentacao_padrao',
                         'arte_boas_vindas_marca', 'arte_boas_vindas_slogan')) < 5 then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'texto_nao_aprovado');
  end if;

  v_p := privado.venda_contato(v_f.id);
  v_tel := coalesce(v_t.payload ->> 'telefoneE164', v_p.telefone_e164);
  if v_tel is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'sem_telefone');
  end if;
  -- em homologação (agente_modo = teste) só sai para a lista de teste (0096)
  if privado.envio_bloqueado_teste(v_tel) then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'fora_da_lista_de_teste');
  end if;
  -- comemoração só com a família em estado normal: em atenção, a coordenação
  -- decide e manda pela tarefa (a porta de saída barra os estados de bloqueio)
  if v_f.estado_sensivel <> 'normal' then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'freio_' || v_f.estado_sensivel::text);
  end if;

  -- a reserva: privado.pode_executar (freio e automação ligada)
  v_exec := privado.venda_automacao_iniciar(v_f.id, 'nascimento',
    pg_catalog.jsonb_build_object('tarefa_id', v_t.id, 'etapa', 'parabens_nascimento'));
  if v_exec is null then
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', 'freio_ou_automacao_desligada');
  end if;
  -- fora do alcance do motor de automações até o registro (mesma razão da 0095)
  update public.automacao_execucao e set agendada_para = 'infinity' where e.id = v_exec;

  v_pode := privado.pode_enviar_mensagem(v_f.id, 'operacional', 'uazapi');
  if not coalesce((v_pode ->> 'pode')::boolean, false) then
    update public.automacao_execucao e
       set status = 'falhou', agendada_para = pg_catalog.clock_timestamp(),
           payload = e.payload || pg_catalog.jsonb_build_object('motivo', coalesce(v_pode ->> 'motivo', 'desconhecido'))
     where e.id = v_exec;
    return pg_catalog.jsonb_build_object('enviar', false, 'motivo', coalesce(v_pode ->> 'motivo', 'desconhecido'));
  end if;

  return pg_catalog.jsonb_build_object(
    'enviar', true,
    'execucao_id', v_exec,
    'telefone', v_tel,
    'legenda', privado.parabens_nascimento_texto(v_f.id));
end;
$$;
comment on function api.preparar_parabens_nascimento(uuid) is '[0107, v5 6.3, D-38] Prepara o envio automático dos parabéns pelo nascimento com o card da enfermeira: parametro.parabens_nascimento_automatico ligado, nascimento registrado, titular designada, tarefa dos parabéns ainda aberta, uma tentativa só (reserva em automacao_execucao, etapa parabens_nascimento), textos aprovados (a mensagem e os do card), telefone, lista de teste em homologação, família em estado normal, privado.pode_executar e privado.pode_enviar_mensagem (operacional, uazapi). Devolve telefone e legenda, ou o motivo de não enviar. Coordenação e diretoria com AAL2 e acesso à família.';

-- O freio de novo, no instante de sair (invariante 3).
create function api.parabens_nascimento_liberado(p_execucao_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_e    public.automacao_execucao;
  v_pode jsonb;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  select e.* into v_e from public.automacao_execucao e where e.id = p_execucao_id for update;
  if not found or v_e.status <> 'agendada' or v_e.automacao_id <> 'nascimento'
     or v_e.payload ->> 'etapa' is distinct from 'parabens_nascimento'
     or not privado.tem_acesso_familia(v_e.familia_id) then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'execucao_invalida');
  end if;
  if not privado.pode_executar(v_e.familia_id, v_e.automacao_id, v_e.id) then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'familia_em_estado_sensivel');
  end if;
  if exists (select 1 from public.familia f where f.id = v_e.familia_id and f.estado_sensivel <> 'normal') then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'familia_em_estado_sensivel');
  end if;
  if (privado.op_designada(v_e.familia_id, 'titular')).id is null then
    return pg_catalog.jsonb_build_object('pode', false, 'motivo', 'sem_titular');
  end if;
  v_pode := privado.pode_enviar_mensagem(v_e.familia_id, 'operacional', 'uazapi');
  return pg_catalog.jsonb_build_object(
    'pode', coalesce((v_pode ->> 'pode')::boolean, false),
    'motivo', coalesce(v_pode ->> 'motivo', ''));
end;
$$;
comment on function api.parabens_nascimento_liberado(uuid) is '[0107] Reconsulta privado.pode_executar, o estado da família, a titular e privado.pode_enviar_mensagem para a tentativa reservada, no instante em que o adaptador vai enviar. Coordenação e diretoria com AAL2 e acesso à família.';

create function api.registrar_parabens_nascimento(p_execucao_id uuid, p_enviado boolean, p_motivo text default null)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_e        public.automacao_execucao;
  v_t        public.tarefa;
  v_p        public.pessoa;
  v_conversa uuid;
begin
  perform privado.autorizar(array['coordenacao', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select e.* into v_e from public.automacao_execucao e where e.id = p_execucao_id for update;
  if not found or v_e.automacao_id <> 'nascimento'
     or v_e.payload ->> 'etapa' is distinct from 'parabens_nascimento'
     or v_e.status not in ('agendada', 'abortada_freio')
     or not privado.tem_acesso_familia(v_e.familia_id) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'execucao_invalida');
  end if;
  select t.* into v_t from public.tarefa t where t.id = (v_e.payload ->> 'tarefa_id')::uuid for update;

  if not coalesce(p_enviado, false) or v_e.status <> 'agendada' then
    -- não saiu: a tarefa da coordenação segue aberta, com o texto e o card na tela
    update public.automacao_execucao e
       set status = case when e.status = 'agendada' then 'falhou'::public.status_execucao else e.status end,
           agendada_para = pg_catalog.clock_timestamp(),
           payload = e.payload || pg_catalog.jsonb_build_object(
                       'motivo', pg_catalog.left(coalesce(p_motivo, 'desconhecido'), 80))
     where e.id = v_e.id;
    perform privado.venda_log('parabens_nascimento_falhou', 'tarefa', v_t.id::text, null,
      pg_catalog.jsonb_build_object('motivo', pg_catalog.left(coalesce(p_motivo, 'desconhecido'), 80)));
    return pg_catalog.jsonb_build_object('ok', true, 'enviado', false);
  end if;

  update public.tarefa t
     set status = 'concluida', concluida_em = pg_catalog.now()
   where t.id = v_t.id and t.status in ('aberta', 'em_andamento');

  -- a imagem nunca fica no banco: a conversa guarda só a legenda
  v_p := privado.venda_contato(v_e.familia_id);
  select c.id into v_conversa from public.conversa c
   where c.familia_id = v_e.familia_id and c.iniciada_por = 'cliente'
   order by (v_p.telefone_e164 is not null
             and privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_p.telefone_e164)) desc,
            coalesce(c.ultima_entrada_em, c.primeira_msg_em, c.criado_em) desc
   limit 1;
  if v_conversa is not null then
    insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo)
    values (v_conversa, 'saida', 'sistema', 'imagem',
            privado.mascarar_documentos(coalesce(privado.parabens_nascimento_texto(v_e.familia_id), '')));
    -- o eco do app é ignorado pelo webhook, então a pausa vem daqui (0095)
    update public.conversa c
       set ultima_saida_em = pg_catalog.now(),
           agente_pausado_ate = greatest(c.agente_pausado_ate, pg_catalog.now() + pg_catalog.make_interval(
             secs => (privado.agente_parametro_numero('agente_pausa_humano_horas') * 3600)::double precision)),
           agente_pausa_motivo = coalesce(c.agente_pausa_motivo, 'envio_do_sistema')
     where c.id = v_conversa;
  end if;

  update public.automacao_execucao e set agendada_para = pg_catalog.clock_timestamp() where e.id = v_e.id;
  perform privado.venda_automacao_concluir(v_e.id);
  perform privado.op_evento(v_e.familia_id, 'nascimento', 'Parabéns pelo nascimento enviados com o card da enfermeira',
    pg_catalog.jsonb_build_object('tarefa_id', v_t.id, 'automatico', true), false);
  perform privado.venda_log('parabens_nascimento_enviado', 'tarefa', v_t.id::text, null,
    pg_catalog.jsonb_build_object('canal', 'uazapi'));
  return pg_catalog.jsonb_build_object('ok', true, 'enviado', true);
end;
$$;
comment on function api.registrar_parabens_nascimento(uuid, boolean, text) is '[0107] Fecha a tentativa de envio automático dos parabéns. Enviado: conclui a tarefa, grava a mensagem do sistema na conversa iniciada pela família (tipo imagem, só a legenda; a imagem nunca fica no banco), pausa a Isadora como em toda mensagem do sistema, registra o evento na linha do tempo e marca a execução como executada. Não enviado: execução falhou com o motivo e a tarefa da coordenação segue aberta. Coordenação e diretoria com AAL2 e acesso à família.';


-- =============================================================================
-- Grants (execute padrão para public é revogado em todo schema)
-- =============================================================================

revoke execute on function privado.parabens_nascimento_texto(uuid)  from public, anon, authenticated, service_role;
revoke execute on function privado.parabens_nascimento_tarefa(uuid) from public, anon, authenticated, service_role;
revoke execute on function privado.ao_aceitar_titular()             from public, anon, authenticated, service_role;

revoke execute on function api.preparar_parabens_nascimento(uuid)                  from public, anon, service_role;
revoke execute on function api.parabens_nascimento_liberado(uuid)                  from public, anon, service_role;
revoke execute on function api.registrar_parabens_nascimento(uuid, boolean, text)  from public, anon, service_role;
grant  execute on function api.preparar_parabens_nascimento(uuid)                  to authenticated;
grant  execute on function api.parabens_nascimento_liberado(uuid)                  to authenticated;
grant  execute on function api.registrar_parabens_nascimento(uuid, boolean, text)  to authenticated;


-- ===== 0108_leitura_etapa.sql =====
-- =============================================================================
-- 0108 · Etapa por leitura da conversa (PRD D-39, item 1)
--
-- A Isadora lê toda conversa de lead, em qualquer modo menos `desligado`
-- (inclusive `humano_comercial` e as conversas que a equipe atende desde o
-- início, contando as mensagens da equipe), e move o lead no funil para a etapa
-- em que a conversa está. Ler não é responder: nada aqui cria mensagem, envio,
-- execução de follow-up ou transferência.
--
--   1. parametro.agente_leitura_etapa: liga e desliga, lista de etapas
--      permitidas por máquina, modelo, confiança mínima, teto por rodada,
--      janela da leitura contínua. Vem DESLIGADO (o prompt novo espera o OK do
--      Leonardo); o dry run do backfill funciona desligado.
--   2. agente.leitura_etapa: a marca de leitura por conversa (até qual
--      mensagem, pelo criado_em, a conversa já foi lida).
--   3. privado.leitura_autorizacao + privado.transicionar: transição não
--      automática (nao_qualificado, sessao_venda_realizada, em_negociacao) só
--      com a autorização que privado.transicionar_por_leitura deixa para a
--      própria transação, numa tabela sem grant. Para qualquer outro chamador
--      nada muda: sem usuário, só transição automática.
--   4. privado.leitura_etapa_caminho: o caminho mais curto na tabela viva de
--      transições, com passos intermediários só no caminho principal e só em
--      etapas permitidas.
--   5. agente.conversas_para_leitura e agente.aplicar_leitura_etapa, só para
--      n8n_agente. O conversa_id vem sempre do banco (da lista), nunca do modelo.
--
-- Teto da lista de etapas, independente do parâmetro (o parâmetro só restringe):
--   p1: em_conversa_ia, qualificado, sessao_venda_agendada,
--       sessao_venda_realizada, nutricao, nao_qualificado, perdido
--   p2: em_negociacao
-- Fora, por efeito colateral ou por fato no sistema:
--   * fora_de_cobertura: decidida por agente.verificar_cobertura (cidade x
--     tabela de cobertura) e muda o retorno da família para a mensagem única
--     cadencia_j_fora_area (agente.followups_devidos).
--   * proposta_enviada: nasce de api.salvar_proposta, que cria o contrato
--     (rascunho); sem ele o formulário do contrato recusa (sem_proposta).
--   * perdido do P2: não tem saída na tabela (a equipe não desfaz) e tira a
--     oportunidade de agente.oportunidade_aberta.
--   * ganho, contrato_gerado e tudo depois: fatos (Autentique, InfinitePay,
--     coordenação).
--
-- Regras de cada movimento (agente.aplicar_leitura_etapa):
--   * só com confiança >= confianca_minima; código de motivo de lista fechada
--     (nunca texto do modelo na linha do tempo);
--   * só para frente no caminho principal (novo, em_conversa_ia, qualificado,
--     sessao_venda_agendada, sessao_venda_realizada); nutricao, perdido e
--     nao_qualificado como saída lateral e a volta delas ao caminho principal,
--     sempre pelo que a tabela de transições permite;
--   * etapa que a equipe moveu (último evento de estágio com sistema = false):
--     só anda para frente no caminho principal, nunca sai para o lado nem volta;
--   * reunião registrada ainda agendada (sessao_venda): não marca realizada (o
--     desfecho no CRM é quem marca, cria a tarefa do Leonardo e muda o modo);
--   * freio da família: a matriz de privado.freio_permite na categoria
--     operacional (a leitura não é automação de envio; não entra no catálogo
--     do PRD 10.1 nem gera automacao_execucao);
--   * cada passo é privado.transicionar, com motivo "leitura_isadora:<código>"
--     no evento da ficha e app.origem = 'leitura_isadora' no log_auditoria.
-- =============================================================================

-- 1. parâmetro ----------------------------------------------------------------
insert into public.parametro (chave, valor, descricao) values
  ('agente_leitura_etapa',
   '{"ativo": false,
     "modelo": "claude-haiku-5-5",
     "esforco": "low",
     "max_tokens": 2048,
     "confianca_minima": "alta",
     "historico_mensagens": 40,
     "max_conversas_por_rodada": 10,
     "janela_horas": 48,
     "etapas_permitidas": {
       "p1": ["em_conversa_ia", "qualificado", "sessao_venda_agendada", "sessao_venda_realizada", "nutricao", "nao_qualificado", "perdido"],
       "p2": ["em_negociacao"]}}'::jsonb,
   '[0108, D-39] Etapa por leitura da conversa. ativo: liga a leitura contínua e o backfill que aplica (o dry run roda desligado). etapas_permitidas por máquina (o banco ainda corta pelo teto da migration 0108). modelo e esforco do classificador; confianca_minima (alta, media ou baixa); historico_mensagens lidas por conversa; max_conversas_por_rodada (teto de chamadas ao modelo por rodada); janela_horas: a leitura contínua só olha conversas com mensagem nova nesse prazo.')
on conflict (chave) do nothing;

-- 2. marca de leitura ------------------------------------------------------------
create table agente.leitura_etapa (
  conversa_id  uuid primary key references public.conversa (id) on delete cascade,
  lida_ate     timestamptz not null,
  lida_em      timestamptz not null default now(),
  resultado    text
);
comment on table agente.leitura_etapa is '[0108, D-39] Marca da etapa por leitura: até qual mensagem (criado_em) a conversa já foi lida e o último resultado (código, nunca texto). Só agente.aplicar_leitura_etapa grava; agente.conversas_para_leitura lê.';
alter table agente.leitura_etapa enable row level security;
revoke all on agente.leitura_etapa from public, anon, authenticated, service_role, n8n_agente;

-- 3. autorização de transição não automática -------------------------------------
create table privado.leitura_autorizacao (
  transacao    bigint not null,
  maquina      privado.maquina_estado not null,
  entidade_id  uuid not null,
  para         text not null,
  criado_em    timestamptz not null default now(),
  primary key (transacao, maquina, entidade_id, para)
);
comment on table privado.leitura_autorizacao is '[0108, D-39] Autorização de uma transição não automática pela leitura da conversa, válida só na transação que a criou (txid). privado.transicionar_por_leitura grava e privado.transicionar consome. Sem grant: nenhum papel chega aqui fora das funções.';
alter table privado.leitura_autorizacao enable row level security;
revoke all on privado.leitura_autorizacao from public, anon, authenticated, service_role, n8n_agente;

-- privado.transicionar: igual à versão viva, mais a autorização da leitura no ramo sem usuário.
create or replace function privado.transicionar(maquina privado.maquina_estado, entidade_id uuid, para text, motivo text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_uid         uuid := auth.uid();
  v_familia     uuid;
  v_de          text;
  v_p2_atual    text;
  v_regra       privado.transicao_permitida;
  v_pode        boolean;
  v_anterior    text;
  v_motivo      text := nullif(pg_catalog.btrim(transicionar.motivo), '');
  v_tabela      text;
  v_restrito    boolean;
begin
  if transicionar.maquina is null or transicionar.entidade_id is null or transicionar.para is null then
    raise exception 'transicionar: maquina, entidade_id e para são obrigatórios'
      using errcode = '22023';
  end if;

  -- 1. estado atual e família, com a linha travada até o fim da transação
  case transicionar.maquina
    when 'p1', 'p2' then
      v_tabela := 'oportunidade';
      select o.familia_id, o.estagio_p1::text, o.estagio_p2::text
        into v_familia, v_de, v_p2_atual
      from public.oportunidade o
      where o.id = transicionar.entidade_id
      for update;
      if not found then
        raise exception 'transicionar: oportunidade % não existe', transicionar.entidade_id
          using errcode = 'P0002';
      end if;
      if transicionar.maquina = 'p1' and v_p2_atual is not null then
        raise exception 'transicionar: a oportunidade já está no pipeline 2 (estágio %), o pipeline 1 não anda mais', v_p2_atual
          using errcode = '22023';
      end if;
      -- no P2 a origem é o estagio_p2; sem ele, a passagem vem do estagio_p1
      if transicionar.maquina = 'p2' and v_p2_atual is not null then
        v_de := v_p2_atual;
      end if;

    when 'acompanhamento' then
      v_tabela := 'acompanhamento';
      select a.familia_id, a.estado::text
        into v_familia, v_de
      from public.acompanhamento a
      where a.id = transicionar.entidade_id
      for update;
      if not found then
        raise exception 'transicionar: acompanhamento % não existe', transicionar.entidade_id
          using errcode = 'P0002';
      end if;

    when 'visita' then
      v_tabela := 'visita';
      select a.familia_id, v.estado::text
        into v_familia, v_de
      from public.visita v
      join public.acompanhamento a on a.id = v.acompanhamento_id
      where v.id = transicionar.entidade_id
      for update of v;
      if not found then
        raise exception 'transicionar: visita % não existe', transicionar.entidade_id
          using errcode = 'P0002';
      end if;

    when 'p4' then
      v_tabela := 'pos_venda';
      select a.familia_id, pv.estagio::text
        into v_familia, v_de
      from public.pos_venda pv
      join public.acompanhamento a on a.id = pv.acompanhamento_id
      where pv.id = transicionar.entidade_id
      for update of pv;
      if not found then
        raise exception 'transicionar: pos_venda % não existe', transicionar.entidade_id
          using errcode = 'P0002';
      end if;
  end case;

  -- 2. a transição está prevista?
  select t.*
    into v_regra
  from privado.transicao_permitida t
  where t.maquina = transicionar.maquina
    and t.de = v_de
    and t.para = transicionar.para;

  if not found then
    raise exception 'transição não prevista na máquina %: % para % (PRD 7)', transicionar.maquina, coalesce(v_de, 'nulo'), transicionar.para
      using errcode = '22023';
  end if;

  -- 3. quem pede pode?
  if v_uid is null then
    -- chamada de sistema (automação, webhook, agente): só transição automática.
    -- Requisição anônima nunca conta como sistema.
    if coalesce(auth.role(), '') in ('anon', 'authenticated') then
      raise exception 'transicionar: requisição sem usuário identificado'
        using errcode = '42501';
    end if;
    if not v_regra.automatica then
      -- [0108, D-39] única exceção: a leitura da conversa (privado.transicionar_por_leitura)
      -- deixa uma autorização para esta transação, esta oportunidade e este destino, numa
      -- tabela sem grant. A autorização é consumida aqui; sem ela, a regra de sempre.
      delete from privado.leitura_autorizacao a
       where a.transacao = pg_catalog.txid_current()
         and a.maquina = transicionar.maquina
         and a.entidade_id = transicionar.entidade_id
         and a.para = transicionar.para;
      if not found then
        raise exception 'transicionar: % para % na máquina % exige usuário com papel (não é automática)', v_de, transicionar.para, transicionar.maquina
          using errcode = '42501';
      end if;
    end if;
  else
    if v_regra.papel_minimo is null then
      v_pode := exists (
        select 1
        from public.usuario_papel up
        join public.perfil p on p.id = up.usuario_id
        where up.usuario_id = v_uid and p.ativo
      );
    else
      v_pode := privado.tem_papel(v_regra.papel_minimo)
             or (v_de <> 'intercorrencia' and privado.tem_papel('diretoria'))
             or (v_regra.papel_minimo = 'enfermeira' and privado.tem_papel('coordenacao'));
    end if;
    if not v_pode then
      raise exception 'transicionar: % para % na máquina % exige o papel %', v_de, transicionar.para, transicionar.maquina, coalesce(v_regra.papel_minimo::text, 'qualquer papel ativo')
        using errcode = '42501';
    end if;
  end if;

  -- 4. pausas (intercorrencia, suspenso) só voltam para o estado anterior,
  --    e a saída de intercorrencia exige motivo (decisão da coordenação,
  --    PRD 7.2 e 8.3).
  --    "Voltar" = sair da pausa para um estado comum de onde se entra nela
  --    (existe a transição inversa). Ir de uma pausa para a outra, ou da
  --    pausa para uma interrupção, não é voltar e não passa por esta conferência.
  --    O estado anterior é o "de" da última vez que a entidade entrou numa
  --    pausa vindo de um estado comum (ativo → suspenso → intercorrencia →
  --    suspenso só volta para ativo), lido da linha do tempo.
  if v_de = 'intercorrencia' and v_motivo is null then
    raise exception 'transicionar: sair de intercorrencia exige motivo (decisão da coordenação)'
      using errcode = '22023';
  end if;

  if v_de in ('intercorrencia', 'suspenso')
     and transicionar.para not in ('intercorrencia', 'suspenso')
     and exists (
       select 1 from privado.transicao_permitida t
       where t.maquina = transicionar.maquina and t.de = transicionar.para and t.para = v_de
     ) then
    select e.dados ->> 'de'
      into v_anterior
    from public.evento_familia e
    where e.familia_id = v_familia
      and e.tipo = 'estagio'
      and e.dados ->> 'maquina' = transicionar.maquina::text
      and e.dados ->> 'entidade_id' = transicionar.entidade_id::text
      and e.dados ->> 'para' in ('intercorrencia', 'suspenso')
      and e.dados ->> 'de' not in ('intercorrencia', 'suspenso')
    order by e.id desc
    limit 1;

    if v_anterior is distinct from transicionar.para then
      raise exception 'transicionar: de % só volta para o estado anterior (%), não para %', v_de, coalesce(v_anterior, 'desconhecido'), transicionar.para
        using errcode = '22023';
    end if;
  end if;

  -- 5. grava o novo estado. app.transicao marca esta transição exata
  --    (máquina, entidade e destino) só durante o update; o gatilho de
  --    proteção confere a marca e que o update vem da função (dono).
  perform pg_catalog.set_config(
    'app.transicao',
    transicionar.maquina::text || ':' || transicionar.entidade_id::text || ':' || transicionar.para,
    true);

  case transicionar.maquina
    when 'p1' then
      update public.oportunidade
         set estagio_p1 = transicionar.para::public.estagio_p1
       where id = transicionar.entidade_id;
    when 'p2' then
      update public.oportunidade
         set estagio_p2 = transicionar.para::public.estagio_p2,
             pipeline = 2
       where id = transicionar.entidade_id;
    when 'acompanhamento' then
      update public.acompanhamento
         set estado = transicionar.para::public.estado_acompanhamento
       where id = transicionar.entidade_id;
    when 'visita' then
      update public.visita
         set estado = transicionar.para::public.estado_visita
       where id = transicionar.entidade_id;
    when 'p4' then
      update public.pos_venda
         set estagio = transicionar.para::public.estagio_p4
       where id = transicionar.entidade_id;
  end case;

  perform pg_catalog.set_config('app.transicao', '', true);

  -- 6. linha do tempo da ficha 360º. Assistencial e intercorrência são
  --    eventos restritos (PRD 13: evento_familia restrito segue o registro
  --    assistencial). O título é código de estado, não texto de interface.
  v_restrito := transicionar.maquina in ('acompanhamento', 'visita')
             or 'intercorrencia' in (v_de, transicionar.para);

  insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito, criado_por)
  values (
    v_familia,
    'estagio',
    v_de || ' → ' || transicionar.para,
    pg_catalog.jsonb_build_object(
      'maquina', transicionar.maquina,
      'entidade_id', transicionar.entidade_id,
      'de', v_de,
      'para', transicionar.para,
      'motivo', v_motivo,
      'sistema', v_uid is null
    ),
    v_restrito,
    v_uid
  );

  -- 7. auditoria da transição (o gatilho privado.auditar também grava o
  --    update da tabela). O motivo é texto livre: vai como "[oculto]" + HMAC.
  insert into public.log_auditoria (usuario_id, acao, entidade, entidade_id, valor_antes, valor_depois, origem, ip)
  values (
    v_uid,
    'transicao',
    v_tabela,
    transicionar.entidade_id::text,
    pg_catalog.jsonb_build_object('maquina', transicionar.maquina, 'estado', v_de),
    privado.auditoria_recortar(
      pg_catalog.jsonb_build_object('maquina', transicionar.maquina, 'estado', transicionar.para, 'motivo', v_motivo),
      array['maquina', 'estado', 'motivo'],
      array['motivo']),
    privado.origem_atual(),
    privado.ip_requisicao()
  );

  return pg_catalog.jsonb_build_object(
    'maquina', transicionar.maquina,
    'entidade_id', transicionar.entidade_id,
    'de', v_de,
    'para', transicionar.para
  );
end;
$function$;


-- 4. caminho e passo -------------------------------------------------------------
create function privado.leitura_etapa_caminho(maquina privado.maquina_estado, de text, para text,
                                              permitidas text[], principal text[])
  returns text[]
  language sql
  stable
  set search_path = ''
  as $$
  with recursive busca(no, caminho) as (
    select leitura_etapa_caminho.de, array[]::text[]
    union all
    select t.para, b.caminho || t.para
    from busca b
    join privado.transicao_permitida t
      on t.maquina = leitura_etapa_caminho.maquina and t.de = b.no
    where t.para = any (leitura_etapa_caminho.permitidas)
      and t.para <> leitura_etapa_caminho.de
      and not (t.para = any (b.caminho))
      -- passo intermediário só no caminho principal: nunca atravessa uma saída lateral
      and (b.no = leitura_etapa_caminho.de or b.no = any (leitura_etapa_caminho.principal))
      -- e nunca anda para trás dentro do caminho principal
      and not (t.para = any (leitura_etapa_caminho.principal) and b.no = any (leitura_etapa_caminho.principal)
               and pg_catalog.array_position(leitura_etapa_caminho.principal, t.para)
                   < pg_catalog.array_position(leitura_etapa_caminho.principal, b.no))
      and pg_catalog.cardinality(b.caminho) < 6
  )
  select b.caminho from busca b
  where b.no = leitura_etapa_caminho.para
  order by pg_catalog.cardinality(b.caminho)
  limit 1
$$;
comment on function privado.leitura_etapa_caminho(privado.maquina_estado, text, text, text[], text[]) is '[0108, D-39] Caminho mais curto de "de" até "para" na tabela viva privado.transicao_permitida, só por etapas de "permitidas" e com passos intermediários só em "principal". Nulo se não houver. Sem grant.';
revoke execute on function privado.leitura_etapa_caminho(privado.maquina_estado, text, text, text[], text[]) from public, anon, authenticated, service_role;

create function privado.transicionar_por_leitura(maquina privado.maquina_estado, oportunidade_id uuid, para text, motivo text)
  returns jsonb
  language plpgsql
  volatile
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_automatica boolean;
begin
  if transicionar_por_leitura.maquina not in ('p1', 'p2') then
    raise exception 'transicionar_por_leitura: só p1 e p2' using errcode = '22023';
  end if;
  -- o teto da leitura, independente do parâmetro: nada de fato (contrato, cobrança...)
  if not (transicionar_por_leitura.maquina = 'p1' and transicionar_por_leitura.para in
            ('em_conversa_ia', 'qualificado', 'sessao_venda_agendada', 'sessao_venda_realizada', 'nutricao', 'nao_qualificado', 'perdido'))
     and not (transicionar_por_leitura.maquina = 'p2' and transicionar_por_leitura.para = 'em_negociacao') then
    raise exception 'transicionar_por_leitura: % fora do teto da leitura', transicionar_por_leitura.para using errcode = '42501';
  end if;
  select t.automatica into v_automatica
  from public.oportunidade o
  join privado.transicao_permitida t
    on t.maquina = transicionar_por_leitura.maquina
   and t.de = case when transicionar_por_leitura.maquina = 'p2' then coalesce(o.estagio_p2::text, o.estagio_p1::text) else o.estagio_p1::text end
   and t.para = transicionar_por_leitura.para
  where o.id = transicionar_por_leitura.oportunidade_id;
  if coalesce(v_automatica, true) = false then
    insert into privado.leitura_autorizacao (transacao, maquina, entidade_id, para)
    values (pg_catalog.txid_current(), transicionar_por_leitura.maquina, transicionar_por_leitura.oportunidade_id, transicionar_por_leitura.para)
    on conflict do nothing;
  end if;
  perform pg_catalog.set_config('app.origem', 'leitura_isadora', true);
  return privado.transicionar(transicionar_por_leitura.maquina, transicionar_por_leitura.oportunidade_id,
                              transicionar_por_leitura.para, transicionar_por_leitura.motivo);
end;
$$;
comment on function privado.transicionar_por_leitura(privado.maquina_estado, uuid, text, text) is '[0108, D-39] Um passo da etapa por leitura: confere o teto (p1 sem fora_de_cobertura; p2 só em_negociacao), deixa a autorização da transação quando a transição não é automática, marca app.origem = leitura_isadora e chama privado.transicionar (evento na ficha e log_auditoria saem de lá). Sem grant: só agente.aplicar_leitura_etapa chama.';
revoke execute on function privado.transicionar_por_leitura(privado.maquina_estado, uuid, text, text) from public, anon, authenticated, service_role;

-- 5. funções do agente ------------------------------------------------------------
-- Configuração efetiva: parâmetro cortado pelo teto da migration.
create function privado.leitura_etapa_config() returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  with p as (select coalesce(privado.agente_parametro('agente_leitura_etapa'), '{}'::jsonb) as v)
  select pg_catalog.jsonb_build_object(
    'ativo', coalesce((p.v ->> 'ativo')::boolean, false)
             and coalesce(privado.agente_parametro('agente_modo') #>> '{}', 'desligado') <> 'desligado'
             and coalesce(privado.agente_parametro('agente_motor') #>> '{}', 'n8n') = 'nativo',
    'modelo', p.v ->> 'modelo',
    'esforco', coalesce(p.v ->> 'esforco', 'low'),
    'max_tokens', coalesce((p.v ->> 'max_tokens')::integer, 2048),
    'confianca_minima', coalesce(p.v ->> 'confianca_minima', 'alta'),
    'historico_mensagens', coalesce((p.v ->> 'historico_mensagens')::integer, 40),
    'max_conversas_por_rodada', coalesce((p.v ->> 'max_conversas_por_rodada')::integer, 0),
    'janela_horas', coalesce((p.v ->> 'janela_horas')::integer, 48),
    'etapas_permitidas', pg_catalog.jsonb_build_object(
      'p1', coalesce((select pg_catalog.jsonb_agg(e) from pg_catalog.jsonb_array_elements_text(
                        case when pg_catalog.jsonb_typeof(p.v #> '{etapas_permitidas,p1}') = 'array' then p.v #> '{etapas_permitidas,p1}' else '[]'::jsonb end) e
                      where e in ('em_conversa_ia', 'qualificado', 'sessao_venda_agendada', 'sessao_venda_realizada', 'nutricao', 'nao_qualificado', 'perdido')), '[]'::jsonb),
      'p2', coalesce((select pg_catalog.jsonb_agg(e) from pg_catalog.jsonb_array_elements_text(
                        case when pg_catalog.jsonb_typeof(p.v #> '{etapas_permitidas,p2}') = 'array' then p.v #> '{etapas_permitidas,p2}' else '[]'::jsonb end) e
                      where e in ('em_negociacao')), '[]'::jsonb)))
  from p
$$;
comment on function privado.leitura_etapa_config() is '[0108, D-39] parametro.agente_leitura_etapa com a lista de etapas cortada pelo teto da leitura. ativo só com o parâmetro ligado, agente_modo diferente de desligado e agente_motor = nativo (a leitura roda no servidor do app). Sem grant.';
revoke execute on function privado.leitura_etapa_config() from public, anon, authenticated, service_role;

create function agente.conversas_para_leitura(limite integer, backfill boolean, apos uuid)
  returns jsonb
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_cfg    jsonb := privado.leitura_etapa_config();
  v_lim    integer;
  v_itens  jsonb;
begin
  -- leitura contínua desligada: nada. O backfill lista mesmo desligado (dry run);
  -- quem aplica é agente.aplicar_leitura_etapa, que recusa com a leitura desligada.
  if not coalesce(conversas_para_leitura.backfill, false) and not (v_cfg ->> 'ativo')::boolean then
    return pg_catalog.jsonb_build_object('ok', true, 'ativo', false, 'config', v_cfg, 'itens', '[]'::jsonb);
  end if;
  v_lim := least(greatest(coalesce(conversas_para_leitura.limite, (v_cfg ->> 'max_conversas_por_rodada')::integer), 0), 500);

  with candidatas as (
    select c.id, c.familia_id, o.estagio_p1, o.estagio_p2,
           (select pg_catalog.max(m.criado_em) from public.mensagem m where m.conversa_id = c.id) as ate
    from public.conversa c
    join public.familia f on f.id = c.familia_id
    cross join lateral privado.agente_oportunidade_aberta(c.familia_id) o
    -- lead, ou ainda não classificada mas já ligada a uma família com oportunidade aberta
    -- (a conversa que a equipe atende desde o início e ligou no CRM)
    where c.classificacao in ('lead', 'nao_classificado')
      and f.mesclada_em_id is null
      and o.id is not null
      -- só onde a leitura ainda pode mover alguma coisa (não paga o modelo à toa)
      and ((o.estagio_p2 is null and o.estagio_p1 <> 'sessao_venda_realizada')
           or o.estagio_p2 = 'proposta_enviada')
      and privado.freio_permite('operacional', f.estado_sensivel)
      and (conversas_para_leitura.apos is null or c.id > conversas_para_leitura.apos)
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object(
           'conversa_id', x.id,
           'ate', x.ate,
           'maquina', case when x.estagio_p2 is null then 'p1' else 'p2' end,
           'etapa_atual', coalesce(x.estagio_p2::text, x.estagio_p1::text))
         order by x.ordem), '[]'::jsonb)
    into v_itens
  from (
    select k.*, pg_catalog.row_number() over (
             order by case when conversas_para_leitura.backfill then null else k.ate end desc nulls last, k.id) as ordem
    from candidatas k
    left join agente.leitura_etapa l on l.conversa_id = k.id
    where k.ate is not null
      and (l.lida_ate is null or k.ate > l.lida_ate)
      and (coalesce(conversas_para_leitura.backfill, false)
           or k.ate >= pg_catalog.now() - pg_catalog.make_interval(hours => (v_cfg ->> 'janela_horas')::integer))
    order by ordem
    limit v_lim
  ) x;

  return pg_catalog.jsonb_build_object('ok', true, 'ativo', (v_cfg ->> 'ativo')::boolean, 'config', v_cfg, 'itens', v_itens);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.conversas_para_leitura(integer, boolean, uuid) is '[0108, D-39] Conversas de lead (ou não classificadas já ligadas a uma família com oportunidade aberta) com mensagem nova (de qualquer lado, equipe inclusive) desde a última leitura, numa oportunidade onde a leitura ainda pode mover etapa, fora do freio da família (operacional). Leitura contínua: só com a leitura ativa e mensagem nova dentro de janela_horas, mais recentes primeiro. Backfill: sem janela, mesmo desligada (para o dry run), em ordem de id a partir de "apos". Até "limite" (padrão max_conversas_por_rodada). Devolve config, itens {conversa_id, ate, maquina, etapa_atual}. Só ids e códigos.';
revoke execute on function agente.conversas_para_leitura(integer, boolean, uuid) from public, anon, authenticated, service_role;
grant execute on function agente.conversas_para_leitura(integer, boolean, uuid) to n8n_agente;

create function agente.aplicar_leitura_etapa(conversa_id uuid, etapa text, motivo_codigo text, confianca text,
                                             lida_ate timestamptz, aplicar boolean)
  returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  c_principal constant text[] := array['novo', 'em_conversa_ia', 'qualificado', 'sessao_venda_agendada', 'sessao_venda_realizada'];
  c_motivos   constant text[] := array['conversa_iniciada', 'dados_informados', 'reuniao_marcada', 'reuniao_realizada',
                                       'quer_retorno_depois', 'sem_interesse', 'fechou_com_outro', 'fora_do_perfil',
                                       'negociando_proposta', 'voltou_a_conversar', 'fato_sem_registro', 'sem_mudanca',
                                       'conversa_insuficiente'];
  c_confianca constant text[] := array['baixa', 'media', 'alta'];
  v_cfg      jsonb := privado.leitura_etapa_config();
  v_c        public.conversa;
  v_o        public.oportunidade;
  v_maquina  privado.maquina_estado;
  v_atual    text;
  v_perm     text[];
  v_equipe   boolean;
  v_caminho  text[];
  v_passo    text;
  v_motivo   text;
  v_aplicado boolean := false;
begin
  perform privado.agente_contexto();
  if aplicar_leitura_etapa.aplicar and not (v_cfg ->> 'ativo')::boolean then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'leitura_desligada');
  end if;
  if aplicar_leitura_etapa.motivo_codigo is null or not (aplicar_leitura_etapa.motivo_codigo = any (c_motivos)) then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'motivo_invalido');
  end if;
  if aplicar_leitura_etapa.confianca is null or not (aplicar_leitura_etapa.confianca = any (c_confianca)) then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'confianca_invalida');
  end if;

  select c.* into v_c from public.conversa c where c.id = aplicar_leitura_etapa.conversa_id;
  if not found or v_c.familia_id is null then
    return pg_catalog.jsonb_build_object('ok', false, 'erro', 'conversa_nao_encontrada');
  end if;
  v_o := privado.agente_oportunidade_aberta(v_c.familia_id);
  if v_o.id is not null then
    perform 1 from public.oportunidade o where o.id = v_o.id for update;
    select o.* into v_o from public.oportunidade o where o.id = v_o.id;
  end if;

  v_maquina := case when v_o.estagio_p2 is null then 'p1' else 'p2' end;
  v_atual := coalesce(v_o.estagio_p2::text, v_o.estagio_p1::text);
  select coalesce(pg_catalog.array_agg(e), '{}') into v_perm
  from pg_catalog.jsonb_array_elements_text(v_cfg -> 'etapas_permitidas' -> v_maquina::text) e;

  -- decisão (nenhuma escrita até aqui)
  if v_o.id is null then
    v_motivo := 'sem_oportunidade';
  elsif aplicar_leitura_etapa.etapa is null or aplicar_leitura_etapa.etapa = 'manter' or aplicar_leitura_etapa.etapa = v_atual then
    v_motivo := 'manter';
  elsif pg_catalog.array_position(c_confianca, aplicar_leitura_etapa.confianca)
        < coalesce(pg_catalog.array_position(c_confianca, v_cfg ->> 'confianca_minima'), 3) then
    v_motivo := 'confianca_baixa';
  elsif not (aplicar_leitura_etapa.etapa = any (v_perm)) then
    v_motivo := 'etapa_fora_da_lista';
  elsif v_maquina = 'p2' and v_atual <> 'proposta_enviada' then
    -- no P2 a leitura só anda de proposta_enviada (nunca tira de intercorrencia, que é da coordenação)
    v_motivo := 'sem_caminho';
  else
    -- quem moveu por último: a equipe (sistema = false) ou o sistema
    select coalesce(not (e.dados ->> 'sistema')::boolean, false) into v_equipe
    from public.evento_familia e
    where e.familia_id = v_o.familia_id
      and e.tipo = 'estagio'
      and e.dados ->> 'entidade_id' = v_o.id::text
      and e.dados ->> 'maquina' = v_maquina::text
    order by e.id desc
    limit 1;
    v_equipe := coalesce(v_equipe, false);

    if v_maquina = 'p1' and v_atual = any (c_principal) and aplicar_leitura_etapa.etapa = any (c_principal)
       and pg_catalog.array_position(c_principal, aplicar_leitura_etapa.etapa) <= pg_catalog.array_position(c_principal, v_atual) then
      v_motivo := 'nao_volta';
    elsif v_maquina = 'p1' and v_equipe
          and not (v_atual = any (c_principal) and aplicar_leitura_etapa.etapa = any (c_principal)) then
      v_motivo := 'etapa_da_equipe';
    else
      v_caminho := privado.leitura_etapa_caminho(v_maquina, v_atual, aplicar_leitura_etapa.etapa, v_perm,
                                                 case when v_maquina = 'p1' then c_principal else array['em_negociacao'] end);
      if v_caminho is null then
        v_motivo := 'sem_caminho';
      elsif 'sessao_venda_realizada' = any (v_caminho)
            and exists (select 1 from public.sessao_venda s
                        where s.familia_id = privado.familia_vigente(v_o.familia_id) and s.status = 'agendada') then
        v_motivo := 'reuniao_registrada';
      elsif not privado.freio_permite('operacional',
              (select f.estado_sensivel from public.familia f where f.id = privado.familia_vigente(v_o.familia_id))) then
        v_motivo := 'freio';
      end if;
    end if;
  end if;

  if aplicar_leitura_etapa.aplicar then
    if v_motivo is null then
      foreach v_passo in array v_caminho loop
        perform privado.transicionar_por_leitura(v_maquina, v_o.id, v_passo,
                                                 'leitura_isadora:' || aplicar_leitura_etapa.motivo_codigo);
      end loop;
      v_aplicado := true;
    end if;
    insert into agente.leitura_etapa as l (conversa_id, lida_ate, lida_em, resultado)
    values (v_c.id, coalesce(aplicar_leitura_etapa.lida_ate, pg_catalog.now()), pg_catalog.now(),
            case when v_aplicado then 'movida:' || aplicar_leitura_etapa.etapa else v_motivo end)
    on conflict (conversa_id) do update
      set lida_ate = greatest(l.lida_ate, excluded.lida_ate), lida_em = excluded.lida_em, resultado = excluded.resultado;
  end if;

  return pg_catalog.jsonb_build_object(
    'ok', true,
    'aplicado', v_aplicado,
    'proposta', v_motivo is null,
    'maquina', v_maquina,
    'de', v_atual,
    'para', case when v_motivo is null then aplicar_leitura_etapa.etapa end,
    'caminho', case when v_motivo is null then pg_catalog.to_jsonb(v_caminho) end,
    'motivo', v_motivo);
exception
  when others then
    return privado.agente_erro(sqlstate, sqlerrm);
end;
$$;
comment on function agente.aplicar_leitura_etapa(uuid, text, text, text, timestamptz, boolean) is '[0108, D-39] Aplica (aplicar = verdadeiro) ou só propõe (dry run) a etapa que o classificador leu na conversa. Confere confiança mínima, código de motivo de lista fechada, lista de etapas do parâmetro cortada pelo teto, só para frente no caminho principal, etapa movida pela equipe só anda para frente, caminho na tabela viva de transições, reunião registrada ainda agendada e freio da família. Cada passo vai por privado.transicionar_por_leitura (motivo leitura_isadora:<código>). Aplicando, grava a marca de leitura (lida_ate) mesmo sem mover. Nunca cria mensagem. Devolve {ok, aplicado, proposta, maquina, de, para, caminho, motivo}.';
revoke execute on function agente.aplicar_leitura_etapa(uuid, text, text, text, timestamptz, boolean) from public, anon, authenticated, service_role;
grant execute on function agente.aplicar_leitura_etapa(uuid, text, text, text, timestamptz, boolean) to n8n_agente;


-- ===== 0109_canais_captacao_tela.sql =====
-- =============================================================================
-- 0109 · Canais de captação: UTM do formulário do site e UTM na linha do tempo
-- (PRD D-39, item 5)
--
-- A agência roda anúncios na Meta, mas todo lead aparecia como "site" ou sem
-- origem. Os canais e os links já existem desde o P47 (privado.canal_captacao,
-- api.marketing_canais e api.marketing_canal_salvar, que a tela de
-- Configurações passa a usar também). Esta migration fecha o que faltava:
--
--   1. O formulário do site aceita utm_source, utm_medium, utm_campaign,
--      utm_content e utm_term. Eles passam por privado.captacao_utm, vão para
--      a família (só onde ainda não há UTM) e para privado.conversa_origem.
--   2. A origem sai do UTM por um mapa em parametro.site_lead.utm_origem,
--      nunca do código: cada regra tem as fontes (utm_source), os meios
--      (utm_medium; sem a lista, qualquer meio) e a origem_lead. A primeira
--      regra que casa vale. Valor que não está no enum é ignorado.
--      Precedência: UTM mapeado, depois o "como conheceu" do formulário,
--      depois "site".
--   3. O evento "origem" da linha do tempo leva os UTM (página de captação e
--      formulário do site), para a equipe ver de que campanha a família veio.
-- =============================================================================

update public.parametro
   set valor = valor || '{"utm_origem": [
         {"fontes": ["meta", "facebook", "fb", "instagram", "ig"],
          "meios": ["paid", "paid_social", "cpc", "ppc", "ads", "anuncio"],
          "origem": "meta_ads"},
         {"fontes": ["google"], "origem": "google"}]}'::jsonb,
       descricao = descricao || ' [0109] utm_origem: mapa do UTM do formulário para a origem do lead. Cada regra tem fontes (utm_source, sem caixa), meios (utm_medium; sem a lista, qualquer meio) e a origem_lead; a primeira que casa vale.'
 where chave = 'site_lead' and not (valor ? 'utm_origem');


-- --- Origem pelo UTM ---------------------------------------------------------

create function privado.captacao_origem_por_utm(utm jsonb) returns public.origem_lead
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_fonte text := pg_catalog.lower(pg_catalog.btrim(captacao_origem_por_utm.utm ->> 'utm_source'));
  v_meio  text := pg_catalog.lower(pg_catalog.btrim(coalesce(captacao_origem_por_utm.utm ->> 'utm_medium', '')));
  v_regra jsonb;
begin
  if v_fonte is null or v_fonte = '' then
    return null;
  end if;
  for v_regra in
    select r from pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_typeof(privado.venda_parametro('site_lead') -> 'utm_origem') = 'array'
           then privado.venda_parametro('site_lead') -> 'utm_origem' else '[]'::jsonb end) r
  loop
    if pg_catalog.jsonb_typeof(v_regra -> 'fontes') = 'array'
       and exists (select 1 from pg_catalog.jsonb_array_elements_text(v_regra -> 'fontes') f
                   where pg_catalog.lower(f) = v_fonte)
       and (pg_catalog.jsonb_typeof(v_regra -> 'meios') is distinct from 'array'
            or exists (select 1 from pg_catalog.jsonb_array_elements_text(v_regra -> 'meios') m
                       where pg_catalog.lower(m) = v_meio))
       and v_regra ->> 'origem' <> 'desconhecida'
       and exists (select 1 from pg_catalog.pg_enum e
                   where e.enumtypid = 'public.origem_lead'::regtype and e.enumlabel = v_regra ->> 'origem') then
      return (v_regra ->> 'origem')::public.origem_lead;
    end if;
  end loop;
  return null;
end;
$$;
comment on function privado.captacao_origem_por_utm(jsonb) is '[0109, D-39] Origem do lead pelo UTM já limpo (privado.captacao_utm), pelo mapa de parametro.site_lead.utm_origem: primeira regra cujas fontes têm o utm_source e cujos meios (se houver a lista) têm o utm_medium. Origem fora do enum é ignorada. Nulo se nada casa. Sem grant.';
revoke execute on function privado.captacao_origem_por_utm(jsonb) from public, anon, authenticated, service_role;


-- --- UTM no evento de origem da página de captação ----------------------------

create or replace function privado.captacao_aplicar(conversa_id uuid) returns void
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
declare
  v_o       privado.conversa_origem;
  v_canal   privado.canal_captacao;
  v_familia uuid;
begin
  select o.* into v_o from privado.conversa_origem o where o.conversa_id = captacao_aplicar.conversa_id;
  if not found or v_o.familia_id is not null then
    return;
  end if;
  select c.familia_id into v_familia from public.conversa c where c.id = captacao_aplicar.conversa_id;
  if v_familia is null then
    return;
  end if;
  select k.* into v_canal from privado.canal_captacao k where k.id = v_o.canal_id;

  update public.familia f
     set origem = v_canal.origem,
         codigo_origem = v_o.codigo,
         utm = case when v_o.utm = '{}'::jsonb then f.utm else v_o.utm end
   where f.id = v_familia
     and f.mesclada_em_id is null
     and f.codigo_origem is null
     and f.origem = 'desconhecida';
  if found then
    update privado.conversa_origem o set familia_id = v_familia where o.conversa_id = captacao_aplicar.conversa_id;
    perform privado.venda_evento(v_familia, 'origem', 'Origem registrada pelo link do canal',
      pg_catalog.jsonb_build_object('canal', v_canal.codigo, 'origem', v_canal.origem, 'utm', v_o.utm));
  end if;
end;
$$;
comment on function privado.captacao_aplicar(uuid) is '[P47, 0109] Grava origem, codigo_origem e utm na família ligada à conversa, uma vez (primeiro contato vale: só onde origem = desconhecida e sem código). Registra o evento na linha do tempo, com o canal, a origem e os UTM. Sem grant.';


-- --- Formulário do site com UTM ----------------------------------------------

create or replace function public.site_lead_receber(dados jsonb, origem text default null) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_cfg     jsonb := privado.venda_parametro('site_lead');
  v_tel     text;
  v_nome    text;
  v_conv    uuid;
  v_nova    boolean := false;
  v_lead    jsonb := '{}'::jsonb;
  v_origem  text;
  v_dpp     date;
  v_res     jsonb;
  v_c       public.conversa;
  v_o       public.oportunidade;
  v_canal   uuid;
  v_prefixo text := privado.venda_parametro('captacao') ->> 'prefixo';
  v_ok      constant jsonb := '{"situacao": "ok"}'::jsonb;
  v_fam_conhecida uuid;
  v_evento  jsonb;
  v_utm     jsonb;
  v_por_utm public.origem_lead;
begin
  if v_cfg is null then
    return pg_catalog.jsonb_build_object('situacao', 'indisponivel');
  end if;
  if privado.relacao_limite('site_lead', site_lead_receber.origem,
       (v_cfg ->> 'tentativas_max')::integer, (v_cfg ->> 'janela_minutos')::integer, true) then
    return pg_catalog.jsonb_build_object('situacao', 'limite');
  end if;
  if site_lead_receber.dados is null or pg_catalog.jsonb_typeof(site_lead_receber.dados) <> 'object' then
    return pg_catalog.jsonb_build_object('situacao', 'invalido');
  end if;

  v_tel := privado.relacao_telefone(pg_catalog.left(site_lead_receber.dados ->> 'whatsapp', 40));
  v_nome := privado.campo_livre(pg_catalog.left(site_lead_receber.dados ->> 'nome', 80));
  if v_tel is null or v_nome is null then
    return pg_catalog.jsonb_build_object('situacao', 'invalido');
  end if;

  -- [0102] todas as respostas do formulário vão para a linha do tempo da
  -- família (a rota já limitou quantidade e tamanho)
  v_evento := pg_catalog.jsonb_build_object(
    'formulario', pg_catalog.left(site_lead_receber.dados ->> 'formulario', 80),
    'respostas', case when pg_catalog.jsonb_typeof(site_lead_receber.dados -> 'respostas') = 'object'
                      then site_lead_receber.dados -> 'respostas' else '{}'::jsonb end);

  -- telefone já conhecido (pessoa cadastrada ou conversa ligada a família):
  -- o formulário é público e não sobrescreve nome nem dado de quem já existe.
  -- As respostas entram na linha do tempo dela, e a mensagem que a família
  -- manda pelo WhatsApp segue o caminho de sempre.
  select privado.familia_vigente(p.familia_id) into v_fam_conhecida
  from public.pessoa p
  where privado.telefone_normalizado(p.telefone_e164) = privado.telefone_normalizado(v_tel)
  order by p.criado_em desc limit 1;
  if v_fam_conhecida is null then
    select privado.familia_vigente(c.familia_id) into v_fam_conhecida
    from public.conversa c
    where c.familia_id is not null
      and privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_tel)
    order by c.criado_em desc limit 1;
  end if;
  if v_fam_conhecida is not null then
    insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito)
    values (v_fam_conhecida, 'formulario_site', 'Formulário do site', v_evento, false);
    return v_ok;
  end if;

  -- conversa do telefone: a mais recente; sem nenhuma, abre uma (a família
  -- iniciou o contato pelo formulário, D-37)
  select c.id into v_conv
  from public.conversa c
  where privado.telefone_normalizado(c.telefone_e164) = privado.telefone_normalizado(v_tel)
  order by c.criado_em desc
  limit 1;
  if v_conv is null then
    insert into public.conversa (canal, telefone_e164, wa_jid, iniciada_por)
    values ('whatsapp', v_tel, pg_catalog.regexp_replace(v_tel, '\D', '', 'g') || '@s.whatsapp.net', 'cliente')
    returning id into v_conv;
    v_nova := true;
  end if;

  -- campos que agente.atualizar_lead aceita; texto livre cortado e limpo lá dentro
  v_lead := pg_catalog.jsonb_build_object('nome', v_nome);
  if privado.campo_livre(pg_catalog.left(site_lead_receber.dados ->> 'cidade', 80)) is not null then
    v_lead := v_lead || pg_catalog.jsonb_build_object('cidade', pg_catalog.left(site_lead_receber.dados ->> 'cidade', 80));
  end if;
  if privado.campo_livre(pg_catalog.left(site_lead_receber.dados ->> 'bairro', 80)) is not null then
    v_lead := v_lead || pg_catalog.jsonb_build_object('bairro', pg_catalog.left(site_lead_receber.dados ->> 'bairro', 80));
  end if;
  begin
    v_dpp := (pg_catalog.left(site_lead_receber.dados ->> 'dpp', 10))::date;
  exception when others then
    v_dpp := null;
  end;
  if v_dpp is not null and v_dpp between privado.agente_hoje() and privado.agente_hoje() + 300 then
    v_lead := v_lead || pg_catalog.jsonb_build_object('dpp', v_dpp::text);
  end if;
  -- [0109] origem: primeiro o UTM do anúncio (mapa em parametro.site_lead.utm_origem),
  -- depois o "como conheceu" do formulário (só valor da lista de origem_lead) e,
  -- sem nenhum dos dois, "site"
  v_utm := privado.captacao_utm(site_lead_receber.dados -> 'utm');
  v_por_utm := privado.captacao_origem_por_utm(v_utm);
  v_origem := pg_catalog.left(site_lead_receber.dados ->> 'origem', 40);
  if v_por_utm is not null then
    v_origem := v_por_utm::text;
  elsif v_origem is null or v_origem = 'desconhecida'
     or not exists (select 1 from pg_catalog.pg_enum e
                    where e.enumtypid = 'public.origem_lead'::regtype and e.enumlabel = v_origem) then
    v_origem := 'site';
  end if;
  v_lead := v_lead || pg_catalog.jsonb_build_object('origem', v_origem);

  v_res := agente.atualizar_lead(v_conv, v_lead);
  if coalesce((v_res ->> 'ok')::boolean, false) is false then
    -- número da equipe, não lead ou falha: a resposta ao site não muda
    if v_nova then
      delete from public.conversa c where c.id = v_conv and c.familia_id is null;
    end if;
    return v_ok;
  end if;

  select c.* into v_c from public.conversa c where c.id = v_conv;
  insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito)
  values (v_c.familia_id, 'formulario_site', 'Formulário do site', v_evento, false);

  -- atribuição ao canal SITE (marketing), sem mexer em origem já gravada
  select k.id into v_canal from privado.canal_captacao k where k.codigo = 'SITE';
  if v_canal is not null then
    insert into privado.conversa_origem (conversa_id, canal_id, codigo, familia_id, utm)
    values (v_conv, v_canal, coalesce(v_prefixo || '-', '') || 'SITE', v_c.familia_id, v_utm)
    on conflict (conversa_id) do nothing;
  end if;

  -- [0109] UTM do anúncio na família, como a página de captação faz: só onde
  -- ainda não há UTM (quem já existia saiu antes, sem nada sobrescrito)
  if v_utm <> '{}'::jsonb then
    update public.familia f set utm = v_utm
     where f.id = v_c.familia_id and (f.utm is null or f.utm = '{}'::jsonb);
    if found then
      perform privado.venda_evento(v_c.familia_id, 'origem', 'Origem registrada pelo formulário do site',
        pg_catalog.jsonb_build_object('canal', 'SITE', 'origem', v_origem, 'utm', v_utm));
    end if;
  end if;

  if coalesce(privado.agente_booleano(site_lead_receber.dados -> 'quer_reuniao'), false) then
    v_o := privado.agente_oportunidade_aberta(v_c.familia_id);
    if v_o.id is not null then
      update public.oportunidade o
         set qualificacao = o.qualificacao || '{"quer_reuniao_online": true}'::jsonb
       where o.id = v_o.id;
    end if;
  end if;
  if coalesce(privado.agente_booleano(site_lead_receber.dados -> 'aceita_conteudo'), false) and v_c.pessoa_id is not null then
    update public.pessoa p
       set consentimentos = p.consentimentos || pg_catalog.jsonb_build_object('conteudo_site',
             pg_catalog.jsonb_build_object('aceito', true, 'versao', '1', 'em', pg_catalog.now(), 'canal', 'site'))
     where p.id = v_c.pessoa_id;
  end if;

  -- um envio pendente por conversa; quem já conversa não recebe primeira mensagem
  if not exists (select 1 from privado.site_lead l where l.conversa_id = v_conv and l.estado in ('aguardando', 'enviando')) then
    insert into privado.site_lead (conversa_id, familia_id, estado, fechada_em, motivo)
    values (v_conv, v_c.familia_id,
            case when v_c.ultima_entrada_em is not null then 'respondeu' else 'aguardando' end,
            case when v_c.ultima_entrada_em is not null then pg_catalog.now() end,
            case when v_c.ultima_entrada_em is not null then 'ja_conversava' end);
  end if;

  return v_ok;
exception
  when others then
    -- nada do erro sai do banco (o texto pode citar o telefone)
    return pg_catalog.jsonb_build_object('situacao', 'erro');
end;
$$;
comment on function public.site_lead_receber(jsonb, text) is '[0100, 0102, 0109, D-37, D-39] Formulário do site: limite por IP (HMAC), grava o lead por agente.atualizar_lead (dedupe pelo telefone, nunca sobrescreve quem já existe), guarda todas as respostas no evento formulario_site da família, atribui ao canal SITE, guarda os UTM (dados.utm, limpos por privado.captacao_utm) na família e tira deles a origem pelo mapa de parametro.site_lead.utm_origem, e põe a primeira mensagem da Isadora na fila. Responde só a situação, nunca dado. Só o servidor do app (service_role).';
revoke execute on function public.site_lead_receber(jsonb, text) from public, anon, authenticated;
grant execute on function public.site_lead_receber(jsonb, text) to service_role;


-- ===== 0110_v5_contexto_alertas.sql =====
-- =============================================================================
-- 0110_v5_contexto_alertas.sql · Decisões de 12/12 (PRD D-39, itens 2 e 3)
--
-- Item 2 (treinamento v5, 1.1): foto como contexto. A leva que só tem fotos,
-- todas baixadas dentro de agente_modelo.imagens_max e imagem_max_bytes, vai à
-- Isadora com ou sem legenda e sem abrir `midia_recebida` (que pausaria a
-- conversa). A linha que acompanha a foto mora em agente_textos_motor:
--   linha_foto              foto com legenda
--   linha_foto_sem_legenda  foto sem legenda
-- Sem estas chaves o motor segue o caminho de antes (midia_recebida e, sem
-- legenda, o texto do sistema). Vídeo, documento (PDF incluído) e foto que não
-- baixou também seguem o caminho de antes. imagens_max = 0 desliga as fotos.
--
-- Item 3: os alertas de sofrimento emocional (texto 7.5, alerta_emocional) e de
-- estado sensível (texto 7.4, alerta_saude_sensivel) ficam ligados. Os dois
-- textos entraram aprovados pela 0105 (documento v5, Leonardo e Edilaine,
-- 10/12). Efeito: agente.mensagem_alerta passa a devolver alerta_emocional para
-- o tipo emocional e alerta_saude_sensivel para o alerta em humano_nominal
-- (antes, alerta_saude no primeiro caso e nenhum texto à família no segundo).
--
-- O seed de dev e hml já chega com estes valores (seed.sql); esta migration
-- leva o mesmo a um banco que já existia. Idempotente.
-- SQL escrito, não aplicado: depende de revisão humana.
-- =============================================================================

update public.parametro
   set valor = valor || '{"linha_foto": "[a família enviou {midia} com a legenda: {legenda}. A imagem segue junto, só como contexto]", "linha_foto_sem_legenda": "[a família enviou {midia}, sem legenda. A imagem segue junto, só como contexto]"}'::jsonb
 where chave = 'agente_textos_motor';

update public.parametro
   set valor = 'true'::jsonb,
       descricao = 'PRD 6.8, 22.3 K-17, D-39 (12/12): ligado. Sofrimento emocional recebe o texto alerta_emocional (7.5 do v5, aprovado em 10/12).'
 where chave = 'alerta_emocional_ativo';

update public.parametro
   set valor = 'true'::jsonb,
       descricao = '[v4.2] PRD 6.8, 22.3 K-20, D-39 (12/12): ligado. O alerta em estado sensível (humano_nominal) recebe o texto alerta_saude_sensivel (7.4 do v5, aprovado em 10/12).'
 where chave = 'alerta_saude_sensivel_ativo';

commit;
