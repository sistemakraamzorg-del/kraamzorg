-- supabase/tests/133_alerta_gemeos_32s.sql
-- Ata 17/12, item 5, pelo caminho do cron (privado.recalculo_alerta_34s):
-- gêmeos avisam a coordenação às 32 semanas, única às 34, sem contrato às 34,
-- e nada sai para a família. Só dado sintético, desfeito no rollback.
begin;
select plan(6);

insert into parametro (chave, valor) values
  ('prenatal_semanas_alerta', '34'),
  ('coordenacao_clinica_telefone', '""')
on conflict (chave) do update set valor = excluded.valor;
update automacao set ativa = true where id = 'alerta_34s';

create function testes.p133_id(prefixo text, n integer) returns uuid language sql immutable as $$
  select (prefixo || '1330000-0000-4000-8000-' || lpad(n::text, 12, '0'))::uuid
$$;
-- semanas completas hoje; gemelar null = sem contrato
create function testes.p133_familia(p_n integer, p_semanas integer, p_gemelar boolean) returns uuid language plpgsql as $$
declare
  v_f uuid := testes.p133_id('c', p_n);
begin
  insert into familia (id, nome_exibicao, dpp, regiao_id, bairro)
  values (v_f, 'Família Teste P133 ' || p_n, privado.op_hoje() + 280 - p_semanas * 7,
          (select id from regiao where nome = 'São Paulo'), 'Bairro Teste');
  insert into oportunidade (id, familia_id, pipeline, estagio_p1, estagio_p2)
  values (testes.p133_id('e', p_n), v_f, 2, null, 'pagamento_confirmado');
  if p_gemelar is not null then
    insert into contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status)
    values (testes.p133_id('f', p_n), v_f,
            (select pv.id from pacote_versao pv join pacote pc on pc.id = pv.pacote_id
              where pc.gemelar = p_gemelar order by pv.vigencia_inicio desc limit 1),
            420000, 'teste', 'assinado');
  end if;
  return v_f;
end;
$$;

do $$
begin
  perform testes.p133_familia(1, 32, true);   -- gêmeos, 32
  perform testes.p133_familia(2, 32, false);  -- única, 32
  perform testes.p133_familia(3, 34, false);  -- única, 34
  perform testes.p133_familia(4, 34, null);   -- sem contrato, 34
end $$;

select lives_ok($$ select privado.recalculo_alerta_34s() $$, 'o recálculo diário roda');

select is((select count(*)::int from notificacao where link = '/familias/' || testes.p133_id('c', 1)::text
            and papel = 'coordenacao' and titulo = 'Uma família chegou às 32 semanas'),
          1, 'gêmeos: coordenação avisada às 32 semanas');
select is((select count(*)::int from notificacao where link = '/familias/' || testes.p133_id('c', 2)::text),
          0, 'única: nada às 32 semanas');
select is((select count(*)::int from notificacao where link = '/familias/' || testes.p133_id('c', 3)::text
            and titulo = 'Uma família chegou às 34 semanas'),
          1, 'única: aviso às 34 semanas');
select is((select count(*)::int from notificacao where link = '/familias/' || testes.p133_id('c', 4)::text
            and titulo = 'Uma família chegou às 34 semanas'),
          1, 'sem contrato: o aviso de 34 continua');
select is((select count(*)::int from notificacao where link like '/familias/c1330000-%' and papel <> 'coordenacao'),
          0, 'nenhum aviso sai para fora da coordenação');

select * from finish();
rollback;
