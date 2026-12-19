-- =============================================================================
-- supabase/tests/166_cadencia_manual_mensagem_sem_derrubar.sql
--
-- Migration 0166: se o gatilho cadencia_manual_mensagem falhar, a mensagem fica
-- registrada (o erro vira warning). Simula a falha com um gatilho que sempre
-- levanta erro no update de automacao_execucao. Só dado sintético, desfeito no rollback.
-- =============================================================================
begin;
select plan(4);

insert into parametro (chave, valor) values ('agente_modo', '"teste"')
  on conflict (chave) do update set valor = excluded.valor;

create function pg_temp.explode() returns trigger language plpgsql as $$
begin
  raise exception 'falha simulada P166';
end;
$$;
create trigger p166_explode before update on public.automacao_execucao
  for each statement execute function pg_temp.explode();

select lives_ok(
  $$select agente.registrar_mensagem('5511900016601@s.whatsapp.net', 'entrada', 'cliente', 'Oi P166', 'texto', 'P166-E1', 'P166', '5511900016601', null, null)$$,
  'entrada da família: gatilho falha e a mensagem entra'
);
select lives_ok(
  $$select agente.registrar_mensagem('5511900016601@s.whatsapp.net', 'saida', 'humano', 'Oi, aqui é o comercial P166', 'texto', 'P166-S1', null, '5511900016601', null, null)$$,
  'saída humana: gatilho falha e a mensagem entra'
);
select is(
  (select count(*)::int from public.mensagem where conteudo in ('Oi P166', 'Oi, aqui é o comercial P166')),
  2,
  'as duas mensagens ficaram registradas'
);

drop trigger p166_explode on public.automacao_execucao;
select is(
  (select prosrc like '%exception when others%' from pg_proc where oid = 'privado.cadencia_manual_mensagem()'::regprocedure),
  true,
  'função tem o bloco exception'
);

select * from finish();
rollback;
