import "server-only";

/**
 * [v4.9] Saídas estruturadas (`output_config.format`) dos três classificadores do
 * motor nativo. O formato é o dos prompts de `n8n/prompts/` (classificar-mensagem,
 * classificar-pedido, reescrever-resposta); as listas de valores são as das
 * funções puras que leem a saída (`ler-classificacao-*.js`, `resposta-agente.js`).
 * Valor fora da lista continua virando o fallback seguro dessas funções.
 */

export const ESQUEMA_CLASSIFICAR_MENSAGEM = {
  type: "object",
  properties: {
    tipo_contato: {
      type: "string",
      enum: [
        "lead",
        "cliente",
        "candidata",
        "fornecedor",
        "consultorio",
        "parceiro_medico",
        "outro",
      ],
    },
    saude: {
      type: "string",
      enum: ["nenhum", "pergunta_geral", "relato_sintoma", "urgencia"],
    },
    perda: { type: "boolean" },
    perda_temporalidade: {
      type: "string",
      enum: ["atual", "anterior", "incerta", "nenhuma"],
    },
    internacao: { type: "boolean" },
    saude_mental: { type: "boolean" },
    porque: { type: "string" },
  },
  required: [
    "tipo_contato",
    "saude",
    "perda",
    "perda_temporalidade",
    "internacao",
    "saude_mental",
    "porque",
  ],
  additionalProperties: false,
} as const;

export const ESQUEMA_CLASSIFICAR_PEDIDO = {
  type: "object",
  properties: {
    tipo: {
      type: "string",
      enum: [
        "contratar",
        "reuniao",
        "condicao_comercial",
        "cobertura_taxa",
        "reembolso_fiscal",
        "duvida_sem_resposta",
        "pediu_humano",
        "bebe_nasceu",
        "pos_venda_operacao",
        "reclamacao",
        "parceiro_medico",
        "outro",
        "nao_lead",
        "sem_aviso",
        "saude",
        "perda",
      ],
    },
    porque: { type: "string" },
  },
  required: ["tipo", "porque"],
  additionalProperties: false,
} as const;

export const ESQUEMA_REESCRITA = {
  type: "object",
  properties: {
    texto: { type: "string" },
    transferir: {
      anyOf: [
        {
          type: "string",
          enum: [
            "contratar",
            "reuniao",
            "condicao_comercial",
            "cobertura_taxa",
            "reembolso_fiscal",
            "duvida_sem_resposta",
            "pediu_humano",
            "bebe_nasceu",
            "pos_venda_operacao",
            "reclamacao",
            "parceiro_medico",
            "outro",
          ],
        },
        { type: "null" },
      ],
    },
  },
  required: ["texto", "transferir"],
  additionalProperties: false,
} as const;
