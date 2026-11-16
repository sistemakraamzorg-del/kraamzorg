import "server-only";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { modoDados } from "@/lib/dados/modo";
import { notificacaoOkDemonstracao } from "../repositorio";
import { ROTULO_MOTIVO_HANDOFF } from "../tipos";
import type { TransferenciaTela } from "../tipos";

/**
 * Telefone do plantão (`parametro.plantao_telefones`, PRD 6.8), para
 * "Ligar para a coordenação" quando a transferência não é do papel de
 * quem vê (crítica do CRM, P0 item 4). [v4.5] `plantao_telefones` é
 * parâmetro do agente (`parametro.restrito`): nenhum papel do app o lê, então
 * a função devolve null e o cartão não mostra o link `tel:`. O telefone do
 * plantão segue com a equipe de implantação.
 */
export async function obterTelefonePlantao(): Promise<string | null> {
  try {
    const { configuracoes } = await obterRepositorios();
    const parametro = await configuracoes.lerParametro("plantao_telefones");
    const valor = parametro?.valor;
    if (Array.isArray(valor) && typeof valor[0] === "string") {
      return valor[0];
    }
    return null;
  } catch {
    return null;
  }
}

/**
 * Fila de transferências por prioridade e prazo (P27 item 2, PRD 11.4;
 * protótipo `comercial-inicio.html`, seção "Transferências da Isadora"). A
 * ordenação já vem de `AgenteRepositorio.listarTransferencias` (prioridade,
 * depois prazo); esta função só junta o rótulo do motivo e, na
 * demonstração, o estado do aviso ao grupo que a base não guarda por
 * transferência (loja-extra.ts).
 */
export async function listarFilaTela(): Promise<TransferenciaTela[]> {
  const { agente } = await obterRepositorios();
  const transferencias = await agente.listarTransferencias({
    status: ["aberto", "assumido"],
  });

  return transferencias.map((t) => ({
    ...t,
    motivoRotulo: ROTULO_MOTIVO_HANDOFF[t.motivo],
    notificacaoOk:
      modoDados() === "demonstracao"
        ? (notificacaoOkDemonstracao(t.id) ?? t.notificacaoOk)
        : t.notificacaoOk,
  }));
}
