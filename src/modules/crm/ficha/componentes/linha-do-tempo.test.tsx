import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { LinhaDoTempo } from "./linha-do-tempo";

describe("linha do tempo: origem do lead (0109, D-39)", () => {
  it("mostra o canal e as etiquetas UTM da campanha no evento de origem", () => {
    render(
      <LinhaDoTempo
        eventos={[
          {
            id: 1,
            tipo: "origem",
            titulo: "Origem registrada pelo link do canal",
            criadoEm: "2026-12-12T12:00:00Z",
            restrito: false,
            dados: {
              canal: "META",
              origem: "meta_ads",
              utm: { utm_source: "meta", utm_medium: "paid", utm_campaign: "dezembro_2026", utm_content: "video_parto" },
            },
          },
        ]}
      />,
    );
    expect(screen.getByText("Origem registrada pelo link do canal")).toBeInTheDocument();
    expect(screen.getByText("META")).toBeInTheDocument();
    expect(screen.getByText("Campanha").nextSibling).toHaveTextContent("dezembro_2026");
    expect(screen.getByText("Anúncio").nextSibling).toHaveTextContent("video_parto");
    expect(screen.queryByText("Termo")).toBeNull();
  });

  it("[0116] mostra o anúncio de clique para o WhatsApp e de quem é o clique, sem o código do clique", () => {
    render(
      <LinhaDoTempo
        eventos={[
          {
            id: 2,
            tipo: "origem",
            titulo: "Origem registrada pelo anúncio que abre o WhatsApp",
            criadoEm: "2026-12-15T12:00:00Z",
            restrito: false,
            dados: {
              canal: "METAWPP",
              origem: "meta_ads",
              utm: { anuncio_id: "120210000000000001", anuncio_titulo: "Campanha de dezembro", anuncio_url: "https://fb.me/abc123", ctwa_clid: "clid-secreto" },
            },
          },
          {
            id: 3,
            tipo: "origem",
            titulo: "Origem registrada pelo formulário do site",
            criadoEm: "2026-12-15T13:00:00Z",
            restrito: false,
            dados: { canal: "SITE", origem: "meta_ads", utm: { fbclid: "IwAR0-secreto" } },
          },
        ]}
      />,
    );
    expect(screen.getByText("Título do anúncio").nextSibling).toHaveTextContent("Campanha de dezembro");
    expect(screen.getByText("Código do anúncio").nextSibling).toHaveTextContent("120210000000000001");
    expect(screen.getByText("Anúncio que abre o WhatsApp")).toBeInTheDocument();
    expect(screen.getByText("Meta (fbclid)")).toBeInTheDocument();
    expect(screen.queryByText(/secreto/)).toBeNull();
  });
});
