-- =============================================================================
-- 0070_nts_por_mama.sql
--
-- Pedido da Camila (10/11): o escore de trauma mamilar (NTS) passa a ter um
-- valor para cada mama. O campo 2.7.nts do DOC 2 vira 2.7.nts_direita e
-- 2.7.nts_esquerda; cada um só aparece quando a lesão mamilar marcada inclui
-- aquele lado (Direita, Esquerda ou Ambas). Corte de alerta igual (>= 4).
--
-- Mexe só na definição v1-2026-09 já carregada (mesmo padrão da 0052),
-- no link de consulta do DOC 4 e no campo das regras PU-12 e AM-04.
-- Respostas antigas de teste com 2.7.nts ficam como estão (append-only).
-- Idempotente. Revisão humana antes de rodar no SQL Editor.
-- =============================================================================

begin;

-- 1. DOC 2: troca os campos do bloco 2.7
update public.instrumento i
   set definicao = pg_catalog.jsonb_set(
         i.definicao,
         array['blocos', (b.pos - 1)::text, 'campos'],
         $campos$[
  {
    "id": "lesao_mamilar",
    "tipo": "opcao_unica",
    "rotulo": "Apresenta lesão mamilar?",
    "opcoes": [
      {
        "valor": "nao",
        "rotulo": "Não"
      },
      {
        "valor": "direita",
        "rotulo": "Direita"
      },
      {
        "valor": "esquerda",
        "rotulo": "Esquerda"
      },
      {
        "valor": "ambas",
        "rotulo": "Ambas"
      }
    ],
    "obrigatorio": true
  },
  {
    "id": "nts_direita",
    "tipo": "escala",
    "rotulo": "Escore de trauma mamilar (NTS) mama direita",
    "min": 0,
    "max": 5,
    "ajuda": "Escala do DOC 4.",
    "alertas": [
      {
        "descricao": "escala DOC 4; Apêndice B: ≥ 4",
        "regras": [
          "PU-12",
          "AM-04"
        ],
        "severidade": "prioritario",
        "condicao": {
          "campo": "2.7.nts_direita",
          "operador": ">=",
          "valor": 4
        },
        "clinico": true
      }
    ],
    "obrigatorio": true,
    "aparece_se": {
      "alguma": [
        {
          "campo": "2.7.lesao_mamilar",
          "operador": "=",
          "valor": "direita"
        },
        {
          "campo": "2.7.lesao_mamilar",
          "operador": "=",
          "valor": "ambas"
        }
      ]
    }
  },
  {
    "id": "nts_esquerda",
    "tipo": "escala",
    "rotulo": "Escore de trauma mamilar (NTS) mama esquerda",
    "min": 0,
    "max": 5,
    "ajuda": "Escala do DOC 4.",
    "alertas": [
      {
        "descricao": "escala DOC 4; Apêndice B: ≥ 4",
        "regras": [
          "PU-12",
          "AM-04"
        ],
        "severidade": "prioritario",
        "condicao": {
          "campo": "2.7.nts_esquerda",
          "operador": ">=",
          "valor": 4
        },
        "clinico": true
      }
    ],
    "obrigatorio": true,
    "aparece_se": {
      "alguma": [
        {
          "campo": "2.7.lesao_mamilar",
          "operador": "=",
          "valor": "esquerda"
        },
        {
          "campo": "2.7.lesao_mamilar",
          "operador": "=",
          "valor": "ambas"
        }
      ]
    }
  },
  {
    "id": "interrupcao_adequada_succao",
    "tipo": "sim_nao",
    "rotulo": "Interrupção adequada da sucção",
    "obrigatorio": true
  }
]$campos$::jsonb)
  from (select j.id as instrumento_id, x.pos
          from public.instrumento j,
               pg_catalog.jsonb_array_elements(j.definicao -> 'blocos') with ordinality as x(bloco, pos)
         where j.codigo = 'DOC2_CHECKLIST' and x.bloco ->> 'id' = '2.7') b
 where i.id = b.instrumento_id and i.versao = 'v1-2026-09';

-- 2. DOC 4: a janela do NTS abre nos dois campos
update public.instrumento i
   set definicao = pg_catalog.jsonb_set(
         i.definicao,
         array['blocos', (b.pos - 1)::text, 'apoia_campo'],
         '"DOC2_CHECKLIST:2.7.nts_direita,2.7.nts_esquerda"'::jsonb)
  from (select j.id as instrumento_id, x.pos
          from public.instrumento j,
               pg_catalog.jsonb_array_elements(j.definicao -> 'blocos') with ordinality as x(bloco, pos)
         where j.codigo = 'DOC4_MAMADA' and x.bloco ->> 'id' = 'nts') b
 where i.id = b.instrumento_id;

-- 3. Regras PU-12 e AM-04 apontam para a mama direita e avaliam as duas
update public.regra_alerta
   set campo = '2.7.nts_direita',
       condicao = case when condicao is null then null
                       else '{"tipo":"ou","condicoes":[{"tipo":"comparacao","campo":"2.7.nts_direita","operador":"maior_igual","valor":4},{"tipo":"comparacao","campo":"2.7.nts_esquerda","operador":"maior_igual","valor":4}]}'::jsonb end
 where id in ('PU-12', 'AM-04') and campo = '2.7.nts';

commit;

-- Conferência: 2 campos NTS no DOC 2, link no DOC 4, 2 regras.
select f ->> 'id' as campo, f ->> 'rotulo' as rotulo
  from public.instrumento i,
       pg_catalog.jsonb_array_elements(i.definicao -> 'blocos') b,
       pg_catalog.jsonb_array_elements(b -> 'campos') f
 where i.codigo = 'DOC2_CHECKLIST' and b ->> 'id' = '2.7';
select b ->> 'apoia_campo' as link_doc4
  from public.instrumento i, pg_catalog.jsonb_array_elements(i.definicao -> 'blocos') b
 where i.codigo = 'DOC4_MAMADA' and b ->> 'id' = 'nts';
select id, campo from public.regra_alerta where id in ('PU-12', 'AM-04');
