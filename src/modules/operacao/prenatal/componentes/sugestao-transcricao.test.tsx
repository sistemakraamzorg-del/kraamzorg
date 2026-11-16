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

import type * as React from "react";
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

const FAMILIA = "22222222-2222-4222-8222-222222222222";

function montar(
  resposta: { ok: true } | { ok: false; erro: string },
  extra: Partial<React.ComponentProps<typeof SugestaoTranscricao>> = {},
) {
  const decidir = vi.fn(async () => resposta);
  const marcarAplicada = vi.fn(async () => ({ ok: true as const }));
  const atualizarDpp = vi.fn(async () => ({ ok: true as const, mudou: true }));
  const aoConfirmar = vi.fn();
  const aoSair = vi.fn();
  const { unmount } = render(
    <SugestaoTranscricao
      sugestao={SUGESTAO}
      familiaId={FAMILIA}
      aoConfirmar={aoConfirmar}
      aoSair={aoSair}
      decidir={decidir}
      marcarAplicada={marcarAplicada}
      atualizarDpp={atualizarDpp}
      {...extra}
    />,
  );
  return {
    decidir,
    aoConfirmar,
    aoSair,
    marcarAplicada,
    atualizarDpp,
    unmount,
  };
}

const COM_DESTINO: Partial<React.ComponentProps<typeof SugestaoTranscricao>> = {
  sugestao: { ...SUGESTAO, destino: "familia_dpp" },
  dppAtual: "2027-02-01",
};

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

  it("confirmar um campo sem destino na família avisa que o campo já foi preenchido e não pergunta da DPP", async () => {
    const usuario = userEvent.setup();
    const { marcarAplicada } = montar({ ok: true });
    await usuario.click(
      screen.getByRole("button", { name: /^Confirmar Data provável do parto/ }),
    );
    expect(marcarAplicada).toHaveBeenCalledWith({
      familiaId: FAMILIA,
      sugestaoIds: [SUGESTAO.id],
    });
    expect(screen.queryByText(/Atualizar também a DPP/)).toBeNull();
  });

  it("DPP diferente da DPP da família: confirma, preenche o campo e pergunta, com a atual e a nova", async () => {
    const usuario = userEvent.setup();
    const { aoConfirmar, aoSair, atualizarDpp } = montar(
      { ok: true },
      COM_DESTINO,
    );
    await usuario.click(
      screen.getByRole("button", { name: /^Confirmar Data provável do parto/ }),
    );
    expect(aoConfirmar).toHaveBeenCalledTimes(1);
    expect(aoSair).not.toHaveBeenCalled();
    expect(
      screen.getByText("Atualizar também a DPP da família?"),
    ).toBeInTheDocument();
    expect(screen.getByText(/hoje é 01\/02\/2027/)).toBeInTheDocument();
    expect(
      screen.getByText(/acabou de confirmar é 15\/03\/2027/),
    ).toBeInTheDocument();
    expect(atualizarDpp).not.toHaveBeenCalled();
  });

  it("escolher atualizar chama a função própria e só então tira o cartão", async () => {
    const usuario = userEvent.setup();
    const { aoSair, atualizarDpp, marcarAplicada } = montar(
      { ok: true },
      COM_DESTINO,
    );
    await usuario.click(
      screen.getByRole("button", { name: /^Confirmar Data provável do parto/ }),
    );
    await usuario.click(
      screen.getByRole("button", { name: "Atualizar a DPP da família" }),
    );
    expect(atualizarDpp).toHaveBeenCalledWith({
      sugestaoId: SUGESTAO.id,
      familiaId: FAMILIA,
    });
    expect(aoSair).toHaveBeenCalledTimes(1);
    expect(marcarAplicada).not.toHaveBeenCalled();
  });

  it("manter a DPP atual não chama a atualização, só avisa que o campo foi preenchido", async () => {
    const usuario = userEvent.setup();
    const { aoSair, atualizarDpp, marcarAplicada } = montar(
      { ok: true },
      COM_DESTINO,
    );
    await usuario.click(
      screen.getByRole("button", { name: /^Confirmar Data provável do parto/ }),
    );
    await usuario.click(
      screen.getByRole("button", { name: "Manter a DPP atual" }),
    );
    expect(atualizarDpp).not.toHaveBeenCalled();
    expect(marcarAplicada).toHaveBeenCalledTimes(1);
    expect(aoSair).toHaveBeenCalledTimes(1);
  });

  it("mudar de etapa antes de responder vale como manter a DPP atual", async () => {
    const usuario = userEvent.setup();
    const { aoSair, atualizarDpp, marcarAplicada, unmount } = montar(
      { ok: true },
      COM_DESTINO,
    );
    await usuario.click(
      screen.getByRole("button", { name: /^Confirmar Data provável do parto/ }),
    );
    expect(
      screen.getByText("Atualizar também a DPP da família?"),
    ).toBeInTheDocument();
    unmount();
    expect(atualizarDpp).not.toHaveBeenCalled();
    expect(marcarAplicada).toHaveBeenCalledTimes(1);
    expect(aoSair).toHaveBeenCalledTimes(1);
  });

  it("responder antes de sair não repete o aviso ao desmontar", async () => {
    const usuario = userEvent.setup();
    const { aoSair, marcarAplicada, unmount } = montar(
      { ok: true },
      COM_DESTINO,
    );
    await usuario.click(
      screen.getByRole("button", { name: /^Confirmar Data provável do parto/ }),
    );
    await usuario.click(
      screen.getByRole("button", { name: "Manter a DPP atual" }),
    );
    unmount();
    expect(marcarAplicada).toHaveBeenCalledTimes(1);
    expect(aoSair).toHaveBeenCalledTimes(1);
  });

  it("se a atualização falhar, a pergunta continua na tela com a frase do erro", async () => {
    const usuario = userEvent.setup();
    const { aoSair } = montar(
      { ok: true },
      {
        ...COM_DESTINO,
        atualizarDpp: vi.fn(async () => ({
          ok: false as const,
          erro: "Essa data provável do parto está longe demais de hoje.",
        })),
      },
    );
    await usuario.click(
      screen.getByRole("button", { name: /^Confirmar Data provável do parto/ }),
    );
    await usuario.click(
      screen.getByRole("button", { name: "Atualizar a DPP da família" }),
    );
    expect(aoSair).not.toHaveBeenCalled();
    expect(screen.getByRole("alert")).toHaveTextContent(/longe demais/);
  });

  it("DPP igual à da família não pergunta nada", async () => {
    const usuario = userEvent.setup();
    const { aoSair } = montar(
      { ok: true },
      { ...COM_DESTINO, dppAtual: "2027-03-15" },
    );
    await usuario.click(
      screen.getByRole("button", { name: /^Confirmar Data provável do parto/ }),
    );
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
