-- =============================================================================
-- 0119_envio_automatico_enfermeira_dia_hora.sql · [R12] {enfermeira}, {dia} e {hora}
--
-- O guia de início do acompanhamento (tarefa enviar_guia, texto alta_boas_vindas:
-- "A {enfermeira} chega {dia}, às {hora}") passa a sair pelo envio automático
-- das tarefas (0095, 0096, 0118), na conversa que a família começou.
--
--   1. privado.envio_tarefa_variaveis ganha enfermeira, dia e hora, lidos da
--      próxima visita do acompanhamento da tarefa (public.visita, que já traz a
--      profissional, a data e a hora prevista). Só conta visita ainda por vir
--      (agendada ou confirmada, de hoje em diante, em America/Sao_Paulo) de
--      acompanhamento que não terminou. Nada é gravado: o texto sai com o que a
--      agenda diz no instante do envio, e uma visita remarcada vale a nova.
--   2. envio_tarefa_preparar (0118) já recusa com variavel_sem_valor, antes de
--      gastar a tentativa, o texto que pede variável sem valor. Com esta
--      migration isso cobre enfermeira, dia e hora: sem visita futura, sem
--      profissional ou sem hora prevista, nada sai com buraco no texto e a
--      tarefa humana segue aberta. O corpo da função não muda; só o comentário.
--   3. parametro.envio_automatico_tarefas ganha alta_boas_vindas, pela automação
--      alta (desligar a automação ou tirar a chave devolve o envio à tarefa).
--
-- checkin_dpp continua fora (0105, 5.4): a conferência do nascimento na DPP é
-- do atendimento humano, e nenhuma automação de operação dispara pela DPP.
--
-- O texto alta_boas_vindas segue em rascunho: nada sai sozinho até a aprovação
-- do Leonardo. [confirmar: Leonardo] O texto diz "Te mandei o guia"; o envio
-- automático manda só o texto, então a aprovação precisa decidir como o guia
-- chega junto.
-- =============================================================================

update public.parametro
   set valor = valor || '{"alta_boas_vindas": "alta"}'::jsonb,
       atualizado_em = now()
 where chave = 'envio_automatico_tarefas' and pg_catalog.jsonb_typeof(valor) = 'object';

create or replace function privado.envio_tarefa_variaveis(p_tarefa_id uuid, p_link_padrao text) returns jsonb
  language sql
  stable
  set search_path = ''
  as $$
  select pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
           -- o link de pagamento vem da cobrança; o do formulário só existe na
           -- memória do servidor (p_link_padrao é a marca que o app troca)
           'link', coalesce((select c.link_pagamento from public.cobranca c
                              where c.id = nullif(t.payload ->> 'cobranca_id', '')::uuid), p_link_padrao),
           'semanas', (select (public.ig(f.dpp, (pg_catalog.now() at time zone 'America/Sao_Paulo')::date)).semanas::text
                         from public.familia f
                        where f.id = t.familia_id and f.dpp is not null and f.data_nascimento is null),
           -- [0119] a próxima visita do acompanhamento da tarefa (o da tarefa,
           -- ou o vivo da família): quem vai, em que dia e a que horas
           'enfermeira', privado.venda_primeiro_nome(privado.op_nome_profissional(v.profissional_id)),
           'dia', privado.op_dia_da_semana(v.data) || ', ' || pg_catalog.to_char(v.data, 'DD/MM'),
           'hora', pg_catalog.to_char(v.hora_prevista, 'HH24:MI')))
    from public.tarefa t
    left join lateral (
      select x.profissional_id, x.data, x.hora_prevista
        from public.visita x
        join public.acompanhamento a on a.id = x.acompanhamento_id
       where x.acompanhamento_id = coalesce(nullif(t.payload ->> 'acompanhamento_id', '')::uuid,
                                            (privado.op_acompanhamento(t.familia_id)).id)
         and a.estado not in ('encerrado', 'interrompido_familia', 'interrompido_clinico')
         and x.estado in ('agendada', 'confirmada')
         and x.data >= (pg_catalog.now() at time zone 'America/Sao_Paulo')::date
       order by x.data, x.dia_numero
       limit 1) v on true
   where t.id = p_tarefa_id
$$;
comment on function privado.envio_tarefa_variaveis(uuid, text) is '[0118; 0119] Variáveis do texto de uma tarefa de envio automático: link (o da cobrança, ou o padrão passado), semanas (public.ig(dpp, hoje em America/Sao_Paulo), só em gestação) e, da próxima visita agendada ou confirmada do acompanhamento que não terminou, enfermeira (primeiro nome da profissional da visita), dia (quinta-feira, 24/09) e hora (09:00). Tudo calculado na hora, nunca gravado; o que não tem valor sai do resultado. Sem grant.';

comment on function public.envio_tarefa_preparar(uuid) is '[0095, D-35; 0118; 0119] Prepara o envio automático da mensagem de uma tarefa (chave em parametro.envio_automatico_tarefas): texto aprovado, toda variável do texto com valor (privado.envio_tarefa_variaveis: link, semanas, enfermeira, dia e hora; motivo variavel_sem_valor quando falta alguma), uma tentativa só (reserva em automacao_execucao, agendada_para no infinito até o registro), privado.pode_executar pela automação do parâmetro e privado.pode_enviar_mensagem no canal vigente. Devolve telefone, texto (link de pagamento já trocado; o do formulário como @@LINK@@) e as variáveis para o modelo da Meta, ou o motivo de não enviar. Só service_role.';
