-- Volta da 0165_cadencia_manual_em_teste.sql: os gatilhos e as funções saem.
-- As execuções que ficaram 'cancelada' com motivo 'aguardando_comercial' e as tarefas
-- 'cadencia_manual' ficam como estão (nada apagado); sem os gatilhos, o motor volta ao
-- comportamento da 0134 (em teste, fora da lista, a etapa é cancelada por followups_devidos).
begin;

drop trigger if exists cadencia_manual_mensagem on public.mensagem;
drop trigger if exists cadencia_manual_tarefa on public.automacao_execucao;
drop trigger if exists cadencia_manual_antes on public.automacao_execucao;
drop function if exists privado.cadencia_manual_mensagem();
drop function if exists privado.cadencia_manual_tarefa();
drop function if exists privado.cadencia_manual_antes();
drop function if exists privado.cadencia_manual(uuid);
drop index if exists public.tarefa_cadencia_manual_conversa_idx;
drop index if exists public.automacao_execucao_cadencia_conversa_idx;

commit;
