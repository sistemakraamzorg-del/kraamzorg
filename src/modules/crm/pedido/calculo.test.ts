import { describe, expect, it } from "vitest";
import { condicaoDaForma, contaDoPedido } from "./calculo";

/**
 * Os mesmos números de supabase/tests/051_ficha_pedido_venda.sql: pacote de
 * R$ 3.900, taxa de R$ 350, Pix com 5% e cartão em até 4 vezes.
 */
describe("conta do pedido", () => {
  it("Pix: 5% sobre o pacote, uma parcela, taxa somada depois", () => {
    expect(condicaoDaForma(390000, "pix", 5, 4)).toEqual({
      descontoCentavos: 19500,
      parcelas: 1,
    });
    const conta = contaDoPedido(390000, 35000, "pix", 5, 4);
    expect(conta.totalCentavos).toBe(390000 - 19500 + 35000);
    expect(conta.parcelas).toBe(1);
  });

  it("cartão: sem desconto, em até as parcelas do pacote", () => {
    const conta = contaDoPedido(390000, 35000, "cartao", 5, 4);
    expect(conta.descontoCentavos).toBe(0);
    expect(conta.parcelas).toBe(4);
    expect(conta.totalCentavos).toBe(425000);
    expect(conta.parcelaCentavos * 3 + conta.primeiraParcelaCentavos).toBe(
      425000,
    );
  });

  it("arredonda o desconto ao centavo como o banco", () => {
    expect(condicaoDaForma(810001, "pix", 5, 4).descontoCentavos).toBe(40500);
  });

  it("parcelas do pacote inválidas viram uma", () => {
    expect(condicaoDaForma(100000, "cartao", 5, 0).parcelas).toBe(1);
  });
});
