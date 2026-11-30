import "server-only";
import type { DepMotor } from "./tipos";

/**
 * [0099] Toda parada da Isadora fica registrada (agente.parada) e, na fase de
 * testes, vira aviso no grupo da equipe com o motivo. O banco decide o motivo,
 * o texto e se avisa (sem repetir o mesmo motivo na janela). Nunca lança e
 * nunca roda antes do filtro de saúde: quem chama já passou dele.
 */
export async function avisarParada(
  dep: DepMotor,
  conversaId: string,
  ponto: string,
  detalhe: Record<string, unknown> = {},
): Promise<void> {
  try {
    const r = await dep.banco.chamar<{
      ok?: boolean;
      motivo?: string;
      avisar?: boolean;
      grupo_jid?: string | null;
      mensagem?: string | null;
    }>("registrar_parada", [conversaId, ponto, detalhe]);
    if (r?.ok !== true) {
      dep.log("parada_nao_registrada", { nivel: "erro", conversa_id: conversaId, ponto });
      return;
    }
    dep.log("parada", { conversa_id: conversaId, ponto, motivo: r.motivo, avisar: r.avisar === true });
    if (r.avisar === true && r.grupo_jid && r.mensagem) {
      const envio = await dep.whatsapp.texto(r.grupo_jid, r.mensagem);
      if (!envio.ok) dep.log("parada_aviso_falhou", { nivel: "erro", conversa_id: conversaId });
    }
  } catch {
    dep.log("parada_aviso_falhou", { nivel: "erro", conversa_id: conversaId, ponto });
  }
}
