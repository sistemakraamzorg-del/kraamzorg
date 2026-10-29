import "server-only";
import type { SessaoUsuario } from "@/lib/auth/tipos";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { PedidoVenda } from "@/lib/dados/tipos-contrato";

/**
 * Dados da tela do pedido de venda (ficha, 0051). O pedido mostra valores
 * e dados de contrato mascarados, então api.pedido_venda exige AAL2; a tela
 * diz isso antes de pedir ao banco.
 */
export type TelaPedido =
  | { situacao: "mfa" }
  | { situacao: "sem_permissao" }
  | { situacao: "ok"; pedido: PedidoVenda };

export async function obterTelaPedido(
  familiaId: string,
  usuario: SessaoUsuario,
): Promise<TelaPedido> {
  if (usuario.aal !== "aal2") return { situacao: "mfa" };
  const { pedido } = await obterRepositorios();
  try {
    return { situacao: "ok", pedido: await pedido.obter(familiaId) };
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return { situacao: "sem_permissao" };
    }
    throw erro;
  }
}
