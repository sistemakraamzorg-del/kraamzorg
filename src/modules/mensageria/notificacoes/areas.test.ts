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
  lerCentral,
  registrarNotificacaoDemo,
  reiniciarNotificacoesDemoParaTestes,
} from "./central";
import { despacharNotificacao } from "./despachar";
import {
  areaLigadaPara,
  areasDoBanco,
  avisoLigadoPara,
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
    const titulos = (await lerCentral()).avisos.map((n) => n.titulo);
    expect(titulos).toContain("Proposta aceita");
    expect(titulos).toContain("Alerta clínico imediato");
    expect(titulos).not.toContain("Cobrança em atraso");
  });

  it("com o banco, a central pede a função do banco, que já tira as áreas desligadas", async () => {
    process.env.KZ_DADOS = "supabase";
    const chamadas: string[] = [];
    clienteFalso = {
      schema: () => ({
        rpc: async (nome: string) => {
          chamadas.push(nome);
          return { data: { nao_lidas: 0, avisos: [] }, error: null };
        },
      }),
    };
    expect(await lerCentral()).toEqual({ naoLidas: 0, avisos: [] });
    expect(chamadas).toEqual(["minhas_notificacoes"]);
  });

  it("o despacho de uma área desligada não manda push, WhatsApp interno nem e-mail", async () => {
    await definirAreaNotificacao("financeiro", false);
    const buscar = vi.fn();
    vi.stubGlobal("fetch", buscar);
    const pedido = {
      titulo: "Cobrança em atraso",
      canais: ["push", "whatsapp_interno", "email"] as (
        "push" | "whatsapp_interno" | "email"
      )[],
      usuarioId: "u1",
      emails: ["pessoa@exemplo.invalid"],
      whatsappInterno: [{ telefoneOuJid: "5511900000000" }],
    };
    // pela área informada e pelo link (a área sai do link, como no banco)
    for (const origem of [{ area: "financeiro" }, { link: "/cobrancas/abc" }]) {
      const resultados = await despacharNotificacao({ ...pedido, ...origem });
      expect(resultados).toHaveLength(3);
      expect(resultados.every((r) => !r.ok)).toBe(true);
    }
    expect(buscar).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });

  it("o despacho de quem não desligou a área, de aviso clínico, de prioridade máxima ou de grupo segue", async () => {
    await definirAreaNotificacao("financeiro", false);
    const buscar = vi.fn(
      async () => new Response(JSON.stringify({ id: "x" }), { status: 200 }),
    );
    vi.stubGlobal("fetch", buscar);
    vi.stubEnv("UAZAPI_BASE_URL", "https://uazapi.exemplo.com");
    vi.stubEnv("UAZAPI_TOKEN", "token-teste");
    const base = {
      titulo: "Aviso",
      canais: ["whatsapp_interno" as const],
      whatsappInterno: [{ telefoneOuJid: "5511900000000" }],
    };
    const segue = async (extra: Record<string, unknown>) =>
      (await despacharNotificacao({ ...base, ...extra }))[0]?.ok;
    // outra pessoa, que não desligou
    expect(await segue({ usuarioId: "u2", link: "/cobrancas" })).toBe(true);
    // a pessoa desligou Financeiro, mas o aviso é de alerta clínico
    expect(await segue({ usuarioId: "u1", link: "/alertas-clinicos" })).toBe(
      true,
    );
    // o link do alerta clínico com marca de financeiro não vale: a clínica ganha
    expect(await segue({ usuarioId: "u1", link: "/conversas/abc" })).toBe(true);
    // prioridade máxima nunca se desliga
    expect(
      await segue({
        usuarioId: "u1",
        link: "/cobrancas",
        prioridade: "maxima",
      }),
    ).toBe(true);
    // sem área e sem link, e aviso a grupo (sem pessoa): sai sempre
    expect(await segue({ usuarioId: "u1" })).toBe(true);
    expect(await segue({ area: "financeiro" })).toBe(true);
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });

  it("avisoLigadoPara: o link decide a área; fora de qualquer área ou clínico, sempre liga", async () => {
    await definirAreaNotificacao("financeiro", false);
    await definirAreaNotificacao("assistencial", false);
    expect(await avisoLigadoPara("u1", { link: "/cobrancas" })).toBe(false);
    expect(await avisoLigadoPara("u1", { link: "/minhas-evolucoes" })).toBe(
      false,
    );
    expect(await avisoLigadoPara("u1", { link: "/evolucoes?aba=a" })).toBe(
      false,
    );
    expect(await avisoLigadoPara("u1", { link: "/familias/abc" })).toBe(true);
    expect(await avisoLigadoPara("u1", { link: "/ocorrencias/x" })).toBe(true);
    expect(await avisoLigadoPara("u1", { link: "/cobrancasx" })).toBe(true);
    expect(await avisoLigadoPara("u1", {})).toBe(true);
    // prioridade máxima nunca é barrada, nem com área nem com link
    expect(
      await avisoLigadoPara("u1", { area: "financeiro", prioridade: "maxima" }),
    ).toBe(true);
    expect(
      await avisoLigadoPara("u1", { link: "/cobrancas", prioridade: "maxima" }),
    ).toBe(true);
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
