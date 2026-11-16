import "server-only";
import type { Json } from "@/lib/db/types";
import type {
  CampoExtracao,
  QuadroExtracao,
  StatusSugestao,
  SugestaoConfirmada,
  SugestaoExtracao,
  TranscricaoRepositorio,
} from "../tipos-transcricao";
import { rpcPendente, type ContextoSupabase } from "./comum";

/**
 * Transcrição e sugestões no Supabase (0077). As funções ainda não estão em
 * types.ts (a migration espera revisão humana), por isso `rpcPendente`: sem a
 * 0077 aplicada, a tela recebe "funcao_pendente" e segue sem a extração.
 */

const objeto = (v: Json | undefined): Record<string, Json | undefined> =>
  v && typeof v === "object" && !Array.isArray(v) ? v : {};
const lista = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : []);
const texto = (v: Json | undefined): string | null =>
  typeof v === "string" && v ? v : null;

const TIPOS = ["texto", "texto_longo", "data", "opcao_unica"] as const;
const STATUS = ["pendente", "confirmada", "corrigida", "descartada"] as const;

export function quadroDoBanco(valor: Json): QuadroExtracao {
  const r = objeto(valor);
  const campos: CampoExtracao[] = [];
  for (const item of lista(r.campos)) {
    const c = objeto(item);
    const tipo = TIPOS.find((t) => t === c.tipo);
    if (!tipo || typeof c.campo !== "string") continue;
    campos.push({
      campo: c.campo,
      bloco: String(c.bloco ?? ""),
      id: String(c.id ?? ""),
      rotulo: String(c.rotulo ?? c.campo),
      tipo,
      destino: texto(c.destino),
      opcoes: lista(c.opcoes).flatMap((o) => {
        const opcao = objeto(o);
        return typeof opcao.valor === "string"
          ? [
              {
                valor: opcao.valor,
                rotulo: String(opcao.rotulo ?? opcao.valor),
              },
            ]
          : [];
      }),
    });
  }
  const sugestoes: SugestaoExtracao[] = [];
  for (const item of lista(r.sugestoes)) {
    const s = objeto(item);
    const status: StatusSugestao | undefined = STATUS.find(
      (x) => x === s.status,
    );
    if (!status || typeof s.id !== "string" || typeof s.valor !== "string") {
      continue;
    }
    sugestoes.push({
      id: s.id,
      campo: String(s.campo ?? ""),
      valor: s.valor,
      trecho: texto(s.trecho),
      status,
      origem: s.origem === "prenatal" ? "prenatal" : "sessao",
      criadoEm: texto(s.criado_em),
      decididoEm: texto(s.decidido_em),
      sessaoVendaId: texto(s.sessao_venda_id),
      aplicadaEm: texto(s.aplicada_em),
      familiaAtualizadaEm: texto(s.familia_atualizada_em),
    });
  }
  return { ativa: r.ativa === true, campos, sugestoes };
}

export function criarTranscricaoSupabase({
  cliente,
}: ContextoSupabase): TranscricaoRepositorio {
  const origemArgs = (
    alvo:
      | { sessaoVendaId: string }
      | { consultaPrenatalId: string }
      | { familiaId: string },
  ) =>
    "sessaoVendaId" in alvo
      ? { sessao_venda_id: alvo.sessaoVendaId }
      : "consultaPrenatalId" in alvo
        ? { consulta_prenatal_id: alvo.consultaPrenatalId }
        : { familia_id: alvo.familiaId };

  return {
    async obterTranscricaoPrenatal(consultaId) {
      const r = await rpcPendente(cliente, "prenatal_transcricao", {
        consulta_id: consultaId,
      });
      if (!r) return null;
      const t = objeto(r);
      return {
        transcricao: texto(t.transcricao),
        origem: t.origem === "arquivo" ? "arquivo" : "colada",
        atualizadoEm: texto(t.atualizado_em),
      };
    },

    async registrarTranscricaoPrenatal(consultaId, transcricao, origem) {
      await rpcPendente(cliente, "registrar_transcricao_prenatal", {
        consulta_id: consultaId,
        transcricao: transcricao ?? undefined,
        origem,
      });
    },

    async sugestoes(alvo) {
      return quadroDoBanco(
        await rpcPendente(cliente, "sugestoes_extracao", origemArgs(alvo)),
      );
    },

    async registrarSugestoes(origem, sugestoes, modelo) {
      const r = objeto(
        await rpcPendente(cliente, "registrar_sugestoes_extracao", {
          ...origemArgs(origem),
          sugestoes,
          modelo: modelo ?? undefined,
        }),
      );
      return typeof r.quantidade === "number" ? r.quantidade : 0;
    },

    async decidirSugestao(sugestaoId, decisao) {
      await rpcPendente(cliente, "decidir_sugestao_extracao", {
        sugestao_id: sugestaoId,
        decisao,
      });
    },

    async confirmarNaSessao(sugestaoId, atualizarDpp) {
      const r = objeto(
        await rpcPendente(cliente, "confirmar_sugestao_sessao", {
          sugestao_id: sugestaoId,
          atualizar_dpp: atualizarDpp,
        }),
      );
      return { mudou: r.mudou === true };
    },

    async atualizarDppDaFamilia(sugestaoId) {
      const r = objeto(
        await rpcPendente(cliente, "atualizar_dpp_da_familia", {
          sugestao_id: sugestaoId,
        }),
      );
      return { mudou: r.mudou === true };
    },

    async confirmadasParaFicha(familiaId) {
      const itens: SugestaoConfirmada[] = [];
      for (const item of lista(
        await rpcPendente(cliente, "sugestoes_confirmadas_para_ficha", {
          familia_id: familiaId,
        }),
      )) {
        const s = objeto(item);
        if (
          typeof s.id === "string" &&
          typeof s.campo === "string" &&
          typeof s.valor === "string"
        ) {
          itens.push({ id: s.id, campo: s.campo, valor: s.valor });
        }
      }
      return itens;
    },

    async marcarAplicadas(familiaId, sugestaoIds) {
      if (sugestaoIds.length === 0) return;
      await rpcPendente(cliente, "marcar_sugestoes_aplicadas", {
        familia_id: familiaId,
        sugestao_ids: sugestaoIds,
      });
    },
  };
}
