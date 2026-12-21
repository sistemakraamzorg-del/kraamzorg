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
    await screen.findByTitle("PDF da venda 51");
    const ligar = screen.getByRole("button", { name: "Ligar este PDF ao contrato" });
    expect(ligar).toBeDisabled();
    const caixas = screen.getAllByRole("checkbox");
    expect(caixas).toHaveLength(3);
    caixas.forEach((c) => expect(c).not.toBeChecked());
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

  it("não ligar descarta a revisão sem chamar aplicar", async () => {
    render(<SecaoPdfsAutentique />);
    fireEvent.click(screen.getByRole("button", { name: "Buscar candidatos" }));
    fireEvent.click((await screen.findAllByRole("button", { name: "Revisar PDF" }))[0]!);
    fireEvent.click(await screen.findByRole("button", { name: "Não ligar" }));
    expect(screen.queryByTitle("PDF da venda 51")).toBeNull();
    expect(chamadas.some((c) => c.rota === "aplicar")).toBe(false);
  });
});
