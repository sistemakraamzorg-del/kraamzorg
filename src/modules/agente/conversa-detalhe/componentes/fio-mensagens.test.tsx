// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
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
