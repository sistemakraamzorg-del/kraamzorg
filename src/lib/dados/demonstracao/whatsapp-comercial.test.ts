import { describe, expect, it } from "vitest";
import { resolverPeriodo } from "@/lib/periodo";
import { whatsappComercialDemonstracao } from "./whatsapp-comercial";

const base = {
  nomeContato: null,
  telefoneE164: "+5511900000001",
  agentePausadoAte: null,
  agenteEncerradoEm: null,
  agenteEncerradoMotivo: null,
} as const;

const msg = (
  conversaId: string,
  direcao: "entrada" | "saida",
  enviadaEm: string,
) => ({
  id: `${conversaId}-${enviadaEm}`,
  conversaId,
  direcao,
  enviadoPor: direcao === "entrada" ? ("cliente" as const) : ("ia" as const),
  tipo: "texto",
  conteudo: "segredo",
  enviadaEm,
});

describe("whatsappComercialDemonstracao", () => {
  it("conta como privado.whatsapp_comercial e nunca leva conteúdo", () => {
    const periodo = resolverPeriodo({}, "30d", "2026-12-19");
    const r = whatsappComercialDemonstracao(
      {
        conversas: [
          // A: lead com família, última é da família
          {
            ...base,
            id: "a",
            familiaId: "f",
            classificacao: "lead",
            ultimaEntradaEm: "2026-12-10T15:00:00Z",
            ultimaSaidaEm: "2026-12-10T14:00:00Z",
          },
          // B: sem família, respondida
          {
            ...base,
            id: "b",
            familiaId: null,
            classificacao: "nao_classificado",
            nomeContato: "Maria Souza",
            telefoneE164: "+5511900001631",
            ultimaEntradaEm: "2026-12-15T12:00:00Z",
            ultimaSaidaEm: "2026-12-15T12:30:00Z",
          },
          // C: fornecedor, fora
          {
            ...base,
            id: "c",
            familiaId: null,
            classificacao: "fornecedor",
            ultimaEntradaEm: "2026-12-16T12:00:00Z",
            ultimaSaidaEm: null,
          },
          // D: lead em silêncio depois da nossa mensagem (cadência), entrada no período anterior
          {
            ...base,
            id: "d",
            familiaId: "g",
            classificacao: "lead",
            ultimaEntradaEm: "2026-11-10T12:00:00Z",
            ultimaSaidaEm: "2026-11-12T12:00:00Z",
          },
        ],
        mensagens: [
          msg("a", "entrada", "2026-12-09T13:00:00Z"),
          msg("a", "saida", "2026-12-10T14:00:00Z"),
          msg("a", "entrada", "2026-12-10T15:00:00Z"),
          msg("b", "entrada", "2026-12-15T12:00:00Z"),
          msg("b", "saida", "2026-12-15T12:30:00Z"),
          msg("c", "entrada", "2026-12-16T12:00:00Z"),
          msg("d", "entrada", "2026-11-10T12:00:00Z"),
        ],
      },
      periodo,
    );
    expect(r).toMatchObject({
      recebidas: 3,
      recebidasAnterior: 1,
      aguardando: 1,
      semLead: 1,
      emCadencia: 1,
    });
    expect(r.semLeadLista).toEqual([
      {
        conversaId: "b",
        primeiroNome: "Maria",
        finalTelefone: "1631",
        ultimaEntradaEm: "2026-12-15T12:00:00Z",
      },
    ]);
    expect(JSON.stringify(r)).not.toContain("segredo");
  });
});
