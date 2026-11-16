import "server-only";
import type { SessaoUsuario } from "@/lib/auth/tipos";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type {
  ClausulasDoPedido,
  PedidoVenda,
} from "@/lib/dados/tipos-contrato";

/**
 * Dados da tela do pedido de venda (ficha, 0051). O pedido mostra valores
 * e dados de contrato mascarados, então api.pedido_venda exige AAL2; a tela
 * diz isso antes de pedir ao banco.
 */
export type TelaPedido =
  | { situacao: "mfa" }
  | { situacao: "sem_permissao" }
  | {
      situacao: "ok";
      pedido: PedidoVenda;
      /** [0065] Só na revisão (ficha recebida, antes do contrato sair). */
      clausulas: ClausulasDoPedido | null;
    };

export async function obterTelaPedido(
  familiaId: string,
  usuario: SessaoUsuario,
): Promise<TelaPedido> {
  if (usuario.aal !== "aal2") return { situacao: "mfa" };
  const { pedido } = await obterRepositorios();
  try {
    const tela = await pedido.obter(familiaId);
    const k = tela.contrato;
    const emRevisao =
      k !== null &&
      k.ficha &&
      (k.etapa === "aguardando_aprovacao" || k.etapa === "pronto_para_gerar");
    return {
      situacao: "ok",
      pedido: tela,
      clausulas: emRevisao ? await pedido.clausulas(k.id) : null,
    };
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return { situacao: "sem_permissao" };
    }
    throw erro;
  }
}
