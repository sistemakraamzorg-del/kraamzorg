// @vitest-environment node
import { describe, expect, it, vi } from "vitest";
import { ErroBancoAgente, argumentoParaBanco, bancoAgente, bancoDoPool, sqlDaFuncao } from "./banco";

describe("banco do agente (papel n8n_agente)", () => {
  it("monta só `select agente.<funcao>($1..$n)`, com argumentos posicionais", () => {
    expect(sqlDaFuncao("pode_responder", 1)).toBe("select agente.pode_responder($1) as resultado");
    expect(sqlDaFuncao("registrar_mensagem", 3)).toBe("select agente.registrar_mensagem($1, $2, $3) as resultado");
    expect(sqlDaFuncao("config_motor", 0)).toBe("select agente.config_motor() as resultado");
  });

  it("recusa função fora da lista fechada, antes de qualquer SQL", async () => {
    expect(() => sqlDaFuncao("registrar_mensagem; drop table public.conversa", 0)).toThrow(ErroBancoAgente);
    expect(() => sqlDaFuncao("public.familia", 0)).toThrow(ErroBancoAgente);
    const pool = { query: vi.fn() };
    await expect(bancoDoPool(pool as never).chamar("pg_sleep" as never, [])).rejects.toMatchObject({ codigo: "funcao_invalida" });
    expect(pool.query).not.toHaveBeenCalled();
  });

  it("objeto e lista viram texto JSON (o driver trataria a lista como array do Postgres)", () => {
    expect(argumentoParaBanco({ nome: "Ana" })).toBe('{"nome":"Ana"}');
    expect(argumentoParaBanco([{ id: 1 }])).toBe('[{"id":1}]');
    expect(argumentoParaBanco(undefined)).toBeNull();
    expect(argumentoParaBanco(null)).toBeNull();
    expect(argumentoParaBanco("texto")).toBe("texto");
    expect(argumentoParaBanco(3)).toBe(3);
    expect(argumentoParaBanco(false)).toBe(false);
    expect(argumentoParaBanco(new Date("2026-09-24T22:40:00Z"))).toBe("2026-09-24T22:40:00.000Z");
  });

  it("passa os argumentos ao driver, devolve o jsonb e nunca vaza a mensagem do driver", async () => {
    const pool = { query: vi.fn().mockResolvedValue({ rows: [{ resultado: { ok: true, conversa_id: "c" } }] }) };
    const banco = bancoDoPool(pool as never);
    expect(await banco.chamar("atualizar_lead", ["c-1", { nome: "Ana" }])).toEqual({ ok: true, conversa_id: "c" });
    expect(pool.query).toHaveBeenCalledWith("select agente.atualizar_lead($1, $2) as resultado", ["c-1", '{"nome":"Ana"}']);

    const falha = { query: vi.fn().mockRejectedValue(Object.assign(new Error('duplicate key value violates unique constraint "x" (telefone)=(+5511900000001)'), { code: "23505" })) };
    await expect(bancoDoPool(falha as never).chamar("pode_responder", ["c"])).rejects.toMatchObject({
      codigo: "falha",
      message: "agente.pode_responder falhou (23505)",
    });
  });

  it("sem AGENTE_DATABASE_URL, a chamada falha com nao_configurado (e nada tenta conectar)", async () => {
    vi.stubEnv("AGENTE_DATABASE_URL", "");
    await expect(bancoAgente().chamar("config_motor", [])).rejects.toMatchObject({ codigo: "nao_configurado" });
    vi.unstubAllEnvs();
  });
});
