// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { Mensagem } from "@/lib/dados/tipos";
import type { ItemFio } from "../../tipos";
import { FioMensagens } from "./fio-mensagens";

const AGORA = new Date("2026-11-16T15:00:00.000Z");

function resposta(id: string, autorNome: string | null): ItemFio {
  return {
    tipo: "mensagem",
    chave: `m:${id}`,
    em: "2026-11-16T13:00:00.000Z",
    autorNome,
    mensagem: {
      id,
      direcao: "saida",
      enviadoPor: "humano",
      tipo: "texto",
      conteudo: `Texto fictício ${id}`,
      enviadaEm: "2026-11-16T13:00:00.000Z",
    },
  };
}

describe("FioMensagens: quem respondeu, para a equipe (D-29)", () => {
  it("mostra o nome de quem escreveu pelo sistema e 'Equipe' no que veio do aparelho", () => {
    render(
      <FioMensagens
        agora={AGORA}
        fio={[resposta("1", "Pessoa Teste Dois"), resposta("2", null)]}
      />,
    );
    expect(screen.getByText("Pessoa Teste Dois")).toBeInTheDocument();
    expect(screen.getByText("Equipe")).toBeInTheDocument();
  });

  it("mostra a passagem entre colegas com o recado marcado como interno", () => {
    render(
      <FioMensagens
        agora={AGORA}
        fio={[
          resposta("1", "Você"),
          {
            tipo: "mencao",
            chave: "t:1",
            em: "2026-11-16T13:30:00.000Z",
            texto: "Você passou a conversa para Pessoa Teste Dois.",
            nota: "Recado fictício",
          },
        ]}
      />,
    );
    expect(
      screen.getByText("Você passou a conversa para Pessoa Teste Dois."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Recado interno, a família não vê:"),
    ).toBeInTheDocument();
    expect(screen.getByText("Recado fictício")).toBeInTheDocument();
  });

  it("sem nada ainda, diz que não há mensagens", () => {
    render(<FioMensagens agora={AGORA} fio={[]} />);
    expect(
      screen.getByText("Ainda não há mensagens registradas nesta conversa."),
    ).toBeInTheDocument();
  });
});

describe("FioMensagens: mídia aberta por toque (R11, D-41)", () => {
  function midia(extra: Partial<Mensagem>): ItemFio {
    return {
      tipo: "mensagem",
      chave: `m:${extra.id}`,
      em: "2026-11-16T13:00:00.000Z",
      autorNome: null,
      mensagem: {
        id: "x",
        direcao: "entrada",
        enviadoPor: "cliente",
        tipo: "imagem",
        conteudo: null,
        enviadaEm: "2026-11-16T13:00:00.000Z",
        ...extra,
      },
    };
  }

  it("foto recebida: aviso de saúde, botão de ver e nenhuma imagem antes do toque", () => {
    const { container } = render(
      <FioMensagens
        agora={AGORA}
        fio={[midia({ id: "f1", temMidia: true, conteudo: "Legenda fictícia" })]}
      />,
    );
    expect(screen.getByText("Chegou uma foto pelo WhatsApp")).toBeInTheDocument();
    expect(
      screen.getByText("Pode conter informação de saúde. Abra com cuidado."),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Ver foto" })).toBeInTheDocument();
    expect(screen.getByText("Legenda fictícia")).toBeInTheDocument();
    expect(container.querySelector("img, audio, video")).toBeNull();
  });

  it("áudio recebido mostra a transcrição junto do botão de ouvir", () => {
    render(
      <FioMensagens
        agora={AGORA}
        fio={[
          midia({
            id: "a1",
            tipo: "audio",
            temMidia: true,
            transcricao: "Transcrição fictícia",
          }),
        ]}
      />,
    );
    expect(screen.getByRole("button", { name: "Ouvir áudio" })).toBeInTheDocument();
    expect(screen.getByText("Áudio transcrito")).toBeInTheDocument();
    expect(screen.getByText("Transcrição fictícia")).toBeInTheDocument();
  });

  it("o que a equipe enviou diz enviada, sem aviso de saúde; sem id do provedor, não há botão", () => {
    render(
      <FioMensagens
        agora={AGORA}
        fio={[
          midia({ id: "d1", tipo: "documento", direcao: "saida", enviadoPor: "humano" }),
          midia({ id: "f2" }),
        ]}
      />,
    );
    expect(screen.getByText("Documento enviado")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Pode conter informação de saúde. Abra com cuidado no WhatsApp.",
      ),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("tipo que a UAZAPI não classifica ('outro') com texto e id do provedor é só texto", () => {
    render(
      <FioMensagens
        agora={AGORA}
        fio={[midia({ id: "o1", tipo: "outro", temMidia: true, conteudo: "Texto fictício" })]}
      />,
    );
    expect(screen.getByText("Texto fictício")).toBeInTheDocument();
    expect(screen.queryByText(/Chegou/)).toBeNull();
    expect(screen.queryByText(/informação de saúde/)).toBeNull();
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("o toque busca o arquivo na rota da mensagem e mostra o áudio", async () => {
    // O Blob do jsdom e o Response do Node não conversam: basta o que o componente lê.
    const buscar = vi.fn(async () => ({
      ok: true,
      blob: async () => new Blob(["x"], { type: "audio/mpeg" }),
    }));
    vi.stubGlobal("fetch", buscar);
    URL.createObjectURL = vi.fn(() => "blob:teste");
    URL.revokeObjectURL = vi.fn();
    const { container } = render(
      <FioMensagens
        agora={AGORA}
        fio={[midia({ id: "a2", tipo: "audio", temMidia: true })]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ouvir áudio" }));
    await waitFor(() =>
      expect(container.querySelector("audio")?.getAttribute("src")).toBe(
        "blob:teste",
      ),
    );
    expect(buscar).toHaveBeenCalledWith(
      "/api/conversas/mensagens/a2/midia",
      { cache: "no-store" },
    );
    vi.unstubAllGlobals();
  });

  it("[R13] sem a verificação em duas etapas, mostra a frase da rota e o caminho para ativar", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => ({
        ok: false,
        status: 403,
        json: async () => ({
          erro: "Para abrir fotos, áudios e documentos da família, é preciso entrar com a verificação em duas etapas.",
          mfa: "/mfa/cadastro",
        }),
      })),
    );
    render(
      <FioMensagens
        agora={AGORA}
        fio={[midia({ id: "f9", tipo: "imagem", temMidia: true })]}
      />,
    );
    fireEvent.click(screen.getByRole("button", { name: "Ver foto" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "é preciso entrar com a verificação em duas etapas",
    );
    const link = screen.getByRole("link", {
      name: "Ativar a verificação em duas etapas (abre em outra aba)",
    });
    expect(link).toHaveAttribute(
      "href",
      `/mfa/cadastro?proximo=${encodeURIComponent(window.location.pathname)}`,
    );
    // Em outra aba: o texto que a pessoa já digitou na conversa não se perde.
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", "noopener");
    vi.unstubAllGlobals();
  });
});
