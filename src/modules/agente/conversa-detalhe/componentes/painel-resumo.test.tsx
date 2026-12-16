// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";

vi.mock("../../acoes", () => ({
  acaoPausarConversa: async () => ({}),
  acaoRetomarAgenteComercial: async () => ({}),
  acaoRetomarPausaManual: async () => ({}),
}));
vi.mock("@/modules/crm/pipeline/acoes", () => ({
  acaoMarcarEquipe: async () => ({}),
  acaoVoltarParaLeads: async () => ({}),
}));

import type { ConversaComPausa } from "../../tipos";
import { FaixaEstadoConversa } from "./painel-resumo";

function conversa(
  classificacao: ConversaComPausa["classificacao"],
): ConversaComPausa {
  return {
    id: "conversa-1",
    familiaId: null,
    nomeFamilia: null,
    nomeContato: "Contato Teste",
    telefoneE164: "+5511900000000",
    classificacao,
    agentePausadoAte: null,
    agenteEncerradoEm: null,
    agenteEncerradoMotivo: null,
    ultimaEntradaEm: null,
    ultimaSaidaEm: null,
    transferenciaAbertaId: null,
    pausaMotivo: null,
    situacao: "nao_lead",
    ultimaMensagem: null,
    transferenciaAberta: null,
    estadoSensivel: "normal",
  };
}

function montar(classificacao: ConversaComPausa["classificacao"]) {
  return render(
    <FaixaEstadoConversa
      conversa={conversa(classificacao)}
      comTransferencia={false}
      textoNaoLead={null}
      ficha={null}
    />,
  );
}

afterEach(cleanup);

describe("FaixaEstadoConversa: não lead (D-40)", () => {
  it("fornecedor: a frase vale para quem a Isadora identificou e para quem a equipe marcou", () => {
    // A tela não sabe quem classificou. Marcado pela equipe, nenhuma mensagem sai.
    montar("fornecedor");
    expect(
      screen.queryByText(
        /A Isadora manda uma resposta de encaminhamento e depois/,
      ),
    ).toBeNull();
    expect(
      screen.getByText(/Marcado pela equipe, nenhuma mensagem sai/),
    ).toBeTruthy();
  });

  it("candidata: só a Isadora classifica, a frase de encaminhamento continua", () => {
    montar("candidata");
    expect(
      screen.getByText(
        /A Isadora manda uma resposta de encaminhamento e depois/,
      ),
    ).toBeTruthy();
  });
});
