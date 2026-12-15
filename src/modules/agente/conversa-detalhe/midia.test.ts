import { describe, expect, it } from "vitest";
import {
  ACEITA_ANEXO,
  TETO_TECNICO_BYTES,
  classificarMidia,
  conferirMidia,
  limiteMidiaBytes,
  nomeNeutro,
} from "./midia";

describe("mídia do chat da equipe (R11, D-41)", () => {
  it("classifica foto, documento e áudio pelo tipo, ignorando os parâmetros do MIME", () => {
    expect(classificarMidia("image/jpeg")).toMatchObject({ envio: "image", registro: "imagem" });
    expect(classificarMidia("application/pdf")).toMatchObject({ envio: "document", extensao: "pdf" });
    // Chrome e Safari do iPhone: os dois saem como nota de voz.
    expect(classificarMidia("audio/webm;codecs=opus")).toMatchObject({ envio: "ptt", registro: "audio" });
    expect(classificarMidia("audio/mp4")).toMatchObject({ envio: "ptt", extensao: "m4a" });
  });

  it("recusa o que pode rodar no aparelho da família ou no navegador", () => {
    for (const tipo of ["text/html", "image/svg+xml", "application/x-msdownload", "application/zip", "video/mp4", ""]) {
      expect(classificarMidia(tipo)).toBeNull();
      expect(conferirMidia({ tipo, tamanho: 10 }, TETO_TECNICO_BYTES).ok).toBe(false);
    }
  });

  it("o botão de anexar não oferece áudio (o áudio é o microfone)", () => {
    expect(ACEITA_ANEXO).toContain("application/pdf");
    expect(ACEITA_ANEXO).not.toContain("audio/");
  });

  it("o parâmetro só reduz o teto técnico", () => {
    expect(limiteMidiaBytes(null)).toBe(TETO_TECNICO_BYTES);
    expect(limiteMidiaBytes(0)).toBe(TETO_TECNICO_BYTES);
    expect(limiteMidiaBytes(1_000_000)).toBe(1_000_000);
    expect(limiteMidiaBytes(50_000_000)).toBe(TETO_TECNICO_BYTES);
  });

  it("tamanho: no limite passa, um byte acima não, vazio não", () => {
    expect(conferirMidia({ tipo: "image/png", tamanho: 1000 }, 1000).ok).toBe(true);
    const grande = conferirMidia({ tipo: "image/png", tamanho: 2_500_000 }, 1_000_000);
    expect(grande).toEqual({
      ok: false,
      erro: "O arquivo tem 2,5 MB e o limite é 1 MB. Envie um arquivo menor.",
    });
    expect(conferirMidia({ tipo: "image/png", tamanho: 0 }, 1000).ok).toBe(false);
  });

  it("o nome do arquivo é neutro, com a data e a hora de Brasília", () => {
    expect(nomeNeutro("pdf", new Date("2026-12-15T15:04:00Z"))).toBe("kraamzorg-20261215-1204.pdf");
  });
});
