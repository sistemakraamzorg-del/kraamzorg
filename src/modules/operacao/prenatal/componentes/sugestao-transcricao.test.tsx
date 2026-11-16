// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/sessao", () => ({
  obterSessao: async () => null,
  exigirSessao: async () => {
    throw new Error("sem sessão no teste");
  },
}));

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  SugestaoTranscricao,
  type SugestaoDoCampo,
} from "./sugestao-transcricao";

/**
 * A sugestão acima do campo da entrevista (R6, ação 17): um toque confirma,
 * corrige ou descarta, e o campo só é preenchido depois de a confirmação
 * ficar registrada.
 */

const SUGESTAO: SugestaoDoCampo = {
  id: "11111111-1111-4111-8111-111111111111",
  campo: "B.data_provavel_do_parto",
  rotulo: "Data provável do parto",
  valor: "2027-03-15",
  exibicao: "15/03/2027",
  trecho: "A data provável do parto é quinze de março",
};

function montar(resposta: { ok: true } | { ok: false; erro: string }) {
  const decidir = vi.fn(async () => resposta);
  const aoConfirmar = vi.fn();
  const aoSair = vi.fn();
  render(
    <SugestaoTranscricao
      sugestao={SUGESTAO}
      aoConfirmar={aoConfirmar}
      aoSair={aoSair}
      decidir={decidir}
    />,
  );
  return { decidir, aoConfirmar, aoSair };
}

describe("SugestaoTranscricao", () => {
  it("mostra o valor como sugestão, com o trecho que o sustenta", () => {
    montar({ ok: true });
    expect(screen.getByText("Sugestão da transcrição")).toBeInTheDocument();
    expect(screen.getByText(/15\/03\/2027/)).toBeInTheDocument();
    expect(
      screen.getByText(/A data provável do parto é quinze de março/),
    ).toBeInTheDocument();
  });

  it("confirmar registra a decisão e só então preenche o campo", async () => {
    const usuario = userEvent.setup();
    const { decidir, aoConfirmar, aoSair } = montar({ ok: true });
    await usuario.click(
      screen.getByRole("button", { name: /^Confirmar Data provável do parto/ }),
    );
    expect(decidir).toHaveBeenCalledWith({
      sugestaoId: SUGESTAO.id,
      decisao: "confirmada",
    });
    expect(aoConfirmar).toHaveBeenCalledTimes(1);
    expect(aoSair).toHaveBeenCalledTimes(1);
  });

  it("se o registro falhar, nada é preenchido e a sugestão continua na tela", async () => {
    const usuario = userEvent.setup();
    const { aoConfirmar, aoSair } = montar({
      ok: false,
      erro: "Essa sugestão já foi confirmada ou descartada.",
    });
    await usuario.click(
      screen.getByRole("button", { name: /^Confirmar Data provável do parto/ }),
    );
    expect(aoConfirmar).not.toHaveBeenCalled();
    expect(aoSair).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/já foi confirmada/);
  });

  it("corrigir e descartar tiram a sugestão sem preencher o campo", async () => {
    const usuario = userEvent.setup();
    const corrigir = montar({ ok: true });
    await usuario.click(screen.getByRole("button", { name: /^Corrigir/ }));
    expect(corrigir.decidir).toHaveBeenCalledWith({
      sugestaoId: SUGESTAO.id,
      decisao: "corrigida",
    });
    expect(corrigir.aoConfirmar).not.toHaveBeenCalled();
    expect(corrigir.aoSair).toHaveBeenCalledTimes(1);
  });

  it("descartar registra descartada", async () => {
    const usuario = userEvent.setup();
    const { decidir, aoConfirmar, aoSair } = montar({ ok: true });
    await usuario.click(screen.getByRole("button", { name: /^Descartar/ }));
    expect(decidir).toHaveBeenCalledWith({
      sugestaoId: SUGESTAO.id,
      decisao: "descartada",
    });
    expect(aoConfirmar).not.toHaveBeenCalled();
    expect(aoSair).toHaveBeenCalledTimes(1);
  });
});
