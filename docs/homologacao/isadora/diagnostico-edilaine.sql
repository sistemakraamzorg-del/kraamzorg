-- Diagnóstico da trava da conversa de teste da Edilaine (Isadora v5, item 7.7).
-- Só leitura. Rodar no SQL Editor da homologação e mandar o resultado.
-- Conversa: 11e77035-b8f4-490d-bb62-7c9b5819e705

-- 1. Quantas conversas existem para o mesmo telefone, e de que família (os três cadastros)
select c.id, c.criado_em, c.wa_lid is not null as tem_lid, c.classificacao,
       c.historico_desde, c.agente_pausado_ate, c.agente_pausa_motivo, f.nome_exibicao
from public.conversa c left join public.familia f on f.id = c.familia_id
where privado.telefone_normalizado(c.telefone_e164) =
      (select privado.telefone_normalizado(telefone_e164) from public.conversa
        where id = '11e77035-b8f4-490d-bb62-7c9b5819e705')
order by c.criado_em;

-- 2. Mensagens em volta das travas de 06/12 10:39 e 07/12 10:16 (quem mandou e o texto)
select m.enviada_em at time zone 'America/Sao_Paulo' as quando, m.direcao, m.enviado_por, m.tipo,
       left(m.conteudo, 160) as texto
from public.mensagem m
where m.conversa_id = '11e77035-b8f4-490d-bb62-7c9b5819e705'
  and (m.enviada_em between '2026-12-06 10:30-03' and '2026-12-06 10:45-03'
    or m.enviada_em between '2026-12-07 10:05-03' and '2026-12-07 10:25-03')
order by m.enviada_em;

-- 3. Todas as paradas registradas da conversa
select criado_em at time zone 'America/Sao_Paulo' as quando, ponto, motivo, detalhe
from agente.parada
where conversa_id = '11e77035-b8f4-490d-bb62-7c9b5819e705'
order by criado_em;

-- 4. Transferências da conversa
select criado_em at time zone 'America/Sao_Paulo' as quando, motivo, status, resolvido_em at time zone 'America/Sao_Paulo' as resolvida
from public.handoff
where conversa_id = '11e77035-b8f4-490d-bb62-7c9b5819e705'
order by criado_em;
