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
});
