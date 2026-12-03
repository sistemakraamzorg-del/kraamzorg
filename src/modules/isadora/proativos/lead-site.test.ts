import { describe, expect, it, vi } from "vitest";
import type { BancoAgente } from "../contratos";
import { processarLeadsSite } from "./lead-site";
import type { DepsProativos } from "./tipos";

vi.mock("server-only", () => ({}));

/** O banco já decidiu quem recebe e com que texto (0100); aqui, o que sai e como fecha. */
function montar(pode: boolean, enviouOk = true) {
  const chamadas: [string, unknown[]][] = [];
  const banco: BancoAgente = {
    chamar: vi.fn(async (funcao: string, args: unknown[]) => {
      chamadas.push([funcao, args]);
      if (funcao === "leads_site_devidos")
        return { ok: true, itens: [{ site_lead_id: "L1", conversa_id: "C1", wa_jid: "5511900000001@s.whatsapp.net", telefone: "+5511900000001", texto: "Oi, Ana!" }] };
      if (funcao === "pode_enviar") return { ok: true, pode, motivo: pode ? null : "fora_da_janela" };
      return { ok: true };
    }),
  } as unknown as BancoAgente;
  const enviar = vi.fn(async () => [{ ok: enviouOk, messageId: "m1" }]);
  return { deps: { banco, enviar } as unknown as DepsProativos, chamadas, enviar };
}

describe("primeira mensagem ao lead do site (D-37)", () => {
  it("com o freio liberando, envia o texto aprovado e fecha como enviada", async () => {
    const { deps, chamadas, enviar } = montar(true);
    const r = await processarLeadsSite(deps);
    expect(enviar).toHaveBeenCalledWith(expect.objectContaining({ conversaId: "C1", numero: "5511900000001", texto: "Oi, Ana!", tipo: "conteudo" }));
    expect(chamadas.at(-1)).toEqual(["fechar_lead_site", ["L1", true, null]]);
    expect(r.enviados).toBe(1);
  });

  it("sem liberação do freio não envia e fecha com o motivo", async () => {
    const { deps, chamadas, enviar } = montar(false);
    await processarLeadsSite(deps);
    expect(enviar).not.toHaveBeenCalled();
    expect(chamadas.at(-1)).toEqual(["fechar_lead_site", ["L1", false, "fora_da_janela"]]);
  });

  it("envio que falha fecha como não saiu", async () => {
    const { deps, chamadas } = montar(true, false);
    const r = await processarLeadsSite(deps);
    expect(chamadas.at(-1)).toEqual(["fechar_lead_site", ["L1", false, "envio_falhou"]]);
    expect(r.naoEnviados).toBe(1);
  });
});

describe("revisão 2: lista e orçamento do lead do site", () => {
  it("[41] a lista não se lê: nenhum envio, um erro contado e log de nível erro", async () => {
    const chamadas: string[] = [];
    const banco = {
      chamar: vi.fn(async (funcao: string) => {
        chamadas.push(funcao);
        return { ok: false, erro: "statement_timeout" };
      }),
    } as unknown as BancoAgente;
    const logs: [string, unknown][] = [];
    const deps = { banco, enviar: vi.fn(), log: (evento: string, dados?: unknown) => logs.push([evento, dados]) } as unknown as DepsProativos;
    const r = await processarLeadsSite(deps);
    expect(r.erros).toBe(1);
    expect(chamadas).toEqual(["leads_site_devidos"]);
    expect(logs).toContainEqual(["leads_site_lista_falhou", { nivel: "erro" }]);
  });

  it("[48] rodada sem orçamento de tempo: nem reserva os leads do site", async () => {
    const inicio = Date.parse("2026-09-24T22:40:00Z");
    const chamar = vi.fn(async () => ({ ok: true, itens: [] }));
    const deps = {
      banco: { chamar } as unknown as BancoAgente,
      enviar: vi.fn(),
      agora: () => new Date(inicio + 5_000),
      orcamentoMs: 1_000,
    } as unknown as DepsProativos;
    await processarLeadsSite(deps, inicio);
    expect(chamar).not.toHaveBeenCalled();
  });
});
