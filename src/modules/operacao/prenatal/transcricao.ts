import "server-only";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type {
  SugestaoConfirmada,
  TranscricaoPrenatal,
} from "@/lib/dados/tipos-transcricao";
import {
  lerExtracaoTela,
  type ExtracaoTela,
} from "@/modules/crm/sessao-venda/dados";
import { exibicaoDaSugestao } from "@/modules/crm/sessao-venda/extracao";
import type { SugestaoDoCampo } from "./componentes/sugestao-transcricao";

/**
 * O que a tela da entrevista pré-natal precisa da transcrição (R6, ações 15
 * a 17): o texto da consulta, as sugestões desta reunião e as pendentes da
 * família (da sessão de orientação e da consulta), já prontas para aparecer
 * acima do campo. Cada leitura fica no log do banco.
 */
export interface TranscricaoPrenatalTela {
  /** Falso: o banco ainda não tem a transcrição; a entrevista segue igual. */
  disponivel: boolean;
  transcricao: TranscricaoPrenatal | null;
  reuniao: ExtracaoTela;
  doCampo: SugestaoDoCampo[];
  /**
   * [R6c] Confirmadas na conversa de orientação que esperam o DOC 1: a
   * entrevista as preenche, só em campo vazio, quando é aberta.
   */
  confirmadas: SugestaoConfirmada[];
}

/** Só as pendentes de campo ainda liberado viram destaque na entrevista. */
export function sugestoesDoCampo(extracao: ExtracaoTela): SugestaoDoCampo[] {
  const quadro = extracao.quadro;
  if (!quadro?.ativa) return [];
  const vistos = new Set<string>();
  const lista: SugestaoDoCampo[] = [];
  // A mais recente primeiro: a consulta pré-natal vem depois da sessão. As
  // outras pendentes do campo saem no banco quando esta é confirmada ou
  // corrigida (api.decidir_sugestao_extracao).
  for (const s of [...quadro.sugestoes].reverse()) {
    const campo = quadro.campos.find((c) => c.campo === s.campo);
    if (!campo || s.status !== "pendente" || vistos.has(s.campo)) continue;
    vistos.add(s.campo);
    lista.push({
      id: s.id,
      campo: s.campo,
      rotulo: campo.rotulo,
      valor: s.valor,
      exibicao: exibicaoDaSugestao(s.valor, campo),
      trecho: s.trecho,
      daConversa: s.origem === "sessao",
      destino: campo.destino ?? null,
    });
  }
  return lista;
}

export async function lerTranscricaoPrenatalTela(
  consultaId: string,
  familiaId: string,
  entrevistaAberta: boolean,
  /** Consulta ainda sem data: não há reunião, então nada dela é lido. */
  semData = false,
): Promise<TranscricaoPrenatalTela> {
  let disponivel = !semData;
  let transcricao: TranscricaoPrenatal | null = null;
  let reuniao: ExtracaoTela = { quadro: null, iaConfigurada: false };
  if (!semData) {
    try {
      const repos = await obterRepositorios();
      transcricao =
        await repos.transcricao.obterTranscricaoPrenatal(consultaId);
    } catch {
      disponivel = false;
    }
    reuniao = await lerExtracaoTela({ consultaPrenatalId: consultaId });
  }
  const doCampo = entrevistaAberta
    ? sugestoesDoCampo(await lerExtracaoTela({ familiaId }))
    : [];
  let confirmadas: SugestaoConfirmada[] = [];
  if (entrevistaAberta) {
    try {
      const repos = await obterRepositorios();
      confirmadas = await repos.transcricao.confirmadasParaFicha(familiaId);
    } catch {
      confirmadas = []; // sem a 0087 no banco, a entrevista abre igual
    }
  }
  return { disponivel, transcricao, reuniao, doCampo, confirmadas };
}
