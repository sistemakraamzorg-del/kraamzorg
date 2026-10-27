import type { ContaProposta } from "@/lib/dados/tipos-venda";
import type { FormaPagamento } from "@/lib/dados/tipos-contrato";
import {
  contaDaProposta,
  descontoPorPercentual,
} from "@/modules/crm/proposta/calculo";

/**
 * Conta do pedido de venda, espelho de privado.ficha_condicao com
 * privado.venda_conta (0051). A ficha e a tela do pedido mostram o total de
 * cada escolha; o valor que vale é o que o banco grava. As parcelas máximas
 * vêm de pacote_versao.parcelas_max_sem_juros, nunca de número fixo aqui.
 *
 * Pix: desconto de parametro.ficha_pedido.pix_desconto_pct sobre o pacote,
 * uma parcela. Cartão: sem desconto, em até parcelasMax vezes sem juros.
 */
export function condicaoDaForma(
  valorCentavos: number,
  forma: FormaPagamento,
  pixDescontoPct: number,
  parcelasMax: number,
): { descontoCentavos: number; parcelas: number } {
  if (forma === "pix") {
    return {
      descontoCentavos: descontoPorPercentual(valorCentavos, pixDescontoPct),
      parcelas: 1,
    };
  }
  return {
    descontoCentavos: 0,
    parcelas: Math.max(Math.trunc(parcelasMax), 1),
  };
}

export function contaDoPedido(
  valorCentavos: number,
  taxaCentavos: number,
  forma: FormaPagamento,
  pixDescontoPct: number,
  parcelasMax: number,
): ContaProposta {
  const c = condicaoDaForma(valorCentavos, forma, pixDescontoPct, parcelasMax);
  return contaDaProposta(
    valorCentavos,
    taxaCentavos,
    c.descontoCentavos,
    c.parcelas,
  );
}
