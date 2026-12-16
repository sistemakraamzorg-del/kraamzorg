import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/navigation", () => ({
  usePathname: () => "/inicio",
}));

import { NavegacaoLateral } from "./navegacao-app";

describe("NavegacaoLateral", () => {
  it("oferece o atalho para instalar o aplicativo no rodapé da barra lateral", () => {
    render(
      <NavegacaoLateral
        grupos={[]}
        nome="Ana Lima"
        papeis="Comercial"
      />,
    );

    const instalar = screen.getByRole("link", { name: "Instalar no celular" });
    expect(instalar).toHaveAttribute("href", "/instalar?app=equipe");
    expect(instalar).toHaveClass("min-h-toque");
  });
});
