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
import { ErroRepositorio } from "@/lib/dados/erros";
import { pdfSintetico, textoPdfSintetico } from "./__fixtures__/pdf-sintetico";

const FAMILIA = "b1710000-0000-4000-8000-000000000001";
const ANEXO = "b1710000-0000-4000-8000-000000000002";
const PDF = pdfSintetico();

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
    noLimite.set(PDF.subarray(0, 9));
    noLimite.set(PDF.subarray(9), noLimite.length - (PDF.length - 9));
    expect((await lerPdfEnviado(new File([noLimite], "limite.pdf"))).ok).toBe(
      true,
    );
  });
});

describe("PDF que abre e tem páginas (sem dependência: checagens de estrutura)", () => {
  const enc = (t: string) => new TextEncoder().encode(t);
  const ler = (b: Uint8Array) =>
    lerPdfEnviado(new File([b as BlobPart], "x.pdf"));

  it("PDF truncado (cortado no meio, sem %%EOF) é recusado", async () => {
    const inteiro = pdfSintetico();
    const r = await ler(inteiro.subarray(0, Math.floor(inteiro.length / 2)));
    expect(r).toEqual({ ok: false, erro: expect.stringMatching(/incompleto/) });
  });

  it("sem xref nem startxref é recusado", async () => {
    const t = textoPdfSintetico()
      .replace(/startxref/g, "fim")
      .replace(/\nxref\n/, "\ntabela\n");
    expect((await ler(enc(t))).ok).toBe(false);
  });

  it("sem /Type /Page (só /Pages) é recusado", async () => {
    const t = textoPdfSintetico().replace(
      "/Type /Page /Parent",
      "/Type /Outro /Parent",
    );
    const r = await ler(enc(t));
    expect(r).toEqual({ ok: false, erro: expect.stringMatching(/páginas/) });
  });

  it("%%EOF seguido de lixo curto no fim ainda passa; PDF com a página dentro de object stream comprimido passa", async () => {
    expect((await ler(enc(textoPdfSintetico() + "\n\0\0"))).ok).toBe(true);
    const comprimido = new Uint8Array(
      await new Response(
        new Blob([enc("3 0 << /Type /Page /Parent 2 0 R >>")])
          .stream()
          .pipeThrough(new CompressionStream("deflate")),
      ).arrayBuffer(),
    );
    const antes = enc(
      textoPdfSintetico()
        .replace(/3 0 obj\n<< \/Type \/Page [^\n]*\nendobj\n/, "")
        .split("xref\n")[0] +
        "4 0 obj\n<< /Type /ObjStm /N 1 /First 4 /Filter /FlateDecode /Length " +
        comprimido.length +
        " >>\nstream\n",
    );
    const depois = enc(
      "\nendstream\nendobj\nxref\n0 1\ntrailer\n<< /Root 1 0 R >>\nstartxref\n9\n%%EOF\n",
    );
    const pdf = new Uint8Array([...antes, ...comprimido, ...depois]);
    expect(new TextDecoder("latin1").decode(pdf)).not.toMatch(
      /\/Type \/Page(?!s)/,
    );
    const r = await ler(pdf);
    expect(r.ok ? "ok" : r.erro).toBe("ok");
  });
});

describe("gravarPdfEVincular: na dúvida preserva o PDF", () => {
  const caminho = `contratos/${ANEXO}-assinado.pdf`;
  const OUTRO = pdfSintetico("outro arquivo");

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

  it("caminho fixo (contrato): nem a recusa do banco apaga o objeto; fica para reconciliar", async () => {
    const c = cenario();
    const recusa = new ErroRepositorio("recusado", "contrato_nao_legado");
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
    expect(c.estado()).toEqual({ objeto: true, vinculo: false });
    expect(c.armazenamento.remover).not.toHaveBeenCalled();
  });

  it("caminho exclusivo (id novo da família): recusa respondida pelo banco remove o objeto novo", async () => {
    const c = cenario();
    const recusa = new ErroRepositorio("recusado", "anexo_duplicado");
    await expect(
      gravarPdfEVincular({
        armazenamento: c.armazenamento,
        caminho,
        caminhoExclusivo: true,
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

  it("caminho exclusivo, falha de rede e leitura 'sem vínculo': preserva (pode haver commit tardio)", async () => {
    const c = cenario();
    await expect(
      gravarPdfEVincular({
        armazenamento: c.armazenamento,
        caminho,
        caminhoExclusivo: true,
        bytes: PDF,
        sha256: await sha256Hex(PDF),
        vincular: async () => {
          throw new ErroRepositorio("indisponivel", "fetch failed");
        },
        confirmarVinculo: async () => false,
      }),
    ).rejects.toThrow("fetch failed");
    expect(c.estado().objeto).toBe(true);
    expect(c.armazenamento.remover).not.toHaveBeenCalled();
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

  it("corrida no caminho fixo: A lê 'sem vínculo', B vincula os mesmos bytes, A não apaga o PDF", async () => {
    const c = cenario();
    const sha256 = await sha256Hex(PDF);
    const envio = (confirmar: () => Promise<boolean>, falhar: boolean) =>
      gravarPdfEVincular({
        armazenamento: c.armazenamento,
        caminho,
        bytes: PDF,
        sha256,
        vincular: async () => {
          if (falhar) throw new Error("fetch failed");
          c.banco.vinculo = sha256;
        },
        confirmarVinculo: confirmar,
      });
    const confirmarB = async () => c.banco.vinculo === sha256;
    const a = envio(async () => {
      const lido = c.banco.vinculo === sha256; // false
      await envio(confirmarB, false); // B roda inteiro aqui
      return lido;
    }, true);
    await expect(a).rejects.toThrow("fetch failed");
    expect(c.estado()).toEqual({ objeto: true, vinculo: true });
    expect(c.armazenamento.remover).not.toHaveBeenCalled();
  });
});
