-- 0059: ninguém apaga a própria diretoria e a última diretoria ativa não sai.
begin;
select plan(3);

insert into auth.users (id, email) values
  ('a5900000-0000-4000-8000-000000000001', 'dir1.059@exemplo.invalid'),
  ('a5900000-0000-4000-8000-000000000002', 'dir2.059@exemplo.invalid');
insert into perfil (id, nome, email, ativo) values
  ('a5900000-0000-4000-8000-000000000001', 'Perfil Teste Diretoria 1', 'dir1.059@exemplo.invalid', true),
  ('a5900000-0000-4000-8000-000000000002', 'Perfil Teste Diretoria 2', 'dir2.059@exemplo.invalid', true);
-- só estes dois são diretoria ativa neste teste
update perfil p set ativo = false
 where p.id in (select usuario_id from usuario_papel where papel = 'diretoria')
   and p.id not in ('a5900000-0000-4000-8000-000000000001', 'a5900000-0000-4000-8000-000000000002');
insert into usuario_papel (usuario_id, papel) values
  ('a5900000-0000-4000-8000-000000000001', 'diretoria'),
  ('a5900000-0000-4000-8000-000000000002', 'diretoria');

select testes.autenticar_authenticated('a5900000-0000-4000-8000-000000000001', 'aal2');
select throws_like($s$ delete from usuario_papel where usuario_id = 'a5900000-0000-4000-8000-000000000001' and papel = 'diretoria' $s$,
  'papeis:propria_diretoria%', 'diretoria não apaga a própria diretoria pela API');
select lives_ok($s$ delete from usuario_papel where usuario_id = 'a5900000-0000-4000-8000-000000000002' and papel = 'diretoria' $s$,
  'diretoria tira a diretoria de outra pessoa quando sobra alguém');
select testes.encerrar();

-- rotina interna (sem auth.uid), como a exclusão de titular
select lives_ok($s$ delete from usuario_papel where usuario_id = 'a5900000-0000-4000-8000-000000000001' and papel = 'diretoria' $s$,
  'o servidor (sem auth.uid) segue livre para rotinas internas');

select * from finish();
rollback;
