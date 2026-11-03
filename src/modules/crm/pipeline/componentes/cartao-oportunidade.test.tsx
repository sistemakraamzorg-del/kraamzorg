// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { CartaoPipelineTela } from "../tipos";
import { CartaoOportunidadePipeline } from "./cartao-oportunidade";

vi.mock("./menu-mover", () => ({ MenuMover: () => null }));

const base: CartaoPipelineTela = {
  oportunidadeId: "o1",
  familiaId: "f1",
  nomeFamilia: "Família Teste",
  pipeline: 2,
  estagioP1: null,
  estagioP2: "aguardando_assinatura",
  classificacao: null,
  score: null,
  responsavelId: null,
  dpp: null,
  dataNascimento: null,
  cidade: null,
  uf: null,
  bairro: null,
  estadoSensivel: "normal",
  proximoContatoEm: null,
  pdfEnviadoEm: "2026-10-01T10:00:00Z",
  motivoPerda: null,
  atualizadoEm: "2026-10-02T10:00:00Z",
  transferenciaAberta: false,
  idadeGestacional: null,
  tempoNoEstagio: "Hoje",
  situacaoSessao: null,
};

describe("CartaoOportunidadePipeline (auditoria 2, item 16)", () => {
  it("no P2 mostra a etiqueta da etapa, não a apresentação", () => {
    render(<CartaoOportunidadePipeline cartao={base} pipeline={2} papeis={[]} />);
    expect(screen.getByText("Aguardando contrato")).toBeTruthy();
    expect(screen.queryByText("Apresentação enviada")).toBeNull();
  });
  it("apresentação enviada só na entrada do P1", () => {
    const p1 = { ...base, pipeline: 1 as const, estagioP1: "qualificado" as const, estagioP2: null };
    render(<CartaoOportunidadePipeline cartao={p1} pipeline={1} papeis={[]} />);
    expect(screen.getByText("Apresentação enviada")).toBeTruthy();
  });
  it("freio vira selo discreto", () => {
    const f = { ...base, estadoSensivel: "bloqueio_total" as const };
    render(<CartaoOportunidadePipeline cartao={f} pipeline={2} papeis={[]} />);
    expect(screen.queryByText(/bloqueio total/i)).toBeNull();
    expect(screen.getByText("Em atenção")).toBeTruthy();
  });
});
