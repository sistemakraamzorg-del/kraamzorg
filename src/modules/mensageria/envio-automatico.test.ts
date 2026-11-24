import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  enviarLinksPagamentoAutomaticos,
  enviarTarefaAutomatica,
  type PortaEnvioTarefa,
  type PreparoEnvioTarefa,
} from "./envio-automatico";
import type { Mensageiro, PedidoEnvio, VerificadorFreio } from "@/lib/messaging";

const PRONTO: PreparoEnvioTarefa = {
  enviar: true,
  execucaoId: "exec-1",
  familiaId: "fam-1",
  telefone: "+5511999998888",
  canal: "uazapi",
  categoria: "operacional",
  mensagemChave: "formulario_contrato",
  nome: "Ana",
  texto: "Ana, seus dados aqui: @@LINK@@",
  ultimaEntradaEm: null,
  janelaHoras: null,
  modelo: null,
};

function porta(
  preparo: PreparoEnvioTarefa,
  liberado = { pode: true, motivo: "" },
): PortaEnvioTarefa & { registros: unknown[][] } {
  const registros: unknown[][] = [];
  return {
    registros,
    preparar: vi.fn(async () => preparo),
    liberado: vi.fn(async () => liberado),
    registrar: vi.fn(async (...a: unknown[]) => {
      registros.push(a);
      return true;
    }),
    tarefasLinkPagamento: vi.fn(async () => ["t1", "t2"]),
  };
}

function mensageiro(): Mensageiro & { pedidos: PedidoEnvio[] } {
  const pedidos: PedidoEnvio[] = [];
  return {
    canal: "uazapi",
    pedidos,
    async enviar(pedido: PedidoEnvio, verificar: VerificadorFreio) {
      const v = await verificar(pedido);
      if (!v.pode) return { ok: false, motivo: v.motivo, codigo: v.codigo };
      pedidos.push(pedido);
      return { ok: true, canal: "uazapi", modo: "enviado", texto: pedido.texto };
    },
  };
}

describe("enviarTarefaAutomatica", () => {
  it("troca a marca pelo link, envia e registra como enviado", async () => {
    const p = porta(PRONTO);
    const m = mensageiro();
    const r = await enviarTarefaAutomatica("t1", {
      link: "https://app/formulario/abc",
      porta: p,
      mensageiro: () => m,
    });
    expect(r).toEqual({ enviado: true });
    expect(m.pedidos[0]?.texto).toBe("Ana, seus dados aqui: https://app/formulario/abc");
    expect(p.registros).toEqual([["exec-1", true, null]]);
  });

  it("sem o link que só existe na hora, não envia e libera a tarefa humana", async () => {
    const p = porta(PRONTO);
    const m = mensageiro();
    const r = await enviarTarefaAutomatica("t1", { porta: p, mensageiro: () => m });
    expect(r).toEqual({ enviado: false, motivo: "sem_link" });
    expect(m.pedidos).toHaveLength(0);
    expect(p.registros).toEqual([["exec-1", false, "sem_link"]]);
  });

  it("freio puxado no instante de sair: nada sai e o motivo é registrado", async () => {
    const p = porta(PRONTO, { pode: false, motivo: "freio_bloqueio_total" });
    const m = mensageiro();
    const r = await enviarTarefaAutomatica("t1", {
      link: "https://x",
      porta: p,
      mensageiro: () => m,
    });
    expect(r.enviado).toBe(false);
    expect(m.pedidos).toHaveLength(0);
    expect(p.registros).toEqual([["exec-1", false, "freio_bloqueio_total"]]);
  });

  it("banco recusa o preparo (texto em rascunho): não chama o mensageiro", async () => {
    const p = porta({ enviar: false, motivo: "texto_nao_aprovado" });
    const m = mensageiro();
    const r = await enviarTarefaAutomatica("t1", { porta: p, mensageiro: () => m });
    expect(r).toEqual({ enviado: false, motivo: "texto_nao_aprovado" });
    expect(p.registros).toHaveLength(0);
  });

  it("erro do banco nunca lança para quem chamou", async () => {
    const p = porta(PRONTO);
    p.preparar = vi.fn(async () => {
      throw new Error("fora do ar");
    });
    await expect(enviarTarefaAutomatica("t1", { porta: p })).resolves.toEqual({
      enviado: false,
      motivo: "erro_interno",
    });
  });
});

describe("enviarLinksPagamentoAutomaticos", () => {
  it("tenta cada tarefa aberta do contrato", async () => {
    const p = porta({
      ...PRONTO,
      mensagemChave: "link_pagamento",
      texto: "Link: https://pay/1",
    });
    const r = await enviarLinksPagamentoAutomaticos({ contratoId: "k1" }, p);
    expect(p.tarefasLinkPagamento).toHaveBeenCalledWith({ contratoId: "k1" });
    expect(p.preparar).toHaveBeenCalledTimes(2);
    expect(r).toHaveLength(2);
  });
});
