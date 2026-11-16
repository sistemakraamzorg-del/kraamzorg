// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Papel } from "@/lib/auth/papeis";
import type { Repositorios } from "../repositorios";
import { paginaLogDoBanco } from "../supabase/usuarios";
import { USUARIOS } from "./fixtures";
import { criarRepositoriosDemonstracao } from "./index";
import { reiniciarLoja } from "./loja";

/**
 * Log de auditoria (Auditoria 2 S-06): a demonstração segue as regras de
 * api.log_auditoria_consulta (0066), que o pgTAP 066 prova no banco.
 */

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

function repos(papel: Papel, aal: "aal1" | "aal2" = "aal2"): Repositorios {
  const u = USUARIOS.find((x) => x.papeis.includes(papel))!;
  return criarRepositoriosDemonstracao({
    usuarioId: u.id,
    papeis: [...u.papeis],
    aal,
  });
}

const PERIODO = {
  desde: new Date(Date.now() - 7 * 86_400_000).toISOString(),
  ate: new Date(Date.now() + 86_400_000).toISOString(),
  pagina: 1,
};

beforeEach(() => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
});

afterEach(() => {
  for (const [chave, valor] of Object.entries(ORIGINAL)) {
    if (valor === undefined) delete process.env[chave];
    else process.env[chave] = valor;
  }
});

describe("log de auditoria na demonstração", () => {
  it("só a diretoria em AAL2 lê; a contadora e o financeiro não", async () => {
    for (const [papel, aal] of [
      ["diretoria", "aal1"],
      ["contadora", "aal2"],
      ["financeiro", "aal2"],
      ["comercial", "aal2"],
    ] as const) {
      await expect(
        repos(papel, aal).usuarios.consultarLog(PERIODO),
      ).rejects.toMatchObject({ codigo: "sem_permissao" });
    }
  });

  it("a consulta entra no log, os filtros recortam e nenhum valor sai", async () => {
    const r = repos("diretoria").usuarios;
    const primeira = await r.consultarLog(PERIODO);
    const segunda = await r.consultarLog(PERIODO);
    expect(segunda.total).toBe(primeira.total + 1);
    expect(segunda.itens[0]).toMatchObject({
      acao: "leitura",
      entidade: "log_auditoria",
      quem: "Perfil Teste Diretoria",
    });
    expect(segunda.opcoes.acoes).toContain("leitura");

    const soNotas = await r.consultarLog({
      ...PERIODO,
      entidade: "nota_fiscal",
    });
    expect(soNotas.itens.every((l) => l.entidade === "nota_fiscal")).toBe(true);
    expect(soNotas.itens[0]?.quem).toBeNull();
    for (const l of segunda.itens) {
      expect(Object.keys(l).sort()).toEqual([
        "acao",
        "campos",
        "entidade",
        "entidadeId",
        "id",
        "origem",
        "quando",
        "quem",
        "usuarioId",
      ]);
    }
  });
});

describe("paginaLogDoBanco", () => {
  it("lê a resposta de api.log_auditoria_consulta e tolera campos faltando", () => {
    const p = paginaLogDoBanco({
      itens: [
        {
          id: 9,
          quando: "2026-11-03T10:00:00-03:00",
          usuario_id: null,
          quem: null,
          acao: "update",
          entidade: "familia",
          entidade_id: "x",
          origem: "cron",
          campos: ["cpf", 3],
        },
      ],
      total: 1,
      pagina: 1,
      por_pagina: 50,
      opcoes: {
        pessoas: [{ id: "a", nome: "Pessoa Teste" }],
        acoes: ["update"],
        entidades: ["familia"],
      },
    });
    expect(p.itens[0]).toMatchObject({
      id: 9,
      quem: null,
      campos: ["cpf"],
      origem: "cron",
    });
    expect(p.opcoes.pessoas).toEqual([{ id: "a", nome: "Pessoa Teste" }]);
    expect(paginaLogDoBanco(null).itens).toEqual([]);
  });
});
