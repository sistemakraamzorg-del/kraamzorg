import "server-only";
import { novoResumo, texto, type DepsProativos, type Estado, type ResumoLote } from "./tipos";

/**
 * [0100, D-37] Primeira mensagem da Isadora ao lead do formulário do site que
 * não escreveu no WhatsApp. Roda na rodada do follow-up (a cada 30 minutos).
 *
 * O banco escolhe quem recebe, já marca cada item como "enviando" (marco: o
 * que parar no meio vira tarefa e nunca reenvia) e devolve o texto aprovado
 * `isadora_lead_site` pronto; aqui não há modelo de linguagem. Imediatamente
 * antes de sair, `pode_enviar` reconsulta freio, pausa, modo e janela. Todo
 * item reservado é fechado com `fechar_lead_site`, saia ou não.
 */
export async function processarLeadsSite(deps: DepsProativos): Promise<ResumoLote> {
  const resumo = novoResumo();
  let bruto: Estado;
  try {
    bruto = await deps.banco.chamar<Estado>("leads_site_devidos", []);
  } catch {
    resumo.erros += 1;
    deps.log?.("leads_site_devidos_falhou");
    return resumo;
  }
  const itens = Array.isArray(bruto?.itens) ? (bruto.itens as Estado[]) : [];

  for (const item of itens) {
    resumo.devidos += 1;
    const id = texto(item.site_lead_id);
    const conversaId = texto(item.conversa_id);
    let saiu = false;
    let motivo: string | null = null;
    try {
      const pode = await deps.banco.chamar<Estado>("pode_enviar", [conversaId, "conteudo", null]);
      if (pode?.pode !== true) {
        motivo = texto(pode?.motivo) || "pode_enviar_negou";
      } else {
        const jid = texto(item.wa_jid);
        const enviados = await deps.enviar({
          conversaId,
          jid,
          numero: jid.split("@")[0] ?? jid,
          texto: texto(item.texto),
          tipo: "conteudo",
          telefone: texto(item.telefone),
        });
        saiu = enviados.some((e) => e.ok);
        if (!saiu) motivo = "envio_falhou";
      }
    } catch {
      motivo = "erro_inesperado";
      resumo.erros += 1;
    }

    try {
      await deps.banco.chamar("fechar_lead_site", [id, saiu, motivo]);
    } catch {
      // Sem o fechamento a reserva expira em tarefa (nunca reenvia).
      resumo.erros += 1;
      deps.log?.("fechar_lead_site_falhou", { site_lead_id: id, saiu });
    }
    if (saiu) resumo.enviados += 1;
    else {
      resumo.naoEnviados += 1;
      deps.log?.("lead_site_nao_saiu", { site_lead_id: id, motivo });
    }
  }
  return resumo;
}
