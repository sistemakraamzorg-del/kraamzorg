// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/agente/varredura/route";
import { executarVarredura, type DepVarredura } from "./varredura";
import { CONVERSA, MENSAGEM, chamadasDe, criarCenario } from "./testes/duble";

afterEach(() => {
  vi.unstubAllEnvs();
});

function montar(itens: unknown[], opcoes: { motor?: "n8n" | "nativo"; semBanco?: boolean; transcricao?: string | null } = {}) {
  const cenario = criarCenario({
    whatsapp: { transcricao: opcoes.transcricao ?? null },
    bancoFuncoes: { conversas_sem_resposta: () => ({ ok: true, itens }) },
  });
  cenario.dep.config = { ...cenario.dep.config, motor: opcoes.motor ?? "nativo" };
  const dep: DepVarredura = {
    banco: () => cenario.dep.banco,
    bancoConfigurado: () => !opcoes.semBanco,
    montarDep: async () => cenario.dep,
    log: () => undefined,
    paralelismo: 2,
    orcamentoMs: 1_000,
    relogio: () => 0,
  };
  return { ...cenario, varredura: dep };
}

const ITEM = { conversa_id: CONVERSA, mensagem_id: MENSAGEM, tipo: "texto", wa_message_id: "WA-1", audio_falhou: false };

describe("varredura das entradas sem processamento", () => {
  it("reprocessa a conversa pelo mesmo pipeline, sem esperar o agrupamento", async () => {
    const c = montar([ITEM]);
    const r = await executarVarredura(c.varredura);
    expect(r).toMatchObject({ motor: "nativo", encontradas: 1, processadas: 1 });
    expect(chamadasDe(c.chamadas, "reivindicar_execucao")[0]?.args).toEqual([CONVERSA, MENSAGEM, false]);
    expect(c.esperas).toEqual([]);
    expect(c.eventos).toContain("ia:conversar");
    expect(c.eventos).toContain("banco:liberar_execucao");
  });

  it("áudio que ficou sem transcrição: tenta transcrever de novo; se não der, grava a falha", async () => {
    const audio = { ...ITEM, tipo: "audio", wa_message_id: "AUD-1", audio_falhou: true };
    const volta = montar([audio], { transcricao: "Oi, tudo bem?" });
    await executarVarredura(volta.varredura);
    expect(chamadasDe(volta.chamadas, "registrar_transcricao")[0]?.args).toEqual(["AUD-1", "Oi, tudo bem?"]);
    expect(chamadasDe(volta.chamadas, "reivindicar_execucao")[0]?.args[2]).toBe(false);

    const falha = montar([audio], { transcricao: null });
    await executarVarredura(falha.varredura);
    expect(chamadasDe(falha.chamadas, "registrar_transcricao")).toHaveLength(0);
    expect(chamadasDe(falha.chamadas, "reivindicar_execucao")[0]?.args[2]).toBe(true);
  });

  it("com o motor n8n, ou sem banco, não faz nada", async () => {
    const n8n = montar([ITEM], { motor: "n8n" });
    expect(await executarVarredura(n8n.varredura)).toMatchObject({ motor: "n8n", processadas: 0, motivo: "motor_n8n" });
    expect(chamadasDe(n8n.chamadas, "conversas_sem_resposta")).toHaveLength(0);
    const sem = montar([ITEM], { semBanco: true });
    expect(await executarVarredura(sem.varredura)).toMatchObject({ processadas: 0, motivo: "banco_nao_configurado" });
  });

  it("passado o orçamento de tempo, não começa conversa nova (ficam para a próxima rodada)", async () => {
    const c = montar([ITEM, { ...ITEM, mensagem_id: "66666666-6666-4666-8666-666666666666" }]);
    let agora = 0;
    c.varredura.relogio = () => {
      agora += 600;
      return agora;
    };
    const r = await executarVarredura({ ...c.varredura, paralelismo: 1 });
    expect(r.processadas).toBeLessThan(2);
  });
});

describe("rota /api/agente/varredura", () => {
  const requisicao = (cabecalho?: string) =>
    new Request("https://app.exemplo.invalid/api/agente/varredura", { method: "POST", headers: cabecalho ? { authorization: cabecalho } : {} });

  it("exige CRON_SECRET, em tempo constante, no GET (cron) e no POST (pg_cron)", async () => {
    expect((await POST(requisicao())).status).toBe(401);
    vi.stubEnv("CRON_SECRET", "segredo-do-cron");
    expect((await POST(requisicao())).status).toBe(401);
    expect((await GET(requisicao("Bearer errado"))).status).toBe(401);
  });

  it("sem AGENTE_DATABASE_URL, responde sem quebrar e diz o motivo", async () => {
    vi.stubEnv("CRON_SECRET", "segredo-do-cron");
    vi.stubEnv("AGENTE_DATABASE_URL", "");
    const r = await POST(requisicao("Bearer segredo-do-cron"));
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ ok: true, processadas: 0, motivo: "banco_nao_configurado" });
  });
});
