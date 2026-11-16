-- Contatos oficiais da Kraamzorg divididos por área (04/11/2026).
-- Leonardo: comercial, contratos, marketing, financeiro -> contato@kraamzorgbrasil.com.br
-- Edilaine: operação, suporte à família na semana de atendimento, suporte às
-- enfermeiras, reuniões e consultas online -> adm@kraamzorgbrasil.com.br
-- Mesmo texto de supabase/dados/base_conhecimento_seed.sql. Volta a rascunho:
-- texto mudado não fica aprovado sem o Leonardo.

update agente.base_conhecimento b
   set texto = 'O atendimento comercial de famílias interessadas no cuidado acontece pelo WhatsApp, com a Isadora ou com a equipe. Comercial, contratos, marketing, financeiro, candidaturas, fornecedores e parcerias ficam com o Leonardo, pelo e-mail contato@kraamzorgbrasil.com.br.

A operação fica com a Edilaine, pelo e-mail adm@kraamzorgbrasil.com.br: suporte à família durante a semana de atendimento, suporte às enfermeiras e as reuniões e consultas online.

Outros canais oficiais da marca: o site kraamzorgbrasil.com.br e o perfil @kraamzorgbrasil nas redes sociais. Esses canais servem para informação institucional; o atendimento de uma família específica sempre acontece pela conversa já em andamento, nunca repetindo o processo em outro canal.',
       status = 'rascunho', aprovado_por = null, aprovado_em = null,
       atualizado_em = now()
 where b.tipo = 'institucional' and b.titulo = 'Contatos oficiais da Kraamzorg';
