import "server-only";
import { motivoDaConfig } from "./config";
import { bancoAgente, bancoAgenteConfigurado } from "./banco";
import { criarDepMotor, logDoMotor } from "./ambiente";
import type { BancoAgente } from "./contratos";
import { chamarNo } from "./no";
import { processarConversa } from "./pipeline";
import type { DepMotor, EventoDeLog } from "./tipos";
import { limitarTexto, mascararDocumentos } from "../../../n8n/src/code/mascarar-documentos.js";

/**
 * [v4.9] Varredura das entradas sem processamento (PRD 11.15): nenhuma mensagem de
 * família se perde. A rota `/api/agente/varredura` (CRON_SECRET) chama isto a cada
 * poucos minutos (o `pg_cron` é da frente de proativos). `agente.conversas_sem_resposta`
 * devolve só ids; cada conversa roda o MESMO pipeline do webhook, a partir de
 * `(conversa_id, mensagem_id)`, sem esperar o agrupamento (a mensagem já é antiga).
 *
 * Só varre com `parametro.agente_motor = 'nativo'`: com `'n8n'`, nada aqui roda.
 */

export interface ResultadoDaVarredura {
  motor: "n8n" | "nativo";
  encontradas: number;
  processadas: number;
  puladas: number;
  motivo?: string;
}

export interface DepVarredura {
  banco: () => BancoAgente;
  bancoConfigurado: () => boolean;
  montarDep: (banco: BancoAgente) => Promise<DepMotor>;
  log: EventoDeLog;
  /** Quantas conversas em paralelo. */
  paralelismo: number;
  /** Depois deste tempo (ms) não começa conversa nova; as que sobram ficam para a próxima rodada. */
  orcamentoMs: number;
  relogio: () => number;
}

export const depDaVarredura: DepVarredura = {
  banco: bancoAgente,
  bancoConfigurado: bancoAgenteConfigurado,
  montarDep: (banco) => criarDepMotor(banco),
  log: logDoMotor,
  paralelismo: 3,
  orcamentoMs: 200_000,
  relogio: () => Date.now(),
};

interface ItemDaVarredura {
  conversa_id: string;
  mensagem_id: string;
  tipo: string;
  wa_message_id: string | null;
  audio_falhou: boolean;
}

export async function executarVarredura(
  dep: DepVarredura = depDaVarredura,
): Promise<ResultadoDaVarredura> {
  if (!dep.bancoConfigurado()) {
    dep.log("varredura_sem_banco");
    return { motor: "n8n", encontradas: 0, processadas: 0, puladas: 0, motivo: "banco_nao_configurado" };
  }
  const banco = dep.banco();
  let depMotor: DepMotor;
  try {
    depMotor = await dep.montarDep(banco);
  } catch (erro) {
    // A mensagem de ErroConfigMotor só lista nomes de campos, nunca valores.
    dep.log("varredura_config_indisponivel", { nivel: "erro", erro: motivoDaConfig(erro) });
    return { motor: "n8n", encontradas: 0, processadas: 0, puladas: 0, motivo: "config_indisponivel" };
  }
  if (depMotor.config.motor !== "nativo") {
    return { motor: "n8n", encontradas: 0, processadas: 0, puladas: 0, motivo: "motor_n8n" };
  }

  const lista = await chamarNo(banco, "conversas_sem_resposta", []);
  const itens: ItemDaVarredura[] =
    "resultado" in lista && Array.isArray((lista.resultado as { itens?: unknown }).itens)
      ? ((lista.resultado as { itens: ItemDaVarredura[] }).itens)
      : [];

  const inicio = dep.relogio();
  let proximo = 0;
  let processadas = 0;
  const trabalhador = async () => {
    for (;;) {
      if (dep.relogio() - inicio > dep.orcamentoMs) return;
      const item = itens[proximo];
      proximo += 1;
      if (!item) return;
      try {
        let audioFalhou = item.audio_falhou === true;
        if (audioFalhou && item.tipo === "audio" && item.wa_message_id) {
          // Áudio que ficou sem transcrição: tenta de novo antes de desistir.
          const { texto } = await depMotor.whatsapp.transcreverAudio(item.wa_message_id);
          const limpo = texto ? mascararDocumentos(limitarTexto(texto)) : "";
          if (limpo) {
            await chamarNo(banco, "registrar_transcricao", [item.wa_message_id, limpo]);
            audioFalhou = false;
          }
        }
        await processarConversa(depMotor, {
          conversaId: item.conversa_id,
          mensagemId: item.mensagem_id,
          audioFalhou,
          esperarAgrupamento: false,
        });
        processadas += 1;
      } catch {
        dep.log("varredura_conversa_falhou", { conversa_id: item.conversa_id });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, dep.paralelismo) }, trabalhador));

  return {
    motor: "nativo",
    encontradas: itens.length,
    processadas,
    puladas: itens.length - processadas,
  };
}
