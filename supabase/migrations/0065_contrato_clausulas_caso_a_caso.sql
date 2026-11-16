-- =============================================================================
-- 0065_contrato_clausulas_caso_a_caso.sql · Auditoria 2, item 9
--
-- "Editar condições do contrato caso a caso (contrato manual)". Ata de 15/10,
-- 5.2: o Leonardo "precisa de liberdade para montar um contrato manual quando
-- necessário, sem que o sistema o impeça"; ação 9: "permitir edição
-- customizada das condições no contrato padrão, caso a caso".
--
-- Desenho (docs/sessoes/ficha-pedido.md, parte 2c):
--   1. contrato.clausulas_alteradas (jsonb {título da cláusula: texto}): o
--      texto que substitui, só neste contrato, o corpo de uma cláusula do
--      modelo. O modelo (parametro.contrato_modelo) fica intacto. Auditada
--      como sensível (ADR 0002): o log guarda "[oculto]" e HMAC.
--   2. parametro.contrato_clausulas: limite de caracteres por cláusula.
--   3. api.clausulas_do_pedido: o que a tela mostra (cláusulas do modelo e
--      as substituições). Comercial e diretoria, AAL2.
--   4. api.alterar_clausula_pedido: só a diretoria, AAL2, com motivo; na
--      mesma janela da revisão (ficha recebida, antes do contrato e da
--      cobrança); apaga a aprovação; texto vazio volta ao modelo. Evento e
--      log com a cláusula e "alterada sim ou não", nunca o texto.
--   5. api.aprovar_pedido_venda: cláusula alterada também pede a diretoria
--      (mesma trava da 0056).
--   6. api.dados_para_contrato devolve as substituições para o PDF.
--   7. Execute e trava.
--
-- Nada de dado real. Só escrita; aplicar depois da revisão.
-- =============================================================================


-- =============================================================================
-- 1. Coluna
-- =============================================================================

alter table public.contrato
  add column clausulas_alteradas jsonb not null default '{}'::jsonb
    check (pg_catalog.jsonb_typeof(clausulas_alteradas) = 'object');
comment on column public.contrato.clausulas_alteradas is '[0065] Cláusulas do modelo com o texto trocado só neste contrato: {"<título da cláusula>": "<texto>"}. Parágrafos separados por linha em branco; variáveis do modelo ({total}, {dias_extenso}...) valem. Grava só api.alterar_clausula_pedido (diretoria). Auditada como sensível.';

insert into privado.auditoria_coluna_sensivel (entidade, coluna, fonte) values
  ('contrato', 'clausulas_alteradas', 'prd_13')
on conflict do nothing;


-- =============================================================================
-- 2. Parâmetro
-- =============================================================================

insert into public.parametro (chave, valor, descricao) values
  ('contrato_clausulas', '{"max_caracteres": 6000}',
   '[0065] Cláusula alterada caso a caso: máximo de caracteres do texto que substitui o corpo de uma cláusula.')
on conflict (chave) do nothing;


-- =============================================================================
-- 3. Leitura para a tela
-- =============================================================================

create function api.clausulas_do_pedido(contrato_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k      public.contrato;
  v_o      public.oportunidade;
  v_pa     public.pacote;
  v_modelo jsonb := privado.venda_parametro('contrato_modelo');
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);

  select k.* into v_k from public.contrato k where k.id = clausulas_do_pedido.contrato_id;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  v_o := privado.venda_oportunidade(v_k.familia_id);
  select pa.* into v_pa from public.pacote pa
  join public.pacote_versao pv on pv.pacote_id = pa.id where pv.id = v_k.pacote_versao_id;

  return pg_catalog.jsonb_build_object(
    'contrato_id', v_k.id,
    'modelo', coalesce(v_k.modelo, case when v_pa.gemelar then 'gemelar' else 'padrao' end),
    'variante', case when v_o.para_quem = 'presente' then 'presente' else 'completa' end,
    'condicoes_especiais', v_k.condicoes_especiais is not null,
    'versao', v_modelo ->> 'versao',
    'clausulas', coalesce(v_modelo -> 'clausulas', '[]'::jsonb),
    'alteradas', v_k.clausulas_alteradas,
    'editavel', v_k.status = 'aguardando_dados' and privado.contrato_formulario_recebido(v_k)
                and not exists (select 1 from public.cobranca c
                                where c.contrato_id = v_k.id and c.status in ('aberta', 'vencida', 'paga')),
    'pode_alterar', privado.tem_papel('diretoria'),
    'max_caracteres', privado.venda_numero('contrato_clausulas', 'max_caracteres'));
end;
$$;
comment on function api.clausulas_do_pedido(uuid) is '[0065] Cláusulas do modelo do contrato (texto do modelo, com variáveis) e as substituídas só neste contrato, se a janela de edição está aberta (ficha recebida, antes do contrato e da cobrança) e se quem lê pode alterar (diretoria). Comercial e diretoria, AAL2.';


-- =============================================================================
-- 4. Alteração (diretoria)
-- =============================================================================

create function api.alterar_clausula_pedido(
  contrato_id uuid,
  clausula    text,
  texto       text,
  motivo      text
) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k       public.contrato;
  v_f       public.familia;
  v_titulo  text := pg_catalog.btrim(coalesce(alterar_clausula_pedido.clausula, ''));
  v_texto   text := nullif(pg_catalog.btrim(coalesce(alterar_clausula_pedido.texto, '')), '');
  v_motivo  text := privado.campo_livre(alterar_clausula_pedido.motivo);
  v_max     numeric := privado.venda_numero('contrato_clausulas', 'max_caracteres');
  v_antes   boolean;
  v_novas   jsonb;
begin
  perform privado.autorizar(array['diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select k.* into v_k from public.contrato k where k.id = alterar_clausula_pedido.contrato_id for update;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  if v_k.status <> 'aguardando_dados' or not privado.contrato_formulario_recebido(v_k) then
    perform privado.venda_recusar('pedido_fora_de_revisao', v_k.status::text);
  end if;
  if exists (select 1 from public.cobranca c where c.contrato_id = v_k.id and c.status in ('aberta', 'vencida', 'paga')) then
    perform privado.venda_recusar('cobranca_ja_gerada');
  end if;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;

  if not exists (select 1 from pg_catalog.jsonb_array_elements(privado.venda_parametro('contrato_modelo') -> 'clausulas') c
                 where c ->> 'titulo' = v_titulo) then
    perform privado.venda_recusar('clausula_inexistente');
  end if;
  if v_texto is not null then
    if v_max is null or pg_catalog.char_length(v_texto) > v_max then
      perform privado.venda_recusar('clausula_longa');
    end if;
    if v_texto ~ '[—–]' then
      perform privado.venda_recusar('clausula_com_travessao');
    end if;
  end if;
  if v_motivo is null then
    perform privado.venda_recusar('revisao_sem_motivo');
  end if;

  v_antes := v_k.clausulas_alteradas ? v_titulo;
  v_novas := case when v_texto is null then v_k.clausulas_alteradas - v_titulo
                  else v_k.clausulas_alteradas || pg_catalog.jsonb_build_object(v_titulo, v_texto) end;

  update public.contrato k
     set clausulas_alteradas = v_novas,
         aprovado_em = null,
         aprovado_por = null
   where k.id = v_k.id;

  perform privado.venda_evento(v_k.familia_id, 'pedido',
    case when v_texto is null then 'Cláusula do contrato voltou ao texto do modelo'
         else 'Cláusula do contrato alterada pela diretoria' end,
    pg_catalog.jsonb_build_object('contrato_id', v_k.id, 'clausula', v_titulo, 'motivo', v_motivo));
  perform privado.venda_log('clausula_alterada', 'contrato', v_k.id::text,
    pg_catalog.jsonb_build_object('clausula', v_titulo, 'alterada', v_antes),
    pg_catalog.jsonb_build_object('clausula', v_titulo, 'alterada', v_texto is not null, 'com_motivo', true));

  return pg_catalog.jsonb_build_object('ok', true, 'contrato_id', v_k.id,
    'alteradas', (select coalesce(pg_catalog.jsonb_agg(c order by c), '[]'::jsonb)
                  from pg_catalog.jsonb_object_keys(v_novas) c));
end;
$$;
comment on function api.alterar_clausula_pedido(uuid, text, text, text) is '[0065] Troca o texto de uma cláusula do modelo só neste contrato (texto vazio volta ao modelo). Cláusula pelo título do modelo vigente; até parametro.contrato_clausulas.max_caracteres, sem travessão; motivo obrigatório. Só com a ficha recebida e antes de gerar o contrato e a cobrança, em família sem freio. Apaga a aprovação. Só a diretoria, AAL2. Evento e log com a cláusula e "alterada" sim ou não, nunca o texto.';


-- =============================================================================
-- 5. Aprovação: cláusula alterada pede a diretoria
-- =============================================================================

create or replace function api.aprovar_pedido_venda(contrato_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k     public.contrato;
  v_f     public.familia;
  v_pv    public.pacote_versao;
  v_dias  integer;
  v_cond  jsonb;
  v_fora  boolean;
  v_clau  boolean;
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;

  select k.* into v_k from public.contrato k where k.id = aprovar_pedido_venda.contrato_id for update;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  if v_k.aprovado_em is not null then
    return pg_catalog.jsonb_build_object('ok', true, 'contrato_id', v_k.id, 'ja_aprovado', true);
  end if;
  if v_k.status <> 'aguardando_dados' or not privado.contrato_formulario_recebido(v_k) then
    perform privado.venda_recusar('pedido_fora_de_revisao', v_k.status::text);
  end if;
  if v_k.forma_pagamento is null then
    perform privado.venda_recusar('pedido_sem_forma');
  end if;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;

  -- [0056] Fora da regra (desconto acima do da forma ou taxa abaixo da tabela)
  -- só a diretoria aprova. [0065] Cláusula alterada também.
  select pv.* into v_pv from public.pacote_versao pv where pv.id = v_k.pacote_versao_id;
  select pa.dias into v_dias from public.pacote pa where pa.id = v_pv.pacote_id;
  v_cond := privado.ficha_condicao(v_k.valor_centavos, v_k.forma_pagamento, v_pv.parcelas_max_sem_juros);
  v_clau := v_k.clausulas_alteradas <> '{}'::jsonb;
  v_fora := coalesce(v_k.desconto_centavos, 0) > coalesce((v_cond ->> 'desconto_centavos')::integer, 0)
         or coalesce(v_k.taxa_deslocamento_centavos, 0) < privado.ficha_taxa(v_f.cidade_id, v_dias)
         or v_clau;
  if v_fora and not privado.tem_papel('diretoria') then
    perform privado.venda_recusar('pedido_precisa_diretoria');
  end if;

  update public.contrato k set aprovado_em = pg_catalog.now(), aprovado_por = auth.uid() where k.id = v_k.id;

  perform privado.venda_evento(v_k.familia_id, 'pedido', 'Pedido de venda aprovado',
    pg_catalog.jsonb_build_object('contrato_id', v_k.id, 'fora_da_regra', v_fora, 'clausulas_alteradas', v_clau));
  perform privado.venda_log('pedido_aprovado', 'contrato', v_k.id::text, null,
    pg_catalog.jsonb_build_object('total_centavos',
      (privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas) ->> 'total_centavos')::integer,
      'fora_da_regra', v_fora, 'clausulas_alteradas', v_clau));
  return pg_catalog.jsonb_build_object('ok', true, 'contrato_id', v_k.id, 'ja_aprovado', false);
end;
$$;
comment on function api.aprovar_pedido_venda(uuid) is '[ficha, 0056, 0065] Aprova o pedido revisado (contrato.aprovado_em e aprovado_por): só com a ficha recebida, com forma escolhida, antes de gerar o contrato, em família sem freio. Dentro da regra (desconto da forma, taxa da tabela, cláusulas do modelo) o comercial aprova; fora dela (desconto maior, taxa menor ou cláusula alterada) só a diretoria (venda:pedido_precisa_diretoria, PRD C-04 e 11.12). Idempotente. Comercial ou diretoria, AAL2.';


-- =============================================================================
-- 6. Dados do contrato: as substituições vão para o PDF
-- =============================================================================

create or replace function api.dados_para_contrato(contrato_id uuid) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_k       public.contrato;
  v_f       public.familia;
  v_o       public.oportunidade;
  v_pv      public.pacote_versao;
  v_pa      public.pacote;
  v_g       public.pessoa;
  v_gd      public.pessoa_dados_contrato;
  v_p       public.pessoa;
  v_pd      public.pessoa_dados_contrato;
  v_t       public.pessoa;
  v_modelo  jsonb := privado.venda_parametro('contrato_modelo');
  v_kz      jsonb := privado.venda_parametro('contrato_kraamzorg');
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], true);

  select k.* into v_k from public.contrato k where k.id = dados_para_contrato.contrato_id;
  if not found then
    perform privado.venda_recusar('contrato_inexistente');
  end if;
  if v_k.status not in ('aguardando_dados', 'gerado') or not privado.contrato_formulario_recebido(v_k) then
    perform privado.venda_recusar('formulario_pendente');
  end if;
  if v_k.enviado_em is not null then
    perform privado.venda_recusar('contrato_ja_enviado');
  end if;
  if v_k.ficha and v_k.aprovado_em is null then
    perform privado.venda_recusar('pedido_sem_aprovacao');
  end if;
  select f.* into v_f from public.familia f where f.id = v_k.familia_id;
  if v_f.estado_sensivel in ('bloqueio_total', 'encerrado_sensivel') or v_f.nao_contatar then
    perform privado.venda_recusar('familia_em_estado_sensivel');
  end if;
  if v_modelo is null or pg_catalog.jsonb_typeof(v_modelo -> 'clausulas') <> 'array' then
    perform privado.venda_recusar('modelo_sem_cadastro');
  end if;

  v_o := privado.venda_oportunidade(v_f.id);
  select pv.* into v_pv from public.pacote_versao pv where pv.id = v_k.pacote_versao_id;
  select pa.* into v_pa from public.pacote pa where pa.id = v_pv.pacote_id;

  select p.* into v_g from public.pessoa p where p.id = v_k.contratante_pessoa_id;
  select d.* into v_gd from public.pessoa_dados_contrato d where d.pessoa_id = v_g.id;
  if v_g.id is null or v_gd.cpf is null or v_gd.data_nascimento is null or v_gd.endereco_residencial is null
     or v_g.email is null then
    perform privado.venda_recusar('dados_incompletos');
  end if;
  if v_k.pagador_pessoa_id is not null then
    select p.* into v_p from public.pessoa p where p.id = v_k.pagador_pessoa_id;
    select d.* into v_pd from public.pessoa_dados_contrato d where d.pessoa_id = v_p.id;
    if v_pd.cpf is null or v_pd.endereco_residencial is null then
      perform privado.venda_recusar('dados_incompletos');
    end if;
  end if;
  if v_k.testemunha_pessoa_id is not null then
    select p.* into v_t from public.pessoa p where p.id = v_k.testemunha_pessoa_id;
  end if;

  perform privado.registrar_leitura('pessoa_dados_contrato', v_g.id::text,
    pg_catalog.jsonb_build_object('funcao', 'api.dados_para_contrato', 'completo', true));
  if v_p.id is not null then
    perform privado.registrar_leitura('pessoa_dados_contrato', v_p.id::text,
      pg_catalog.jsonb_build_object('funcao', 'api.dados_para_contrato', 'completo', true));
  end if;

  return pg_catalog.jsonb_build_object(
    'contrato', pg_catalog.jsonb_build_object(
      'id', v_k.id,
      'variante', case when v_o.para_quem = 'presente' then 'presente' else 'completa' end,
      'modelo', coalesce(v_k.modelo, case when v_pa.gemelar then 'gemelar' else 'padrao' end),
      'forma_pagamento', v_k.forma_pagamento,
      'condicoes_especiais', v_k.condicoes_especiais,
      'clausulas_alteradas', v_k.clausulas_alteradas,
      'valor_centavos', v_k.valor_centavos,
      'taxa_centavos', v_k.taxa_deslocamento_centavos,
      'desconto_centavos', v_k.desconto_centavos,
      'parcelas', v_k.parcelas,
      'conta', privado.venda_conta(v_k.valor_centavos, v_k.taxa_deslocamento_centavos, v_k.desconto_centavos, v_k.parcelas),
      'parcelas_max_sem_juros', v_pv.parcelas_max_sem_juros),
    'pacote', pg_catalog.jsonb_build_object('nome', v_pa.nome, 'linha', v_pa.linha, 'dias', v_pa.dias,
      'gemelar', v_pa.gemelar, 'horas_por_visita', v_pv.horas_por_visita),
    'familia', pg_catalog.jsonb_build_object('id', v_f.id, 'endereco_atendimento', v_f.endereco_atendimento),
    'contratante', pg_catalog.jsonb_build_object('nome', v_g.nome, 'email', v_g.email, 'cpf', v_gd.cpf,
      'data_nascimento', v_gd.data_nascimento, 'endereco', v_gd.endereco_residencial,
      'estado_civil', v_gd.estado_civil, 'profissao', v_gd.profissao),
    'pagador', case when v_p.id is not null then pg_catalog.jsonb_build_object('nome', v_p.nome, 'email', v_p.email,
      'cpf', v_pd.cpf, 'endereco', v_pd.endereco_residencial) end,
    'testemunha', case when v_t.id is not null then pg_catalog.jsonb_build_object('nome', v_t.nome, 'email', v_t.email) end,
    'modelo', v_modelo,
    'kraamzorg', v_kz,
    'template_versao_atual', v_modelo ->> 'versao');
end;
$$;
comment on function api.dados_para_contrato(uuid) is '[P31 item 1; ficha 0051; 0065] Tudo o que o PDF do contrato imprime, com CPF e endereço completos, mais modelo (padrao, gemelar ou extensao), forma de pagamento, condições especiais, cláusulas alteradas só neste contrato, estado civil e profissão: só depois do formulário seguro recebido (e, no pedido de venda, da aprovação), antes do envio, em família sem freio. Grava a leitura de pessoa_dados_contrato no log de auditoria. Comercial e diretoria, AAL2.';


-- =============================================================================
-- 7. Execute e trava
-- =============================================================================

revoke execute on function api.clausulas_do_pedido(uuid)                   from public, anon, service_role;
revoke execute on function api.alterar_clausula_pedido(uuid, text, text, text) from public, anon, service_role;
grant execute on function api.clausulas_do_pedido(uuid)                    to authenticated;
grant execute on function api.alterar_clausula_pedido(uuid, text, text, text) to authenticated;

do $$
declare
  v_lista text;
begin
  select string_agg(p.oid::regprocedure::text, ', ')
    into v_lista
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'api'
    and (not p.prosecdef
         or not coalesce(p.proconfig @> array['search_path=""'], false)
         or p.proacl is null
         or exists (select 1 from pg_catalog.aclexplode(p.proacl) a
                    where a.grantee = 0 and a.privilege_type = 'EXECUTE')
         or has_function_privilege('anon', p.oid, 'execute')
         or has_function_privilege('service_role', p.oid, 'execute'));
  if v_lista is not null then
    raise exception 'função de api fora da regra (security definer, search_path vazio, só authenticated): %', v_lista;
  end if;
end $$;
