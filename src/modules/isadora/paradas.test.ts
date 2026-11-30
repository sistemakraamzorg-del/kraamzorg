import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { avisarParada } from "./paradas";
import type { DepMotor } from "./tipos";

function dep(resposta: unknown, lanca = false) {
  const texto = vi.fn(async () => ({ ok: true }));
  const log = vi.fn();
  const chamar = vi.fn(async () => {
    if (lanca) throw new Error("banco");
    return resposta;
  });
  return { d: { banco: { chamar }, whatsapp: { texto }, log } as unknown as DepMotor, texto, chamar, log };
}

describe("[0099] avisarParada", () => {
  it("registra e manda o aviso ao grupo quando o banco pede", async () => {
    const t = dep({ ok: true, motivo: "alerta_termo", avisar: true, grupo_jid: "g@g.us", mensagem: "m" });
    await avisarParada(t.d, "c1", "alerta", { termo: "sangramento" });
    expect(t.chamar).toHaveBeenCalledWith("registrar_parada", ["c1", "alerta", { termo: "sangramento" }]);
    expect(t.texto).toHaveBeenCalledWith("g@g.us", "m");
  });

  it("aviso repetido na janela: só registra", async () => {
    const t = dep({ ok: true, motivo: "pausa", avisar: false });
    await avisarParada(t.d, "c1", "modo");
    expect(t.texto).not.toHaveBeenCalled();
  });

  it("banco fora: não lança e não avisa", async () => {
    const t = dep(null, true);
    await expect(avisarParada(t.d, "c1", "modo")).resolves.toBeUndefined();
    expect(t.texto).not.toHaveBeenCalled();
    expect(t.log).toHaveBeenCalledWith("parada_aviso_falhou", expect.objectContaining({ nivel: "erro" }));
  });
});
