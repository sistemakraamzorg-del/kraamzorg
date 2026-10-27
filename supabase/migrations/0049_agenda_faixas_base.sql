-- =============================================================================
-- 0049_agenda_faixas_base.sql · Agenda Google (PRD 6.8, 11.14, D-19, C-20)
--
-- Decisão de 27/10 (Gabriel, opção A): a credencial do Google fica só no n8n
-- (fluxo 4, T-11) e a Edilaine controla a semana direto no Google Agenda dela,
-- bloqueando ali o que estiver ocupado. A Isadora já respeita esses bloqueios
-- pela consulta de ocupado e livre do fluxo 4.
--
-- Falta só a faixa base: com parametro.agenda_faixas vazio (o padrão do seed),
-- agente.parametros_agenda devolve configurada falso e a Isadora nunca oferece
-- horário. Esta migration grava uma faixa base de segunda a sexta, das 9h às 12h
-- e das 14h às 18h [confirmar: Edilaine, C-20].
--
-- Só preenche quando a faixa ainda está vazia ou ausente: nunca sobrescreve uma
-- faixa já cadastrada pela equipe de implantação. Sem tabela, função ou grant
-- novo.
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('agenda_faixas',
   '{"seg":[["09:00","12:00"],["14:00","18:00"]],"ter":[["09:00","12:00"],["14:00","18:00"]],"qua":[["09:00","12:00"],["14:00","18:00"]],"qui":[["09:00","12:00"],["14:00","18:00"]],"sex":[["09:00","12:00"],["14:00","18:00"]]}',
   '[v4.3] PRD 6.8: dias da semana e faixas de horário liberadas para a reunião inicial. [0049] Faixa base de segunda a sexta, 9h às 12h e 14h às 18h; a Edilaine bloqueia o que estiver ocupado direto no Google Agenda dela e a Isadora respeita pela consulta de ocupado e livre [confirmar: Edilaine, C-20].')
on conflict (chave) do update
  set valor = excluded.valor,
      descricao = excluded.descricao
  where public.parametro.valor = '{}'::jsonb;
