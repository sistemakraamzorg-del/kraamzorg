-- =============================================================================
-- 0054_arte_boas_vindas.sql · Arte de boas-vindas do nascimento (pedido do
-- Leonardo, reunião de 15/10)
--
-- Textos da arte que a equipe manda à família quando o bebê nasce (post
-- quadrado, recriado do modelo "BOAS-VINDAS KRAAMZORG BRASIL" do Canva). A
-- imagem é montada no navegador (src/modules/crm/arte-boas-vindas): nada é
-- gravado no banco nem no storage, só os textos moram aqui.
--
-- Os textos do bebê único são os do modelo que a equipe já usa no Canva
-- (com "a esse novo começo", sem a crase do original) e entram aprovados. A
-- variação de gêmeos ("seus bebês") é nova e entra em rascunho até a Camila
-- validar. Quebra de linha (\n) é a do modelo. Variável: {nome} no cartão.
-- =============================================================================

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status, aprovado_em) values
  ('arte_boas_vindas_nome', 'whatsapp', 'familia', '{nome},', array['nome'], 'aprovado', now()),
  ('arte_boas_vindas_titulo', 'whatsapp', 'familia',
   E'Uma nova história\nacaba de nascer.', array[]::text[], 'aprovado', now()),
  ('arte_boas_vindas_texto', 'whatsapp', 'familia',
   E'Que a chegada do seu bebê traga\nmuitas bênçãos, amor e alegria\npara toda a família.\n\nAgora começa uma nova etapa.\n\nE estaremos ao seu lado para vivê-la\ncom cuidado, presença e acolhimento.',
   array[]::text[], 'aprovado', now()),
  ('arte_boas_vindas_texto_gemeos', 'whatsapp', 'familia',
   E'Que a chegada dos seus bebês traga\nmuitas bênçãos, amor e alegria\npara toda a família.\n\nAgora começa uma nova etapa.\n\nE estaremos ao seu lado para vivê-la\ncom cuidado, presença e acolhimento.',
   array[]::text[], 'rascunho', null),
  ('arte_boas_vindas_destaque', 'whatsapp', 'familia',
   E'Sejam bem-vindos\na esse novo começo!', array[]::text[], 'aprovado', now()),
  ('arte_boas_vindas_marca', 'whatsapp', 'familia', 'Kraamzorg Brasil', array[]::text[], 'aprovado', now()),
  ('arte_boas_vindas_slogan', 'whatsapp', 'familia', 'Ao seu lado no pós-parto.', array[]::text[], 'aprovado', now())
on conflict (chave) do nothing;
