// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Papel } from "@/lib/auth/papeis";
import { ErroRepositorio } from "../erros";
import { criarRepositoriosDemonstracao } from "./index";
import { FAMILIAS, USUARIOS } from "./fixtures";
import { reiniciarLojaRelacao } from "./relacao-loja";

/**
 * Base única de médicos na demonstração (0064): as mesmas regras que o
 * pgTAP 064 prova no banco, na loja em memória das telas e do e2e.
 */

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

beforeEach(() => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLojaRelacao();
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

function medicos(papel: Papel, aal: "aal1" | "aal2" = "aal2") {
  const u = USUARIOS.find((x) => x.papeis.includes(papel));
  if (!u) throw new Error(papel);
  return criarRepositoriosDemonstracao({
    usuarioId: u.id,
    papeis: [...u.papeis],
    aal,
  }).relacao.medicos;
}

async function codigo(p: Promise<unknown>) {
  const erro = await p.then(
    () => null,
    (e: unknown) => e,
  );
  expect(erro).toBeInstanceOf(ErroRepositorio);
  return (erro as ErroRepositorio).message;
}

const PEDIDO = {
  medicoId: null,
  nome: "Dra. Nova Teste Sobrenome",
  especialidade: "obstetra" as const,
  classificacao: "assistente" as const,
  crm: "0000999",
  crmUf: "sp",
  telefone: "",
  email: "",
  hospital: "",
};

describe("base de médicos na demonstração", () => {
  it("busca por nome e sobrenome em qualquer ordem, sem acento, e pelo CRM", async () => {
    const m = medicos("coordenacao");
    const r = await m.buscar("obstetra assistente");
    expect(r.itens.map((x) => x.nome)).toEqual([
      "Dra. Teste Assistente Obstetra",
    ]);
    expect((await m.buscar("0000123")).itens).toHaveLength(1);
    expect(r.conferencia.SP?.url).toContain("cremesp");
  });

  it("os parceiros do P50 estão na base como parceiros", async () => {
    const r = await medicos("comercial").buscar("", "parceiro");
    expect(r.itens.length).toBeGreaterThan(0);
    expect(r.itens.every((x) => x.classificacao === "parceiro")).toBe(true);
  });

  it("pede AAL2 e um dos três papéis", async () => {
    expect(
      await codigo(medicos("coordenacao", "aal1").buscar("")),
    ).toBeTruthy();
    expect(await codigo(medicos("financeiro").buscar(""))).toBeTruthy();
  });

  it("não duplica: mesmo nome e especialidade, ou mesmo CRM e UF", async () => {
    const m = medicos("coordenacao");
    await m.salvar(PEDIDO);
    expect(
      await codigo(
        m.salvar({
          ...PEDIDO,
          nome: "nova teste sobrenome",
          crm: "",
          crmUf: "",
        }),
      ),
    ).toContain("relacao:medico_ja_cadastrado");
    expect(
      await codigo(m.salvar({ ...PEDIDO, nome: "Outro Teste" })),
    ).toContain("relacao:crm_em_uso");
    expect(
      await codigo(m.salvar({ ...PEDIDO, nome: "Outro Teste", crmUf: "" })),
    ).toContain("relacao:crm_sem_uf");
  });

  it("liga à família sem copiar a base e acompanha a correção do nome", async () => {
    const m = medicos("coordenacao");
    const familiaId = FAMILIAS[0]!.id;
    const id = await m.salvar(PEDIDO);
    const antes = (await m.buscar("")).itens.length;
    await m.ligarFamilia(familiaId, id, null, "coordenacao");
    await m.ligarFamilia(familiaId, id, null, "prenatal");
    expect((await m.buscar("")).itens).toHaveLength(antes);
    const [contato] = await m.daFamilia(familiaId);
    expect(contato).toMatchObject({
      especialidade: "obstetra",
      base: { medicoId: id, crm: "0000999", crmUf: "SP" },
    });
    expect(await m.daFamilia(familiaId)).toHaveLength(1);
    await m.salvar({
      ...PEDIDO,
      medicoId: id,
      nome: "Dra. Nova Teste Corrigida",
    });
    expect((await m.daFamilia(familiaId))[0]!.nome).toBe(
      "Dra. Nova Teste Corrigida",
    );
  });

  it("parceiro ganha relacionamento; assistente encerra", async () => {
    const repos = criarRepositoriosDemonstracao({
      usuarioId: USUARIOS.find((u) => u.papeis.includes("diretoria"))!.id,
      papeis: ["diretoria"],
      aal: "aal2",
    });
    const id = await repos.relacao.medicos.salvar({
      ...PEDIDO,
      classificacao: "parceiro",
    });
    const estado = async () =>
      (await repos.relacao.parceiros.listar()).parceiros.find(
        (p) => p.medicoId === id,
      )?.estado;
    expect(await estado()).toBe("prospeccao");
    await repos.relacao.medicos.salvar({
      ...PEDIDO,
      medicoId: id,
      classificacao: "assistente",
    });
    expect(await estado()).toBe("encerrado");
  });
});
