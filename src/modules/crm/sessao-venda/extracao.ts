import { z } from "zod";
import type {
  CampoExtracao,
  SugestaoNova,
} from "@/lib/dados/tipos-transcricao";
import { normalizarParaBusca, trechoConfere } from "./resumo";

/**
 * Extração de dados da transcrição (R6, ações 16 e 17; PRD 6.3, D-30). O que
 * a IA devolve passa por aqui antes de virar sugestão, e sugestão nunca é a
 * ficha: uma pessoa confirma cada uma. As regras, todas verificáveis:
 *
 * - só campo da lista que o banco entregou (parametro cruzado com o DOC 1
 *   aprovado). A idade gestacional nunca passa, nem que alguém a ponha na
 *   lista: ela é calculada pela DPP e não é gravada;
 * - cada valor precisa de um trecho copiado da transcrição, e o trecho
 *   precisa estar lá de fato;
 * - data só em AAAA-MM-DD e que exista no calendário; opção só entre as do
 *   instrumento;
 * - uma sugestão por campo (a primeira que conferir).
 */

const esquemaSaida = z.object({
  sugestoes: z.array(
    z.object({
      campo: z.string(),
      valor: z.string(),
      trecho: z.string(),
    }),
  ),
});

export interface ExtracaoVerificada {
  sugestoes: SugestaoNova[];
  /** Quantas a IA propôs e não passaram na conferência. */
  descartadas: number;
}

const VALOR_MAXIMO = 500;

/** A idade gestacional nunca é sugerida nem gravada (CLAUDE.md, PRD 6.10 item 7). */
export function ehIdadeGestacional(campo: string): boolean {
  return /idade_gestacional|(^|[._])ig($|[._])/.test(campo.toLowerCase());
}

function dataExiste(valor: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const data = new Date(`${valor}T00:00:00Z`);
  return (
    !Number.isNaN(data.getTime()) && data.toISOString().slice(0, 10) === valor
  );
}

/** Aceita o valor ou o rótulo da opção, sem acento nem caixa; devolve o valor do instrumento. */
function opcaoDoInstrumento(
  campo: CampoExtracao,
  valor: string,
): string | null {
  const alvo = normalizarParaBusca(valor);
  const achada = campo.opcoes.find(
    (o) =>
      o.valor === valor ||
      normalizarParaBusca(o.valor) === alvo ||
      normalizarParaBusca(o.rotulo) === alvo,
  );
  return achada?.valor ?? null;
}

export function verificarExtracao(
  saida: unknown,
  transcricao: string,
  campos: CampoExtracao[],
): ExtracaoVerificada {
  const lida = esquemaSaida.safeParse(saida);
  if (!lida.success) return { sugestoes: [], descartadas: 0 };

  const base = normalizarParaBusca(transcricao);
  const aceitas = new Map<string, SugestaoNova>();
  let descartadas = 0;

  for (const bruta of lida.data.sugestoes) {
    const campo = campos.find((c) => c.campo === bruta.campo);
    const texto = bruta.valor.replace(/\s+/g, " ").trim();
    const trecho = bruta.trecho.trim();
    let valor: string | null = texto || null;
    if (campo?.tipo === "data") valor = dataExiste(texto) ? texto : null;
    if (campo?.tipo === "opcao_unica") {
      valor = opcaoDoInstrumento(campo, texto);
    }
    if (
      !campo ||
      ehIdadeGestacional(campo.campo) ||
      !valor ||
      valor.length > VALOR_MAXIMO ||
      !trechoConfere(trecho, base) ||
      aceitas.has(campo.campo)
    ) {
      descartadas += 1;
      continue;
    }
    aceitas.set(campo.campo, {
      campo: campo.campo,
      valor,
      trecho: trecho.slice(0, VALOR_MAXIMO),
    });
  }
  return { sugestoes: [...aceitas.values()], descartadas };
}

/** JSON Schema da saída estruturada: só os campos permitidos cabem em "campo". */
export function esquemaJsonExtracao(campos: CampoExtracao[]) {
  return {
    type: "object",
    properties: {
      sugestoes: {
        type: "array",
        items: {
          type: "object",
          properties: {
            campo: { type: "string", enum: campos.map((c) => c.campo) },
            valor: { type: "string" },
            trecho: { type: "string" },
          },
          required: ["campo", "valor", "trecho"],
          additionalProperties: false,
        },
      },
    },
    required: ["sugestoes"],
    additionalProperties: false,
  } as const;
}

/** A lista de campos entra no pedido a partir do instrumento, nunca do código. */
export function instrucaoDosCampos(campos: CampoExtracao[]): string {
  const linhas = campos
    .filter((c) => !ehIdadeGestacional(c.campo))
    .map((c) => {
      if (c.tipo === "data") {
        return `- ${c.campo}: ${c.rotulo}. Data no formato AAAA-MM-DD.`;
      }
      if (c.tipo === "opcao_unica") {
        const opcoes = c.opcoes
          .map((o) => `${o.valor} (${o.rotulo})`)
          .join("; ");
        return `- ${c.campo}: ${c.rotulo}. Uma destas opções, pelo código: ${opcoes}.`;
      }
      return `- ${c.campo}: ${c.rotulo}. Texto curto, como foi dito.`;
    });
  return `Campos que você pode sugerir:\n${linhas.join("\n")}`;
}

/** Como o valor aparece na tela: data em dd/mm/aaaa, opção pelo rótulo. */
export function exibicaoDaSugestao(
  valor: string,
  campo: CampoExtracao | undefined,
): string {
  if (campo?.tipo === "data" && dataExiste(valor)) {
    const [ano, mes, dia] = valor.split("-");
    return `${dia}/${mes}/${ano}`;
  }
  if (campo?.tipo === "opcao_unica") {
    return campo.opcoes.find((o) => o.valor === valor)?.rotulo ?? valor;
  }
  return valor;
}
