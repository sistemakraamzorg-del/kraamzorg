/**
 * Estado das ações do pedido (acoes.ts). Fora de acoes.ts porque um
 * arquivo "use server" só exporta funções assíncronas. O link da ficha usa
 * o mesmo formato do link do formulário da proposta.
 */
export interface EstadoAcaoPedido {
  erro?: string;
  sucesso?: string;
}

export type { ResultadoLinkFormulario as ResultadoLinkFicha } from "@/modules/crm/proposta/estado-acoes";
