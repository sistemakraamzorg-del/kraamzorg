import type { EstagioP2 } from "@/lib/dados/tipos";
import { ORDEM_P2, ROTULO_ESTAGIO_P2 } from "./estagios";

/**
 * Colunas de exibição do quadro "Venda e pré-atendimento" (Revisão 2 da
 * interface, PRD 7.2 [v4.8], D-24). A tela agrupa estágios em colunas; o
 * enum, a máquina de estado e `privado.transicionar` não mudam por causa
 * disso. A ordem, o rótulo e o que aparece vêm de `parametro.pipeline_colunas`
 * (0071b), que a diretoria ajusta em Configurações.
 *
 * Sem `server-only`: o quadro, o cartão e o editor usam no navegador.
 */

/** Uma coluna como está gravada no parâmetro. O primeiro estágio a identifica. */
export interface ColunaConfig {
  estagios: EstagioP2[];
  /** Sem rótulo, vale o nome do primeiro estágio. */
  rotulo?: string;
  visivel: boolean;
}

/** Chave do parâmetro (PRD 6.8). */
export const CHAVE_PIPELINE_COLUNAS = "pipeline_colunas";

/**
 * Padrão do PRD 7.2, usado quando o parâmetro não existe e no botão "Voltar
 * ao padrão". É o mesmo valor que a 0071b grava (o teste confere os dois).
 * Achatado, dá exatamente `ORDEM_P2`.
 */
export const COLUNAS_P2_PADRAO: readonly ColunaConfig[] = [
  { estagios: ["proposta_enviada"], rotulo: "Proposta enviada", visivel: true },
  { estagios: ["em_negociacao"], rotulo: "Negociação", visivel: true },
  { estagios: ["ganho"], rotulo: "Pedido de venda", visivel: true },
  {
    estagios: [
      "contrato_gerado",
      "aguardando_assinatura",
      "assinado",
      "cobranca_gerada",
    ],
    rotulo: "Aguardando assinatura e pagamento",
    visivel: true,
  },
  {
    estagios: ["pagamento_confirmado"],
    rotulo: "Venda realizada",
    visivel: true,
  },
  {
    estagios: ["nota_fiscal_emitida"],
    rotulo: "Nota fiscal emitida",
    visivel: true,
  },
  {
    estagios: ["aguardando_consulta_prenatal"],
    rotulo: "Aguardando consulta pré-natal",
    visivel: true,
  },
  {
    estagios: ["consulta_prenatal_agendada"],
    rotulo: "Consulta pré-natal agendada",
    visivel: true,
  },
  {
    estagios: ["consulta_realizada", "aguardando_nascimento"],
    rotulo: "Consulta realizada",
    visivel: true,
  },
  { estagios: ["bebe_nasceu"], rotulo: "Bebê nasceu", visivel: true },
  {
    estagios: ["enfermeira_designada", "aguardando_alta"],
    rotulo: "Enfermeira designada",
    visivel: true,
  },
  {
    estagios: ["atendimento_liberado"],
    rotulo: "Atendimento liberado",
    visivel: true,
  },
  { estagios: ["intercorrencia"], rotulo: "Intercorrência", visivel: true },
  // sem rótulo: o nome desse estágio ainda espera confirmação (rotulos-a-confirmar)
  { estagios: ["perdido"], visivel: true },
  { estagios: ["cancelado"], rotulo: "Cancelado", visivel: true },
  { estagios: ["distrato"], rotulo: "Distrato", visivel: true },
];

const ESTAGIOS_VALIDOS: ReadonlySet<string> = new Set(ORDEM_P2);

function copiar(colunas: readonly ColunaConfig[]): ColunaConfig[] {
  return colunas.map((c) => ({ ...c, estagios: [...c.estagios] }));
}

export function rotuloColuna(coluna: ColunaConfig): string {
  return coluna.rotulo || ROTULO_ESTAGIO_P2[coluna.estagios[0]!];
}

/**
 * Conserta o valor do parâmetro antes de qualquer uso, na leitura e na
 * gravação (PRD 6.8: a tela nunca cria estágio e nunca deixa estágio sem
 * coluna). Estágio desconhecido sai; repetido fica na primeira coluna em que
 * apareceu; coluna que ficou vazia some; estágio que faltou volta para junto
 * dos vizinhos do padrão ou, sem vizinho, para depois do estágio anterior.
 * Valor que não é lista devolve o padrão.
 */
export function normalizarColunasP2(valor: unknown): ColunaConfig[] {
  if (!Array.isArray(valor)) return copiar(COLUNAS_P2_PADRAO);

  const vistos = new Set<string>();
  const colunas: ColunaConfig[] = [];
  for (const item of valor) {
    if (typeof item !== "object" || item === null) continue;
    const bruto = item as Record<string, unknown>;
    if (!Array.isArray(bruto.estagios)) continue;
    const estagios: EstagioP2[] = [];
    for (const e of bruto.estagios) {
      if (typeof e !== "string" || !ESTAGIOS_VALIDOS.has(e) || vistos.has(e))
        continue;
      vistos.add(e);
      estagios.push(e as EstagioP2);
    }
    if (estagios.length === 0) continue;
    const rotulo =
      typeof bruto.rotulo === "string" && bruto.rotulo.trim()
        ? bruto.rotulo.trim()
        : undefined;
    colunas.push({
      estagios,
      ...(rotulo ? { rotulo } : {}),
      visivel: bruto.visivel !== false,
    });
  }

  for (const faltou of ORDEM_P2) {
    if (vistos.has(faltou)) continue;
    vistos.add(faltou);
    const padrao = COLUNAS_P2_PADRAO.find((c) => c.estagios.includes(faltou))!;
    const vizinha = colunas.find((c) =>
      c.estagios.some((e) => padrao.estagios.includes(e)),
    );
    if (vizinha) {
      vizinha.estagios.push(faltou);
      continue;
    }
    const nova: ColunaConfig = {
      estagios: [faltou],
      ...(padrao.rotulo && padrao.estagios[0] === faltou
        ? { rotulo: padrao.rotulo }
        : {}),
      visivel: true,
    };
    // depois da coluna do estágio que vem antes na ordem do funil
    let posicao = 0;
    for (let i = ORDEM_P2.indexOf(faltou) - 1; i >= 0; i--) {
      const anterior = colunas.findIndex((c) =>
        c.estagios.includes(ORDEM_P2[i]!),
      );
      if (anterior >= 0) {
        posicao = anterior + 1;
        break;
      }
    }
    colunas.splice(posicao, 0, nova);
  }
  return colunas;
}

/**
 * Nome do próprio estágio, para o cartão que está numa coluna que junta
 * vários e cujo estágio não é o que dá nome à coluna ("Aguardando alta"
 * dentro de "Enfermeira designada"). É o estágio como ele é, que quem vê o
 * quadro já lê; nunca um fato deduzido dele. Coluna de um estágio só: nulo.
 */
export function etapaDentroDaColuna(
  estagio: EstagioP2 | null,
  estagiosDaColuna: readonly EstagioP2[],
  rotuloDaColuna: string,
): string | null {
  if (!estagio || estagiosDaColuna.length < 2) return null;
  const rotulo = ROTULO_ESTAGIO_P2[estagio];
  return rotulo === rotuloDaColuna ? null : rotulo;
}

/** Posição da coluna do estágio (para ordenar Lista e Tabela como o Kanban). */
export function indiceDaColuna(
  colunas: readonly ColunaConfig[],
  estagio: EstagioP2 | null,
): number {
  return estagio ? colunas.findIndex((c) => c.estagios.includes(estagio)) : -1;
}

/** Troca a coluna de lugar com a vizinha; fora da borda, devolve igual. */
export function moverColuna(
  colunas: readonly ColunaConfig[],
  indice: number,
  direcao: -1 | 1,
): ColunaConfig[] {
  const destino = indice + direcao;
  const lista = copiar(colunas);
  if (indice < 0 || indice >= lista.length) return lista;
  if (destino < 0 || destino >= lista.length) return lista;
  [lista[indice], lista[destino]] = [lista[destino]!, lista[indice]!];
  return lista;
}

/**
 * Do fechamento em diante (PRD 7.2 [v4.8]): o cartão não mostra a nota do
 * lead e mostra a idade gestacional em destaque. Os desvios ficam como estão.
 */
const DEPOIS_DO_FECHAMENTO: ReadonlySet<string> = new Set<EstagioP2>([
  "pagamento_confirmado",
  "nota_fiscal_emitida",
  "aguardando_consulta_prenatal",
  "consulta_prenatal_agendada",
  "consulta_realizada",
  "aguardando_nascimento",
  "bebe_nasceu",
  "enfermeira_designada",
  "aguardando_alta",
  "atendimento_liberado",
]);

export function depoisDoFechamento(estagio: EstagioP2 | null): boolean {
  return estagio !== null && DEPOIS_DO_FECHAMENTO.has(estagio);
}

/**
 * Estágios em que o contrato e o pagamento ainda podem estar pendentes: o
 * cartão leva as etiquetas. Vale pelo estágio do cartão, não pela coluna, para
 * continuar certo se a diretoria reagrupar as colunas.
 */
const COM_PENDENCIA_DE_VENDA: ReadonlySet<string> = new Set<EstagioP2>([
  "contrato_gerado",
  "aguardando_assinatura",
  "assinado",
  "cobranca_gerada",
]);

export function temPendenciaDeVenda(estagio: EstagioP2 | null): boolean {
  return estagio !== null && COM_PENDENCIA_DE_VENDA.has(estagio);
}

/** Os dois fatos, lidos de `contrato.status` e `cobranca.status` (nunca do estágio). */
export interface PendenciasVenda {
  contratoAssinado: boolean;
  pagamentoConfirmado: boolean;
}

export interface EtiquetaPendencia {
  texto: string;
  variante: "sucesso" | "aviso";
}

/** As duas etiquetas do cartão: uma da assinatura, outra do pagamento. */
export function etiquetasDePendencia(
  pendencias: PendenciasVenda,
): EtiquetaPendencia[] {
  return [
    pendencias.contratoAssinado
      ? { texto: "Contrato assinado", variante: "sucesso" }
      : { texto: "Assinatura pendente", variante: "aviso" },
    pendencias.pagamentoConfirmado
      ? { texto: "Pagamento confirmado", variante: "sucesso" }
      : { texto: "Pagamento pendente", variante: "aviso" },
  ];
}
