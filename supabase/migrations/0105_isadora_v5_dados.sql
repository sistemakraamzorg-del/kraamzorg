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
