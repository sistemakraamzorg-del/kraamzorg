-- =============================================================================
-- 0059_diretoria_protegida.sql · achados baixos do security-review de 30/10
--
-- usuario_papel aceita delete direto pela API (0007, policy "excluir", só a
-- diretoria). A trava de api.definir_papeis (0057) contra tirar a própria
-- diretoria só valia pela tela, e dois diretores tirando o papel um do outro
-- ao mesmo tempo podiam deixar a casa sem diretoria.
--
-- Gatilho antes de apagar uma linha de diretoria, só em requisição de usuário
-- (auth.uid() presente; o servidor e as rotinas internas seguem livres):
--   * ninguém apaga a própria diretoria;
--   * a última diretoria ativa não sai.
-- Um advisory lock serializa as remoções de diretoria, então duas ao mesmo
-- tempo não passam juntas pela contagem.
-- =============================================================================

create function privado.proteger_diretoria() returns trigger
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
begin
  if old.papel <> 'diretoria' or auth.uid() is null then
    return old;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('kz:usuario_papel:diretoria'));
  if old.usuario_id = auth.uid() then
    raise exception 'papeis:propria_diretoria ninguém tira de si o papel de diretoria' using errcode = '42501';
  end if;
  if (select pg_catalog.count(*) from public.usuario_papel up
       join public.perfil p on p.id = up.usuario_id
      where up.papel = 'diretoria' and p.ativo and up.usuario_id <> old.usuario_id) = 0 then
    raise exception 'papeis:ultima_diretoria a casa não pode ficar sem diretoria' using errcode = '42501';
  end if;
  return old;
end;
$$;
comment on function privado.proteger_diretoria() is '[0059] Gatilho de usuario_papel: em requisição de usuário, ninguém apaga a própria diretoria e a última diretoria ativa não sai; advisory lock evita a corrida entre dois diretores. Sem grant.';
revoke execute on function privado.proteger_diretoria() from public, anon, authenticated, service_role;

create trigger proteger_diretoria before delete on public.usuario_papel
  for each row execute function privado.proteger_diretoria();
