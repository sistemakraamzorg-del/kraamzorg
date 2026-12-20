// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  caminhoAnexoFamilia,
  caminhoValido,
  gravarPdfEVincular,
  LIMITE_PDF_BYTES,
  lerPdfEnviado,
  sha256Hex,
} from "./caminhos";

const FAMILIA = "b1710000-0000-4000-8000-000000000001";
const ANEXO = "b1710000-0000-4000-8000-000000000002";
const PDF = new TextEncoder().encode("%PDF-1.7\n%sintetico\n%%EOF\n");

describe("PDF enviado (0171, 0172)", () => {
  it("caminho da família só com ids, aceito pelo armazenamento", () => {
    expect(caminhoAnexoFamilia(FAMILIA, ANEXO)).toBe(
      `familias/${FAMILIA}/${ANEXO}.pdf`,
    );
    expect(caminhoValido(caminhoAnexoFamilia(FAMILIA, ANEXO))).toBe(true);
    for (const ruim of [
      `familias/${FAMILIA}/Maria-Teste.pdf`,
      `familias/${FAMILIA}/${ANEXO}.png`,
      `familias/${FAMILIA}/../${ANEXO}.pdf`,
    ]) {
      expect(caminhoValido(ruim)).toBe(false);
    }
  });

  it("PDF de verdade passa e traz o sha256", async () => {
    const r = await lerPdfEnviado(new File([PDF], "qualquer.bin"));
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(r.sha256).toBe(await sha256Hex(PDF));
    }
  });

  it("PDF falso (extensão e tipo dizem PDF, conteúdo não) é recusado", async () => {
    const falso = new File(["<html>não é pdf</html>"], "contrato.pdf", {
      type: "application/pdf",
    });
    expect(await lerPdfEnviado(falso)).toEqual({
      ok: false,
      erro: "Envie um arquivo PDF.",
    });
    const png = new File(
      [new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0, 0])],
      "x.pdf",
    );
    expect((await lerPdfEnviado(png)).ok).toBe(false);
    expect((await lerPdfEnviado(new File([], "vazio.pdf"))).ok).toBe(false);
  });

  it("acima de 4 MB é recusado sem ler o conteúdo", async () => {
    const grande = new File(
      [new Uint8Array(LIMITE_PDF_BYTES + 1)],
      "grande.pdf",
    );
    const r = await lerPdfEnviado(grande);
    expect(r).toEqual({
      ok: false,
      erro: expect.stringMatching(/grande demais.*4 MB/),
    });
    const noLimite = new Uint8Array(LIMITE_PDF_BYTES);
    noLimite.set(PDF);
    expect((await lerPdfEnviado(new File([noLimite], "limite.pdf"))).ok).toBe(
      true,
    );
  });
});

describe("gravarPdfEVincular", () => {
  const caminho = caminhoAnexoFamilia(FAMILIA, ANEXO);

  it("grava sem sobrescrever e devolve o que o banco devolveu", async () => {
    const arm = {
      salvar: vi.fn(async () => {}),
      remover: vi.fn(async () => {}),
    };
    expect(await gravarPdfEVincular(arm, caminho, PDF, async () => "id")).toBe(
      "id",
    );
    expect(arm.salvar).toHaveBeenCalledWith(
      caminho,
      PDF,
      "application/pdf",
      false,
    );
    expect(arm.remover).not.toHaveBeenCalled();
  });

  it("falha parcial: o banco recusa, o objeto recém-criado sai e o erro sobe", async () => {
    const arm = {
      salvar: vi.fn(async () => {}),
      remover: vi.fn(async () => {}),
    };
    const recusa = new Error("registrar_familia_anexo: anexo_duplicado");
    await expect(
      gravarPdfEVincular(arm, caminho, PDF, async () => {
        throw recusa;
      }),
    ).rejects.toBe(recusa);
    expect(arm.remover).toHaveBeenCalledWith(caminho);
  });

  it("se a limpeza também falha, o erro do banco é o que sobe", async () => {
    const arm = {
      salvar: vi.fn(async () => {}),
      remover: vi.fn(async () => {
        throw new Error("armazenamento: não apagou o arquivo");
      }),
    };
    const recusa = new Error("banco");
    await expect(
      gravarPdfEVincular(arm, caminho, PDF, async () => {
        throw recusa;
      }),
    ).rejects.toBe(recusa);
  });

  it("objeto que já existia: não chama o banco e não apaga nada", async () => {
    const arm = {
      salvar: vi.fn(async () => {
        throw new Error("armazenamento: o arquivo já existe");
      }),
      remover: vi.fn(async () => {}),
    };
    const vincular = vi.fn(async () => "id");
    await expect(
      gravarPdfEVincular(arm, caminho, PDF, vincular),
    ).rejects.toThrow(/já existe/);
    expect(vincular).not.toHaveBeenCalled();
    expect(arm.remover).not.toHaveBeenCalled();
  });
});
