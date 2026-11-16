// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let clienteFalso: unknown = null;
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => clienteFalso,
}));
vi.mock("@/lib/auth/sessao", () => {
  let atual: { usuarioId: string; papeis: string[] } | null = null;
  return {
    obterSessao: async () => atual,
    __definir: (s: typeof atual) => {
      atual = s;
    },
  };
});

import {
  listarNotificacoes,
  registrarNotificacaoDemo,
  reiniciarNotificacoesDemoParaTestes,
} from "./central";
import { despacharNotificacao } from "./despachar";
import {
  areaLigadaPara,
  areasDoBanco,
  definirAreaNotificacao,
  ErroAreaNotificacao,
  FRASE_AREA_NAO_DESLIGA,
  listarAreasNotificacao,
  reiniciarAreasDemoParaTestes,
} from "./preferencias";

/**
 * R6, ação 46 (PRD 6.7 [v4.8]): cada pessoa desliga as áreas de notificação
 * que não acompanha. Alerta clínico, de saúde e de freio nunca se desliga.
 * Sobre a demonstração; a prova do banco é o supabase/tests/078.
 */

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

async function entrar(usuarioId: string, papeis: string[] = ["comercial"]) {
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definir: (s: { usuarioId: string; papeis: string[] } | null) => void;
  };
  modulo.__definir({ usuarioId, papeis });
}

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarAreasDemoParaTestes();
  reiniciarNotificacoesDemoParaTestes();
  await entrar("u1");
});

afterEach(() => {
  Object.assign(process.env, ORIGINAL);
});

const aviso = (area: string | null, titulo: string) =>
  registrarNotificacaoDemo({
    usuarioId: "u1",
    papel: null,
    prioridade: "normal",
    titulo,
    corpo: null,
    link: null,
    canais: ["app"],
    area,
  });

describe("áreas de notificação", () => {
  it("sem preferência gravada, todas as áreas vêm ligadas", async () => {
    const areas = await listarAreasNotificacao();
    expect(areas.length).toBeGreaterThan(1);
    expect(areas.every((a) => a.ativa)).toBe(true);
    expect(areas.filter((a) => a.clinica).map((a) => a.chave)).toEqual([
      "clinico",
    ]);
  });

  it("desligar uma área vale só para quem desligou, e ligar de novo desfaz", async () => {
    await definirAreaNotificacao("financeiro", false);
    const minhas = await listarAreasNotificacao();
    expect(minhas.find((a) => a.chave === "financeiro")?.ativa).toBe(false);
    expect(minhas.find((a) => a.chave === "comercial")?.ativa).toBe(true);
    expect(await areaLigadaPara("u1", "financeiro")).toBe(false);
    expect(await areaLigadaPara("u2", "financeiro")).toBe(true);

    await entrar("u2");
    const dela = await listarAreasNotificacao();
    expect(dela.find((a) => a.chave === "financeiro")?.ativa).toBe(true);

    await entrar("u1");
    await definirAreaNotificacao("financeiro", true);
    expect(await areaLigadaPara("u1", "financeiro")).toBe(true);
  });

  it("área clínica não se desliga, e continua ligada depois da tentativa", async () => {
    await expect(definirAreaNotificacao("clinico", false)).rejects.toThrow(
      FRASE_AREA_NAO_DESLIGA,
    );
    await expect(
      definirAreaNotificacao("clinico", false),
    ).rejects.toBeInstanceOf(ErroAreaNotificacao);
    const areas = await listarAreasNotificacao();
    expect(areas.find((a) => a.chave === "clinico")?.ativa).toBe(true);
    expect(await areaLigadaPara("u1", "clinico")).toBe(true);
  });

  it("área que não existe é recusada; aviso sem área ou de área desconhecida sai sempre", async () => {
    await expect(
      definirAreaNotificacao("inventada", false),
    ).rejects.toBeInstanceOf(ErroAreaNotificacao);
    expect(await areaLigadaPara("u1", null)).toBe(true);
    expect(await areaLigadaPara("u1", undefined)).toBe(true);
    expect(await areaLigadaPara("u1", "inventada")).toBe(true);
  });

  it("a central esconde só os avisos da área desligada; o aviso sem área aparece sempre", async () => {
    aviso("financeiro", "Cobrança em atraso");
    aviso("comercial", "Proposta aceita");
    aviso(null, "Alerta clínico imediato");
    await definirAreaNotificacao("financeiro", false);
    const titulos = (await listarNotificacoes()).map((n) => n.titulo);
    expect(titulos).toContain("Proposta aceita");
    expect(titulos).toContain("Alerta clínico imediato");
    expect(titulos).not.toContain("Cobrança em atraso");
  });

  it("com o banco, as áreas desligadas saem no filtro da consulta e a clínica nunca entra nele", async () => {
    process.env.KZ_DADOS = "supabase";
    const filtros: string[] = [];
    const consulta = {
      select: () => consulta,
      or: (f: string) => (filtros.push(f), consulta),
      order: () => consulta,
      limit: async () => ({ data: [], error: null }),
    };
    clienteFalso = {
      from: () => consulta,
      schema: () => ({
        rpc: async () => ({
          data: [
            { chave: "financeiro", rotulo: "F", clinica: false, ativa: false },
            { chave: "comercial", rotulo: "C", clinica: false, ativa: true },
            { chave: "clinico", rotulo: "X", clinica: true, ativa: false },
            { chave: "a,b)", rotulo: "Y", clinica: false, ativa: false },
          ],
          error: null,
        }),
      }),
    };
    expect(await listarNotificacoes()).toEqual([]);
    expect(filtros).toEqual(["area.is.null,area.not.in.(financeiro)"]);
  });

  it("o despacho de uma área desligada não manda push, WhatsApp interno nem e-mail", async () => {
    const buscar = vi.fn();
    vi.stubGlobal("fetch", buscar);
    const resultados = await despacharNotificacao({
      titulo: "Cobrança em atraso",
      canais: ["push", "whatsapp_interno", "email"],
      usuarioId: "u1",
      emails: ["pessoa@exemplo.invalid"],
      whatsappInterno: [{ telefoneOuJid: "5511900000000" }],
      areaDesligada: true,
    });
    expect(resultados).toHaveLength(3);
    expect(resultados.every((r) => !r.ok)).toBe(true);
    expect(buscar).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("o que vem do banco falha para o lado seguro: marca de clínica estranha conta como clínica e fica ligada", () => {
    expect(
      areasDoBanco([
        {
          chave: "comercial",
          rotulo: "Comercial",
          clinica: false,
          ativa: false,
        },
        { chave: "clinico", rotulo: "Clínico", clinica: "sim", ativa: false },
        { chave: "sem_marca", ativa: false },
        { rotulo: "sem chave" },
        null,
      ]),
    ).toEqual([
      { chave: "comercial", rotulo: "Comercial", clinica: false, ativa: false },
      { chave: "clinico", rotulo: "Clínico", clinica: true, ativa: true },
      { chave: "sem_marca", rotulo: "sem_marca", clinica: true, ativa: true },
    ]);
    expect(areasDoBanco(null)).toEqual([]);
  });
});
