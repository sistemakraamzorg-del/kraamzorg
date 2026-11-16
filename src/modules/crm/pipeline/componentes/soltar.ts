import type { NumeroPipeline } from "@/lib/dados/tipos";
import type {
  EstagioP1,
  EstagioP2,
  EventoLinhaDoTempo,
} from "@/lib/dados/tipos";
import { destinosPermitidos } from "../estagios";

type Estagio = EstagioP1 | EstagioP2;

/** O que fazer quando um cartão é solto numa coluna. */
export type DecisaoSoltar =
  | { tipo: "nada" }
  | { tipo: "recusado"; motivo?: "volta_intercorrencia" }
  | { tipo: "mover"; para: Estagio }
  | { tipo: "perda" }
  | { tipo: "saida_intercorrencia"; para: Estagio };

/**
 * Decide o que o arraste significa, com a mesma regra do menu "Mover para":
 * só vale destino de `destinosPermitidos`; "perdido" abre a folha de motivo e
 * sair de intercorrência pede motivo. Quem barra de verdade é o banco.
 */
export function decidirSoltar(
  pipeline: NumeroPipeline,
  origem: Estagio | null,
  destino: Estagio,
): DecisaoSoltar {
  if (!origem || origem === destino) return { tipo: "nada" };
  const permitido = destinosPermitidos(pipeline, origem).some(
    (d) => d.estagio === destino,
  );
  if (!permitido) return { tipo: "recusado" };
  if (destino === "perdido") return { tipo: "perda" };
  if (origem === "intercorrencia")
    return { tipo: "saida_intercorrencia", para: destino };
  return { tipo: "mover", para: destino };
}

const PAUSAS: readonly string[] = ["intercorrencia", "suspenso"];

/**
 * Sair da intercorrência para este estágio é "voltar"? Mesma regra do banco
 * (0006, passo 4): é volta quando desse estágio se entra na pausa. Ir da
 * pausa para um encerramento (distrato, cancelado) não é volta.
 */
export function ehVoltaDaIntercorrencia(
  pipeline: NumeroPipeline,
  destino: Estagio,
): boolean {
  return destinosPermitidos(pipeline, destino).some(
    (d) => d.estagio === "intercorrencia",
  );
}

/**
 * Estágio em que a oportunidade estava antes de entrar na pausa, lido da
 * linha do tempo com a regra de `privado.transicionar` (0006, passo 4): o
 * "de" do evento mais recente que entrou numa pausa vindo de um estágio
 * comum. Nulo quando a linha do tempo não conta (família antiga, sem leitura).
 */
export function estagioAntesDaPausa(
  eventos: readonly EventoLinhaDoTempo[],
  maquina: "p1" | "p2",
  oportunidadeId: string,
): string | null {
  const entradas = eventos
    .filter((e) => {
      if (e.tipo !== "estagio") return false;
      const d = e.dados;
      if (typeof d !== "object" || d === null || Array.isArray(d)) return false;
      return (
        d.maquina === maquina &&
        d.entidade_id === oportunidadeId &&
        typeof d.de === "string" &&
        typeof d.para === "string" &&
        PAUSAS.includes(d.para) &&
        !PAUSAS.includes(d.de)
      );
    })
    .sort((a, b) => b.id - a.id);
  const dados = entradas[0]?.dados as { de: string } | undefined;
  return dados?.de ?? null;
}

/**
 * Soltar numa coluna que agrupa vários estágios (PRD 7.2 [v4.8]): vale o
 * primeiro estágio da coluna, na ordem dela, para onde o cartão pode ir.
 * Soltar na própria coluna não faz nada: dentro dela quem anda o estágio é o
 * contrato, a cobrança ou o menu "Mover para".
 *
 * Saindo de intercorrência a tabela aceita qualquer estágio, mas o banco só
 * aceita a volta ao estágio anterior. Com o anterior conhecido, o arraste só
 * vale na coluna que o contém e manda esse estágio; sem ele, coluna com mais
 * de uma volta possível é recusada em vez de chutar a primeira.
 */
export function decidirSoltarNaColuna(
  pipeline: NumeroPipeline,
  origem: Estagio | null,
  estagios: readonly Estagio[],
  anterior?: Estagio | null,
): DecisaoSoltar {
  if (!origem || estagios.includes(origem)) return { tipo: "nada" };
  if (origem === "intercorrencia") {
    const voltas = estagios.filter(
      (e) =>
        decidirSoltar(pipeline, origem, e).tipo === "saida_intercorrencia" &&
        ehVoltaDaIntercorrencia(pipeline, e),
    );
    if (voltas.length > 0 && anterior)
      return voltas.includes(anterior)
        ? { tipo: "saida_intercorrencia", para: anterior }
        : { tipo: "recusado", motivo: "volta_intercorrencia" };
    if (voltas.length > 1)
      return { tipo: "recusado", motivo: "volta_intercorrencia" };
  }
  for (const estagio of estagios) {
    const decisao = decidirSoltar(pipeline, origem, estagio);
    if (decisao.tipo !== "recusado") return decisao;
  }
  return { tipo: "recusado" };
}
