// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ rpc: vi.fn(), salvar: vi.fn(), remover: vi.fn(), ler: vi.fn(), contrato: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({
    schema: () => ({ rpc: (nome: string, args: unknown) => m.rpc(nome, args) }),
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => m.contrato() }) }) }),
  }),
}));
vi.mock("@/lib/armazenamento", async (original) => ({
  ...(await original<typeof import("@/lib/armazenamento")>()),
  obterArmazenamento: () => ({ salvar: m.salvar, remover: m.remover, ler: m.ler }),
}));

import { anexarPdfLegado } from "./anexar-legado";

const ENTRADA = { contratoId: "k1", familiaId: "f1", bytes: new Uint8Array([1]), sha256: "a".repeat(64) };
const RESERVA = { id: "r1", documento: "d".repeat(64), detalheSha256: "b".repeat(64) };
const recusa = { data: null, error: { code: "22023", message: "reserva_pdf_legado: reserva_vencida" } };

beforeEach(() => {
  vi.clearAllMocks();
  m.salvar.mockResolvedValue(undefined);
  m.remover.mockResolvedValue(undefined);
  m.contrato.mockResolvedValue({ data: { pdf_path: null, pdf_assinado_sha256: null }, error: null });
});

describe("anexarPdfLegado com reserva (0174)", () => {
  it("liga pela reserva, não pela função do anexo manual", async () => {
    m.rpc.mockResolvedValue({ data: "k1", error: null });
    await anexarPdfLegado({ ...ENTRADA, reserva: RESERVA });
    expect(m.rpc).toHaveBeenCalledTimes(1);
    expect(m.rpc).toHaveBeenCalledWith("ligar_pdf_legado_autentique", {
      p_reserva_id: "r1", p_contrato_id: "k1", p_familia_id: "f1", p_documento: RESERVA.documento,
      p_sha256: ENTRADA.sha256, p_detalhe_sha256: RESERVA.detalheSha256, p_so_conferir: false,
    });
  });

  it("corrida (Analisador): recusa depois do upload não apaga o caminho fixo, que o anexo manual pode ter ligado", async () => {
    m.rpc.mockResolvedValue(recusa);
    await expect(anexarPdfLegado({ ...ENTRADA, reserva: RESERVA })).rejects.toThrow();
    expect(m.remover).not.toHaveBeenCalled();
  });

  it("sem reserva (anexo manual): comportamento antigo, não apaga caminho fixo", async () => {
    m.rpc.mockResolvedValue(recusa);
    await expect(anexarPdfLegado(ENTRADA)).rejects.toThrow();
    expect(m.rpc).toHaveBeenCalledWith("anexar_pdf_contrato_legado", expect.anything());
    expect(m.remover).not.toHaveBeenCalled();
  });
});
