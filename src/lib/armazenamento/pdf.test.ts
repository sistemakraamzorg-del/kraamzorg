// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import {
  caminhoAnexoFamilia,
  caminhoValido,
  ErroPdfExistente,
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

describe("gravarPdfEVincular: na dúvida preserva o PDF", () => {
  const caminho = `contratos/${ANEXO}-assinado.pdf`;
  const OUTRO = new TextEncoder().encode("%PDF-1.4\noutro arquivo\n%%EOF\n");

  /** Storage e banco de mentira: o objeto e o vínculo (caminho + sha256). */
  function cenario() {
    const objetos = new Map<string, Uint8Array>();
    const banco = { vinculo: null as string | null };
    const armazenamento = {
      salvar: vi.fn(
        async (c: string, b: Uint8Array, _t: string, substituir: boolean) => {
          if (!substituir && objetos.has(c))
            throw new Error("armazenamento: não gravou o arquivo");
          objetos.set(c, b);
        },
      ),
      remover: vi.fn(async (c: string) => {
        objetos.delete(c);
      }),
      ler: vi.fn(async (c: string) => objetos.get(c) ?? null),
    };
    const estado = () => ({
      objeto: objetos.has(caminho),
      vinculo: banco.vinculo !== null,
    });
    return { objetos, banco, armazenamento, estado };
  }

  it("concluído: grava sem sobrescrever e vincula", async () => {
    const c = cenario();
    const sha256 = await sha256Hex(PDF);
    await gravarPdfEVincular({
      armazenamento: c.armazenamento,
      caminho,
      bytes: PDF,
      sha256,
      vincular: async () => {
        c.banco.vinculo = sha256;
      },
      confirmarVinculo: async () => c.banco.vinculo === sha256,
    });
    expect(c.armazenamento.salvar).toHaveBeenCalledWith(
      caminho,
      PDF,
      "application/pdf",
      false,
    );
    expect(c.estado()).toEqual({ objeto: true, vinculo: true });
  });

  it("o banco gravou e a resposta se perdeu: reconcilia, mantém o objeto e dá sucesso", async () => {
    const c = cenario();
    const sha256 = await sha256Hex(PDF);
    await gravarPdfEVincular({
      armazenamento: c.armazenamento,
      caminho,
      bytes: PDF,
      sha256,
      vincular: async () => {
        c.banco.vinculo = sha256; // commit
        throw new Error("fetch failed"); // e a resposta não chega
      },
      confirmarVinculo: async () => c.banco.vinculo === sha256,
    });
    expect(c.estado()).toEqual({ objeto: true, vinculo: true });
    expect(c.armazenamento.remover).not.toHaveBeenCalled();
  });

  it("recusa certa (sem vínculo confirmado): remove só o objeto novo e repassa o erro", async () => {
    const c = cenario();
    const recusa = new Error("anexar_pdf_contrato_legado: contrato_nao_legado");
    await expect(
      gravarPdfEVincular({
        armazenamento: c.armazenamento,
        caminho,
        bytes: PDF,
        sha256: await sha256Hex(PDF),
        vincular: async () => {
          throw recusa;
        },
        confirmarVinculo: async () => false,
      }),
    ).rejects.toBe(recusa);
    expect(c.estado()).toEqual({ objeto: false, vinculo: false });
  });

  it("não deu para conferir o vínculo: preserva o objeto e repassa o erro", async () => {
    const c = cenario();
    const erro = new Error("fetch failed");
    await expect(
      gravarPdfEVincular({
        armazenamento: c.armazenamento,
        caminho,
        bytes: PDF,
        sha256: await sha256Hex(PDF),
        vincular: async () => {
          throw erro;
        },
        confirmarVinculo: async () => {
          throw new Error("banco fora");
        },
      }),
    ).rejects.toBe(erro);
    expect(c.estado().objeto).toBe(true);
    expect(c.armazenamento.remover).not.toHaveBeenCalled();
  });

  it("concorrência no caminho fixo: o segundo envio, com outro arquivo, não sobrescreve nem apaga o primeiro", async () => {
    const c = cenario();
    const shaA = await sha256Hex(PDF);
    const shaB = await sha256Hex(OUTRO);
    const envio = (bytes: Uint8Array, sha256: string) =>
      gravarPdfEVincular({
        armazenamento: c.armazenamento,
        caminho,
        bytes,
        sha256,
        vincular: async () => {
          if (c.banco.vinculo && c.banco.vinculo !== sha256)
            throw new Error("pdf_divergente");
          c.banco.vinculo = sha256;
        },
        confirmarVinculo: async () => c.banco.vinculo === sha256,
      });
    const [a, b] = await Promise.allSettled([
      envio(PDF, shaA),
      envio(OUTRO, shaB),
    ]);
    expect(a.status).toBe("fulfilled");
    expect(b.status).toBe("rejected");
    expect((b as PromiseRejectedResult).reason).toBeInstanceOf(
      ErroPdfExistente,
    );
    expect(c.objetos.get(caminho)).toEqual(PDF);
    expect(c.banco.vinculo).toBe(shaA);
    expect(c.armazenamento.remover).not.toHaveBeenCalled();
  });

  it("o mesmo arquivo já está no caminho (repetição): vincula sem regravar e nunca apaga o que não criou", async () => {
    const c = cenario();
    c.objetos.set(caminho, PDF);
    const sha256 = await sha256Hex(PDF);
    await expect(
      gravarPdfEVincular({
        armazenamento: c.armazenamento,
        caminho,
        bytes: PDF,
        sha256,
        vincular: async () => {
          throw new Error("recusa");
        },
        confirmarVinculo: async () => false,
      }),
    ).rejects.toThrow("recusa");
    expect(c.estado().objeto).toBe(true);
    expect(c.armazenamento.remover).not.toHaveBeenCalled();
  });

  it("storage fora (não gravou e não há objeto): repassa o erro sem chamar o banco", async () => {
    const c = cenario();
    c.armazenamento.salvar.mockRejectedValue(
      new Error("armazenamento: não gravou o arquivo"),
    );
    const vincular = vi.fn(async () => {});
    await expect(
      gravarPdfEVincular({
        armazenamento: c.armazenamento,
        caminho,
        bytes: PDF,
        sha256: await sha256Hex(PDF),
        vincular,
        confirmarVinculo: async () => false,
      }),
    ).rejects.toThrow("não gravou");
    expect(vincular).not.toHaveBeenCalled();
  });
});
