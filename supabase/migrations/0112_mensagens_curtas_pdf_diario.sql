-- 0112: até seis mensagens curtas por resposta e apresentação uma vez por dia.
--
-- Teste de 12/12/2026 pelo WhatsApp (PRD D-33, C-18 e C-54): cinco tópicos
-- chegaram numa bolha só, a Isadora soou robotizada com blocos de texto juntos e
-- o mesmo PDF saiu duas vezes em dois minutos. Decisão do Gabriel em nome da
-- Kraamzorg [confirmar: Leonardo]:
--
-- - agente_envio: até seis mensagens por resposta (max_blocos 6), de cerca de
--   160 letras (tamanho_alvo 160). A lista de tópicos se divide nesse tamanho
--   (n8n/src/code/preparar-envio.js). O ritmo de digitação e pausa fica como
--   está; quem muda o ritmo é a 0111.
-- - pdf_reenvio_janela_horas: 24. Dentro da janela, resposta com valor sai sem
--   reenviar o arquivo; com [ENVIAR_APRESENTACAO] ele sai sempre.
-- - privado.resetar_conversa_teste passa a começar um contato novo. Antes ele só
--   escondia o histórico, e a ficha (nome, semanas, bairro, horários oferecidos,
--   anotações, data do PDF) seguia na rodada seguinte. Agora ele solta a conversa
--   antiga do número (sem telefone, jid e lid) e tira o telefone da pessoa, como a
--   eliminação de titular já faz. A próxima mensagem do número abre conversa,
--   família e oportunidade novas. A conversa e a oportunidade antigas ficam no CRM
--   como estavam, sem o telefone. Continua só em agente_modo teste e para número
--   da agente_whitelist (homologação, dado sintético).

update public.parametro
   set valor = valor || jsonb_build_object('max_blocos', 6, 'tamanho_alvo', 160)
 where chave = 'agente_envio';

update public.parametro
   set valor = '24'::jsonb,
       descricao = 'PRD 6.8, 11.11 item 3, 22.2 C-18: horas em que a apresentação não sai de novo por causa de valor. 24 desde o teste de 12/12/2026 (o mesmo PDF saía duas vezes em dois minutos) [confirmar: Leonardo]. 0 = sempre reenvia.'
 where chave = 'pdf_reenvio_janela_horas';

create or replace function privado.resetar_conversa_teste(p_telefone text) returns integer
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_tel text := privado.telefone_normalizado(p_telefone);
  v_n   integer;
begin
  if coalesce(privado.agente_parametro('agente_modo') #>> '{}', '') <> 'teste' then
    raise exception 'resetar_conversa_teste: só em agente_modo teste' using errcode = '42501';
  end if;
  if v_tel is null or not exists (
       select 1 from privado.agente_lista_telefones('agente_whitelist') t(n) where t.n = v_tel) then
    raise exception 'resetar_conversa_teste: número fora de agente_whitelist' using errcode = '42501';
  end if;
  -- agente.registrar_mensagem acha a conversa por lid, telefone ou jid, e
  -- privado.agente_garantir_familia acha a família pelo telefone da pessoa.
  -- Sem os quatro, a próxima mensagem do número começa do zero.
  update public.conversa c
     set historico_desde = pg_catalog.now(),
         wa_jid = null,
         wa_lid = null,
         telefone_e164 = null
   where privado.telefone_normalizado(c.telefone_e164) = v_tel;
  get diagnostics v_n = row_count;
  update public.pessoa p
     set telefone_e164 = null
   where privado.telefone_normalizado(p.telefone_e164) = v_tel;
  return v_n;
end;
$$;
comment on function privado.resetar_conversa_teste(text) is '[0098, 0112] Reset de teste (agente_modo teste e agente_whitelist): solta as conversas do número (historico_desde = now(), sem telefone, jid e lid) e tira o telefone das pessoas, para a próxima mensagem abrir conversa, família e oportunidade novas. Devolve quantas conversas mudaram. Sem grant.';
revoke execute on function privado.resetar_conversa_teste(text) from public, anon, authenticated, service_role;
