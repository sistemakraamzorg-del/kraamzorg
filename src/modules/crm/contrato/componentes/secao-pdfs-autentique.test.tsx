import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SecaoPdfsAutentique } from "./secao-pdfs-autentique";

const DOC = "a".repeat(64);
const SHA = "b".repeat(64);
const RESERVA = "0b0b0b0b-0b0b-4b0b-8b0b-0b0b0b0b0b0b";
let chamadas: { rota: string; corpo: unknown }[] = [];

beforeEach(() => {
  chamadas = [];
  URL.createObjectURL = vi.fn(() => "blob:pdf");
  URL.revokeObjectURL = vi.fn();
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    const rota = url.split("/").pop()!;
    chamadas.push({ rota, corpo: init?.body ? JSON.parse(String(init.body)) : undefined });
    if (rota === "previa") {
      return Response.json({ resultados: [
        { venda: 51, familiaId: "f51", estado: "candidato", motivo: "Nome completo único", documento: DOC },
        { venda: 52, familiaId: "f52", estado: "nao_encontrado", motivo: "Nenhum", documento: null },
      ] });
    }
    if (rota === "revisar") {
      return new Response(new Blob(["%PDF"]), { headers: { "x-reserva-id": RESERVA, "x-pdf-sha256": SHA, "x-reserva-expira": "2026-12-21T12:15:00Z" } });
    }
    return Response.json({ sucesso: "ok" });
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe("SecaoPdfsAutentique", () => {
  it("só liga depois das três conferências marcadas por quem revisa, com a reserva e o hash revisados", async () => {
    render(<SecaoPdfsAutentique />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar candidatos" }));
    const revisar = await screen.findAllByRole("button", { name: "Revisar PDF" });
    expect(revisar).toHaveLength(1);
    fireEvent.click(revisar[0]!);
    const abrir = await screen.findByRole("link", { name: /Abrir o PDF da venda 51/ });
    const ligar = screen.getByRole("button", { name: "Ligar este PDF ao contrato" });
    expect(ligar).toBeDisabled();
    const caixas = screen.getAllByRole("checkbox");
    expect(caixas).toHaveLength(3);
    caixas.forEach((c) => expect(c).not.toBeChecked());
    caixas.forEach((c) => expect(c).toBeDisabled());
    fireEvent.click(abrir);
    caixas.forEach((c) => expect(c).toBeEnabled());
    fireEvent.click(caixas[0]!);
    fireEvent.click(caixas[1]!);
    expect(ligar).toBeDisabled();
    expect(chamadas.some((c) => c.rota === "aplicar")).toBe(false);
    fireEvent.click(caixas[2]!);
    expect(ligar).toBeEnabled();
    fireEvent.click(ligar);
    await waitFor(() => expect(chamadas.some((c) => c.rota === "aplicar")).toBe(true));
    expect(chamadas.find((c) => c.rota === "aplicar")!.corpo).toEqual({
      venda: 51, documentoId: DOC, reservaId: RESERVA, sha256: SHA,
      conferencia: { titular: "sim", contrato: "sim", representante: "sim" },
    });
  });

  it("mostra o diagnóstico da lista só com números", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      resultados: [{ venda: 52, familiaId: "f52", estado: "nao_encontrado", motivo: "Nenhum", documento: null }],
      diagnostico: { documentos: 812, signSoNomeUsuario: 37 },
      pendencias: { documentosConcluidos: 5, contaConectadaConhecida: 0, vendas: [
        { venda: 52, assinaturas: 3, assinadas: 1, pendentesParte: 1, pendentesTestemunha: 0, pendentesAcaoIndefinida: 1, pendentesContaConectada: null, pendentesSemNome: 0, recusadas: 0 },
      ] },
    })));
    render(<SecaoPdfsAutentique />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar candidatos" }));
    expect(await screen.findByText("Diagnóstico da lista da Autentique (só números)")).toBeInTheDocument();
    expect(screen.getByText("812")).toBeInTheDocument();
    expect(screen.getByText("37")).toBeInTheDocument();
    expect(screen.getByText(/Documentos concluídos na conta: 5\. E-mail da conta conectada: indeterminado\./)).toBeInTheDocument();
    expect(screen.getByText(/Venda 52: 1 de 3 assinadas; faltam 1 parte\(s\), 0 testemunha\(s\), 1 com ação indefinida; da conta conectada: indeterminado/)).toBeInTheDocument();
    expect(screen.queryByText(/dono/i)).toBeNull();
  });

  it("não ligar descarta a revisão sem chamar aplicar", async () => {
    render(<SecaoPdfsAutentique />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar candidatos" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Revisar PDF" }))[0]!);
    fireEvent.click(await screen.findByRole("button", { name: "Não ligar" }));
    expect(screen.queryByRole("link", { name: /Abrir o PDF/ })).toBeNull();
    expect(chamadas.some((c) => c.rota === "aplicar")).toBe(false);
  });

  it("PDF abre em outra aba, sem quadro na página (a política da tela só aceita quadros da Cloudflare)", async () => {
    const { container } = render(<SecaoPdfsAutentique />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar candidatos" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Revisar PDF" }))[0]!);
    const abrir = await screen.findByRole("link", { name: /Abrir o PDF da venda 51/ });
    expect(abrir).toHaveAttribute("href", "blob:pdf");
    expect(abrir).toHaveAttribute("target", "_blank");
    expect(container.querySelector("iframe, object, embed")).toBeNull();
  });

  it("ligou mas a lista não atualizou: mantém o sucesso e avisa só da lista", async () => {
    render(<SecaoPdfsAutentique />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar candidatos" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Revisar PDF" }))[0]!);
    fireEvent.click(await screen.findByRole("link", { name: /Abrir o PDF/ }));
    screen.getAllByRole("checkbox").forEach((c) => fireEvent.click(c));
    const original = fetch as unknown as ReturnType<typeof vi.fn>;
    const impl = original.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    original.mockImplementation(async (url: string, init?: RequestInit) =>
      url.endsWith("/previa") ? Response.json({ erro: "falhou" }, { status: 502 }) : impl(url, init),
    );
    fireEvent.click(screen.getByRole("button", { name: "Ligar este PDF ao contrato" }));
    expect(await screen.findByText("PDF ligado ao contrato da venda 51.")).toBeInTheDocument();
    expect(screen.queryByText("Nada foi gravado")).toBeNull();
    expect(screen.getByText(/lista não atualizou/i)).toBeInTheDocument();
  });

  it.each([
    ["502 sem JSON", () => new Response("Bad Gateway", { status: 502, statusText: "Bad Gateway" })],
    ["resposta real da Autentique (resposta.ts)", () => Response.json(
      { erro: "A Autentique não respondeu como esperado. Nada foi gravado.", codigo: "autentique", detalhe: "Autentique: resposta HTTP 500" },
      { status: 502 },
    )],
    ["rede caiu", () => { throw new TypeError("Failed to fetch"); }],
  ])("ligou e a lista falhou (%s): aviso fixo, nenhuma negativa de gravação na tela", async (_nome, falha) => {
    const { container } = render(<SecaoPdfsAutentique />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar candidatos" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Revisar PDF" }))[0]!);
    fireEvent.click(await screen.findByRole("link", { name: /Abrir o PDF/ }));
    screen.getAllByRole("checkbox").forEach((c) => fireEvent.click(c));
    const original = fetch as unknown as ReturnType<typeof vi.fn>;
    const impl = original.getMockImplementation() as (url: string, init?: RequestInit) => Promise<Response>;
    original.mockImplementation(async (url: string, init?: RequestInit) => (url.endsWith("/previa") ? falha() : impl(url, init)));
    fireEvent.click(screen.getByRole("button", { name: "Ligar este PDF ao contrato" }));
    expect(await screen.findByText("A lista não atualizou. Toque em Buscar candidatos de novo.")).toBeInTheDocument();
    expect(screen.getByText("PDF ligado ao contrato da venda 51.")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/Nada foi gravado/i);
  });
});
