import "server-only";
import { motivoDaConfig } from "./config";
import { bancoAgente, bancoAgenteConfigurado } from "./banco";
import { criarDepMotor, logDoMotor } from "./ambiente";
import type { BancoAgente } from "./contratos";
import { chamarNo } from "./no";
import { PRAZO_EXECUCAO_MS, avisarEsgotada, processarConversa } from "./pipeline";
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
  /** [revisão 2, achado 37] Esgotou as tentativas: a equipe é avisada, sem modelo. */
  esgotada?: boolean;
  wa_jid?: string | null;
  telefone?: string | null;
  alerta_pendente?: boolean;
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

  // [revisão 2, achado 36] O relógio da rodada começa antes da lista: o prazo de cada entrada desconta isto.
  const inicio = dep.relogio();
  const lista = await chamarNo(banco, "conversas_sem_resposta", []);
  // [revisão 2, achado 41] Lista que não se leu não é "nada a fazer": a varredura fica cega sem aviso.
  const bruto = "resultado" in lista ? (lista.resultado as { ok?: unknown; itens?: unknown } | null) : null;
  if (bruto?.ok !== true || !Array.isArray(bruto.itens)) {
    dep.log("varredura_lista_falhou", { nivel: "erro" });
    return { motor: "nativo", encontradas: 0, processadas: 0, puladas: 0, motivo: "lista_indisponivel" };
  }
  const itens = bruto.itens as ItemDaVarredura[];
  // [revisão 2, achado do motor] Alerta de saúde pendente vai primeiro: a margem do modelo não o segura.
  itens.sort((a, b) => Number(b.alerta_pendente === true) - Number(a.alerta_pendente === true));

  let proximo = 0;
  let processadas = 0;
  const trabalhador = async () => {
    for (;;) {
      if (dep.relogio() - inicio > dep.orcamentoMs) return;
      const item = itens[proximo];
      proximo += 1;
      if (!item) return;
      try {
        // [revisão 2, achado 37] Tentativas esgotadas: a equipe é avisada, nenhum modelo roda.
        if (item.esgotada === true) {
          if (await avisarEsgotada(depMotor, item)) processadas += 1;
          continue;
        }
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
        const execucao = await processarConversa(depMotor, {
          conversaId: item.conversa_id,
          mensagemId: item.mensagem_id,
          audioFalhou,
          esperarAgrupamento: false,
          // O prazo da entrada é o da rodada: o que já passou desde o começo sai do orçamento.
          orcamentoRestanteMs: Math.max(0, PRAZO_EXECUCAO_MS - (dep.relogio() - inicio)),
        });
        // Conta como processada só o que terminou bem; o resto segue na fila.
        if (execucao.ok) processadas += 1;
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
