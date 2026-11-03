-- 0061: texto validado de encaminhamento ao médico e nome do recém-nascido
-- nos dois relatórios de evolução (auditoria 2 da Camila, item 31).
--
-- O texto vem da ata da reunião de 15/10 ("Texto de encaminhamento, já
-- validado"), com as variáveis {medico}, {enfermeira}, {paciente}, {bebe}
-- e {link}. Entra por upsert porque a homologação não recebe o seed e porque a
-- 0052 deixou um texto provisório (rascunho). O puerperal passa a receber o
-- nome do bebê (hoje só o neonatal recebia). Sem travessão. O status segue
-- 'rascunho': o invariante do 008 (PRD 6.8) reserva 'aprovado' aos textos do
-- agente, e api.compartilhar_evolucao não filtra por status.
-- Não aplicada: revisão humana antes do db push.

insert into public.mensagem_modelo (chave, canal, destinatario, texto, variaveis, status, aprovado_em) values
  ('evolucao_compartilhar_puerperal', 'whatsapp', 'medico',
   $t$Olá, Dr(a). {medico}.

Me chamo {enfermeira} e sou enfermeira da Kraamzorg Brasil.

A Kraamzorg oferece acompanhamento domiciliar especializado à mãe, ao recém-nascido e à família nos primeiros dias após a alta hospitalar, promovendo a continuidade da assistência no período pós-parto.

Encaminho aqui o link com o relatório de evolução da paciente {paciente} e do recém-nascido {bebe}, referente ao acompanhamento realizado por nossa equipe.

Link: {link}

Fico à disposição para quaisquer esclarecimentos e agradeço pela parceria no cuidado à família, combinado?

Muito obrigada!

Obs.: Se desejar conhecer mais sobre o nosso modelo de assistência, será um prazer ter você nos acompanhando pelo Instagram: instagram.com/kraamzorgbrasil$t$,
   array['medico', 'enfermeira', 'paciente', 'bebe', 'link'], 'rascunho', null),
  ('evolucao_compartilhar_neonatal', 'whatsapp', 'medico',
   $t$Olá, Dr(a). {medico}.

Me chamo {enfermeira} e sou enfermeira da Kraamzorg Brasil.

A Kraamzorg oferece acompanhamento domiciliar especializado à mãe, ao recém-nascido e à família nos primeiros dias após a alta hospitalar, promovendo a continuidade da assistência no período pós-parto.

Encaminho aqui o link com o relatório de evolução da paciente {paciente} e do recém-nascido {bebe}, referente ao acompanhamento realizado por nossa equipe.

Link: {link}

Fico à disposição para quaisquer esclarecimentos e agradeço pela parceria no cuidado à família, combinado?

Muito obrigada!

Obs.: Se desejar conhecer mais sobre o nosso modelo de assistência, será um prazer ter você nos acompanhando pelo Instagram: instagram.com/kraamzorgbrasil$t$,
   array['medico', 'enfermeira', 'paciente', 'bebe', 'link'], 'rascunho', null)
on conflict (chave) do update
  set canal = excluded.canal,
      destinatario = excluded.destinatario,
      texto = excluded.texto,
      variaveis = excluded.variaveis,
      status = excluded.status,
      aprovado_em = excluded.aprovado_em,
      atualizado_em = pg_catalog.now();

create or replace function api.compartilhar_evolucao(p_relatorio_id uuid, p_pdf_path text) returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_r      public.relatorio_medico;
  v_a      public.acompanhamento;
  v_f      public.familia;
  v_dias   numeric := coalesce(privado.venda_numero('evolucao_link', 'validade_dias'), 30);
  v_token  text;
  v_expira timestamptz;
  v_texto  text;
  v_vars   jsonb;
  v_espec  public.especialidade_medico;
begin
  perform privado.autorizar(array['enfermeira', 'coordenacao']::public.papel_usuario[], true);
  if privado.origem_atual() is null then
    perform pg_catalog.set_config('app.origem', 'app', true);
  end if;
  select r.* into v_r from public.relatorio_medico r where r.id = p_relatorio_id for update;
  if not found then
    perform privado.recusar('evolucao', 'inexistente');
  end if;
  v_a := privado.evolucao_acesso(v_r.acompanhamento_id, true);
  select f.* into v_f from public.familia f where f.id = v_a.familia_id;
  if v_r.status not in ('aprovado', 'erro_envio', 'enviado') then
    perform privado.recusar('evolucao', 'nao_aprovada');
  end if;
  if p_pdf_path is null or p_pdf_path <> 'evolucoes/' || v_r.id::text || '.pdf' then
    perform privado.recusar('evolucao', 'caminho_invalido');
  end if;

  v_token := pg_catalog.rtrim(pg_catalog.translate(
               pg_catalog.encode(extensions.gen_random_bytes(18), 'base64'), '+/', '-_'), '=');
  -- Parâmetro errado (0, negativo, fração) não pode gerar link já vencido.
  v_expira := pg_catalog.now() + pg_catalog.make_interval(days => greatest(1, pg_catalog.ceil(v_dias))::integer);
  insert into privado.link_evolucao (relatorio_id, token_hash, expira_em, criado_por)
  values (v_r.id, privado.formulario_hash(v_token), v_expira, auth.uid());

  -- Enviado pelo fluxo antigo sem PDF arquivado: arquiva agora, senão o link
  -- nasceria sem caminho e nunca abriria.
  if v_r.status = 'enviado' and v_r.pdf_path is null then
    update public.relatorio_medico r set pdf_path = p_pdf_path where r.id = v_r.id;
  end if;
  if v_r.status <> 'enviado' then
    update public.relatorio_medico r
       set status = 'enviado', enviado_em = pg_catalog.now(), pdf_path = p_pdf_path, erro_envio = null
     where r.id = v_r.id;
    insert into public.evento_familia (familia_id, tipo, titulo, dados, restrito, criado_por)
    values (v_f.id, 'evolucao', 'Evolução de enfermagem compartilhada com o médico',
            pg_catalog.jsonb_build_object('relatorio_id', v_r.id, 'tipo', v_r.tipo), true, auth.uid());
  end if;

  v_espec := case v_r.tipo when 'puerperal' then 'obstetra' else 'pediatra' end::public.especialidade_medico;
  v_vars := pg_catalog.jsonb_build_object(
    'medico', (select m.nome from public.medico m
                where m.familia_id = v_f.id and m.especialidade = v_espec order by m.criado_em limit 1),
    'enfermeira', (select pr.nome from public.profissional pr where pr.id = v_r.profissional_id),
    'paciente', (select p.nome from public.pessoa p where p.familia_id = v_f.id and p.papel = 'mae'
                  order by p.contato_principal desc, p.criado_em, p.id limit 1),
    -- Neonatal: o bebê do relatório. Puerperal: o(s) bebê(s) da família.
    'bebe', coalesce(
      (select b.nome from public.bebe b where b.id = v_r.bebe_id),
      (select pg_catalog.string_agg(b.nome, ' e ' order by b.ordem) from public.bebe b where b.familia_id = v_f.id)),
    'link', '@@LINK@@');
  select privado.aplicar_texto(m.texto, null, v_vars) into v_texto
    from public.mensagem_modelo m where m.chave = 'evolucao_compartilhar_' || v_r.tipo::text;

  perform privado.venda_log('evolucao_compartilhada', 'relatorio_medico', v_r.id::text, null,
    pg_catalog.jsonb_build_object('tipo', v_r.tipo, 'expira_em', v_expira));
  return pg_catalog.jsonb_build_object('token', v_token, 'expira_em', v_expira, 'texto', v_texto);
end;
$$;
comment on function api.compartilhar_evolucao(uuid, text) is '[15/10, 0061] Gera um link curto do relatório aprovado (token de 18 bytes, só o sha256 em link_evolucao, validade de parametro.evolucao_link) e devolve o texto de encaminhamento validado na ata (mensagem_modelo evolucao_compartilhar_<tipo>, com o nome do recém-nascido também no puerperal) com @@LINK@@ no lugar do link. Na primeira vez arquiva o PDF (pdf_path), marca enviado e cria o evento restrito na ficha. O sistema não envia: a enfermeira cola no WhatsApp dela. O token volta uma vez e nunca é gravado nem logado. Enfermeira do acompanhamento ou coordenação, AAL2.';
