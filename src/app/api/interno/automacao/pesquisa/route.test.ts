// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const enviar = vi.fn();
vi.mock("@/modules/operacao/ocorrencias/envio-pesquisa", () => ({
  enviarPesquisaAutomatica: (...args: unknown[]) => enviar(...args),
}));

import { NextRequest } from "next/server";
import { POST } from "./route";

const ORIGINAL = {
  token: process.env.AUTOMACAO_INTERNO_TOKEN,
  base: process.env.APP_BASE_URL,
};
const ID = "a7800000-0000-4000-8000-000000000001";

function requisicao(corpo: unknown, autorizacao?: string): NextRequest {
  return new NextRequest("http://localhost/api/interno/automacao/pesquisa", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(autorizacao !== undefined ? { authorization: autorizacao } : {}),
    },
    body: JSON.stringify(corpo),
  });
}

beforeEach(() => {
  process.env.AUTOMACAO_INTERNO_TOKEN = "token-de-teste-bem-comprido";
  process.env.APP_BASE_URL = "https://app.exemplo.invalid";
  enviar.mockReset();
});

afterEach(() => {
  process.env.AUTOMACAO_INTERNO_TOKEN = ORIGINAL.token;
  process.env.APP_BASE_URL = ORIGINAL.base;
});

describe("POST /api/interno/automacao/pesquisa", () => {
  it("sem token, com token errado ou sem a variável no servidor, recusa com 401 e não envia", async () => {
    expect((await POST(requisicao({ pos_venda_id: ID }))).status).toBe(401);
    expect(
      (await POST(requisicao({ pos_venda_id: ID }, "Bearer token-de-teste")))
        .status,
    ).toBe(401);
    expect(
      (
        await POST(
          requisicao({ pos_venda_id: ID }, "token-de-teste-bem-comprido"),
        )
      ).status,
    ).toBe(401);
    delete process.env.AUTOMACAO_INTERNO_TOKEN;
    expect(
      (await POST(requisicao({ pos_venda_id: ID }, "Bearer ")).then((r) => r))
        .status,
    ).toBe(401);
    expect(enviar).not.toHaveBeenCalled();
  });

  it("corpo sem id válido é recusado com 400", async () => {
    const r = await POST(
      requisicao(
        { pos_venda_id: "não é uuid" },
        "Bearer token-de-teste-bem-comprido",
      ),
    );
    expect(r.status).toBe(400);
    expect(enviar).not.toHaveBeenCalled();
  });

  it("com o token certo, pede o envio só com o id e a origem do app", async () => {
    enviar.mockResolvedValue({ enviado: true });
    const r = await POST(
      requisicao(
        { pos_venda_id: ID, telefone: "+5511999999999", texto: "outro texto" },
        "Bearer token-de-teste-bem-comprido",
      ),
    );
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ enviado: true });
    // telefone e texto do corpo são ignorados: vêm sempre do banco
    // o link usa o endereço público configurado, nunca o da requisição
    expect(enviar).toHaveBeenCalledWith(ID, "https://app.exemplo.invalid");
  });

  it("sem APP_BASE_URL, não prepara nada: o link nunca sai com o endereço interno da chamada", async () => {
    delete process.env.APP_BASE_URL;
    const r = await POST(
      requisicao({ pos_venda_id: ID }, "Bearer token-de-teste-bem-comprido"),
    );
    expect(r.status).toBe(503);
    expect(await r.json()).toEqual({
      enviado: false,
      motivo: "app_base_url_ausente",
    });
    expect(enviar).not.toHaveBeenCalled();
  });

  it("erro por dentro vira 500 sem detalhe", async () => {
    enviar.mockRejectedValue(new Error("segredo do banco na mensagem"));
    const r = await POST(
      requisicao({ pos_venda_id: ID }, "Bearer token-de-teste-bem-comprido"),
    );
    expect(r.status).toBe(500);
    expect(JSON.stringify(await r.json())).not.toContain("segredo");
  });
});
