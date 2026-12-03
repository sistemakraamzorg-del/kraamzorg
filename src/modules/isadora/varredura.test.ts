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

describe("revisão 2: a varredura não fica cega nem perde tentativa esgotada", () => {
  it("[41] lista que não se leu: sem nenhuma conversa, com motivo e log de nível erro", async () => {
    const cenario = criarCenario({ bancoFuncoes: { conversas_sem_resposta: () => ({ ok: false, erro: "statement_timeout" }) } });
    cenario.dep.config = { ...cenario.dep.config, motor: "nativo" };
    const logs: string[] = [];
    const dep: DepVarredura = {
      banco: () => cenario.dep.banco,
      bancoConfigurado: () => true,
      montarDep: async () => cenario.dep,
      log: (evento) => {
        logs.push(evento);
      },
      paralelismo: 2,
      orcamentoMs: 1_000,
      relogio: () => 0,
    };
    const r = await executarVarredura(dep);
    expect(r).toMatchObject({ encontradas: 0, motivo: "lista_indisponivel" });
    expect(logs).toContain("varredura_lista_falhou");
  });

  it("[37] item esgotado: a equipe é avisada sem modelo e a entrada sai da fila", async () => {
    const cenario = montar([{ ...ITEM, esgotada: true, wa_jid: "000000000001@s.whatsapp.net", telefone: "+5500000000001" }]);
    const r = await executarVarredura(cenario.varredura);
    expect(r.processadas).toBe(1);
    expect(cenario.eventos).not.toContain("ia:conversar");
    expect(chamadasDe(cenario.chamadas, "registrar_handoff")).toHaveLength(1);
    expect(chamadasDe(cenario.chamadas, "encerrar_esgotada")[0]?.args).toEqual([CONVERSA, MENSAGEM]);
    expect(chamadasDe(cenario.chamadas, "liberar_execucao")).toHaveLength(0);
  });

  it("[37] item esgotado com alerta pendente de perda: o aviso segue o caminho de alerta, sem modelo, e a entrada é encerrada", async () => {
    const cenario = montar([{ ...ITEM, esgotada: true, alerta_pendente: true, wa_jid: "000000000001@s.whatsapp.net", telefone: "+5500000000001" }]);
    const r = await executarVarredura(cenario.varredura);
    expect(r.processadas).toBe(1);
    expect(cenario.eventos).not.toContain("ia:conversar");
    expect(chamadasDe(cenario.chamadas, "encerrar_esgotada")).toHaveLength(1);
  });
});

describe("varredura: alerta pendente primeiro", () => {
  it("[revisão 2] item com alerta de saúde pendente é reprocessado antes dos demais, mesmo que venha depois na lista", async () => {
    const outra = "66666666-6666-4666-8666-666666666666";
    const c = montar([ITEM, { ...ITEM, conversa_id: "77777777-7777-4777-8777-777777777777", mensagem_id: outra, wa_message_id: "WA-2", alerta_pendente: true }]);
    c.varredura.paralelismo = 1;
    await executarVarredura(c.varredura);
    expect(chamadasDe(c.chamadas, "reivindicar_execucao")[0]?.args[1]).toBe(outra);
  });
});
