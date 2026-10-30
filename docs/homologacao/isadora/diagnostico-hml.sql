-- Diagnóstico do banco de homologação para os fluxos da Isadora (n8n/IMPORTAR.md, seções 0 e 9).
-- SÓ LEITURA: nenhum insert, update, delete, grant nem create. Cole inteiro no SQL Editor do
-- Supabase (projeto de homologação) e devolva a tabela do resultado. Não devolve telefone,
-- texto de mensagem nem dado de família: só contagens, nomes de objetos e sim ou não.
-- Homologação não tem supabase_migrations.schema_migrations: tudo foi aplicado à mão, por isso
-- a consulta olha os objetos, não o histórico de migrations.

with
esperadas(nome) as (
  select unnest(array[
    -- Apêndice A (0013, 0014) e agenda (0028), as que o n8n chama
    'atualizar_lead','base_para_indexar','checar_termos_alerta','contexto_conversa','descartar_lote',
    'fechar_consulta','ficha_para_agente','followups_devidos','janela_followup','marcar_nao_lead',
    'mensagem_alerta','mensagem_sistema','parametros_agenda','pausar','planos_vigentes','pode_enviar',
    'pode_responder','proativos_agenda_devidos','promover_lote','registrar_cancelamento',
    'registrar_conferencia_horario','registrar_consulta_equipe','registrar_followup','registrar_handoff',
    'registrar_ingestao','registrar_lembrete','registrar_marco','registrar_mensagem',
    'registrar_notificacao_handoff','registrar_opcoes_horario','registrar_remarcacao','registrar_reuniao',
    'registrar_transcricao','reuniao_da_conversa','sessoes_para_sincronizar','sincronizar_memoria',
    'sincronizar_reuniao','validar_opcao_horario','verificar_cobertura','verificar_disponibilidade'
  ])
),
funcoes as (
  select e.nome,
         p.oid is not null as existe,
         p.oid is not null
           and exists (select 1 from pg_roles where rolname = 'n8n_agente')
           and has_function_privilege('n8n_agente', p.oid, 'execute') as executa
    from esperadas e
    left join lateral (
      select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
       where n.nspname = 'agente' and p.proname = e.nome limit 1
    ) p on true
),
papel as (
  select r.* from pg_roles r where r.rolname = 'n8n_agente'
),
param(chave) as (
  select unnest(array[
    'agente_modo','agente_whitelist','agente_debounce_segundos','agente_pausa_humano_horas',
    'agente_pausa_handoff_horas','agente_janela_envio','agente_followup_horas',
    'grupo_whatsapp_por_destino','plantao_telefones','pdf_apresentacao','validador_listas',
    'handoff_matriz','agenda_faixas'
  ])
),
textos(chave) as (
  select unnest(array[
    'alerta_saude','alerta_saude_sensivel','audio_nao_transcrito','midia_recebida','nao_lead_candidata',
    'opcoes_vencidas','horario_liberado','lembrete_sessao','followup_d1_pos_abertura','followup_d3',
    'followup_d14','sem_resposta_abertura_2','nao_compareceu'
  ])
)
select 1 as ordem, 'schema agente' as item,
       exists (select 1 from pg_namespace where nspname = 'agente')::text as resultado
union all select 2, 'schema agente_n8n', exists (select 1 from pg_namespace where nspname = 'agente_n8n')::text
union all select 3, 'extensão vector (pgvector)', coalesce((select extversion from pg_extension where extname = 'vector'), 'ausente')
union all select 4, 'papel n8n_agente existe', exists (select 1 from papel)::text
union all select 5, 'papel n8n_agente: login / sem bypassrls / sem superuser',
       coalesce((select rolcanlogin::text || ' / ' || (not rolbypassrls)::text || ' / ' || (not rolsuper)::text from papel), 'papel ausente')
union all select 6, 'papel n8n_agente: configurações (search_path, timeouts)',
       coalesce((select array_to_string(rolconfig, '; ') from papel), 'papel ausente')
union all select 7, 'funções agente.* esperadas / existentes / com execute para n8n_agente',
       (select count(*) || ' / ' || count(*) filter (where existe) || ' / ' || count(*) filter (where executa) from funcoes)
union all select 8, 'funções agente.* que faltam',
       coalesce((select string_agg(nome, ', ' order by nome) from funcoes where not existe), 'nenhuma')
union all select 9, 'funções agente.* sem execute para n8n_agente',
       coalesce((select string_agg(nome, ', ' order by nome) from funcoes where existe and not executa), 'nenhuma')
union all select 10, 'tabela agente_n8n.documentos', (to_regclass('agente_n8n.documentos') is not null)::text
union all select 11, 'tabela agente_n8n.chat_memoria', (to_regclass('agente_n8n.chat_memoria') is not null)::text
union all select 12, 'parâmetros do agente que faltam',
       coalesce((select string_agg(p.chave, ', ' order by p.chave) from param p
                  where not exists (select 1 from public.parametro x where x.chave = p.chave)), 'nenhum')
union all select 13, 'agente_modo', coalesce((select valor::text from public.parametro where chave = 'agente_modo'), 'ausente')
union all select 14, 'agente_whitelist: quantidade de números (só a contagem)',
       coalesce((select case when jsonb_typeof(valor) = 'array' then jsonb_array_length(valor)::text else jsonb_typeof(valor) end
                   from public.parametro where chave = 'agente_whitelist'), 'ausente')
union all select 15, 'agenda_faixas preenchida (0049)',
       coalesce((select (valor is not null and valor <> '[]'::jsonb and valor <> '{}'::jsonb)::text
                   from public.parametro where chave = 'agenda_faixas'), 'ausente')
union all select 16, 'pdf_apresentacao tem url completa',
       coalesce((select (valor ? 'url' and valor->>'url' like 'https://%')::text
                   from public.parametro where chave = 'pdf_apresentacao'), 'ausente')
union all select 17, 'textos do sistema: aprovados / existentes / esperados',
       (select count(*) filter (where m.status::text = 'aprovado') || ' / ' || count(m.chave) || ' / ' || count(*)
          from textos t left join public.mensagem_modelo m on m.chave = t.chave)
union all select 18, 'textos do sistema ainda não aprovados',
       coalesce((select string_agg(t.chave || '(' || coalesce(m.status::text, 'ausente') || ')', ', ' order by t.chave)
                   from textos t left join public.mensagem_modelo m on m.chave = t.chave
                  where m.status is distinct from 'aprovado'), 'nenhum')
union all select 19, 'mensagem_modelo por status',
       (select string_agg(status::text || ': ' || n, ', ') from
          (select status, count(*) n from public.mensagem_modelo group by status) s)
union all select 20, 'termo_alerta ativos', (select count(*)::text from public.termo_alerta where ativo)
union all select 21, 'base_conhecimento por status',
       coalesce((select string_agg(status::text || ': ' || n, ', ') from
          (select status, count(*) n from agente.base_conhecimento group by status) s), 'vazia')
union all select 22, 'municípios do IBGE carregados (lista completa ~5570)', (select count(*)::text from public.municipio)
union all select 23, 'conversas já registradas pelo agente', (select count(*)::text from public.conversa)
order by ordem;
