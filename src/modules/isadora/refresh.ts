import "server-only";
import { after } from "next/server";
import { bancoAgente, bancoAgenteConfigurado } from "./banco";
import { criarDepMotor, logDoMotor } from "./ambiente";
import type { BancoAgente } from "./contratos";
import { processarConversa } from "./pipeline";
import type { DepMotor, EventoDeLog } from "./tipos";

/**
 * [0104, v5 7.6] Refresh da Isadora: logo depois de "Devolver à Isadora", ela
 * responde a última fala da família que ficou sem resposta durante a trava,
 * sem recomeçar a conversa (o prompt já cumprimenta só na primeira resposta do
 * dia). O banco decide se há fala para reabrir (agente.reabrir_para_refresh):
 * equipe que já respondeu, fala fora da janela ou execução viva não reabrem.
 * O pipeline é o mesmo do webhook, com freio, pausa, modo e filtro de saúde.
 */

export interface DepRefresh {
  banco: () => BancoAgente;
  bancoConfigurado: () => boolean;
  montarDep: (banco: BancoAgente) => Promise<DepMotor>;
  agendar: (tarefa: () => Promise<void>) => void;
  log: EventoDeLog;
}

const depPadrao: DepRefresh = {
  banco: () => bancoAgente(),
  bancoConfigurado: bancoAgenteConfigurado,
  montarDep: (banco) => criarDepMotor(banco),
  agendar: (tarefa) => after(tarefa),
  log: logDoMotor,
};

export type ResultadoRefresh = "vai_responder" | "sem_fala_pendente" | "indisponivel";

export async function refrescarIsadora(conversaId: string, dep: DepRefresh = depPadrao): Promise<ResultadoRefresh> {
  if (!dep.bancoConfigurado()) return "indisponivel";
  const banco = dep.banco();
  try {
    const motor = await banco.chamar<{ motor?: string }>("config_motor", []);
    if (motor?.motor !== "nativo") return "indisponivel";
    const r = await banco.chamar<{ ok?: boolean; mensagem_id?: string | null; motivo?: string | null }>(
      "reabrir_para_refresh",
      [conversaId],
    );
    if (r?.ok !== true) {
      dep.log("refresh_falhou", { nivel: "erro", conversa_id: conversaId });
      return "indisponivel";
    }
    const mensagemId = r.mensagem_id;
    if (!mensagemId) {
      dep.log("refresh_sem_fala", { conversa_id: conversaId, motivo: r.motivo ?? null });
      return "sem_fala_pendente";
    }
    dep.agendar(async () => {
      try {
        const depMotor = await dep.montarDep(banco);
        await processarConversa(depMotor, { conversaId, mensagemId, esperarAgrupamento: false });
        dep.log("refresh_processado", { conversa_id: conversaId });
      } catch {
        // A fala segue pendente: a varredura a retoma na próxima rodada.
        dep.log("refresh_execucao_falhou", { nivel: "erro", conversa_id: conversaId });
      }
    });
    return "vai_responder";
  } catch {
    dep.log("refresh_falhou", { nivel: "erro", conversa_id: conversaId });
    return "indisponivel";
  }
}
