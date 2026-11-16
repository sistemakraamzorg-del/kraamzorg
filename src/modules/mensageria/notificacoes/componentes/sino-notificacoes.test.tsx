import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const estado = vi.hoisted(() => ({
  caminho: "/inicio",
  empurrar: vi.fn(),
  marcar: vi.fn(),
}));

vi.mock("next/navigation", () => ({
  usePathname: () => estado.caminho,
  useRouter: () => ({ push: estado.empurrar }),
}));
vi.mock("../acoes", () => ({
  marcarNotificacoesLidasAction: estado.marcar,
  alternarAreaNotificacaoAction: vi.fn(),
}));

import type { AvisoCentral } from "../tipos";
import { SinoNotificacoes } from "./sino-notificacoes";

const aviso = (extra: Partial<AvisoCentral>): AvisoCentral => ({
  id: "a1",
  prioridade: "normal",
  titulo: "Evolução aprovada. Já pode enviar ao médico.",
  link: "/minhas-evolucoes",
  area: "assistencial",
  lida: false,
  criadaEm: "2026-11-16T12:00:00.000Z",
  ...extra,
});

beforeEach(() => {
  estado.caminho = "/inicio";
  estado.empurrar.mockReset();
  estado.marcar.mockReset().mockResolvedValue({});
});

describe("SinoNotificacoes", () => {
  it("diz no nome do botão quantos avisos novos há, e o contador é neutro", () => {
    render(
      <SinoNotificacoes
        naoLidas={2}
        avisos={[aviso({}), aviso({ id: "a2" })]}
        hrefTela="/mais/notificacoes"
      />,
    );
    const botao = screen.getByRole("button", {
      name: "Notificações, 2 avisos novos",
    });
    expect(botao).toBeInTheDocument();
    const contador = screen.getByText("2");
    expect(contador.className).toContain("bg-areia");
    expect(contador.className).not.toContain("bg-alerta");
  });

  it("sem aviso novo não mostra contador; acima de 99 mostra 99+", () => {
    const { rerender } = render(
      <SinoNotificacoes
        naoLidas={0}
        avisos={[]}
        hrefTela="/mais/notificacoes"
      />,
    );
    expect(
      screen.getByRole("button", { name: "Notificações, nenhum aviso novo" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("0")).not.toBeInTheDocument();
    rerender(
      <SinoNotificacoes
        naoLidas={250}
        avisos={[aviso({})]}
        hrefTela="/mais/notificacoes"
      />,
    );
    expect(screen.getByText("99+")).toBeInTheDocument();
  });

  it("dentro do checklist da visita o sino não aparece", () => {
    estado.caminho = "/visita/abc";
    render(
      <SinoNotificacoes
        naoLidas={1}
        avisos={[aviso({})]}
        hrefTela="/perfil/notificacoes"
      />,
    );
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("abre a lista, tocar no aviso novo o marca como lido e abre a tela dele", async () => {
    const usuario = userEvent.setup();
    render(
      <SinoNotificacoes
        naoLidas={1}
        avisos={[aviso({}), aviso({ id: "a2", lida: true, titulo: "Já lido" })]}
        hrefTela="/perfil/notificacoes"
      />,
    );
    await usuario.click(screen.getByRole("button", { name: /Notificações/ }));
    expect(
      screen.getByRole("link", { name: /Escolher de quais áreas/ }),
    ).toHaveAttribute("href", "/perfil/notificacoes");
    await usuario.click(
      screen.getByRole("link", { name: /Evolução aprovada/ }),
    );
    await waitFor(() => expect(estado.empurrar).toHaveBeenCalled());
    expect(estado.marcar).toHaveBeenCalledWith(["a1"]);
    expect(estado.empurrar).toHaveBeenCalledWith("/minhas-evolucoes");
  });

  it("aviso já lido não chama o banco de novo; 'Marcar todas' chama sem lista", async () => {
    const usuario = userEvent.setup();
    render(
      <SinoNotificacoes
        naoLidas={1}
        avisos={[aviso({ id: "a2", lida: true, titulo: "Já lido" }), aviso({})]}
        hrefTela="/mais/notificacoes"
      />,
    );
    await usuario.click(screen.getByRole("button", { name: /Notificações/ }));
    await usuario.click(
      screen.getByRole("button", { name: "Marcar todas como lidas" }),
    );
    await waitFor(() => expect(estado.marcar).toHaveBeenCalledTimes(1));
    expect(estado.marcar).toHaveBeenCalledWith();
    await usuario.click(screen.getByRole("link", { name: /Já lido/ }));
    await waitFor(() => expect(estado.empurrar).toHaveBeenCalled());
    expect(estado.marcar).toHaveBeenCalledTimes(1);
  });

  it("título que ainda é código interno aparece com o rótulo neutro; o corpo nunca aparece", async () => {
    const usuario = userEvent.setup();
    render(
      <SinoNotificacoes
        naoLidas={1}
        avisos={[aviso({ titulo: "visita_reagendada", link: null })]}
        hrefTela="/mais/notificacoes"
      />,
    );
    await usuario.click(screen.getByRole("button", { name: /Notificações/ }));
    expect(screen.getByText("Aviso do sistema")).toBeInTheDocument();
    expect(screen.queryByText("visita_reagendada")).not.toBeInTheDocument();
  });

  it("sem aviso, mostra o estado vazio e o atalho das áreas", async () => {
    const usuario = userEvent.setup();
    render(
      <SinoNotificacoes
        naoLidas={0}
        avisos={[]}
        hrefTela="/mais/notificacoes"
      />,
    );
    await usuario.click(screen.getByRole("button", { name: /Notificações/ }));
    expect(screen.getByText(/Nenhum aviso por aqui/)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Marcar todas como lidas" }),
    ).not.toBeInTheDocument();
  });
});
