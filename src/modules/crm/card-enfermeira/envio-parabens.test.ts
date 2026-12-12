import { describe, expect, it, vi } from "vitest";
import type {
  Mensageiro,
  PedidoEnvio,
  VerificadorFreio,
} from "@/lib/messaging";
import { enviarParabens, type PortaParabens } from "./envio-parabens";
import { armarParabens, consumirParabens } from "./sinal-parabens";

const FAMILIA = "c0000000-0000-4000-8000-000000000001";
const PNG = "iVBORw0KGgo=";

function porta(over: Partial<PortaParabens> = {}): PortaParabens {
  return {
    preparar: vi.fn(async () => ({
      enviar: true,
      execucaoId: "exec-1",
      telefone: "+5511900000001",
      legenda: "Parabéns pela chegada do bebê.",
    })),
    liberado: vi.fn(async () => ({ pode: true, motivo: "" })),
    registrar: vi.fn(async () => undefined),
    ...over,
  };
}

/** Mensageiro que confere o freio antes de "enviar", como os de verdade. */
function mensageiro(
  resultado: { capturado?: boolean; falha?: boolean } = {},
): Mensageiro & { pedidos: PedidoEnvio[] } {
  const pedidos: PedidoEnvio[] = [];
  return {
    canal: "uazapi",
    pedidos,
    async enviar(pedido: PedidoEnvio, verificar: VerificadorFreio) {
      const freio = await verificar({
        familiaId: pedido.familiaId,
        categoria: pedido.categoria,
        canal: "uazapi",
      });
      if (!freio.pode) {
        return { ok: false, motivo: freio.motivo, codigo: freio.codigo };
      }
      if (resultado.falha) {
        return { ok: false, motivo: "falhou", codigo: "falha_no_envio" };
      }
      pedidos.push(pedido);
      return {
        ok: true,
        canal: "uazapi",
        modo: "enviado",
        texto: pedido.texto,
        capturado: resultado.capturado,
      };
    },
  };
}

describe("enviarParabens (v5 6.3)", () => {
  it("envia o card com a legenda e registra o envio", async () => {
    const p = porta();
    const m = mensageiro();
    expect(await enviarParabens(FAMILIA, PNG, p, m)).toEqual({ enviado: true });
    expect(m.pedidos).toHaveLength(1);
    expect(m.pedidos[0]).toMatchObject({
      familiaId: FAMILIA,
      categoria: "operacional",
      destinatario: "familia",
      telefoneOuJid: "+5511900000001",
      texto: "Parabéns pela chegada do bebê.",
      imagemBase64: PNG,
    });
    expect(p.liberado).toHaveBeenCalledWith("exec-1");
    expect(p.registrar).toHaveBeenCalledWith("exec-1", true, null);
  });

  it("freio no preparo: nada sai e o aviso manda para a tarefa", async () => {
    const p = porta({
      preparar: vi.fn(async () => ({
        enviar: false,
        motivo: "freio_bloqueio_total",
      })),
    });
    const m = mensageiro();
    const r = await enviarParabens(FAMILIA, PNG, p, m);
    expect(r.enviado).toBe(false);
    expect(!r.enviado && r.aviso).toContain("momento que pede cuidado");
    expect(m.pedidos).toHaveLength(0);
    expect(p.registrar).not.toHaveBeenCalled();
  });

  it("freio puxado no instante de sair: não envia e devolve à tarefa", async () => {
    const p = porta({
      liberado: vi.fn(async () => ({
        pode: false,
        motivo: "familia_em_estado_sensivel",
      })),
    });
    const m = mensageiro();
    const r = await enviarParabens(FAMILIA, PNG, p, m);
    expect(r.enviado).toBe(false);
    expect(m.pedidos).toHaveLength(0);
    expect(p.registrar).toHaveBeenCalledWith(
      "exec-1",
      false,
      "familia_em_estado_sensivel",
    );
  });

  it("texto em revisão: avisa por que não saiu", async () => {
    const p = porta({
      preparar: vi.fn(async () => ({
        enviar: false,
        motivo: "texto_nao_aprovado",
      })),
    });
    const r = await enviarParabens(FAMILIA, PNG, p, mensageiro());
    expect(!r.enviado && r.aviso).toContain("ainda está em revisão");
  });

  it.each(["sem_tarefa", "ja_tentado", "nao_automatico", "sem_titular"])(
    "%s: fica em silêncio (os parabéns já foram ou não são daqui)",
    async (motivo) => {
      const p = porta({
        preparar: vi.fn(async () => ({ enviar: false, motivo })),
      });
      expect(await enviarParabens(FAMILIA, PNG, p, mensageiro())).toEqual({
        enviado: false,
        aviso: null,
      });
    },
  );

  it("captura de homologação e falha da API não contam como envio", async () => {
    const capturado = porta();
    await enviarParabens(
      FAMILIA,
      PNG,
      capturado,
      mensageiro({ capturado: true }),
    );
    expect(capturado.registrar).toHaveBeenCalledWith(
      "exec-1",
      false,
      "capturado",
    );

    const falha = porta();
    const r = await enviarParabens(
      FAMILIA,
      PNG,
      falha,
      mensageiro({ falha: true }),
    );
    expect(r.enviado).toBe(false);
    expect(falha.registrar).toHaveBeenCalledWith(
      "exec-1",
      false,
      "falha_no_envio",
    );
  });

  it("nenhum aviso tem travessão ou meia-risca", async () => {
    for (const motivo of [
      "texto_nao_aprovado",
      "fora_da_janela",
      "freio_atencao",
      "x",
    ]) {
      const p = porta({
        preparar: vi.fn(async () => ({ enviar: false, motivo })),
      });
      const r = await enviarParabens(FAMILIA, PNG, p, mensageiro());
      expect(!r.enviado && r.aviso).not.toMatch(/[—–]/);
    }
  });
});

describe("sinal dos parabéns", () => {
  it("só o registro arma; vale uma vez, para a família certa", () => {
    expect(consumirParabens(FAMILIA)).toBe(false);
    armarParabens(FAMILIA);
    expect(consumirParabens("outra")).toBe(false);
    expect(consumirParabens(FAMILIA)).toBe(true);
    expect(consumirParabens(FAMILIA)).toBe(false);
  });

  it("expira: atualização da tela bem depois não envia", () => {
    armarParabens(FAMILIA, 0);
    expect(consumirParabens(FAMILIA, 5 * 60 * 1000)).toBe(false);
  });
});
