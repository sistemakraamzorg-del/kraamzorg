-- =============================================================================
-- 0072b_origem_outro_nomes_clientes.sql · R6, frente F2 (ações 38, 41 e 42)
--
-- PRD v4.8: 6.2 e D-26 (origem), 6.10 item 1 e D-27 (nome da paciente),
-- 9.1 e K-32 (proposta do DOC 1).
--
-- Rode DEPOIS do 0072a, em outra execução do SQL Editor: este arquivo usa
-- os valores 'indicacao_obstetra' e 'indicacao_pediatra' do enum.
--
--   1. familia.origem_outro: texto livre de quando a origem é "Outro".
--   2. api.lead_origem passa a devolver origem_outro.
--   3. privado.painel_experiencia conta as duas origens novas como indicação.
--   4. api.nomes_de_clientes: o nome a exibir da família (a paciente).
--   5. Proposta v2 do DOC 1, com vigente = false (nada muda até a aprovação).
--
-- Nada aqui muda o modelo: a família continua a entidade raiz e
-- familia.nome_exibicao continua como está. Nada aqui apaga dado.
-- Idempotente o bastante para colar no SQL Editor mais de uma vez.
-- Revisão humana do SQL antes de aplicar (CLAUDE.md).
-- =============================================================================


-- =============================================================================
-- 1. familia.origem_outro (PRD 6.2, D-26)
-- =============================================================================
alter table public.familia add column if not exists origem_outro text;
comment on column public.familia.origem_outro is '[v4.8] Texto livre de quando origem = outro (D-26); nulo nas demais. Nunca vira valor de enum. Fora do grant de leitura, como a origem: lido por api.lead_origem.';

alter table public.familia drop constraint if exists familia_origem_outro_tamanho;
alter table public.familia add constraint familia_origem_outro_tamanho
  check (origem_outro is null or pg_catalog.char_length(origem_outro) between 1 and 200);

-- Texto livre pode trazer nome de pessoa (quem indicou): no log de auditoria
-- entra como "[oculto]" mais HMAC, como o nome e o bairro da família.
insert into privado.auditoria_coluna_sensivel (entidade, coluna, fonte) values
  ('familia', 'origem_outro', 'sessao_p05')
on conflict do nothing;

-- Quem troca a origem não precisa lembrar de limpar o texto: fora de
-- "outro" ele some, e texto em branco vira nulo. Assim nenhuma função que já
-- grava a origem (indicação, agente, formulário) passa a falhar.
create or replace function privado.familia_origem_outro() returns trigger
  language plpgsql
  set search_path = ''
  as $$
begin
  if new.origem is distinct from 'outro'::public.origem_lead then
    new.origem_outro := null;
  else
    new.origem_outro := nullif(pg_catalog.btrim(new.origem_outro), '');
  end if;
  return new;
end;
$$;
comment on function privado.familia_origem_outro() is '[v4.8] Gatilho de familia: origem_outro só existe com origem = outro; em branco vira nulo (D-26). Sem grant.';
revoke all on function privado.familia_origem_outro() from public;

drop trigger if exists origem_outro_coerente on public.familia;
create trigger origem_outro_coerente before insert or update of origem, origem_outro on public.familia
  for each row execute function privado.familia_origem_outro();

-- Mesma regra das outras colunas de origem (0007, seção 5.2): entra no
-- grant de inclusão e de alteração, e fica fora do de leitura.
grant insert (origem_outro), update (origem_outro) on public.familia to authenticated;


-- =============================================================================
-- 2. api.lead_origem devolve origem_outro
--    O tipo de retorno muda, então a função é recriada (o corpo é o da 0007,
--    com a coluna nova no fim). Mesma checagem de papel, mesmo grant.
-- =============================================================================
drop function if exists api.lead_origem(uuid[]);
create function api.lead_origem(familias uuid[] default null)
  returns table (
    familia_id           uuid,
    origem               public.origem_lead,
    codigo_origem        text,
    utm                  jsonb,
    indicacao_medico_id  uuid,
    indicacao_familia_id uuid,
    origem_outro         text
  )
  language plpgsql
  stable
  security definer
  set search_path = ''
  as $$
#variable_conflict use_column
begin
  perform privado.autorizar(array['comercial', 'diretoria']::public.papel_usuario[], false);

  return query
    select f.id, f.origem, f.codigo_origem, f.utm, f.indicacao_medico_id, f.indicacao_familia_id, f.origem_outro
    from public.familia f
    where lead_origem.familias is null or f.id = any (lead_origem.familias)
    order by f.criado_em, f.id;
end;
$$;
comment on function api.lead_origem(uuid[]) is 'Origem do lead (origem, código, UTM, indicação e, [v4.8], o texto livre de "outro") para o comercial e a diretoria (PRD 13, "Lead e origem"): as colunas ficam fora do grant de familia porque financeiro e coordenação leem a linha. familias nulo = todas. ADR 0002 seção 5.';
revoke all on function api.lead_origem(uuid[]) from public;
grant execute on function api.lead_origem(uuid[]) to authenticated;


-- =============================================================================
-- 3. privado.painel_experiencia: as origens novas contam como indicação
--    Corpo da 0026, só com a lista de origens ampliada.
-- =============================================================================
create or replace function privado.painel_experiencia(de date, ate_exclusivo date) returns jsonb
  language plpgsql
  stable
  set search_path = ''
  as $$
declare
  v_min   integer := ((select p.valor -> 'nps_amostra_minima' from public.parametro p where p.chave = 'painel_executivo') #>> '{}')::integer;
  v_resp  integer;
  v_prom  integer;
  v_detr  integer;
begin
  if v_min is null then
    perform privado.gestao_recusar('parametro_ausente', 'painel_executivo.nps_amostra_minima');
  end if;
  select count(*)::integer,
         count(*) filter (where pv.classificacao = 'promotor')::integer,
         count(*) filter (where pv.classificacao = 'detrator')::integer
    into v_resp, v_prom, v_detr
  from public.pos_venda pv
  where pv.nps is not null and pv.classificacao is not null
    and (pv.pesquisa_respondida_em at time zone 'America/Sao_Paulo')::date >= painel_experiencia.de
    and (pv.pesquisa_respondida_em at time zone 'America/Sao_Paulo')::date < painel_experiencia.ate_exclusivo;

  return pg_catalog.jsonb_build_object(
    'respostas', v_resp,
    'promotores', v_prom,
    'detratores', v_detr,
    'amostra_minima', v_min,
    'nps', case when v_resp >= v_min and v_resp > 0 then pg_catalog.round(100.0 * (v_prom - v_detr) / v_resp)::integer end,
    'indicacoes', (select count(*)::integer from public.familia f
                   where f.mesclada_em_id is null
                     and f.origem in ('indicacao_medica', 'indicacao_obstetra', 'indicacao_pediatra',
                                      'indicacao_cliente', 'indicacao_amigo')
                     and (f.criado_em at time zone 'America/Sao_Paulo')::date >= painel_experiencia.de
                     and (f.criado_em at time zone 'America/Sao_Paulo')::date < painel_experiencia.ate_exclusivo),
    'depoimentos', (select count(*)::integer from public.pos_venda pv
                    where pv.depoimento_autorizado is true
                      and (pv.pesquisa_respondida_em at time zone 'America/Sao_Paulo')::date >= painel_experiencia.de
                      and (pv.pesquisa_respondida_em at time zone 'America/Sao_Paulo')::date < painel_experiencia.ate_exclusivo));
end;
$$;
comment on function privado.painel_experiencia(date, date) is '[P52] Experiência do período: respostas da pesquisa com NPS e classificação, promotores, detratores, NPS (promotores menos detratores sobre as respostas, só com o mínimo de painel_executivo.nps_amostra_minima), indicações (famílias com origem de indicação; [v4.8] inclui indicação do obstetra e do pediatra) e depoimentos autorizados. Sem grant.';


-- =============================================================================
-- 4. api.nomes_de_clientes: o nome a exibir da família (PRD 6.10 item 1, D-27)
--
-- O ponto único do banco: devolve o nome completo da paciente (a pessoa com
-- papel 'mae'; se houver mais de uma, a de contato principal e depois a mais
-- antiga). Família sem mãe cadastrada não devolve linha, e a tela usa
-- familia.nome_exibicao. Não grava nada e não muda o modelo.
--
-- Quem lê: os mesmos papéis que já leem pessoa (política "ler" da 0007:
-- comercial, coordenação, diretoria e o financeiro nas famílias com
-- contrato) e a enfermeira nas famílias atribuídas a ela, que já recebe o
-- nome das pessoas da família pelo portal (0022). Os demais papéis recebem
-- lista vazia, sem erro. security definer porque a enfermeira não tem
-- select em pessoa; a regra de acesso está no where.
-- =============================================================================
create or replace function api.nomes_de_clientes(p_familias uuid[])
  returns table (familia_id uuid, nome text)
  language sql
  stable
  security definer
  set search_path = ''
  as $$
  select f.id, pg_catalog.btrim(m.nome)
  from public.familia f
  cross join lateral (
    select p.nome
    from public.pessoa p
    where p.familia_id = f.id and p.papel = 'mae' and pg_catalog.btrim(p.nome) <> ''
    order by p.contato_principal desc, p.criado_em, p.id
    limit 1
  ) m
  where f.id = any (p_familias)
    and auth.uid() is not null
    and (
      (select privado.tem_papel('comercial'))
      or (select privado.tem_papel('coordenacao'))
      or (select privado.tem_papel('diretoria'))
      or ((select privado.tem_papel('financeiro'))
          and f.id in (select k.familia_id from public.contrato k))
      or ((select privado.tem_papel('enfermeira'))
          and f.id in (select a.id from privado.familias_atribuidas() as a(id)))
    );
$$;
comment on function api.nomes_de_clientes(uuid[]) is '[v4.8] Nome a exibir das famílias pedidas: o nome completo da paciente (pessoa com papel mae). Sem mãe cadastrada, sem linha (a tela usa familia.nome_exibicao). Mesmos leitores de pessoa (comercial, coordenação, diretoria, financeiro com contrato) e a enfermeira nas famílias atribuídas. Só exibição: a família continua a entidade raiz (PRD 6.10 item 1, D-27).';
revoke all on function api.nomes_de_clientes(uuid[]) from public;
grant execute on function api.nomes_de_clientes(uuid[]) to authenticated;


-- =============================================================================
-- 5. Proposta v2 do DOC 1 (PRD 9.1, K-32) [clínico]
--
-- GERADO a partir de supabase/dados/instrumentos/doc1-v2-proposta.json (o
-- teste src/lib/instrumentos/proposta-doc1.test.ts confere que batem).
-- Em relação à v1 muda só o bloco A: "Indicação médica" vira "Indicação do
-- obstetra" e "Indicação do pediatra", e entra "Outro" com texto livre.
--
-- Entra com vigente = false e sem aprovação: a entrevista continua usando a
-- versão vigente até a coordenadora aprovar esta na tela de instrumentos.
-- Se a versão já existir, nada é trocado.
-- =============================================================================
insert into public.instrumento (codigo, versao, definicao, vigente)
values ('DOC1_ENTREVISTA', 'v2-2026-11', $instrumento${
  "codigo": "DOC1_ENTREVISTA",
  "versao": "v2-2026-11",
  "titulo": "Ficha de entrevista pré-natal",
  "fonte": "PRD v4.8, 9.1 (K-32)",
  "descricao": "Preenchida na consulta pré-natal online, pelo celular, com salvamento a cada campo. Toda entrevista nova começa em branco. Proposta da reunião de 10/11/2026: só o campo de origem muda. Não vale até a coordenação aprovar.",
  "blocos": [
    {
      "id": "A",
      "titulo": "Origem",
      "campos": [
        {
          "id": "como_chegou",
          "tipo": "opcao_unica",
          "rotulo": "Como chegou até a Kraamzorg",
          "opcoes": [
            {
              "valor": "instagram",
              "rotulo": "Instagram"
            },
            {
              "valor": "indicacao_de_amigo",
              "rotulo": "Indicação de amigo"
            },
            {
              "valor": "indicacao_obstetra",
              "rotulo": "Indicação do obstetra"
            },
            {
              "valor": "indicacao_pediatra",
              "rotulo": "Indicação do pediatra"
            },
            {
              "valor": "presente",
              "rotulo": "Presente"
            },
            {
              "valor": "outro",
              "rotulo": "Outro"
            }
          ]
        },
        {
          "id": "como_chegou_outro",
          "tipo": "texto",
          "rotulo": "Como chegou (outro)",
          "aparece_se": {
            "campo": "A.como_chegou",
            "operador": "=",
            "valor": "outro"
          }
        }
      ]
    },
    {
      "id": "B",
      "titulo": "Dados da entrevista",
      "campos": [
        {
          "id": "data_da_entrevista",
          "tipo": "data",
          "rotulo": "Data da entrevista"
        },
        {
          "id": "hora_de_inicio",
          "tipo": "hora",
          "rotulo": "Hora de início",
          "preenchimento": "ao_abrir",
          "ajuda": "Preenchida automaticamente, editável."
        },
        {
          "id": "hora_de_termino",
          "tipo": "hora",
          "rotulo": "Hora de término",
          "preenchimento": "ao_concluir",
          "ajuda": "Preenchida automaticamente, editável."
        },
        {
          "id": "data_provavel_do_parto",
          "tipo": "data",
          "rotulo": "Data provável do parto"
        },
        {
          "id": "local_maternidade",
          "tipo": "texto",
          "rotulo": "Local (maternidade)"
        },
        {
          "id": "idade_gestacional_atual",
          "tipo": "automatico",
          "origem": "idade_gestacional_calculada",
          "rotulo": "Idade gestacional atual (semanas e dias)",
          "ajuda": "Calculada da data provável do parto e da data da entrevista. Não é gravada."
        },
        {
          "id": "percentil",
          "tipo": "numero",
          "rotulo": "Percentil"
        },
        {
          "id": "ganho_de_peso",
          "tipo": "numero",
          "rotulo": "Ganho de peso"
        },
        {
          "id": "tipo_de_parto_esperado",
          "tipo": "opcao_unica",
          "rotulo": "Tipo de parto esperado",
          "opcoes": [
            {
              "valor": "vaginal",
              "rotulo": "Vaginal"
            },
            {
              "valor": "cesarea",
              "rotulo": "Cesárea"
            }
          ]
        },
        {
          "id": "data_do_parto_agendado",
          "tipo": "data",
          "rotulo": "Data do parto agendado"
        },
        {
          "id": "ila",
          "tipo": "opcao_unica",
          "rotulo": "ILA",
          "opcoes": [
            {
              "valor": "normal",
              "rotulo": "Normal"
            },
            {
              "valor": "diminuido",
              "rotulo": "Diminuído"
            },
            {
              "valor": "aumentado",
              "rotulo": "Aumentado"
            }
          ]
        },
        {
          "id": "coletador",
          "tipo": "automatico",
          "origem": "login",
          "rotulo": "Coletador"
        }
      ]
    },
    {
      "id": "C",
      "titulo": "Identificação",
      "campos": [
        {
          "id": "nome_da_gestante",
          "tipo": "texto",
          "rotulo": "Nome da gestante"
        },
        {
          "id": "idade_da_gestante",
          "tipo": "numero",
          "rotulo": "Idade da gestante",
          "unidade": "anos"
        },
        {
          "id": "ocupacao_da_gestante",
          "tipo": "texto",
          "rotulo": "Ocupação da gestante"
        },
        {
          "id": "nome_do_companheiro",
          "tipo": "texto",
          "rotulo": "Nome do companheiro"
        },
        {
          "id": "idade_do_companheiro",
          "tipo": "numero",
          "rotulo": "Idade do companheiro",
          "unidade": "anos"
        },
        {
          "id": "ocupacao_do_companheiro",
          "tipo": "texto",
          "rotulo": "Ocupação do companheiro"
        },
        {
          "id": "gestacao_planejada",
          "tipo": "sim_nao",
          "rotulo": "Gestação planejada"
        },
        {
          "id": "sexo_do_bebe",
          "tipo": "texto",
          "rotulo": "Sexo do bebê"
        },
        {
          "id": "nome_do_bebe",
          "tipo": "texto",
          "rotulo": "Nome do bebê"
        },
        {
          "id": "crenca_religiosa",
          "tipo": "texto",
          "rotulo": "Crença religiosa"
        },
        {
          "id": "situacao_conjugal",
          "tipo": "opcao_unica",
          "rotulo": "Situação conjugal",
          "opcoes": [
            {
              "valor": "solteira",
              "rotulo": "Solteira"
            },
            {
              "valor": "casada",
              "rotulo": "Casada, civil e/ou religioso"
            },
            {
              "valor": "uniao_estavel",
              "rotulo": "União estável ou vive em união"
            }
          ]
        },
        {
          "id": "escolaridade",
          "tipo": "opcao_unica",
          "rotulo": "Escolaridade",
          "opcoes": [
            {
              "valor": "sem_instrucao",
              "rotulo": "Sem instrução ou menos de 1 ano"
            },
            {
              "valor": "fundamental_incompleto",
              "rotulo": "Fundamental incompleto"
            },
            {
              "valor": "fundamental_completo",
              "rotulo": "Fundamental completo"
            },
            {
              "valor": "medio_incompleto",
              "rotulo": "Médio incompleto"
            },
            {
              "valor": "medio_completo",
              "rotulo": "Médio completo"
            },
            {
              "valor": "superior_incompleto",
              "rotulo": "Superior incompleto"
            },
            {
              "valor": "superior_completo",
              "rotulo": "Superior completo"
            }
          ]
        },
        {
          "id": "ocupacao",
          "tipo": "opcao_unica",
          "rotulo": "Ocupação",
          "opcoes": [
            {
              "valor": "autonoma",
              "rotulo": "Autônoma"
            },
            {
              "valor": "empregadora",
              "rotulo": "Empregadora"
            },
            {
              "valor": "empregada",
              "rotulo": "Empregada"
            }
          ]
        },
        {
          "id": "endereco_completo",
          "tipo": "texto_longo",
          "rotulo": "Endereço completo"
        },
        {
          "id": "telefone_da_gestante",
          "tipo": "texto",
          "rotulo": "Telefone da gestante",
          "teclado": "telefone"
        },
        {
          "id": "telefone_do_acompanhante",
          "tipo": "texto",
          "rotulo": "Telefone do acompanhante",
          "teclado": "telefone"
        }
      ]
    },
    {
      "id": "D",
      "titulo": "História obstétrica",
      "campos": [
        {
          "id": "gestacoes_anteriores",
          "tipo": "opcao_unica",
          "rotulo": "Gestações anteriores",
          "opcoes": [
            {
              "valor": "nenhuma",
              "rotulo": "Nenhuma"
            },
            {
              "valor": "um",
              "rotulo": "1"
            },
            {
              "valor": "dois",
              "rotulo": "2"
            },
            {
              "valor": "tres_ou_mais",
              "rotulo": "Três ou mais"
            }
          ]
        },
        {
          "id": "filhos_vivos",
          "tipo": "opcao_unica",
          "rotulo": "Filhos vivos",
          "opcoes": [
            {
              "valor": "nenhum",
              "rotulo": "Nenhum"
            },
            {
              "valor": "um",
              "rotulo": "1"
            },
            {
              "valor": "dois",
              "rotulo": "2"
            },
            {
              "valor": "tres_ou_mais",
              "rotulo": "Três ou mais"
            }
          ]
        },
        {
          "id": "partos_vaginais_anteriores",
          "tipo": "opcao_unica",
          "rotulo": "Partos vaginais anteriores",
          "opcoes": [
            {
              "valor": "nenhum",
              "rotulo": "Nenhum"
            },
            {
              "valor": "um",
              "rotulo": "1"
            },
            {
              "valor": "dois",
              "rotulo": "2"
            },
            {
              "valor": "tres_ou_mais",
              "rotulo": "Três ou mais"
            }
          ]
        },
        {
          "id": "cesareas_anteriores",
          "tipo": "opcao_unica",
          "rotulo": "Cesáreas anteriores",
          "opcoes": [
            {
              "valor": "nenhuma",
              "rotulo": "Nenhuma"
            },
            {
              "valor": "um",
              "rotulo": "1"
            },
            {
              "valor": "dois",
              "rotulo": "2"
            },
            {
              "valor": "tres_ou_mais",
              "rotulo": "Três ou mais"
            }
          ]
        },
        {
          "id": "consultas_de_prenatal",
          "tipo": "opcao_unica",
          "rotulo": "Número de consultas de pré-natal",
          "opcoes": [
            {
              "valor": "menos_de_6",
              "rotulo": "Menos de 6"
            },
            {
              "valor": "seis_ou_mais",
              "rotulo": "Seis ou mais"
            }
          ]
        },
        {
          "id": "intercorrencias_gestacao_atual",
          "tipo": "texto",
          "rotulo": "Intercorrências na gestação atual"
        },
        {
          "id": "orientacao_amamentacao_prenatal",
          "tipo": "sim_nao_texto",
          "rotulo": "Orientação sobre amamentação no pré-natal",
          "rotulo_texto": "Detalhe"
        }
      ]
    },
    {
      "id": "E",
      "titulo": "História de amamentação",
      "campos": [
        {
          "id": "amamentou_anteriormente",
          "tipo": "opcao_unica",
          "rotulo": "Amamentou anteriormente",
          "opcoes": [
            {
              "valor": "sim",
              "rotulo": "Sim"
            },
            {
              "valor": "nao",
              "rotulo": "Não"
            },
            {
              "valor": "nao_se_aplica",
              "rotulo": "Não se aplica"
            }
          ]
        },
        {
          "id": "numero_de_filhos_amamentados",
          "tipo": "opcao_unica",
          "rotulo": "Número de filhos amamentados",
          "opcoes": [
            {
              "valor": "um",
              "rotulo": "1"
            },
            {
              "valor": "dois",
              "rotulo": "2"
            },
            {
              "valor": "tres_ou_mais",
              "rotulo": "Três ou mais"
            }
          ],
          "aparece_se": {
            "campo": "E.amamentou_anteriormente",
            "operador": "=",
            "valor": "sim"
          }
        },
        {
          "id": "maior_tempo_de_amamentacao",
          "tipo": "opcao_unica",
          "rotulo": "Maior tempo de amamentação",
          "opcoes": [
            {
              "valor": "menos_de_1_mes",
              "rotulo": "Menos de 1 mês"
            },
            {
              "valor": "de_2_a_3_meses",
              "rotulo": "2 a 3 meses"
            },
            {
              "valor": "de_4_a_6_meses",
              "rotulo": "4 a 6 meses"
            },
            {
              "valor": "de_7_meses_a_1_ano",
              "rotulo": "7 meses a 1 ano"
            },
            {
              "valor": "mais_de_1_ano",
              "rotulo": "Mais de 1 ano"
            }
          ],
          "aparece_se": {
            "campo": "E.amamentou_anteriormente",
            "operador": "=",
            "valor": "sim"
          }
        },
        {
          "id": "dor_lesao_mamilar_anterior",
          "tipo": "sim_nao",
          "rotulo": "Dor ou lesão mamilar em amamentação anterior",
          "aparece_se": {
            "campo": "E.amamentou_anteriormente",
            "operador": "=",
            "valor": "sim"
          }
        },
        {
          "id": "motivo_do_desmame",
          "tipo": "opcao_unica",
          "rotulo": "Motivo do desmame",
          "opcoes": [
            {
              "valor": "dor_ou_lesao_mamilar",
              "rotulo": "Dor ou lesão mamilar"
            },
            {
              "valor": "naturalmente",
              "rotulo": "Naturalmente"
            },
            {
              "valor": "contexto_ou_desejo",
              "rotulo": "Contexto ou desejo"
            },
            {
              "valor": "indesejado_ou_insucesso",
              "rotulo": "Indesejado ou insucesso da amamentação"
            }
          ],
          "aparece_se": {
            "campo": "E.amamentou_anteriormente",
            "operador": "=",
            "valor": "sim"
          }
        }
      ]
    },
    {
      "id": "F",
      "titulo": "Expectativas",
      "ajuda": "Texto livre.",
      "campos": [
        {
          "id": "sobre_amamentacao",
          "tipo": "texto_longo",
          "rotulo": "O que pensam e sabem sobre amamentação"
        },
        {
          "id": "disponibilidade_para_o_processo",
          "tipo": "texto_longo",
          "rotulo": "Disponibilidade para o processo"
        },
        {
          "id": "o_que_motiva_a_amamentar",
          "tipo": "texto_longo",
          "rotulo": "O que motiva a amamentar"
        },
        {
          "id": "sobre_o_puerperio",
          "tipo": "texto_longo",
          "rotulo": "O que sabem sobre o puerpério"
        },
        {
          "id": "medos_e_receios",
          "tipo": "texto_longo",
          "rotulo": "Medos e receios"
        },
        {
          "id": "ajuda_prevista",
          "tipo": "texto_longo",
          "rotulo": "Ajuda prevista e de quem"
        },
        {
          "id": "expectativas_primeira_semana",
          "tipo": "texto_longo",
          "rotulo": "Expectativas para a primeira semana"
        },
        {
          "id": "o_que_esperam_do_cuidado",
          "tipo": "texto_longo",
          "rotulo": "O que esperam do cuidado"
        }
      ]
    },
    {
      "id": "G",
      "titulo": "Temas essenciais abordados",
      "campos": [
        {
          "id": "temas_abordados",
          "tipo": "multipla",
          "rotulo": "Temas essenciais abordados",
          "opcoes": [
            {
              "valor": "golden_hour",
              "rotulo": "Golden Hour"
            },
            {
              "valor": "apojadura",
              "rotulo": "Apojadura"
            },
            {
              "valor": "complemento",
              "rotulo": "Complemento"
            },
            {
              "valor": "chupeta_e_mamadeira",
              "rotulo": "Chupeta e mamadeira"
            },
            {
              "valor": "beneficios_leite_materno",
              "rotulo": "Benefícios do leite materno e malefícios do leite de vaca"
            },
            {
              "valor": "aviso_do_nascimento",
              "rotulo": "Necessidade de aviso do nascimento"
            }
          ]
        }
      ]
    },
    {
      "id": "H",
      "titulo": "Médicos e preferências",
      "campos": [
        {
          "id": "nome_do_obstetra",
          "tipo": "texto",
          "rotulo": "Nome do obstetra",
          "destino": "medico.obstetra"
        },
        {
          "id": "telefone_do_obstetra",
          "tipo": "texto",
          "rotulo": "Telefone do obstetra",
          "teclado": "telefone",
          "destino": "medico.obstetra"
        },
        {
          "id": "nome_do_pediatra",
          "tipo": "texto",
          "rotulo": "Nome do pediatra",
          "destino": "medico.pediatra",
          "ajuda": "Opcional aqui, obrigatório no último dia."
        },
        {
          "id": "telefone_do_pediatra",
          "tipo": "texto",
          "rotulo": "Telefone do pediatra",
          "teclado": "telefone",
          "destino": "medico.pediatra",
          "ajuda": "Opcional aqui, obrigatório no último dia."
        },
        {
          "id": "recomendacoes_pedidos_especiais",
          "tipo": "texto_longo",
          "rotulo": "Recomendações ou pedidos especiais",
          "destino": "consulta_prenatal.plano_cuidado"
        },
        {
          "id": "preferencia_de_periodo",
          "tipo": "multipla",
          "rotulo": "Preferência de período em ordem",
          "opcoes": [
            {
              "valor": "manha",
              "rotulo": "Manhã"
            },
            {
              "valor": "tarde",
              "rotulo": "Tarde"
            },
            {
              "valor": "noite_avaliar",
              "rotulo": "Noite"
            }
          ],
          "ordenada": true,
          "destino": "consulta_prenatal.periodo_preferido"
        }
      ]
    }
  ]
}$instrumento$::jsonb, false)
on conflict (codigo, versao) do nothing;
