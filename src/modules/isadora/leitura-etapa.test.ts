// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { POST } from "@/app/api/agente/leitura-etapa/route";
import type { BancoAgente, FuncaoAgente } from "./contratos";
import { lerEtapas, type DepLeitura } from "./leitura-etapa";
import { esquemaDeSaida } from "./prompt";
import { lerPrompt } from "./prompts";
import type { PedidoEstruturado, ResultadoEstruturado } from "./tipos";

afterEach(() => {
  vi.unstubAllEnvs();
});

const C1 = "11111111-1111-4111-8111-111111111111";
const C2 = "22222222-2222-4222-8222-222222222222";
const CONFIG = {
  ativo: true,
  modelo: "claude-haiku-5-5",
  esforco: "low",
  max_tokens: 2048,
  historico_mensagens: 40,
  etapas_permitidas: { p1: ["em_conversa_ia", "qualificado", "perdido"], p2: ["em_negociacao"] },
};

function montar(opcoes: { ativo?: boolean; saida?: ResultadoEstruturado } = {}) {
  const chamadas: { funcao: FuncaoAgente; args: unknown[] }[] = [];
  const pedidos: PedidoEstruturado[] = [];
  const modelos: string[] = [];
  const banco: BancoAgente = {
    async chamar(funcao, args) {
      chamadas.push({ funcao, args });
      if (funcao === "conversas_para_leitura") {
        return {
          ok: true,
          ativo: opcoes.ativo ?? true,
          config: { ...CONFIG, ativo: opcoes.ativo ?? true },
          itens: [
            { conversa_id: C1, ate: "2026-12-12T10:00:00Z", maquina: "p1", etapa_atual: "novo" },
            { conversa_id: C2, ate: "2026-12-12T11:00:00Z", maquina: "p2", etapa_atual: "proposta_enviada" },
          ],
        } as never;
      }
      if (funcao === "contexto_conversa") {
        return {
          ok: true,
          mensagens: [
            { de: "familia", texto: "Oi, minha previsão é março e moro em Londrina." },
            { de: "equipe", texto: "Perfeito, fica marcada a reunião na quinta." },
          ],
        } as never;
      }
      if (funcao === "aplicar_leitura_etapa") {
        return { ok: true, aplicado: args[5] === true, proposta: true, de: "novo", para: args[1], caminho: ["em_conversa_ia", args[1]], motivo: null } as never;
      }
      throw new Error(`inesperada: ${funcao}`);
    },
  };
  const dep: DepLeitura = {
    banco: () => banco,
    bancoConfigurado: () => true,
    ia: (modelo) => {
      modelos.push(modelo);
      return {
        async estruturado(pedido) {
          pedidos.push(pedido);
          return opcoes.saida ?? { ok: true, texto: JSON.stringify({ etapa: "qualificado", motivo_codigo: "dados_informados", confianca: "alta", conversa_id: "00000000-0000-4000-8000-000000000000" }) };
        },
        async conversar() {
          throw new Error("a leitura nunca conversa");
        },
      };
    },
    prompt: lerPrompt,
    esquema: () => esquemaDeSaida("classificar-etapa"),
    log: () => undefined,
    orcamentoMs: 10_000,
    relogio: () => 0,
  };
  return { dep, chamadas, pedidos, modelos };
}

describe("etapa por leitura da conversa (D-39)", () => {
  it("lê com o modelo do parâmetro e aplica com o conversa_id da lista, nunca o do modelo", async () => {
    const c = montar();
    const r = await lerEtapas({ backfill: false, aplicar: true }, c.dep);
    expect(c.modelos).toEqual(["claude-haiku-5-5"]);
    const aplicadas = c.chamadas.filter((x) => x.funcao === "aplicar_leitura_etapa");
    expect(aplicadas.map((x) => x.args[0])).toEqual([C1, C2]);
    expect(aplicadas[0]?.args).toEqual([C1, "qualificado", "dados_informados", "alta", "2026-12-12T10:00:00Z", true]);
    expect(r).toMatchObject({ ativo: true, lidas: 2, movidas: 2, falhas: 0 });
  });

  it("o modelo só escolhe entre a lista efetiva da máquina e manter; a conversa leva as falas da equipe", async () => {
    const c = montar();
    await lerEtapas({ backfill: false, aplicar: true }, c.dep);
    const etapas = (p: PedidoEstruturado) => (p.esquema.properties as Record<string, { enum: string[] }>).etapa?.enum;
    expect(etapas(c.pedidos[0]!)).toEqual(["manter", "em_conversa_ia", "qualificado", "perdido"]);
    expect(etapas(c.pedidos[1]!)).toEqual(["manter", "em_negociacao"]);
    expect(c.pedidos[0]!.prompt).toContain("Equipe: Perfeito, fica marcada a reunião na quinta.");
    expect(c.pedidos[0]!.prompt).not.toMatch(/\{\{/);
    expect(c.pedidos[0]!.esforco).toBe("low");
  });

  it("recusa do modelo: lida como manter; falha da API ou saída inválida: nada se move, marca não anda, log de erro", async () => {
    const recusa = montar({ saida: { ok: false, motivo: "recusa" } });
    await lerEtapas({ backfill: false, aplicar: true }, recusa.dep);
    const manter = recusa.chamadas.filter((x) => x.funcao === "aplicar_leitura_etapa");
    expect(manter.map((x) => x.args[1])).toEqual(["manter", "manter"]);

    const logs: Record<string, unknown>[] = [];
    const falha = montar({ saida: { ok: false, motivo: "falha", erro: "erro_api_404" } });
    falha.dep.log = (_evento, dados) => void logs.push(dados ?? {});
    const r = await lerEtapas({ backfill: false, aplicar: true }, falha.dep);
    expect(falha.chamadas.filter((x) => x.funcao === "aplicar_leitura_etapa")).toHaveLength(0);
    expect(r).toMatchObject({ lidas: 0, falhas: 2 });
    expect(logs[0]).toMatchObject({ nivel: "erro", motivo: "erro_api_404" });

    const invalida = montar({ saida: { ok: true, texto: "não é JSON" } });
    await lerEtapas({ backfill: false, aplicar: true }, invalida.dep);
    expect(invalida.chamadas.filter((x) => x.funcao === "aplicar_leitura_etapa")).toHaveLength(0);
  });

  it("desligada: aplicar não chama o modelo; o dry run do backfill roda e não aplica", async () => {
    const desligada = montar({ ativo: false });
    expect(await lerEtapas({ backfill: false, aplicar: true }, desligada.dep)).toMatchObject({ motivo: "leitura_desligada" });
    expect(desligada.pedidos).toHaveLength(0);

    const dry = montar({ ativo: false });
    const r = await lerEtapas({ backfill: true, aplicar: false, apos: C1 }, dry.dep);
    expect(dry.chamadas[0]?.args).toEqual([null, true, C1]);
    expect(dry.chamadas.filter((x) => x.funcao === "aplicar_leitura_etapa").every((x) => x.args[5] === false)).toBe(true);
    expect(r).toMatchObject({ movidas: 0, proximo: C2 });
    expect(r.movimentos.map((m) => m.para)).toEqual(["qualificado", "qualificado"]);
  });
});

describe("rota /api/agente/leitura-etapa", () => {
  const requisicao = (cabecalho?: string, corpo?: unknown) =>
    new Request("https://app.exemplo.invalid/api/agente/leitura-etapa", {
      method: "POST",
      headers: cabecalho ? { authorization: cabecalho } : {},
      body: corpo === undefined ? undefined : JSON.stringify(corpo),
    });

  it("exige CRON_SECRET", async () => {
    expect((await POST(requisicao())).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "segredo-do-cron");
    expect((await POST(requisicao("Bearer errado"))).status).toBe(401);
  });

  it("é dry run por padrão e responde sem banco sem quebrar", async () => {
    vi.stubEnv("CRON_SECRET", "segredo-do-cron");
    vi.stubEnv("AGENTE_DATABASE_URL", "");
    const r = await POST(requisicao("Bearer segredo-do-cron"));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, dry_run: true, motivo: "banco_nao_configurado" });
    const aplicando = await POST(requisicao("Bearer segredo-do-cron", { dry_run: false }));
    expect(await aplicando.json()).toMatchObject({ dry_run: false });
  });
});
