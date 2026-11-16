// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { readFileSync } from "node:fs";
import path from "node:path";
import type { Papel } from "@/lib/auth/papeis";
import { USUARIOS } from "./fixtures";
import { criarRepositoriosDemonstracao } from "./index";
import { obterLoja, reiniciarLoja } from "./loja";
import { obterLojaVenda, reiniciarLojaVenda } from "./venda";
import { GRAVACAO_GRUTA, sessoesIniciais } from "./venda-fixtures";

/**
 * R6d na demonstração: a origem da transcrição (colada, arquivo, google) e o
 * aviso de que ela chega sozinha, espelhando api.sessao_venda_gravacao e
 * api.registrar_gravacao_sessao_venda da 0091.
 */

const ORIGINAL = { ...process.env };
const AURORA = sessoesIniciais(Date.now())[2]!.id; // reunião da Isadora

function venda(papel: Papel = "coordenacao") {
  const u = USUARIOS.find((x) => x.papeis.includes(papel));
  if (!u) throw new Error(papel);
  return criarRepositoriosDemonstracao({
    usuarioId: u.id,
    papeis: [...u.papeis],
    aal: "aal2",
  }).venda;
}

function ligarGoogle(valor: boolean) {
  const p = obterLoja().parametros.find(
    (x) => x.chave === "transcricao_google_ativa",
  );
  if (!p) throw new Error("parâmetro ausente");
  p.valor = valor;
}

beforeEach(() => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  reiniciarLojaVenda();
});
afterEach(() => {
  process.env = { ...ORIGINAL };
});

describe("transcrição do Google na demonstração", () => {
  it("nasce desligada, com os mesmos valores da migration 0091", () => {
    const sql = readFileSync(
      path.join(
        process.cwd(),
        "supabase",
        "migrations",
        "0091_transcricao_google.sql",
      ),
      "utf8",
    );
    for (const chave of ["transcricao_google_ativa", "transcricao_google"]) {
      const p = obterLoja().parametros.find((x) => x.chave === chave);
      const achado = new RegExp(`\\('${chave}',\\s*'([^']+)'`).exec(sql);
      expect(achado, chave).not.toBeNull();
      expect(p?.valor, chave).toEqual(JSON.parse(achado![1]!));
    }
  });

  it("texto anterior sem origem vale colada; o arquivo fica marcado como arquivo", async () => {
    const v = venda();
    expect(
      (await v.obterGravacao(GRAVACAO_GRUTA.sessaoId))?.transcricaoOrigem,
    ).toBe("colada");
    await v.registrarGravacao(
      GRAVACAO_GRUTA.sessaoId,
      true,
      "Texto do arquivo de teste.",
      "arquivo",
    );
    expect(
      (await v.obterGravacao(GRAVACAO_GRUTA.sessaoId))?.transcricaoOrigem,
    ).toBe("arquivo");
  });

  it("guardar o mesmo texto de novo não troca a origem google", async () => {
    obterLojaVenda().gravacoes[GRAVACAO_GRUTA.sessaoId]!.transcricaoOrigem =
      "google";
    await venda().registrarGravacao(
      GRAVACAO_GRUTA.sessaoId,
      true,
      GRAVACAO_GRUTA.transcricao,
      "colada",
    );
    expect(
      (await venda().obterGravacao(GRAVACAO_GRUTA.sessaoId))?.transcricaoOrigem,
    ).toBe("google");
    await venda().registrarGravacao(
      GRAVACAO_GRUTA.sessaoId,
      true,
      "Outro texto de teste.",
      "colada",
    );
    expect(
      (await venda().obterGravacao(GRAVACAO_GRUTA.sessaoId))?.transcricaoOrigem,
    ).toBe("colada");
  });

  it("chega sozinha só com o recurso ligado e na reunião da Isadora (com evento no Google)", async () => {
    await venda().registrarGravacao(AURORA, true, null);
    expect((await venda().obterGravacao(AURORA))?.transcricaoChegaSozinha).toBe(
      false,
    );
    ligarGoogle(true);
    const aurora = await venda().obterGravacao(AURORA);
    expect(aurora?.transcricaoChegaSozinha).toBe(true);
    expect(aurora?.transcricaoOrigem).toBeNull();
    // marcada pela equipe: não tem evento guardado
    expect(
      (await venda().obterGravacao(GRAVACAO_GRUTA.sessaoId))
        ?.transcricaoChegaSozinha,
    ).toBe(false);
  });
});
