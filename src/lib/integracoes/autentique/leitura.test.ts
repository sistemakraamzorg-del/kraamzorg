// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { baixarPdfAssinadoEstrito, listarDocumentos } from "./cliente";

const resposta = (corpo: unknown, status = 200) =>
  new Response(JSON.stringify(corpo), { status, headers: { "content-type": "application/json" } });

describe("listarDocumentos: só a consulta fixa", () => {
  it("manda documents(limit, page) com o token e mapeia", async () => {
    const f = vi.fn(async (_url: string, init?: RequestInit) => {
      const corpo = JSON.parse(String(init!.body));
      expect(corpo.query).toMatch(/documents\(limit: \$limit, page: \$page\)/);
      expect(corpo.query).not.toMatch(/mutation|createDocument|resend|delete|cancel/i);
      expect(corpo.variables).toEqual({ limit: 60, page: 2 });
      expect((init!.headers as Record<string, string>).Authorization).toBe("Bearer tk");
      return resposta({
        data: {
          documents: {
            total: 1,
            data: [{ id: "d1", name: "C", created_at: "x", signatures: [{ public_id: "p", name: "Ana", email: null, action: { name: "SIGN" }, signed: { created_at: "2026-11-10T12:00:00Z" }, rejected: null }] }],
          },
        },
      });
    });
    const r = await listarDocumentos({ token: "tk", fetchImpl: f as unknown as typeof fetch }, 2, 60);
    expect(r.total).toBe(1);
    expect(r.documentos[0]).toMatchObject({ id: "d1", concluido: true });
  });

  it("erro do GraphQL com HTTP 200 vira erro", async () => {
    const f = vi.fn(async () => resposta({ errors: [{ message: "Unauthenticated" }] }));
    await expect(listarDocumentos({ token: "tk", fetchImpl: f as unknown as typeof fetch }, 1, 60)).rejects.toThrow(/erro da API/);
  });

  it("sem total: recusa", async () => {
    const f = vi.fn(async () => resposta({ data: { documents: { data: [] } } }));
    await expect(listarDocumentos({ token: "tk", fetchImpl: f as unknown as typeof fetch }, 1, 60)).rejects.toThrow(/sem total/);
  });
});

describe("baixarPdfAssinadoEstrito", () => {
  const pdf = new TextEncoder().encode("%PDF-1.7 conteudo");

  it("baixa de host conhecido, sem credencial e sem seguir redirecionamento sozinho", async () => {
    const f = vi.fn(async (_url: string, init?: RequestInit) => {
      expect(init!.redirect).toBe("manual");
      expect(init!.headers).toBeUndefined();
      return new Response(pdf, { status: 200 });
    });
    const bytes = await baixarPdfAssinadoEstrito("https://api.autentique.com.br/x.pdf", 1000, f as unknown as typeof fetch);
    expect(Array.from(bytes)).toEqual(Array.from(pdf));
  });

  it("segue redirecionamento só para host conhecido", async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://arquivos.autentique.com.br/a.pdf?sig=1" } }))
      .mockResolvedValueOnce(new Response(pdf, { status: 200 }));
    await baixarPdfAssinadoEstrito("https://api.autentique.com.br/x.pdf", 1000, f as unknown as typeof fetch);
    expect(f).toHaveBeenCalledTimes(2);
    const mal = vi.fn().mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://malicioso.example/a.pdf" } }));
    await expect(baixarPdfAssinadoEstrito("https://api.autentique.com.br/x.pdf", 1000, mal as unknown as typeof fetch)).rejects.toThrow(/não permitido/);
  });

  it("recusa http, host estranho e credencial na URL", async () => {
    const f = vi.fn();
    for (const url of ["http://api.autentique.com.br/x.pdf", "https://exemplo.invalid/x.pdf", "https://u:p@api.autentique.com.br/x.pdf"]) {
      await expect(baixarPdfAssinadoEstrito(url, 1000, f as unknown as typeof fetch)).rejects.toThrow();
    }
    expect(f).not.toHaveBeenCalled();
  });

  it("corta durante a leitura, mesmo sem Content-Length", async () => {
    const grande = new ReadableStream({
      start(c) {
        for (let i = 0; i < 5; i++) c.enqueue(new Uint8Array(400));
        c.close();
      },
    });
    const f = vi.fn(async () => new Response(grande, { status: 200 }));
    await expect(baixarPdfAssinadoEstrito("https://api.autentique.com.br/x.pdf", 1000, f as unknown as typeof fetch)).rejects.toThrow(/limite/);
  });

  it("HTTP de erro e redirecionamentos demais", async () => {
    const erro = vi.fn(async () => new Response("x", { status: 403 }));
    await expect(baixarPdfAssinadoEstrito("https://api.autentique.com.br/x.pdf", 1000, erro as unknown as typeof fetch)).rejects.toThrow(/HTTP 403/);
    const laco = vi.fn(async () => new Response(null, { status: 302, headers: { location: "https://api.autentique.com.br/y.pdf" } }));
    await expect(baixarPdfAssinadoEstrito("https://api.autentique.com.br/x.pdf", 1000, laco as unknown as typeof fetch)).rejects.toThrow(/demais/);
  });
});

describe("download estrito: revisão do Analisador (21/12)", () => {
  it("só origem da Autentique: provedor de nuvem inteiro não vale, nem por redirecionamento", async () => {
    for (const url of ["https://bucket.s3.amazonaws.com/a.pdf", "https://storage.googleapis.com/x/a.pdf", "https://d1.cloudfront.net/a.pdf"]) {
      await expect(baixarPdfAssinadoEstrito(url, 1000, vi.fn())).rejects.toThrow(/não permitido/);
    }
    const f = vi.fn().mockResolvedValueOnce(new Response(null, { status: 302, headers: { location: "https://bucket.s3.amazonaws.com/a.pdf" } }));
    await expect(baixarPdfAssinadoEstrito("https://api.autentique.com.br/a.pdf", 1000, f)).rejects.toThrow(/não permitido/);
  });

  it("mapeia a ação crua da assinatura", async () => {
    const f = vi.fn().mockResolvedValue(Response.json({ data: { documents: { total: 1, data: [{ id: "d", name: "n", created_at: "x", signatures: [{ public_id: "1", name: "A", email: null, action: { name: "APPROVE" }, signed: null, rejected: null }] }] } } }));
    const r = await listarDocumentos({ token: "t", fetchImpl: f }, 1, 60);
    expect(r.documentos[0]!.signatarios[0]!.acao).toBe("APPROVE");
  });
});
