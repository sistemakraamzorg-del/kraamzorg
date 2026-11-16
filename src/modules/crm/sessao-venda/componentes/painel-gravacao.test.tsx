// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("../acoes", () => ({ acaoRegistrarGravacao: vi.fn() }));

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GravacaoSessao } from "@/lib/dados/tipos-venda";
import { ORIGEM_TRANSCRICAO, TRANSCRICAO_CHEGA_SOZINHA } from "../mensagens";
import { PainelGravacao } from "./painel-gravacao";

/**
 * R6d: o bloco da gravação diz de onde veio a transcrição e, com a busca do
 * Google ligada e a transcrição ainda vazia, que ela chega sozinha. O
 * formulário manda a origem (colada ou arquivo) junto.
 */

const SESSAO = "33333333-3333-4333-8333-333333333333";
const gravacao = (extra: Partial<GravacaoSessao> = {}): GravacaoSessao => ({
  sessaoId: SESSAO,
  consentimento: true,
  consentimentoVersao: "1-teste",
  consentimentoEm: "2026-11-16T13:00:00.000Z",
  transcricao: null,
  transcricaoOrigem: null,
  transcricaoChegaSozinha: false,
  resumo: null,
  ...extra,
});

const origemEnviada = (container: HTMLElement) =>
  (
    container.querySelector(
      'input[name="origemTranscricao"]',
    ) as HTMLInputElement
  ).value;

describe("PainelGravacao · origem e transcrição do Google", () => {
  it("mostra que a transcrição veio do Google Meet", () => {
    render(
      <PainelGravacao
        sessaoId={SESSAO}
        termo="Termo de teste."
        gravacao={gravacao({
          transcricao: "Fala de teste.",
          transcricaoOrigem: "google",
        })}
      />,
    );
    expect(screen.getByText(ORIGEM_TRANSCRICAO.google)).toBeTruthy();
    expect(screen.queryByText(TRANSCRICAO_CHEGA_SOZINHA)).toBeNull();
  });

  it("com o recurso ligado e sem transcrição, avisa que ela chega sozinha", () => {
    render(
      <PainelGravacao
        sessaoId={SESSAO}
        termo="Termo de teste."
        gravacao={gravacao({ transcricaoChegaSozinha: true })}
      />,
    );
    expect(screen.getByText(TRANSCRICAO_CHEGA_SOZINHA)).toBeTruthy();
  });

  it("sem consentimento ou com o recurso desligado, não promete nada", () => {
    const { unmount } = render(
      <PainelGravacao
        sessaoId={SESSAO}
        termo="Termo de teste."
        gravacao={gravacao({
          consentimento: false,
          transcricaoChegaSozinha: true,
        })}
      />,
    );
    expect(screen.queryByText(TRANSCRICAO_CHEGA_SOZINHA)).toBeNull();
    unmount();
    render(
      <PainelGravacao
        sessaoId={SESSAO}
        termo="Termo de teste."
        gravacao={gravacao()}
      />,
    );
    expect(screen.queryByText(TRANSCRICAO_CHEGA_SOZINHA)).toBeNull();
  });

  it("manda a origem arquivo quando o texto vem de arquivo e colada quando digitado", async () => {
    const usuario = userEvent.setup();
    const { container } = render(
      <PainelGravacao
        sessaoId={SESSAO}
        termo="Termo de teste."
        gravacao={gravacao()}
      />,
    );
    expect(origemEnviada(container)).toBe("colada");
    const arquivo = new File(["Fala do arquivo."], "reuniao.txt", {
      type: "text/plain",
    });
    await usuario.upload(
      container.querySelector('input[type="file"]') as HTMLInputElement,
      arquivo,
    );
    await vi.waitFor(() => expect(origemEnviada(container)).toBe("arquivo"));
    await usuario.type(screen.getByRole("textbox"), " mais");
    expect(origemEnviada(container)).toBe("colada");
  });

  it("os textos novos não têm travessão nem meia-risca", () => {
    for (const t of [
      ...Object.values(ORIGEM_TRANSCRICAO),
      TRANSCRICAO_CHEGA_SOZINHA,
    ]) {
      expect(t).not.toMatch(/[–—]/);
    }
  });
});
