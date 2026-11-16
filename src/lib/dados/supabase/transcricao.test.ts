// @vitest-environment node
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Json } from "@/lib/db/types";
import type { ContextoSupabase } from "./comum";
import { criarTranscricaoSupabase, quadroDoBanco } from "./transcricao";

/**
 * Caminho Supabase da transcrição sem banco: o que as funções api.* da 0077
 * devolvem vira os tipos da tela, e a tela manda os argumentos certos.
 */

function clienteFalso(respostas: Record<string, Json>) {
  const chamadas: { funcao: string; args: Record<string, unknown> }[] = [];
  const cliente = {
    schema: () => ({
      rpc: async (funcao: string, args: Record<string, unknown>) => {
        chamadas.push({ funcao, args });
        return { data: respostas[funcao] ?? null, error: null };
      },
    }),
  };
  return {
    chamadas,
    contexto: { cliente, usuarioId: "u" } as unknown as ContextoSupabase,
  };
}

describe("quadroDoBanco", () => {
  it("lê campos e sugestões e ignora o que não reconhece", () => {
    const quadro = quadroDoBanco({
      ativa: true,
      campos: [
        {
          campo: "A.como_chegou",
          bloco: "A",
          id: "como_chegou",
          rotulo: "Como chegou até a Kraamzorg",
          tipo: "opcao_unica",
          opcoes: [{ valor: "instagram", rotulo: "Instagram" }, { rotulo: "sem valor" }],
        },
        { campo: "B.idade_gestacional_atual", tipo: "automatico" },
      ],
      sugestoes: [
        {
          id: "s1",
          campo: "A.como_chegou",
          valor: "instagram",
          trecho: "vi vocês no Instagram",
          status: "pendente",
          origem: "prenatal",
          criado_em: "2026-11-16T12:00:00Z",
          decidido_em: null,
        },
        { id: "s2", campo: "A.como_chegou", valor: "x", status: "inventado" },
      ],
    });
    expect(quadro.ativa).toBe(true);
    expect(quadro.campos).toHaveLength(1);
    expect(quadro.campos[0]?.opcoes).toEqual([
      { valor: "instagram", rotulo: "Instagram" },
    ]);
    expect(quadro.sugestoes).toEqual([
      {
        id: "s1",
        campo: "A.como_chegou",
        valor: "instagram",
        trecho: "vi vocês no Instagram",
        status: "pendente",
        origem: "prenatal",
        criadoEm: "2026-11-16T12:00:00Z",
        decididoEm: null,
        sessaoVendaId: null,
        aplicadaEm: null,
        familiaAtualizadaEm: null,
      },
    ]);
  });

  it("qualquer coisa fora do formato vira desligada e vazia", () => {
    expect(quadroDoBanco(null)).toEqual({ ativa: false, campos: [], sugestoes: [] });
    expect(quadroDoBanco({ ativa: "sim" })).toEqual({
      ativa: false,
      campos: [],
      sugestoes: [],
    });
  });
});

describe("criarTranscricaoSupabase", () => {
  it("chama as funções da 0077 com os argumentos certos", async () => {
    const { chamadas, contexto } = clienteFalso({
      prenatal_transcricao: {
        transcricao: "texto",
        origem: "arquivo",
        atualizado_em: "2026-11-16T12:00:00Z",
      },
      registrar_sugestoes_extracao: { ok: true, quantidade: 2 },
      sugestoes_extracao: { ativa: false, campos: [], sugestoes: [] },
    });
    const repositorio = criarTranscricaoSupabase(contexto);

    expect(await repositorio.obterTranscricaoPrenatal("c1")).toEqual({
      transcricao: "texto",
      origem: "arquivo",
      atualizadoEm: "2026-11-16T12:00:00Z",
    });
    await repositorio.registrarTranscricaoPrenatal("c1", null, "colada");
    await repositorio.sugestoes({ sessaoVendaId: "s1" });
    await repositorio.sugestoes({ consultaPrenatalId: "c1" });
    await repositorio.sugestoes({ familiaId: "f1" });
    expect(
      await repositorio.registrarSugestoes(
        { sessaoVendaId: "s1" },
        [{ campo: "C.nome_do_bebe", valor: "Lia", trecho: null }],
        "modelo",
      ),
    ).toBe(2);
    await repositorio.decidirSugestao("g1", "confirmada");

    expect(chamadas).toEqual([
      { funcao: "prenatal_transcricao", args: { consulta_id: "c1" } },
      {
        funcao: "registrar_transcricao_prenatal",
        args: { consulta_id: "c1", transcricao: undefined, origem: "colada" },
      },
      { funcao: "sugestoes_extracao", args: { sessao_venda_id: "s1" } },
      { funcao: "sugestoes_extracao", args: { consulta_prenatal_id: "c1" } },
      { funcao: "sugestoes_extracao", args: { familia_id: "f1" } },
      {
        funcao: "registrar_sugestoes_extracao",
        args: {
          sessao_venda_id: "s1",
          sugestoes: [{ campo: "C.nome_do_bebe", valor: "Lia", trecho: null }],
          modelo: "modelo",
        },
      },
      {
        funcao: "decidir_sugestao_extracao",
        args: { sugestao_id: "g1", decisao: "confirmada" },
      },
    ]);
  });

  it("sem transcrição guardada devolve null", async () => {
    const { contexto } = clienteFalso({});
    expect(
      await criarTranscricaoSupabase(contexto).obterTranscricaoPrenatal("c1"),
    ).toBeNull();
  });
});

describe("criarTranscricaoSupabase, confirmar na família (0087)", () => {
  it("chama as funções da 0087 com os argumentos certos e lê o que voltam", async () => {
    const { chamadas, contexto } = clienteFalso({
      confirmar_sugestao_sessao: { ok: true, mudou: true },
      atualizar_dpp_da_familia: { ok: true, mudou: false },
      sugestoes_confirmadas_para_ficha: [
        { id: "g1", campo: "C.sexo_do_bebe", valor: "Menina" },
        { id: 7, campo: "x" },
      ],
    });
    const repositorio = criarTranscricaoSupabase(contexto);

    expect(await repositorio.confirmarNaSessao("g1", true)).toEqual({
      mudou: true,
    });
    expect(await repositorio.atualizarDppDaFamilia("g2")).toEqual({
      mudou: false,
    });
    expect(await repositorio.confirmadasParaFicha("f1")).toEqual([
      { id: "g1", campo: "C.sexo_do_bebe", valor: "Menina" },
    ]);
    await repositorio.marcarAplicadas("f1", ["g1"]);
    await repositorio.marcarAplicadas("f1", []);

    expect(chamadas).toEqual([
      {
        funcao: "confirmar_sugestao_sessao",
        args: { sugestao_id: "g1", atualizar_dpp: true },
      },
      { funcao: "atualizar_dpp_da_familia", args: { sugestao_id: "g2" } },
      {
        funcao: "sugestoes_confirmadas_para_ficha",
        args: { familia_id: "f1" },
      },
      {
        funcao: "marcar_sugestoes_aplicadas",
        args: { familia_id: "f1", sugestao_ids: ["g1"] },
      },
    ]);
  });

  it("o quadro traz o destino do campo e as marcas de cada sugestão", () => {
    const quadro = quadroDoBanco({
      ativa: true,
      campos: [
        {
          campo: "B.data_provavel_do_parto",
          bloco: "B",
          id: "data_provavel_do_parto",
          rotulo: "Data provável do parto",
          tipo: "data",
          destino: "familia_dpp",
        },
        { campo: "C.sexo_do_bebe", tipo: "texto", destino: null },
      ],
      sugestoes: [
        {
          id: "s1",
          campo: "B.data_provavel_do_parto",
          valor: "2027-03-15",
          status: "confirmada",
          origem: "sessao",
          sessao_venda_id: "v1",
          aplicada_em: "2026-11-16T13:00:00Z",
          familia_atualizada_em: "2026-11-16T12:00:00Z",
        },
      ],
    });
    expect(quadro.campos.map((c) => c.destino)).toEqual(["familia_dpp", null]);
    expect(quadro.sugestoes[0]).toMatchObject({
      sessaoVendaId: "v1",
      aplicadaEm: "2026-11-16T13:00:00Z",
      familiaAtualizadaEm: "2026-11-16T12:00:00Z",
    });
  });
});
