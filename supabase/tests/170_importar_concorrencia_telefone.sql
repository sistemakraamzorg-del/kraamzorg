-- =============================================================================
-- supabase/tests/170_importar_concorrencia_telefone.sql
--
-- Importação de cliente antiga (0169/0170): duas sessões de verdade (dblink)
-- importam o MESMO telefone ao mesmo tempo. A sessão A importa e segura a
-- transação 2 s; a B repete o telefone 0,5 s depois. Sem trava, as duas
-- passam pelo EXISTS e nascem 2 famílias. Com a trava por telefone
-- (pg_advisory_xact_lock antes do EXISTS), a B espera a A confirmar e recebe
-- telefone_ja_cadastrado.
--
-- As conexões confirmam de verdade (fora do rollback do teste): o fim do
-- arquivo apaga o que a A gravou e confere que todas as tabelas voltaram à
-- contagem de antes. Onde o dblink não conecta sem senha (Supabase real), o
-- trecho é pulado. Só dado sintético.
-- =============================================================================

begin;
select plan(4);

create extension if not exists dblink with schema extensions;
create temp table t_conc (conectou boolean, b_esperou boolean, b_erro text,
                          familias int, sobra text) on commit drop;

do $do$
declare
  v_con text := pg_catalog.format('host=%s port=%s dbname=%s user=%s',
                  pg_catalog.split_part(current_setting('unix_socket_directories'), ',', 1),
                  current_setting('port'), current_database(), current_user);
  c_dir  constant uuid := 'a1710000-0000-4000-8000-000000000001';
  c_tel  constant text := '+5511900001711';
  v_importar text := pg_catalog.format(
    $$ select api.importar_cliente_legado('Concorrência P171', %L, current_date + 60,
         'aguardando_nascimento')::text $$, c_tel);
  v_autenticar text := pg_catalog.format(
    $$ select testes.autenticar('authenticated', %L, 'aal2')::text $$, c_dir);
  v_contar constant text := $q$
    select coalesce(string_agg(t || '=' || n, ',' order by t), '') from (
      select format('%I.%I', s.nspname, c.relname) as t,
             (xpath('/row/n/text()', query_to_xml(
                format('select count(*) as n from %I.%I', s.nspname, c.relname),
                false, true, '')))[1]::text as n
      from pg_class c join pg_namespace s on s.oid = c.relnamespace
      where c.relkind in ('r', 'p')
        and s.nspname in ('public', 'privado', 'agente', 'assistencial', 'auth', 'net', 'cron')) x $q$;
  v_antes text;
  v_audit text;
  v_depois text;
  v_esperou boolean;
  v_r text;
  v_erro text;
  v_familias int;
  r record;
begin
  begin
    perform extensions.dblink_connect('p171_adm', v_con);
    perform extensions.dblink_connect('p171_a', v_con);
    perform extensions.dblink_connect('p171_b', v_con);
  exception when others then
    insert into t_conc (conectou) values (false);
    return;
  end;

  select x into v_antes from extensions.dblink('p171_adm', v_contar) as t(x text);
  select x into v_audit from extensions.dblink('p171_adm',
    'select coalesce(max(id), 0)::text from public.log_auditoria') as t(x text);
  -- operador confirmado (as duas sessões precisam enxergar)
  perform extensions.dblink_exec('p171_adm', pg_catalog.format($$
    insert into auth.users (id, email) values (%1$L, 'dir.p171@exemplo.invalid');
    insert into public.perfil (id, nome, email, ativo) values (%1$L, 'Diretoria P171', 'dir.p171@exemplo.invalid', true);
    insert into public.usuario_papel (usuario_id, papel) values (%1$L, 'diretoria') $$, c_dir));

  -- A importa e segura a transação
  perform extensions.dblink_exec('p171_a', 'begin');
  perform * from extensions.dblink('p171_a', v_autenticar) as t(x text);
  perform * from extensions.dblink('p171_a', v_importar) as t(x text);
  -- B repete o telefone 0,5 s depois
  perform extensions.dblink_exec('p171_b', $$ set lock_timeout = '10s' $$);
  perform extensions.dblink_exec('p171_b', 'begin');
  perform * from extensions.dblink('p171_b', v_autenticar) as t(x text);
  perform pg_sleep(0.5);
  perform extensions.dblink_send_query('p171_b', v_importar);
  perform pg_sleep(0.5);
  v_esperou := extensions.dblink_is_busy('p171_b') = 1;
  perform pg_sleep(1.5);
  perform extensions.dblink_exec('p171_a', 'commit');
  select x into v_r from extensions.dblink_get_result('p171_b', false) as t(x text);
  v_erro := extensions.dblink_error_message('p171_b');
  perform * from extensions.dblink_get_result('p171_b', false) as t(x text);
  -- B confirma se passou: é o defeito que o teste existe para pegar
  perform extensions.dblink_exec('p171_b', 'commit', false);

  select x::int into v_familias from extensions.dblink('p171_adm', pg_catalog.format(
    $$ select count(distinct p.familia_id)::text from public.pessoa p where p.telefone_e164 = %L $$, c_tel))
    as t(x text);

  -- limpeza do que as conexões confirmaram (gatilhos de auditoria desligados só aqui)
  perform extensions.dblink_exec('p171_adm', 'begin');
  perform extensions.dblink_exec('p171_adm', 'set local session_replication_role = replica');
  perform extensions.dblink_exec('p171_adm', pg_catalog.format($$
    create temp table p171_fam on commit drop as
      select distinct familia_id as id from public.pessoa where telefone_e164 = %L $$, c_tel));
  for r in
    select format('%I.%I', s.nspname, c.relname) as t
    from pg_attribute a join pg_class c on c.oid = a.attrelid join pg_namespace s on s.oid = c.relnamespace
    where c.relkind in ('r', 'p') and a.attname = 'familia_id' and not a.attisdropped
      and s.nspname in ('public', 'privado', 'agente', 'assistencial')
  loop
    perform extensions.dblink_exec('p171_adm', pg_catalog.format(
      $$ delete from %s where familia_id in (select id from p171_fam) $$, r.t));
  end loop;
  perform extensions.dblink_exec('p171_adm', $$ delete from public.familia where id in (select id from p171_fam) $$);
  perform extensions.dblink_exec('p171_adm', pg_catalog.format($$
    delete from public.usuario_papel where usuario_id = %1$L;
    delete from public.perfil where id = %1$L;
    delete from auth.users where id = %1$L;
    delete from public.log_auditoria where id > %2$s $$, c_dir, v_audit));
  perform extensions.dblink_exec('p171_adm', 'commit');
  select x into v_depois from extensions.dblink('p171_adm', v_contar) as t(x text);

  perform extensions.dblink_disconnect('p171_adm');
  perform extensions.dblink_disconnect('p171_a');
  perform extensions.dblink_disconnect('p171_b');

  insert into t_conc values (true, v_esperou, v_erro, v_familias,
    (select string_agg(d, ', ') from (
       select a.x as d from unnest(string_to_array(v_depois, ',')) a(x)
       except select b.x from unnest(string_to_array(v_antes, ',')) b(x)) z));
end
$do$;

select case when (select conectou from t_conc)
  then is((select b_esperou from t_conc), true,
          'B (mesmo telefone, 0,5 s depois) espera a transação da A')
  else skip('dblink não conecta neste ambiente') end;
select case when (select conectou from t_conc)
  then ok(coalesce((select b_erro from t_conc), '') like '%importar_cliente_legado: telefone_ja_cadastrado%',
          'B recebe telefone_ja_cadastrado depois que a A confirma')
  else skip('dblink não conecta neste ambiente') end;
select case when (select conectou from t_conc)
  then is((select familias from t_conc), 1, 'uma família só para o telefone')
  else skip('dblink não conecta neste ambiente') end;
select case when (select conectou from t_conc)
  then is((select sobra from t_conc), null, 'limpeza: todas as tabelas voltam à contagem de antes')
  else skip('dblink não conecta neste ambiente') end;

select * from finish();
rollback;
