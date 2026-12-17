import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import Pagina, { generateMetadata } from "./page";

const plataforma = vi.hoisted(() => vi.fn());
vi.mock("@/lib/pwa/plataforma", () => ({ plataformaDoNavegador: plataforma }));
vi.mock("@/lib/pwa/service-worker", () => ({
  registrarServiceWorker: vi.fn(),
}));

for (const app of ["equipe", undefined, "outro", ["equipe", "equipe"]]) {
  const equipe = app === "equipe";
  const props = { searchParams: Promise.resolve({ app }) };
  const destino = location.origin + "/instalar" + (equipe ? "?app=equipe" : "");
  const pagina = () => Pagina(props);
  it("cópia e alternativa manual " + JSON.stringify(app), async () => {
    plataforma.mockReturnValue("iphone_outro");
    const writeText = vi.fn().mockRejectedValue(new Error("negado"));
    Object.defineProperty(navigator, "clipboard", {
      configurable: true,
      value: { writeText },
    });
    render(await pagina());
    fireEvent.click(screen.getByText("Copiar o endereço"));
    await screen.findByRole("status");
    expect.soft(writeText).toHaveBeenCalledWith(destino);
    expect(screen.getByText(/\/instalar/).textContent).toBe(destino);
  });
  it("manifesto e abertura " + JSON.stringify(app), async () => {
    plataforma.mockReturnValue("instalado");
    render(await pagina());
    expect((await generateMetadata(props)).manifest).toBe(
      equipe ? "/manifest-equipe.webmanifest" : "/manifest.webmanifest",
    );
    expect(screen.getByRole("link")).toHaveAttribute(
      "href",
      equipe ? "/inicio" : "/hoje",
    );
    if (equipe)
      expect(document.body.textContent).not.toMatch(/sem sinal|falta sinal/);
  });
}
