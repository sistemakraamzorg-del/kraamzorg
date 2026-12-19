-- 0162_lead_manual_vira_lead.sql · respostas da Camila 19/12, itens 2 e 4
--
-- Problema: a conversa ligada a uma família por telefone (lead cadastrado à mão, ou o Leo abrindo a
-- conversa pelo celular) ficava 'nao_classificado'. A cadência só trabalha 'lead' (0134: automacao com
-- classificacao = 'lead'; followups_devidos cancela 'nao_e_lead'), então o lead manual ficava fora.
--
-- Correção no banco, por gatilho, para valer em TODO caminho que liga a família (registrar_mensagem, passo 3;
-- criarLeadManual; importações; mesclagem) sem reescrever registrar_mensagem:
--   1. conversa (insert ou troca de familia_id) com família de oportunidade aberta: 'nao_classificado' vira 'lead';
--   2. oportunidade aberta criada depois: as conversas já ligadas à família viram 'lead';
--   3. backfill idempotente das conversas já ligadas (privado.conversas_virar_lead()).
-- Só 'nao_classificado' muda; cliente, enfermeira, fornecedor etc. nunca são tocados.
-- "Aberta" = pipeline 1, sem estagio_p2, fora de perdido, nao_qualificado e fora_de_cobertura.

create or replace function privado.familia_tem_oportunidade_aberta(p_familia uuid) returns boolean
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select exists (
    select 1 from public.oportunidade o
    where o.familia_id = privado.familia_vigente(p_familia)
      and o.pipeline = 1
      and o.estagio_p2 is null
      and o.estagio_p1 not in ('perdido', 'nao_qualificado', 'fora_de_cobertura')
  );
$$;
comment on function privado.familia_tem_oportunidade_aberta(uuid) is '[0162] A família (ou a que a absorveu) tem oportunidade aberta no pipeline 1: sem estagio_p2 e fora de perdido, nao_qualificado e fora_de_cobertura.';
revoke execute on function privado.familia_tem_oportunidade_aberta(uuid) from public, anon, authenticated, service_role;

create or replace function privado.conversa_ligada_vira_lead() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.familia_id is not null
     and new.classificacao = 'nao_classificado'
     and privado.familia_tem_oportunidade_aberta(new.familia_id) then
    new.classificacao := 'lead';
  end if;
  return new;
end;
$$;
comment on function privado.conversa_ligada_vira_lead() is '[0162] Gatilho BEFORE INSERT/UPDATE OF familia_id de conversa: conversa nao_classificado ligada a família com oportunidade aberta vira lead (a cadência só olha lead).';
revoke execute on function privado.conversa_ligada_vira_lead() from public, anon, authenticated, service_role;

drop trigger if exists conversa_ligada_vira_lead on public.conversa;
create trigger conversa_ligada_vira_lead
  before insert or update of familia_id, classificacao on public.conversa
  for each row execute function privado.conversa_ligada_vira_lead();

create or replace function privado.oportunidade_aberta_vira_lead() returns trigger
  language plpgsql
  security definer
  set search_path = ''
  as $$
begin
  if new.pipeline = 1 and new.estagio_p2 is null
     and new.estagio_p1 not in ('perdido', 'nao_qualificado', 'fora_de_cobertura') then
    update public.conversa c
       set classificacao = 'lead'
     where c.classificacao = 'nao_classificado'
       and c.familia_id is not null
       and privado.familia_vigente(c.familia_id) = privado.familia_vigente(new.familia_id);
  end if;
  return new;
end;
$$;
comment on function privado.oportunidade_aberta_vira_lead() is '[0162] Gatilho AFTER INSERT/UPDATE de oportunidade: aberta, as conversas nao_classificado da família viram lead.';
revoke execute on function privado.oportunidade_aberta_vira_lead() from public, anon, authenticated, service_role;

drop trigger if exists oportunidade_aberta_vira_lead on public.oportunidade;
create trigger oportunidade_aberta_vira_lead
  after insert or update of estagio_p1, estagio_p2, pipeline on public.oportunidade
  for each row execute function privado.oportunidade_aberta_vira_lead();

-- Backfill idempotente: devolve quantas conversas mudou (0 na segunda vez).
create or replace function privado.conversas_virar_lead() returns integer
  language plpgsql
  security definer
  set search_path = ''
  as $$
declare v_n integer;
begin
  update public.conversa c
     set classificacao = 'lead'
   where c.classificacao = 'nao_classificado'
     and c.familia_id is not null
     and privado.familia_tem_oportunidade_aberta(c.familia_id);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;
comment on function privado.conversas_virar_lead() is '[0162] Backfill idempotente: conversas nao_classificado ligadas a família com oportunidade aberta viram lead. Devolve quantas mudou.';
revoke execute on function privado.conversas_virar_lead() from public, anon, authenticated, service_role;

select privado.conversas_virar_lead();
