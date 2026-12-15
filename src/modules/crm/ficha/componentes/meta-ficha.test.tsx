// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import type { CartaoOportunidade } from "@/lib/dados/tipos";
import type { FichaTela } from "../tipos";
import { MetaFicha } from "./meta-ficha";

function ficha(oportunidade: Partial<CartaoOportunidade> | null): FichaTela {
  return {
    familiaId: "f1",
    nome: "Família Teste",
    bairro: null,
    cidade: null,
    uf: null,
    estadoSensivel: "normal",
    estadoSensivelEm: null,
    naoContatar: false,
    gemelar: false,
    primeiraGestacao: null,
    datas: [],
    idadeGestacional: null,
    estagioRotulo: "Novo",
    pipeline: 1,
    pessoas: [],
    oportunidade: oportunidade as CartaoOportunidade | null,
  };
}

describe("MetaFicha: etiqueta de origem (0116, D-42)", () => {
  it("mostra a origem com a campanha ou o anúncio", () => {
    render(<MetaFicha ficha={ficha({ origem: "meta_ads", origemCampanha: "Campanha de dezembro" })} />);
    expect(screen.getByText("Meta Ads · Campanha de dezembro")).toBeInTheDocument();
  });

  it("campanha longa é cortada no selo e fica inteira no title", () => {
    const longa = "Campanha de captação de gestantes Natal 2026 remarketing";
    render(<MetaFicha ficha={ficha({ origem: "meta_ads", origemCampanha: longa })} />);
    expect(screen.getByText("Meta Ads · Campanha de captação de gest…")).toBeInTheDocument();
    expect(screen.getByTitle(`De onde veio esta família. Campanha: ${longa}`)).toBeInTheDocument();
  });

  it("origem sem campanha mostra só o rótulo; desconhecida ou ausente não mostra etiqueta", () => {
    const { unmount } = render(<MetaFicha ficha={ficha({ origem: "google" })} />);
    expect(screen.getByText("Google")).toBeInTheDocument();
    unmount();
    render(<MetaFicha ficha={ficha({ origem: "desconhecida" })} />);
    expect(screen.queryByTitle(/De onde veio/)).toBeNull();
    expect(screen.getByText("Novo")).toBeInTheDocument();
  });

  it("em perda ou intercorrência com freio, a origem sai do cabeçalho", () => {
    render(<MetaFicha ficha={{ ...ficha({ origem: "meta_ads", origemCampanha: "Campanha de dezembro" }), estadoSensivel: "bloqueio_total" }} />);
    expect(screen.queryByTitle(/De onde veio/)).toBeNull();
    expect(screen.queryByText(/Meta Ads/)).toBeNull();
  });
});
