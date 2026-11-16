import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

vi.mock("../final-acoes", () => ({ acaoTranscreverAudio: vi.fn() }));

import type { AudiosDoAtendimento as Dados } from "@/lib/dados/tipos-evolucao";
import { AudiosDoAtendimento } from "./audios-do-atendimento";

const dados = (extra: Partial<Dados> = {}): Dados => ({
  transcricaoAtiva: false,
  urlAssinadaSegundos: 60,
  audios: [
    {
      id: "a1",
      visitaId: "v1",
      diaNumero: 1,
      data: "2026-11-02",
      duracaoSeg: 75,
      status: "pendente",
      criadoEm: "2026-11-02T15:00:00Z",
      transcricao: null,
    },
    {
      id: "a2",
      visitaId: "v2",
      diaNumero: 2,
      data: "2026-11-03",
      duracaoSeg: null,
      status: "transcrito",
      criadoEm: "2026-11-03T15:00:00Z",
      transcricao: "Dia tranquilo, família bem.",
    },
  ],
  ...extra,
});

describe("AudiosDoAtendimento", () => {
  it("diz que o áudio é gravado no sistema e fica no prontuário, e lista por dia com o botão de ouvir", () => {
    render(<AudiosDoAtendimento dados={dados()} podeTranscrever={false} />);
    expect(
      screen.getByText(/grava o resumo do dia dentro do sistema/),
    ).toBeTruthy();
    expect(screen.getByText(/guardado no prontuário/)).toBeTruthy();
    expect(screen.getByText(/Dia 1/).textContent).toContain("02/11/2026");
    expect(screen.getByText(/Dia 1/).textContent).toContain("1:15");
    expect(screen.getAllByRole("button", { name: "Ouvir" })).toHaveLength(2);
  });

  it("com a transcrição desligada, explica o motivo e não mostra texto nem botão de transcrever", () => {
    render(<AudiosDoAtendimento dados={dados()} podeTranscrever={false} />);
    expect(
      screen.getByText(/transcrição em texto está desligada por enquanto/),
    ).toBeTruthy();
    expect(screen.queryByText("Dia tranquilo, família bem.")).toBeNull();
    expect(screen.queryByRole("button", { name: "Transcrever" })).toBeNull();
  });

  it("com a transcrição ligada, mostra o texto e a coordenação pede a que falta", () => {
    render(
      <AudiosDoAtendimento
        dados={dados({ transcricaoAtiva: true })}
        podeTranscrever
      />,
    );
    expect(screen.getByText("Dia tranquilo, família bem.")).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Transcrever" })).toHaveLength(
      1,
    );
    expect(screen.queryByText(/desligada por enquanto/)).toBeNull();
  });

  it("áudio parado em transcrição continua com o botão, para pedir de novo", () => {
    const base = dados({ transcricaoAtiva: true });
    render(
      <AudiosDoAtendimento
        dados={{
          ...base,
          audios: [{ ...base.audios[0]!, status: "transcrevendo" }],
        }}
        podeTranscrever
      />,
    );
    expect(screen.getByText(/Se demorar, peça de novo/)).toBeTruthy();
    expect(screen.getAllByRole("button", { name: "Transcrever" })).toHaveLength(
      1,
    );
  });

  it("sem áudio nenhum, diz isso em vez de mostrar lista vazia", () => {
    render(
      <AudiosDoAtendimento
        dados={dados({ audios: [] })}
        podeTranscrever={false}
      />,
    );
    expect(
      screen.getByText("Nenhum áudio foi gravado neste atendimento."),
    ).toBeTruthy();
  });

  it("na ficha do cliente (embutido) não repete o título, marca o atendimento em curso e tem frase própria de lista vazia", () => {
    const { container, rerender } = render(
      <AudiosDoAtendimento
        embutido
        podeTranscrever={false}
        dados={dados({
          audios: [{ ...dados().audios[0]!, emCurso: true }],
        })}
      />,
    );
    expect(container.querySelector("h2")).toBeNull();
    expect(screen.getByText(/atendimento em curso/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Ouvir" })).toBeTruthy();
    rerender(
      <AudiosDoAtendimento
        embutido
        podeTranscrever={false}
        dados={dados({ audios: [] })}
      />,
    );
    expect(
      screen.getByText(
        "Nenhum áudio foi gravado nos atendimentos desta família.",
      ),
    ).toBeTruthy();
  });
});
