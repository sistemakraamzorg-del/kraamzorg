-- Volta da 0162_lead_manual_vira_lead.sql: os gatilhos e as funções saem.
-- As conversas que viraram 'lead' ficam como estão (nada apagado nem reclassificado).
begin;

drop trigger if exists oportunidade_aberta_vira_lead on public.oportunidade;
drop trigger if exists conversa_ligada_vira_lead on public.conversa;
drop function if exists privado.conversas_virar_lead();
drop function if exists privado.oportunidade_aberta_vira_lead();
drop function if exists privado.conversa_ligada_vira_lead();
drop function if exists privado.familia_tem_oportunidade_aberta(uuid);

commit;
