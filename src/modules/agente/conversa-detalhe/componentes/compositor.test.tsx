// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";

const registrarIntencao = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("../acoes", () => ({
  acaoEnviarMensagemConversa: async () => ({}),
  acaoRegistrarIntencaoResposta: registrarIntencao,
}));

import { Compositor } from "./compositor";

function montar(extra: Partial<Parameters<typeof Compositor>[0]> = {}) {
  return render(
    <Compositor
      conversaId="conversa-1"
      familiaId="familia-1"
      telefoneE164="+5511900000000"
      nomeContato="Família Teste"
      formularioContrato={null}
      comercialRespondeNoApp={false}
      assumida={false}
      freioAtivo={false}
      {...extra}
    />,
  );
}

describe("Compositor: resposta manual com autor (D-29)", () => {
  it("diz quando o nome aparece: pelo botão, com o texto igual e dentro do prazo, e que do celular é Equipe", () => {
    montar({ minutosIntencaoResposta: 45 });
    expect(
      screen.getByText(/seu nome só aparece aqui, para a equipe, se o texto/i),
    ).toBeTruthy();
    expect(screen.getByText(/sair em até 45 minutos/i)).toBeTruthy();
    expect(
      screen.getByText(/direto no celular aparece como Equipe/i),
    ).toBeTruthy();
  });

  it("um minuto fica no singular", () => {
    montar({ minutosIntencaoResposta: 1 });
    expect(screen.getByText(/sair em até 1 minuto\./i)).toBeTruthy();
  });

  it("sem validade configurada a tela não promete o nome", () => {
    montar({ minutosIntencaoResposta: null });
    expect(screen.queryByText(/seu nome só aparece/i)).toBeNull();
    expect(
      screen.getByText(/enviadas pelo celular aparecem aqui como Equipe/i),
    ).toBeTruthy();
  });

  it("tocar em Abrir no WhatsApp com texto guarda a intenção, e o link continua o mesmo", () => {
    registrarIntencao.mockClear();
    montar();
    fireEvent.change(screen.getByLabelText(/Mensagem para/), {
      target: { value: "Oi, tudo bem?" },
    });
    const link = screen.getByRole("link", { name: /WhatsApp/ });
    expect(link.getAttribute("href")).toContain("wa.me");
    fireEvent.click(link);
    expect(registrarIntencao).toHaveBeenCalledWith(
      "conversa-1",
      "Oi, tudo bem?",
    );
  });

  it("sem texto não guarda intenção nenhuma", () => {
    registrarIntencao.mockClear();
    montar();
    fireEvent.click(screen.getByRole("link", { name: /WhatsApp/ }));
    expect(registrarIntencao).not.toHaveBeenCalled();
  });
});

describe("Compositor: emoji (R11, D-41)", () => {
  it("o seletor escreve o emoji no campo e o link do WhatsApp leva o emoji inteiro", () => {
    montar();
    fireEvent.change(screen.getByLabelText(/Mensagem para/), {
      target: { value: "Oi" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Abrir emojis" }));
    fireEvent.click(screen.getByRole("button", { name: "coração vermelho" }));
    const campo = screen.getByLabelText(/Mensagem para/) as HTMLTextAreaElement;
    expect(campo.value).toBe("Oi❤️");
    const link = screen.getByRole("link", { name: /WhatsApp/ });
    expect(decodeURIComponent(link.getAttribute("href") ?? "")).toContain(
      "Oi❤️",
    );
  });
});
