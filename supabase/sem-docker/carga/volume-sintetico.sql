-- =============================================================================
-- supabase/sem-docker/carga/volume-sintetico.sql
--
-- R6c, ação 52 (desempenho do banco). Gera volume sintético realista para
-- medir as consultas das telas mais usadas com EXPLAIN (ANALYZE, BUFFERS).
--
-- NÃO é seed, NÃO é migration, NÃO é teste pgTAP:
--   - não está em [db.seed] sql_paths de supabase/config.toml;
--   - não está em supabase/tests (o testar.sh rodaria como teste);
--   - nunca roda em hml nem em produção. Só no Postgres local do sem-docker.
--
-- Só dado fictício: nomes de uma lista inventada, e-mails @exemplo.invalid,
-- telefones da faixa +5511900xxxxxx. Determinístico (generate_series, sem
-- random() sem semente), então "antes" e "depois" medem os mesmos dados.
--
-- Depende do seed (usuários de teste por papel, regiões, cidades, pacotes):
-- rode depois de scripts/resetar.sh. Escala por variável do psql:
--
--   psql ... -v escala=1  -f supabase/sem-docker/carga/volume-sintetico.sql   (300 famílias)
--   psql ... -v escala=10 -f supabase/sem-docker/carga/volume-sintetico.sql   (3.000 famílias)
--
-- Volume com escala=1: 300 famílias e pessoas, 300 oportunidades, 300
-- conversas, 2.000 mensagens, 500 tarefas, ~100 acompanhamentos com ~500
-- visitas, relatórios médicos dos encerrados, 1.000 avisos, ~40 transferências.
-- O que os gatilhos geram (log_auditoria, evento_familia) fica: é o volume
-- real que o banco carrega.
-- =============================================================================

\set ON_ERROR_STOP on
\if :{?escala}
\else
  \set escala 1
\endif

begin;

-- A pontuação do lead (privado.recalcular_score) roda a cada linha de família,
-- oportunidade, conversa e mensagem e custa mais que o resto da carga junto
-- (a carga de 3.000 famílias passa de 5 minutos com ela ligada). Fica desligada
-- só aqui, durante a carga; as pontuações são gravadas direto na oportunidade e
-- os gatilhos voltam antes do commit. Nenhuma consulta medida lê esse gatilho.
alter table public.familia disable trigger recalcular_score;
alter table public.oportunidade disable trigger recalcular_score;
alter table public.conversa disable trigger recalcular_score;
alter table public.mensagem disable trigger recalcular_score;

create temp table _cfg as select :escala::int as e;

-- Quem faz o quê (papéis do seed).
create temp table _u as
select p, (select up.usuario_id from public.usuario_papel up where up.papel = p order by up.usuario_id limit 1) as id
from unnest(array['comercial','coordenacao','diretoria','financeiro','enfermeira','marketing']::public.papel_usuario[]) as p;

do $$
begin
  if exists (select 1 from _u where id is null) then
    raise exception 'volume-sintetico: faltam usuários de teste por papel; rode scripts/resetar.sh antes';
  end if;
  if exists (select 1 from public.familia where nome_exibicao like 'Carga %') then
    raise exception 'volume-sintetico: já carregado; rode scripts/resetar.sh para recomeçar';
  end if;
end $$;

-- Listas inventadas para os nomes.
create temp table _nomes as
select array['Aurora','Bruma','Cedro','Dália','Eira','Fênix','Gaia','Hera','Iris','Jade','Kora','Lume','Maré','Nuvem','Orla','Pérola','Quartzo','Rio','Sálvia','Tâmara']::text[] as n,
       array['Alvorada','Brisa','Campina','Dunas','Estrela','Fonte','Girassol','Horizonte','Ilha','Jasmim','Lago','Montanha','Neblina','Oásis','Pradaria']::text[] as s;

-- ---------------------------------------------------------------------------
-- Famílias, pessoas, oportunidades
-- ---------------------------------------------------------------------------
create temp table _f (
  n int primary key, id uuid, pipeline int, p1 public.estagio_p1, p2 public.estagio_p2, regiao uuid, cidade uuid
);

insert into _f
select g,
       extensions.uuid_generate_v5('6ba7b810-9dad-11d1-80b4-00c04fd430c8'::uuid, 'kz-carga-' || g),
       case when g % 5 < 2 then 1 else 2 end,
       case when g % 5 < 2
            then (array['novo','em_conversa_ia','qualificado','sessao_venda_agendada','sessao_venda_realizada','nutricao','nao_qualificado','perdido']::public.estagio_p1[])[1 + (g % 8)]
            end,
       case when g % 5 >= 2
            then (array['proposta_enviada','em_negociacao','ganho','contrato_gerado','aguardando_assinatura','assinado','cobranca_gerada','pagamento_confirmado','nota_fiscal_emitida','aguardando_consulta_prenatal','consulta_prenatal_agendada','consulta_realizada','aguardando_nascimento','bebe_nasceu','enfermeira_designada','aguardando_alta','atendimento_liberado','perdido','cancelado','intercorrencia']::public.estagio_p2[])[1 + (g % 20)]
            end,
       (select id from public.regiao order by id offset (g % (select count(*) from public.regiao)) limit 1),
       (select id from public.cidade order by id offset (g % (select count(*) from public.cidade)) limit 1)
from generate_series(1, 300 * (select e from _cfg)) g;

insert into public.familia (id, nome_exibicao, regiao_id, cidade_id, bairro, dpp, data_nascimento, gemelar, primeira_gestacao, origem, criado_em)
select f.id,
       'Carga ' || (select n[1 + (f.n % 20)] from _nomes) || ' ' || (select s[1 + (f.n % 15)] from _nomes) || ' ' || f.n,
       f.regiao, f.cidade, 'Bairro ' || (f.n % 40),
       current_date + ((f.n % 280) - 60),
       case when f.p2 in ('bebe_nasceu','enfermeira_designada','aguardando_alta','atendimento_liberado') then current_date - (f.n % 30) end,
       f.n % 17 = 0, f.n % 2 = 0,
       (array['instagram_organico','meta_ads','google','site','indicacao_medica','indicacao_cliente','indicacao_amigo','presente']::public.origem_lead[])[1 + (f.n % 8)],
       now() - ((f.n % 200) || ' days')::interval
from _f f;

insert into public.pessoa (familia_id, papel, nome, telefone_e164, email, contato_principal)
select f.id, 'mae'::public.papel_pessoa, (select n[1 + (f.n % 20)] from _nomes) || ' Carga', '+551190' || lpad(f.n::text, 7, '0'), 'mae' || f.n || '@exemplo.invalid', true
from _f f
union all
select f.id, 'parceiro'::public.papel_pessoa, (select n[1 + ((f.n + 7) % 20)] from _nomes) || ' Carga', '+551191' || lpad(f.n::text, 7, '0'), 'parceiro' || f.n || '@exemplo.invalid', false
from _f f;

insert into public.oportunidade (familia_id, pipeline, estagio_p1, estagio_p2, score, classificacao, responsavel_id, proximo_contato_em, pdf_enviado_em, atualizado_em)
select f.id, f.pipeline, f.p1, f.p2, (f.n * 7) % 100,
       (array['quente','morno','frio']::public.classificacao_lead[])[1 + (f.n % 3)],
       (select id from _u where p = 'comercial'),
       current_date + (f.n % 14) - 3,
       case when f.n % 3 = 0 then now() - ((f.n % 20) || ' days')::interval end,
       now() - ((f.n % 90) || ' hours')::interval
from _f f;

-- ---------------------------------------------------------------------------
-- Contratos, cobranças, acompanhamentos, visitas, designações, relatórios
-- ---------------------------------------------------------------------------
create temp table _pv as select id from public.pacote_versao order by id limit 1;

create temp table _c as
select f.n, f.id as familia_id, extensions.uuid_generate_v5('6ba7b810-9dad-11d1-80b4-00c04fd430c8'::uuid, 'kz-contrato-' || f.n) as contrato_id,
       extensions.uuid_generate_v5('6ba7b810-9dad-11d1-80b4-00c04fd430c8'::uuid, 'kz-acomp-' || f.n) as acomp_id,
       f.p2
from _f f
where f.pipeline = 2
  and f.p2 in ('contrato_gerado','aguardando_assinatura','assinado','cobranca_gerada','pagamento_confirmado','nota_fiscal_emitida',
               'aguardando_consulta_prenatal','consulta_prenatal_agendada','consulta_realizada','aguardando_nascimento','bebe_nasceu',
               'enfermeira_designada','aguardando_alta','atendimento_liberado','intercorrencia');

insert into public.contrato (id, familia_id, pacote_versao_id, valor_centavos, template_versao, status, contratante_pessoa_id, pagador_pessoa_id, assinado_em)
select c.contrato_id, c.familia_id, (select id from _pv), 420000, 'carga',
       case when c.p2 in ('contrato_gerado') then 'gerado'
            when c.p2 = 'aguardando_assinatura' then 'enviado' else 'assinado' end::public.status_contrato,
       (select p.id from public.pessoa p where p.familia_id = c.familia_id and p.papel = 'mae'),
       (select p.id from public.pessoa p where p.familia_id = c.familia_id and p.papel = 'mae'),
       case when c.p2 not in ('contrato_gerado','aguardando_assinatura') then now() - interval '30 days' end
from _c c;

insert into public.cobranca (contrato_id, parcela, valor_centavos, vencimento, external_id, status, valor_pago_centavos, pago_em)
select c.contrato_id, 1, 420000, current_date - (c.n % 20), 'carga-' || c.n,
       case when c.p2 in ('contrato_gerado','aguardando_assinatura','assinado','cobranca_gerada') then 'aberta' else 'paga' end::public.status_cobranca,
       case when c.p2 not in ('contrato_gerado','aguardando_assinatura','assinado','cobranca_gerada') then 420000 end,
       case when c.p2 not in ('contrato_gerado','aguardando_assinatura','assinado','cobranca_gerada') then now() - interval '10 days' end
from _c c;

-- Acompanhamentos: quem já nasceu ou está em atendimento.
insert into public.acompanhamento (id, contrato_id, familia_id, dias_contratados, horas_por_visita, periodo, inicio_efetivo, encerramento, estado, previsao_alta)
select c.acomp_id, c.contrato_id, c.familia_id, 8, 6, 'manha', current_date - (c.n % 60), case when c.n % 3 = 0 then current_date - (c.n % 15) end,
       case when c.n % 3 = 0 then 'encerrado' when c.n % 3 = 1 then 'em_execucao' else 'ativo' end::public.estado_acompanhamento,
       current_date + (c.n % 20)
from _c c
where c.p2 in ('bebe_nasceu','enfermeira_designada','aguardando_alta','atendimento_liberado','intercorrencia','consulta_realizada','aguardando_nascimento');

create temp table _p as select id, row_number() over (order by id) as r from public.profissional where ativa;

insert into public.visita (acompanhamento_id, profissional_id, dia_numero, data, hora_prevista, estado)
select a.id, (select id from _p where r = 1 + ((d + x.n) % (select count(*) from _p))), d, current_date - (x.n % 60) + d - 1, time '08:00',
       'agendada'
from public.acompanhamento a
join _c x on x.acomp_id = a.id
cross join generate_series(1, 8) d;

insert into public.designacao (acompanhamento_id, profissional_id, papel, status)
select a.id, (select id from _p where r = 1 + (x.n % (select count(*) from _p))), 'titular', 'aceita'
from public.acompanhamento a join _c x on x.acomp_id = a.id;

-- Uma evolução puerperal por acompanhamento encerrado (a neonatal pede bebê; fora da carga).
insert into public.relatorio_medico (acompanhamento_id, tipo, conteudo, profissional_id, status, edicao, aprovado_por, aprovado_em, enviado_em, pdf_path)
select a.id, 'puerperal', '{"dados":{},"conteudo":{"resumo":"Relatório sintético de carga."}}'::jsonb, (select id from _p where r = 1),
       s.st, 1,
       case when s.st in ('aprovado','enviado') then (select id from _u where p = 'coordenacao') end,
       case when s.st in ('aprovado','enviado') then now() - interval '2 days' end,
       case when s.st = 'enviado' then now() - interval '1 day' end,
       case when s.st = 'enviado' then 'evolucoes/' || a.id || '.pdf' end
from public.acompanhamento a join _c x on x.acomp_id = a.id
cross join lateral (select (array['rascunho','em_revisao','aprovado','enviado']::public.status_relatorio[])[1 + (x.n % 4)] as st) s
where a.estado = 'encerrado';

-- ---------------------------------------------------------------------------
-- Conversas, mensagens, transferências
-- ---------------------------------------------------------------------------
insert into public.conversa (id, canal, wa_jid, telefone_e164, familia_id, pessoa_id, classificacao, nome_whatsapp, iniciada_por,
                             primeira_msg_em, ultima_entrada_em, ultima_saida_em, agente_pausado_ate)
select extensions.uuid_generate_v5('6ba7b810-9dad-11d1-80b4-00c04fd430c8'::uuid, 'kz-conversa-' || f.n),
       'whatsapp', '551190' || lpad(f.n::text, 7, '0') || '@s.whatsapp.net', '+551190' || lpad(f.n::text, 7, '0'), f.id,
       (select p.id from public.pessoa p where p.familia_id = f.id and p.papel = 'mae'),
       case when f.pipeline = 1 then 'lead' else 'cliente' end::public.classificacao_contato,
       'Carga ' || f.n, 'cliente',
       now() - interval '40 days', now() - ((f.n % 300) || ' minutes')::interval, now() - ((f.n % 300 + 2) || ' minutes')::interval,
       case when f.n % 10 = 0 then now() + interval '2 hours' end
from _f f;

insert into public.mensagem (conversa_id, direcao, enviado_por, tipo, conteudo, enviada_em)
select extensions.uuid_generate_v5('6ba7b810-9dad-11d1-80b4-00c04fd430c8'::uuid, 'kz-conversa-' || (1 + (m % (300 * (select e from _cfg))))),
       case when m % 2 = 0 then 'entrada' else 'saida' end::public.direcao_mensagem,
       case when m % 2 = 0 then 'cliente' when m % 5 = 1 then 'humano' else 'ia' end::public.enviado_por,
       'texto', 'Mensagem sintética de carga número ' || m || '.',
       now() - ((m % 3000) || ' minutes')::interval
from generate_series(1, 2000 * (select e from _cfg)) m;

insert into public.handoff (conversa_id, familia_id, motivo, destino, prioridade, resumo, status, sla_vence_em)
select extensions.uuid_generate_v5('6ba7b810-9dad-11d1-80b4-00c04fd430c8'::uuid, 'kz-conversa-' || f.n), f.id,
       (array['contratar','reuniao','condicao_comercial','duvida_sem_resposta','pediu_humano']::public.handoff_motivo[])[1 + (f.n % 5)],
       'comercial', 'normal', 'Resumo sintético de carga.',
       (array['aberto','assumido','resolvido','resolvido','cancelado']::public.status_handoff[])[1 + (f.n % 5)],
       now() + interval '1 hour'
from _f f where f.n % 8 = 0;

-- ---------------------------------------------------------------------------
-- Tarefas e avisos
-- ---------------------------------------------------------------------------
insert into public.tarefa (tipo, familia_id, responsavel_id, papel_responsavel, prioridade, titulo, vence_em, status)
select (array['nutricao_contato','followup_comercial','agendar_sessao','enviar_formulario_contrato','checkin_dpp','agendar_prenatal','designar_profissional','emitir_evolucao','enviar_pesquisa','cobranca_atraso']::public.tipo_tarefa[])[1 + (t % 10)],
       (select id from _f where n = 1 + (t % (300 * (select e from _cfg)))),
       case when t % 4 = 0 then (select id from _u where p = 'comercial') end,
       case when t % 3 = 0 then 'comercial' else 'coordenacao' end::public.papel_usuario,
       (array['normal','alta','maxima']::public.prioridade[])[1 + (t % 3)],
       'Tarefa sintética ' || t,
       now() + ((t % 120) - 30 || ' hours')::interval,
       (array['aberta','aberta','em_andamento','concluida','aberta']::public.status_tarefa[])[1 + (t % 5)]
from generate_series(1, 500 * (select e from _cfg)) t;

insert into public.notificacao (usuario_id, papel, prioridade, titulo, corpo, link, area, criado_em, lida_em)
select case when t % 3 = 0 then null else (select id from _u where p = ((array['comercial','coordenacao','diretoria','financeiro','enfermeira','marketing'])[1 + (t % 6)])::public.papel_usuario) end,
       ((array['comercial','coordenacao','diretoria','financeiro','enfermeira','marketing'])[1 + (t % 6)])::public.papel_usuario,
       (array['normal','alta']::public.prioridade[])[1 + (t % 2)],
       'Aviso sintético ' || t, 'Corpo do aviso de carga.', '/pipeline',
       (array['comercial','financeiro',null]::text[])[1 + (t % 3)],
       now() - ((t % 2000) || ' minutes')::interval,
       case when t % 4 = 0 then now() end
from generate_series(1, 1000 * (select e from _cfg)) t;

alter table public.familia enable trigger recalcular_score;
alter table public.oportunidade enable trigger recalcular_score;
alter table public.conversa enable trigger recalcular_score;
alter table public.mensagem enable trigger recalcular_score;

commit;

analyze;
