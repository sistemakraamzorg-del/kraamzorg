// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";

const atualizar = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: atualizar }),
}));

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

describe("Compositor: anexo e nota de voz (R11, D-41)", () => {
  const peloApp = {
    comercialRespondeNoApp: true,
    assumida: true,
    midiaMaxBytes: 1000,
  };
  const arquivoDeEntrada = () =>
    document.querySelector('input[type="file"]') as HTMLInputElement;

  afterEach(() => {
    vi.unstubAllGlobals();
    atualizar.mockClear();
  });

  it("anexar e gravar só aparecem onde o Enviar pelo app aparece e o canal leva mídia", () => {
    const { unmount } = montar(peloApp);
    expect(screen.getByRole("button", { name: "Anexar foto ou arquivo" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Gravar áudio" })).toBeTruthy();
    unmount();
    for (const extra of [
      { ...peloApp, assumida: false },
      { ...peloApp, midiaMaxBytes: null },
      { ...peloApp, comercialRespondeNoApp: false },
    ]) {
      const tela = montar(extra);
      expect(screen.queryByRole("button", { name: "Anexar foto ou arquivo" })).toBeNull();
      expect(screen.queryByRole("button", { name: "Gravar áudio" })).toBeNull();
      // O emoji não depende do canal.
      expect(screen.getByRole("button", { name: "Abrir emojis" })).toBeTruthy();
      tela.unmount();
    }
  });

  it("documento escolhido sai pela rota de mídia, com o texto como legenda e sem o nome do arquivo", async () => {
    const buscar = vi.fn(async (_url: string, _init: RequestInit) => ({
      ok: true,
      json: async () => ({ sucesso: "Enviado." }),
    }));
    vi.stubGlobal("fetch", buscar);
    montar(peloApp);
    fireEvent.change(arquivoDeEntrada(), {
      target: {
        files: [
          new File(["pdf"], "exame-da-paciente-ficticia.pdf", {
            type: "application/pdf",
          }),
        ],
      },
    });
    await screen.findByText(/Documento pronto para enviar/);
    expect(screen.queryByText(/exame-da-paciente/)).toBeNull();
    fireEvent.change(screen.getByLabelText(/Mensagem para/), {
      target: { value: "Segue o contrato 😊" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
    await waitFor(() => expect(buscar).toHaveBeenCalledOnce());
    const [url, init] = buscar.mock.calls[0]!;
    expect(url).toBe("/api/conversas/conversa-1/midia");
    const dados = init.body as FormData;
    expect(dados.get("legenda")).toBe("Segue o contrato 😊");
    expect((dados.get("arquivo") as File).name).toBe("arquivo");
    await screen.findByText("Enviado.");
    expect(atualizar).toHaveBeenCalled();
    // Saiu: o anexo e a legenda somem da tela.
    expect(screen.queryByText(/Documento pronto/)).toBeNull();
    expect((screen.getByLabelText(/Mensagem para/) as HTMLTextAreaElement).value).toBe("");
  });

  it("arquivo acima do limite ou de tipo não aceito não vira anexo, e a tela diz por quê", async () => {
    const buscar = vi.fn();
    vi.stubGlobal("fetch", buscar);
    montar(peloApp);
    fireEvent.change(arquivoDeEntrada(), {
      target: {
        files: [new File([new Uint8Array(2000)], "a.pdf", { type: "application/pdf" })],
      },
    });
    await screen.findByText(/o limite é/);
    fireEvent.change(arquivoDeEntrada(), {
      target: { files: [new File(["x"], "a.html", { type: "text/html" })] },
    });
    await screen.findByText(/Este tipo de arquivo não sai por aqui/);
    expect(screen.queryByText(/pronto para enviar/)).toBeNull();
    expect(buscar).not.toHaveBeenCalled();
  });

  it("a recusa do servidor (freio, conversa não assumida) aparece e o anexo fica para tentar de novo", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        json: async () => ({ erro: "Família com o freio ligado." }),
      })),
    );
    montar(peloApp);
    fireEvent.change(arquivoDeEntrada(), {
      target: { files: [new File(["x"], "a.png", { type: "image/png" })] },
    });
    await screen.findByText(/Foto pronta para enviar/);
    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
    await screen.findByText("Família com o freio ligado.");
    expect(screen.getByText(/Foto pronta para enviar/)).toBeTruthy();
    expect(atualizar).not.toHaveBeenCalled();
  });

  it("gravar, ver o tempo, parar: a nota de voz fica pronta e sai sem legenda", async () => {
    const parar = vi.fn();
    class GravadorFalso {
      state = "inactive";
      mimeType = "audio/webm;codecs=opus";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["voz"]) });
        this.onstop?.();
      }
    }
    vi.stubGlobal("MediaRecorder", GravadorFalso);
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => ({ getTracks: () => [{ stop: parar }] }),
      },
    });
    URL.createObjectURL = vi.fn(() => "blob:voz");
    URL.revokeObjectURL = vi.fn();
    const buscar = vi.fn(async (_url: string, _init: RequestInit) => ({
      ok: true,
      json: async () => ({ sucesso: "Enviado." }),
    }));
    vi.stubGlobal("fetch", buscar);

    montar(peloApp);
    fireEvent.change(screen.getByLabelText(/Mensagem para/), {
      target: { value: "rascunho" },
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Gravar áudio" }));
    });
    expect(screen.getByText("Gravando")).toBeTruthy();
    expect(screen.getByText("0:00")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Cancelar" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Parar" }));
    await screen.findByText("Nota de voz pronta para enviar");
    expect(parar).toHaveBeenCalled(); // o microfone é solto

    fireEvent.click(screen.getByRole("button", { name: /Enviar/ }));
    await waitFor(() => expect(buscar).toHaveBeenCalledOnce());
    const dados = buscar.mock.calls[0]![1].body as FormData;
    expect((dados.get("arquivo") as File).type).toBe("audio/webm;codecs=opus");
    expect(dados.get("legenda")).toBeNull();
    await screen.findByText("Enviado.");
    // O texto que estava no campo não foi junto e continua lá.
    expect((screen.getByLabelText(/Mensagem para/) as HTMLTextAreaElement).value).toBe("rascunho");
  });

  it("cancelar a gravação descarta o áudio; microfone bloqueado vira aviso", async () => {
    class GravadorFalso {
      state = "inactive";
      mimeType = "audio/mp4";
      ondataavailable: ((e: { data: Blob }) => void) | null = null;
      onstop: (() => void) | null = null;
      start() {
        this.state = "recording";
      }
      stop() {
        this.state = "inactive";
        this.ondataavailable?.({ data: new Blob(["voz"]) });
        this.onstop?.();
      }
    }
    vi.stubGlobal("MediaRecorder", GravadorFalso);
    let liberado = true;
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: {
        getUserMedia: async () => {
          if (!liberado) throw new Error("NotAllowedError");
          return { getTracks: () => [{ stop() {} }] };
        },
      },
    });
    montar(peloApp);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Gravar áudio" }));
    });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    await waitFor(() => expect(screen.queryByText("Gravando")).toBeNull());
    expect(screen.queryByText(/Nota de voz pronta/)).toBeNull();

    liberado = false;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Gravar áudio" }));
    });
    expect(screen.getByText(/O microfone está bloqueado/)).toBeTruthy();
  });
});
