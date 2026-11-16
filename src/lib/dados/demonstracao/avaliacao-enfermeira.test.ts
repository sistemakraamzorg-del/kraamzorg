// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Papel } from "@/lib/auth/papeis";
import { ErroRepositorio } from "../erros";
import { criarRepositoriosDemonstracao } from "./index";
import { USUARIOS } from "./fixtures";
import {
  TOKEN_DEMO_PESQUISA,
  criarPesquisaPublicaDemonstracao,
  reiniciarLojaOcorrencias,
} from "./ocorrencia";
import {
  ID_PROFISSIONAL_SUL_1,
  ID_PROFISSIONAL_SUL_2,
} from "./equipe-fixtures";

/**
 * Item 42 e 43 da Auditoria 2 na demonstração: as mesmas regras de
 * 0067_avaliacao_enfermeira.sql (pgTAP 067) sobre a loja em memória.
 */

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

function repos(papel: Papel, aal: "aal1" | "aal2" = "aal2") {
  const u = USUARIOS.find((x) => x.papeis.includes(papel));
  if (!u) throw new Error(papel);
  return criarRepositoriosDemonstracao({
    usuarioId: u.id,
    papeis: [...u.papeis],
    aal,
  });
}

beforeEach(() => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLojaOcorrencias();
});
afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("pesquisa com a enfermeira escolhida", () => {
  it("a abertura traz titular e backup, sem nome de família", async () => {
    const aberta = await criarPesquisaPublicaDemonstracao().abrir(
      TOKEN_DEMO_PESQUISA,
      "203.0.113.1",
    );
    expect(aberta.situacao).toBe("valido");
    if (aberta.situacao !== "valido") return;
    expect(aberta.enfermeiras.map((e) => e.papel)).toEqual([
      "titular",
      "backup",
    ]);
    expect(JSON.stringify(aberta.enfermeiras)).not.toMatch(/Família/);
  });

  it("recusa enfermeira que não atendeu e grava o vínculo das escolhidas", async () => {
    const pesquisa = criarPesquisaPublicaDemonstracao();
    const base = {
      nps: 10,
      depoimento_autorizado: true,
      autorizacao_imagem: false,
    };
    const ruim = await pesquisa.enviar(
      TOKEN_DEMO_PESQUISA,
      { ...base, enfermeiras: "00000000-0000-4000-8000-000000000000" },
      "203.0.113.1",
    );
    expect(ruim).toEqual({
      situacao: "corrigir",
      erros: { enfermeiras: "invalido" },
    });

    const ok = await pesquisa.enviar(
      TOKEN_DEMO_PESQUISA,
      {
        ...base,
        destaque: "Cuidado de todos os dias.",
        enfermeiras: ID_PROFISSIONAL_SUL_1,
      },
      "203.0.113.1",
    );
    expect(ok.situacao).toBe("recebido");

    const { resumo, itens } = await repos("coordenacao").posVenda.avaliacoes(
      ID_PROFISSIONAL_SUL_1,
    );
    expect(resumo[0]!.respostas).toBe(2); // a do seed e a nova
    expect(itens.some((i) => i.destaque === "Cuidado de todos os dias.")).toBe(
      true,
    );
  });
});

describe("avaliações por enfermeira", () => {
  it("a enfermeira vê só as dela, sem família, e não abre as de outra", async () => {
    const r = repos("enfermeira");
    const minhas = await r.posVenda.avaliacoes();
    expect(minhas.resumo).toHaveLength(1);
    expect(minhas.resumo[0]!.profissionalId).toBe(ID_PROFISSIONAL_SUL_2);
    expect(minhas.resumo[0]!.media).toBe(10);
    expect(JSON.stringify(minhas)).not.toMatch(/Família|familia/);
    expect(minhas.itens[0]!.mes).toMatch(/^\d{4}-\d{2}$/);
    await expect(
      r.posVenda.avaliacoes(ID_PROFISSIONAL_SUL_1),
    ).rejects.toBeInstanceOf(ErroRepositorio);
  });

  it("coordenação e diretoria veem o resumo de todas; financeiro e AAL1 não passam", async () => {
    for (const papel of ["coordenacao", "diretoria"] as const) {
      const { resumo } = await repos(papel).posVenda.avaliacoes();
      expect(resumo.map((r) => r.profissionalId)).toEqual(
        expect.arrayContaining([ID_PROFISSIONAL_SUL_1, ID_PROFISSIONAL_SUL_2]),
      );
    }
    await expect(
      repos("financeiro").posVenda.avaliacoes(),
    ).rejects.toBeInstanceOf(ErroRepositorio);
    await expect(
      repos("coordenacao", "aal1").posVenda.avaliacoes(),
    ).rejects.toBeInstanceOf(ErroRepositorio);
  });
});
