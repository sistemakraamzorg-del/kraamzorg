import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { CanaisMarketing } from "@/lib/dados/tipos-relacao";

vi.mock("../acoes", () => ({ acaoSalvarCanal: vi.fn(async () => ({})) }));

import { GeradorLinks } from "./gerador-links";

const canais: CanaisMarketing = {
  numeroE164: "+5511900000001",
  prefixo: "KZ",
  textoModelo: "Olá, quero conhecer a Kraamzorg. ({codigo})",
  canais: [
    {
      id: "00000000-0000-4000-8000-000000000001",
      codigo: "META",
      nome: "Anúncios da Meta",
      origem: "meta_ads",
      ativo: true,
      visitas: 2,
      conversas: 1,
    },
  ],
};

describe("canais de captação na tela (D-39, item 5)", () => {
  it("mostra, prontos para copiar, a página, o modelo de UTM, o texto com o código e o link wa.me", () => {
    const { container } = render(
      <GeradorLinks canais={canais} enderecoBase="https://app.exemplo.invalid" />,
    );
    const textos = Array.from(container.querySelectorAll("code, p")).map((n) => n.textContent);
    expect(textos).toContain("https://app.exemplo.invalid/c/meta");
    expect(textos).toContain(
      "https://app.exemplo.invalid/c/meta?utm_source=FONTE&utm_medium=MEIO&utm_campaign=CAMPANHA",
    );
    expect(textos).toContain("Olá, quero conhecer a Kraamzorg. (KZ-META)");
    expect(textos.some((t) => t?.startsWith("https://wa.me/5511900000001?text="))).toBe(true);
  });

  it("edita nome e origem e ativa ou desativa sem trocar o código", () => {
    render(<GeradorLinks canais={canais} enderecoBase="https://app.exemplo.invalid" />);
    expect(screen.getByText("Editar nome e origem")).toBeInTheDocument();
    const nomes = screen.getAllByRole("textbox", { name: /Nome do canal/ }) as HTMLInputElement[];
    expect(nomes.map((n) => n.value)).toContain("Anúncios da Meta");
    expect(screen.getByRole("button", { name: "Desativar canal" })).toBeInTheDocument();
  });

  it("o Como usar traz os parâmetros da Meta, explica o código perdido e não usa travessão", () => {
    const { container } = render(
      <GeradorLinks canais={canais} enderecoBase="https://app.exemplo.invalid" />,
    );
    const ajuda = container.querySelector("details")!;
    expect(ajuda.textContent).toContain(
      "utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}",
    );
    expect(ajuda.textContent).toContain("KZ-META");
    expect(ajuda.textContent).toMatch(/origem fica desconhecida/);
    expect(container.textContent).not.toMatch(/[–—]/);
  });
});
