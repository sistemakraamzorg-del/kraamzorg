import { describe, expect, it } from "vitest";
import { Constants } from "@/lib/db/types";
import type { TipoTarefa } from "@/lib/dados/tipos";
import { explicarTarefa } from "./origem";
import { ROTULO_TIPO_TAREFA } from "./tipos";

const TIPOS = Constants.public.Enums.tipo_tarefa as readonly TipoTarefa[];

describe("explicarTarefa", () => {
  it("todo tipo de tarefa do banco diz de onde veio e o que fazer", () => {
    for (const tipo of TIPOS) {
      const { origem, oQueFazer } = explicarTarefa({ tipo, payload: {} });
      expect(origem.length, tipo).toBeGreaterThan(10);
      expect(oQueFazer.length, tipo).toBeGreaterThan(10);
    }
  });

  // Ata 17/12 item 8: o guia de alta não existe mais.
  it("a tarefa da alta não fala em guia", () => {
    const { oQueFazer } = explicarTarefa({ tipo: "enviar_guia", payload: {} });
    expect(oQueFazer).not.toMatch(/guia/i);
    expect(ROTULO_TIPO_TAREFA.enviar_guia).not.toMatch(/guia/i);
  });

  it("a ação gravada pela automação tem precedência sobre o tipo", () => {
    expect(
      explicarTarefa({
        tipo: "outro",
        payload: { acao: "justificar_freio" },
      }).origem,
    ).toMatch(/freio foi acionado/);
    expect(
      explicarTarefa({ tipo: "outro", payload: { acao: "depoimento" } }).origem,
    ).toMatch(/nota alta/);
    expect(
      explicarTarefa({ tipo: "outro", payload: { acao: "desconhecida" } })
        .origem,
    ).toBe("Aberta por alguém da equipe.");
  });

  // PRD 6.5 e 10.1 [v4.8] (reunião de 10/11): sem enfermeira backup (D-25),
  // designação depois do nascimento e check-in na data da DPP (D-28).
  it("nenhuma tarefa fala em backup; check-in e designação dizem a regra nova", () => {
    for (const tipo of TIPOS) {
      const { origem, oQueFazer } = explicarTarefa({ tipo, payload: {} });
      expect(`${origem} ${oQueFazer}`.toLowerCase(), tipo).not.toContain(
        "backup",
      );
    }
    const checkin = explicarTarefa({ tipo: "checkin_dpp", payload: {} });
    expect(checkin.origem).toMatch(/data provável do parto chegou/);
    expect(checkin.oQueFazer).toMatch(/se o bebê nasceu/);
    const designar = explicarTarefa({
      tipo: "designar_profissional",
      payload: {},
    });
    expect(designar.origem).toMatch(/bebê nasceu/);
    expect(designar.oQueFazer).toMatch(/Radar/);
  });

  it("sem travessão, sem meia-risca e sem número de prazo no texto", () => {
    const textos = [
      ...TIPOS.map((tipo) => explicarTarefa({ tipo, payload: {} })),
      ...[
        "justificar_freio",
        "formulario_contrato",
        "prenatal_urgente",
        "pagamento_confirmado",
        "link_pagamento",
        "relacionamento_medico",
        "depoimento",
        "indicacao",
        "escuta",
        "pesquisa",
        "evolucao_familia",
        "emitir_evolucao",
        "portal_familia",
      ].map((acao) => explicarTarefa({ tipo: "outro", payload: { acao } })),
    ].flatMap((e) => [e.origem, e.oQueFazer]);
    for (const texto of textos) {
      expect(texto).not.toMatch(/[–—]/);
      expect(texto).not.toMatch(/\d/);
    }
  });
});
