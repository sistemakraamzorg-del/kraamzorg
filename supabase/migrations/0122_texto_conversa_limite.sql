-- 0122: limite de taxa também no envio de TEXTO pela conversa da equipe
-- (PRD D-41, R14; continua a 0121, que limitou só a mídia).
--
-- O que faz:
--   1. privado.limite_publico aceita o escopo novo texto_enviar.
--   2. parametro.conversa_midia ganha a chave textos_por_minuto, teto por
--      usuário. Valor de partida 30 [confirmar com a Kraamzorg]. O valor que
--      já estiver configurado ganha; a migration só acrescenta a chave.
--   3. api.conferir_envio_texto(): irmã de api.conferir_envio_midia (0121).
--      Confere papel, conta a chamada do usuário e devolve ok false, motivo
--      limite, acima do teto. Usa privado.relacao_limite, que já tem a trava
--      por chave da 0121: o teto vale também com chamadas paralelas.
--
-- Por que uma função de conferência e não um limite dentro de
-- api.registrar_resposta_conversa (0076): o registro roda DEPOIS de a
-- mensagem sair. Recusar ali não seguraria envio nenhum e ainda perderia o
-- registro de quem escreveu. A conferência precisa rodar ANTES de enviar,
-- como a da mídia.
--
-- Teto ausente ou inválido deixa passar (privado.relacao_limite devolve
-- falso), igual ao envio de mídia: tirar a chave desliga o limite, não a
-- conversa.
--
-- Depende do app: a migration sozinha não limita nada. A ação que envia o
-- texto (acaoEnviarMensagemConversa) precisa chamar api.conferir_envio_texto
-- antes de enviar, como a rota da mídia faz com api.conferir_envio_midia.
--
-- Como desfazer (nesta ordem):
--   drop function if exists api.conferir_envio_texto();
--   delete from privado.limite_publico where escopo = 'texto_enviar';
--   alter table privado.limite_publico drop constraint limite_publico_escopo_check;
--   alter table privado.limite_publico add constraint limite_publico_escopo_check
--     check (escopo in ('captacao', 'portal_link', 'candidatura', 'site_lead', 'midia_abrir', 'midia_enviar'));
--   update public.parametro set valor = valor - 'textos_por_minuto' where chave = 'conversa_midia';
--
-- Pode ser colada inteira no SQL Editor, mais de uma vez.

alter table privado.limite_publico drop constraint if exists limite_publico_escopo_check;
alter table privado.limite_publico add constraint limite_publico_escopo_check
  check (escopo in ('captacao', 'portal_link', 'candidatura', 'site_lead', 'midia_abrir', 'midia_enviar', 'texto_enviar'));

-- A chave nova entra sem trocar o que já estiver configurado (o valor que
-- existe ganha). Sem a linha da 0121, nasce completa.
insert into public.parametro (chave, valor, descricao) values
  ('conversa_midia',
   '{"max_bytes": 4000000, "abrir_exige_mfa": true, "aberturas_por_minuto": 30, "envios_por_minuto": 15, "textos_por_minuto": 30}',
   '[R11, R13 e R14, D-41] Conversa do app: mídia (foto, documento, nota de voz) e ritmo de envio. max_bytes: tamanho máximo do arquivo que a equipe envia, em bytes (o app nunca passa de 4000000). abrir_exige_mfa: abrir mídia exige a verificação em duas etapas (só false desliga). aberturas_por_minuto, envios_por_minuto (mídia) e textos_por_minuto (texto): teto por usuário; sem aberturas_por_minuto ninguém abre mídia, sem envios_por_minuto ou textos_por_minuto o envio correspondente fica sem teto. O arquivo não é guardado.')
on conflict (chave) do update
  set valor = excluded.valor || public.parametro.valor,
      descricao = excluded.descricao;

create or replace function api.conferir_envio_texto() returns jsonb
  language plpgsql
  volatile
  security definer
  set search_path = ''
  as $$
declare
  v_cfg jsonb := coalesce(privado.agente_parametro('conversa_midia'), '{}'::jsonb);
  v_max integer;
begin
  -- Mesmo recorte de api.registrar_resposta_conversa (0076).
  perform privado.autorizar(array['comercial', 'coordenacao', 'diretoria']::public.papel_usuario[], false);
  if pg_catalog.jsonb_typeof(v_cfg -> 'textos_por_minuto') = 'number' then
    v_max := (v_cfg ->> 'textos_por_minuto')::numeric::integer;
  end if;
  -- Sem teto, sem limite (privado.relacao_limite devolve falso).
  if privado.relacao_limite('texto_enviar', auth.uid()::text, v_max, 1, true) then
    return pg_catalog.jsonb_build_object('ok', false, 'motivo', 'limite');
  end if;
  return pg_catalog.jsonb_build_object('ok', true);
end;
$$;
comment on function api.conferir_envio_texto() is '[0122, D-41] Limite de taxa do envio de texto pela conversa: conta a chamada do usuário e devolve ok false, motivo limite, acima de parametro.conversa_midia.textos_por_minuto. Sem o teto, deixa passar. Para chamar antes de enviar, nunca depois. Comercial, coordenação ou diretoria, AAL pela regra do perfil. Volatile porque conta.';

revoke execute on function api.conferir_envio_texto() from public, anon, service_role;
grant execute on function api.conferir_envio_texto() to authenticated;
