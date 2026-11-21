import { beforeEach, describe, expect, it } from "vitest";
import type { BancoAgente } from "../contratos";
import { limparMotorGuardado, motorDoAgente } from "./motor";

const bancoCom = (r: unknown): BancoAgente => ({ chamar: async () => r as never });
const bancoQuebrado: BancoAgente = {
  chamar: async () => {
    throw new Error("sem conexão");
  },
};

beforeEach(() => limparMotorGuardado());

describe("motor do agente (parametro.agente_motor)", () => {
  it("nativo só quando o banco diz nativo", async () => {
    expect(await motorDoAgente(bancoCom({ ok: true, motor: "nativo" }))).toBe("nativo");
  });

  it("n8n, ausente, inválido ou erro do banco valem n8n", async () => {
    expect(await motorDoAgente(bancoCom({ ok: true, motor: "n8n" }))).toBe("n8n");
    limparMotorGuardado();
    expect(await motorDoAgente(bancoCom({ ok: false, erro: "x" }))).toBe("n8n");
    limparMotorGuardado();
    expect(await motorDoAgente(bancoCom({ ok: true, motor: "qualquer" }))).toBe("n8n");
    limparMotorGuardado();
    expect(await motorDoAgente(bancoQuebrado)).toBe("n8n");
  });

  it("guarda a resposta por 30 segundos", async () => {
    let chamadas = 0;
    const banco: BancoAgente = {
      chamar: async () => {
        chamadas += 1;
        return { ok: true, motor: "nativo" } as never;
      },
    };
    await motorDoAgente(banco, 1_000);
    await motorDoAgente(banco, 20_000);
    expect(chamadas).toBe(1);
    await motorDoAgente(banco, 40_000);
    expect(chamadas).toBe(2);
  });
});
