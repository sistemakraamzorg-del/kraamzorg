-- 0132_perfil_do_convite_no_update.sql · convite de usuário quebrado em produção (17/12)
-- O GoTrue (admin createUser) grava a linha em auth.users e só DEPOIS faz UPDATE
-- de raw_app_meta_data com o nome. O gatilho de 0007 é só AFTER INSERT, então
-- o perfil nunca nasce e usuario_papel falha na FK usuario_papel_usuario_id_fkey.
-- Correção: o mesmo gatilho também roda quando raw_app_meta_data muda.
-- A função é idempotente (on conflict do nothing) e continua exigindo 'nome'
-- vindo do convite do servidor (cadastro sem convite não vira perfil, ADR 0002).
create trigger criar_perfil_do_convite_no_update
  after update of raw_app_meta_data on auth.users
  for each row
  when (new.raw_app_meta_data ->> 'nome' is distinct from old.raw_app_meta_data ->> 'nome')
  execute function privado.criar_perfil_do_convite();
