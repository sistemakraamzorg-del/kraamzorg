"use server";

import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { modoDados } from "@/lib/dados/modo";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { criarMensageiro } from "@/lib/messaging";
import { pngValido } from "../arte-boas-vindas/png";
import {
  enviarParabens,
  naoSaiu,
  type PortaParabens,
  type ResultadoParabens,
} from "./envio-parabens";

/**
 * [v5 6.3, D-38] Parabéns pelo nascimento com o card da enfermeira designada,
 * sem toque de envio: a tela do Radar chama esta ação logo depois de a
 * coordenação registrar a designação (ou o nascimento, com a titular já
 * designada). O card é montado no aparelho e só passa pela memória do
 * servidor; a conversa guarda só a legenda.
 *
 * O banco decide tudo (0107): papel, AAL2, acesso à família, nascimento,
 * titular, tarefa dos parabéns ainda aberta, uma tentativa só, textos
 * aprovados, estado normal e a porta de saída. A mesma porta é conferida de
 * novo no instante de sair (invariante 3). Se nada sair, a tarefa da
 * coordenação continua aberta e o card segue na tela.
 */

async function portaSupabase(): Promise<PortaParabens> {
  const cliente = await criarClienteServidor();
  const obj = (v: unknown) =>
    v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const texto = (v: unknown) => (typeof v === "string" ? v : undefined);
  return {
    async preparar(familiaId) {
      const r = obj(
        await rpcPendente(cliente, "preparar_parabens_nascimento", {
          p_familia_id: familiaId,
        }),
      );
      return {
        enviar: r.enviar === true,
        motivo: texto(r.motivo),
        execucaoId: texto(r.execucao_id),
        telefone: texto(r.telefone),
        legenda: texto(r.legenda),
      };
    },
    async liberado(execucaoId) {
      const r = obj(
        await rpcPendente(cliente, "parabens_nascimento_liberado", {
          p_execucao_id: execucaoId,
        }),
      );
      return { pode: r.pode === true, motivo: texto(r.motivo) ?? "" };
    },
    async registrar(execucaoId, enviado, motivo) {
      await rpcPendente(cliente, "registrar_parabens_nascimento", {
        p_execucao_id: execucaoId,
        p_enviado: enviado,
        p_motivo: motivo,
      });
    },
  };
}

export async function acaoEnviarParabensNascimento(
  familiaId: string,
  imagemBase64: string,
): Promise<ResultadoParabens> {
  await exigirSessao("/radar");
  if (
    !z.uuid().safeParse(familiaId).success ||
    typeof imagemBase64 !== "string" ||
    !pngValido(imagemBase64)
  ) {
    return { enviado: false, aviso: null };
  }
  // ponytail: a demonstração não tem WhatsApp; a tarefa e o card bastam.
  if (modoDados() === "demonstracao") return naoSaiu("demonstracao");
  try {
    return await enviarParabens(
      familiaId,
      imagemBase64,
      await portaSupabase(),
      criarMensageiro("uazapi"),
    );
  } catch {
    return naoSaiu("erro_interno");
  }
}
