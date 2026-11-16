// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Papel } from "@/lib/auth/papeis";
import { lerDefinicao } from "@/lib/instrumentos/schema";
import doc1 from "../../../../supabase/dados/instrumentos/doc1.json";
import { USUARIOS } from "./fixtures";
import { criarRepositoriosDemonstracao } from "./index";
import { obterLoja, reiniciarLoja } from "./loja";
import { obterLojaOperacao, reiniciarLojaOperacao } from "./operacao";
import {
  camposDaExtracao,
  obterLojaTranscricao,
  reiniciarLojaTranscricao,
  TRANSCRICAO_PRENATAL_DEMO,
} from "./transcricao";
import { obterLojaVenda, reiniciarLojaVenda } from "./venda";
import { GRAVACAO_GRUTA } from "./venda-fixtures";

/**
 * Transcrição e sugestões na demonstração (R6, ações 15 a 17): as mesmas
 * regras de 0077_transcricao_extracao.sql que o pgTAP prova no banco
 * (supabase/tests/077_transcricao_extracao.sql), na loja que as telas usam.
 */

const ORIGINAL = { ...process.env };

function repos(papel: Papel, aal: "aal1" | "aal2" = "aal2") {
  const u = USUARIOS.find((x) => x.papeis.includes(papel));
  if (!u) throw new Error(papel);
  return criarRepositoriosDemonstracao({
    usuarioId: u.id,
    papeis: [...u.papeis],
    aal,
  });
}

function ligar(valor: boolean) {
  const parametro = obterLoja().parametros.find(
    (p) => p.chave === "transcricao_extracao_ativa",
  );
  if (!parametro) throw new Error("parâmetro ausente");
  parametro.valor = valor;
}

const consultaMarcada = () => {
  const c = obterLojaOperacao().consultas.find((x) => x.status === "agendada");
  if (!c) throw new Error("sem consulta marcada na demonstração");
  return c;
};

beforeEach(() => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  reiniciarLojaVenda();
  reiniciarLojaOperacao();
  reiniciarLojaTranscricao();
});

afterEach(() => {
  process.env = { ...ORIGINAL };
});

describe("parâmetros e campos", () => {
  it("a extração nasce ligada só na demonstração e, desligada, não devolve sugestão nenhuma", async () => {
    const parametro = obterLoja().parametros.find(
      (p) => p.chave === "transcricao_extracao_ativa",
    );
    // No banco (0077) ela nasce desligada; parametros.json liga para as telas
    // da demonstração mostrarem as sugestões fictícias.
    expect(parametro?.valor).toBe(true);
    ligar(false);
    const quadro = await repos("coordenacao").transcricao.sugestoes({
      consultaPrenatalId: consultaMarcada().id,
    });
    expect(quadro).toEqual({ ativa: false, campos: [], sugestoes: [] });
    await expect(
      repos("coordenacao").transcricao.registrarSugestoes(
        { consultaPrenatalId: consultaMarcada().id },
        [{ campo: "C.nome_do_bebe", valor: "Lia", trecho: null }],
        null,
      ),
    ).rejects.toThrow(/venda:extracao_desligada/);
  });

  it("os campos vêm do parâmetro cruzado com o DOC 1; a idade gestacional nunca entra", () => {
    const definicao = lerDefinicao(doc1);
    const campos = camposDaExtracao(
      [
        "C.sexo_do_bebe",
        "B.data_provavel_do_parto",
        "A.como_chegou",
        "B.idade_gestacional_atual",
        "B.percentil",
        "Z.campo_que_nao_existe",
        42,
      ],
      definicao,
    );
    expect(campos.map((c) => c.campo)).toEqual([
      "C.sexo_do_bebe",
      "B.data_provavel_do_parto",
      "A.como_chegou",
    ]);
    expect(campos[1]?.tipo).toBe("data");
    expect(campos[2]?.opcoes.map((o) => o.valor)).toContain("instagram");
    expect(camposDaExtracao("C.sexo_do_bebe", definicao)).toEqual([]);
  });

  it("os cinco campos pedidos na reunião estão na lista do parâmetro", async () => {
    ligar(true);
    const quadro = await repos("coordenacao").transcricao.sugestoes({
      consultaPrenatalId: consultaMarcada().id,
    });
    expect(quadro.campos.map((c) => c.campo)).toEqual([
      "C.sexo_do_bebe",
      "C.nome_do_bebe",
      "B.data_provavel_do_parto",
      "C.endereco_completo",
      "A.como_chegou",
    ]);
  });
});

describe("transcrição da consulta pré-natal (ação 15)", () => {
  it("só coordenação e diretoria, em AAL2", async () => {
    const id = consultaMarcada().id;
    const lida =
      await repos("coordenacao").transcricao.obterTranscricaoPrenatal(id);
    expect(lida?.transcricao).toBe(TRANSCRICAO_PRENATAL_DEMO);
    expect(
      (await repos("diretoria").transcricao.obterTranscricaoPrenatal(id))
        ?.origem,
    ).toBe("colada");
    for (const papel of ["comercial", "enfermeira", "financeiro"] as Papel[]) {
      await expect(
        repos(papel).transcricao.obterTranscricaoPrenatal(id),
      ).rejects.toMatchObject({ codigo: "sem_permissao" });
    }
    await expect(
      repos("coordenacao", "aal1").transcricao.obterTranscricaoPrenatal(id),
    ).rejects.toMatchObject({ codigo: "sem_permissao" });
  });

  it("guardar texto novo tira as sugestões pendentes; apagar tira todas", async () => {
    ligar(true);
    const id = consultaMarcada().id;
    const { transcricao } = repos("coordenacao");
    const antes = await transcricao.sugestoes({ consultaPrenatalId: id });
    // três pendentes, a DPP pendente e a origem já confirmada na conversa
    expect(antes.sugestoes).toHaveLength(5);
    await transcricao.decidirSugestao(antes.sugestoes[0]!.id, "descartada");

    await transcricao.registrarTranscricaoPrenatal(
      id,
      "Texto novo da consulta.",
      "arquivo",
    );
    const depois = await transcricao.sugestoes({ consultaPrenatalId: id });
    // as já decididas ficam: a descartada e a confirmada na conversa
    expect(depois.sugestoes.map((s) => s.status)).toEqual([
      "descartada",
      "confirmada",
    ]);
    expect((await transcricao.obterTranscricaoPrenatal(id))?.origem).toBe(
      "arquivo",
    );

    await transcricao.registrarTranscricaoPrenatal(id, "  ", "colada");
    expect(await transcricao.obterTranscricaoPrenatal(id)).toBeNull();
    expect(
      (await transcricao.sugestoes({ consultaPrenatalId: id })).sugestoes,
    ).toEqual([]);
  });

  it("recusa texto maior que o limite do parâmetro", async () => {
    await expect(
      repos("coordenacao").transcricao.registrarTranscricaoPrenatal(
        consultaMarcada().id,
        "a".repeat(200_001),
        "colada",
      ),
    ).rejects.toThrow(/venda:transcricao_longa/);
  });
});

describe("sugestões (ações 16 e 17)", () => {
  it("registrar nunca escreve na ficha: só deixa sugestão pendente dos campos permitidos", async () => {
    ligar(true);
    const consulta = consultaMarcada();
    const fichaAntes = structuredClone(consulta.ficha);
    const versaoAntes = consulta.versao;
    const { transcricao } = repos("coordenacao");

    const quantidade = await transcricao.registrarSugestoes(
      { consultaPrenatalId: consulta.id },
      [
        {
          campo: "C.nome_do_bebe",
          valor: "Lia",
          trecho: "O nome vai ser Lia.",
        },
        { campo: "C.nome_do_bebe", valor: "Bia", trecho: null },
        {
          campo: "B.idade_gestacional_atual",
          valor: "34 semanas",
          trecho: null,
        },
        { campo: "D.intercorrencias_gestacao_atual", valor: "x", trecho: null },
        {
          campo: "B.data_provavel_do_parto",
          valor: "15/03/2027",
          trecho: null,
        },
        {
          campo: "B.data_provavel_do_parto",
          valor: "2027-03-15",
          trecho: null,
        },
        {
          campo: "A.como_chegou",
          valor: "indicacao_do_pediatra",
          trecho: null,
        },
        { campo: "A.como_chegou", valor: "indicacao_medica", trecho: null },
      ],
      "modelo-teste",
    );
    expect(quantidade).toBe(3);

    const quadro = await transcricao.sugestoes({
      consultaPrenatalId: consulta.id,
    });
    expect(
      quadro.sugestoes.map((s) => [s.campo, s.valor, s.status, s.origem]),
    ).toEqual([
      // a confirmada na conversa fica; as pendentes foram trocadas
      ["A.como_chegou", "instagram", "confirmada", "prenatal"],
      ["C.nome_do_bebe", "Lia", "pendente", "prenatal"],
      ["B.data_provavel_do_parto", "2027-03-15", "pendente", "prenatal"],
      ["A.como_chegou", "indicacao_medica", "pendente", "prenatal"],
    ]);
    expect(consultaMarcada().ficha).toEqual(fichaAntes);
    expect(consultaMarcada().versao).toBe(versaoAntes);
  });

  it("decidir só muda o status, uma vez só, e também não escreve na ficha", async () => {
    ligar(true);
    const consulta = consultaMarcada();
    const fichaAntes = structuredClone(consulta.ficha);
    const { transcricao } = repos("coordenacao");
    const [a, b, c] = (
      await transcricao.sugestoes({ consultaPrenatalId: consulta.id })
    ).sugestoes;

    await transcricao.decidirSugestao(a!.id, "confirmada");
    await transcricao.decidirSugestao(b!.id, "corrigida");
    await transcricao.decidirSugestao(c!.id, "descartada");
    await expect(
      transcricao.decidirSugestao(a!.id, "descartada"),
    ).rejects.toThrow(/venda:sugestao_decidida/);
    await expect(
      transcricao.decidirSugestao(crypto.randomUUID(), "confirmada"),
    ).rejects.toThrow(/venda:sugestao_inexistente/);

    const quadro = await transcricao.sugestoes({
      consultaPrenatalId: consulta.id,
    });
    expect(quadro.sugestoes.map((s) => s.status)).toEqual([
      "confirmada",
      "corrigida",
      "descartada",
      "pendente",
      "confirmada",
    ]);
    expect(
      quadro.sugestoes
        .filter((s) => s.status !== "pendente")
        .every((s) => s.decididoEm),
    ).toBe(true);
    expect(consultaMarcada().ficha).toEqual(fichaAntes);
  });

  it("a entrevista recebe só as pendentes da família", async () => {
    ligar(true);
    const consulta = consultaMarcada();
    const { transcricao } = repos("coordenacao");
    const todas = await transcricao.sugestoes({
      consultaPrenatalId: consulta.id,
    });
    await transcricao.decidirSugestao(todas.sugestoes[0]!.id, "descartada");
    const daFamilia = await transcricao.sugestoes({
      familiaId: consulta.familiaId,
    });
    expect(daFamilia.sugestoes).toHaveLength(3);
    expect(daFamilia.sugestoes.every((s) => s.status === "pendente")).toBe(
      true,
    );
    await expect(
      repos("comercial").transcricao.sugestoes({
        familiaId: consulta.familiaId,
      }),
    ).rejects.toMatchObject({ codigo: "sem_permissao" });
  });

  it("sessão de orientação: só quem conduziu e a diretoria; sem consentimento as sugestões somem", async () => {
    ligar(true);
    const origem = { sessaoVendaId: GRAVACAO_GRUTA.sessaoId };
    const coordenacao = repos("coordenacao");
    expect(
      await coordenacao.transcricao.registrarSugestoes(
        origem,
        [{ campo: "C.nome_do_bebe", valor: "Lia", trecho: null }],
        null,
      ),
    ).toBe(1);
    await expect(
      repos("comercial").transcricao.sugestoes(origem),
    ).rejects.toThrow(/venda:so_quem_conduziu/);
    await expect(
      repos("coordenacao", "aal1").transcricao.sugestoes(origem),
    ).rejects.toMatchObject({ codigo: "sem_permissao" });
    const daDiretoria = await repos("diretoria").transcricao.sugestoes(origem);
    expect(daDiretoria.sugestoes.map((s) => s.origem)).toEqual(["sessao"]);

    // consentimento retirado apaga a transcrição e, com ela, as sugestões
    await coordenacao.venda.registrarGravacao(
      GRAVACAO_GRUTA.sessaoId,
      false,
      null,
    );
    await expect(
      coordenacao.transcricao.registrarSugestoes(origem, [], null),
    ).rejects.toThrow(/venda:sem_transcricao/);
    expect((await coordenacao.transcricao.sugestoes(origem)).sugestoes).toEqual(
      [],
    );
  });

  it("sessão conduzida por outra pessoa: a coordenação vê o valor sem o trecho e decide na entrevista", async () => {
    ligar(true);
    const consulta = consultaMarcada();
    const diretoria = USUARIOS.find((u) => u.papeis.includes("diretoria"));
    const sessao = obterLojaVenda().sessoes.find(
      (x) => x.id === GRAVACAO_GRUTA.sessaoId,
    );
    if (!sessao || !diretoria) throw new Error("fixture ausente");
    // a sessão passa a ser de outra pessoa e da família da consulta marcada
    sessao.conduzidaPor = diretoria.id;
    sessao.familiaId = consulta.familiaId;
    const origem = { sessaoVendaId: sessao.id };
    await repos("diretoria").transcricao.registrarSugestoes(
      origem,
      [
        { campo: "C.nome_do_bebe", valor: "Lia Antiga", trecho: "fala" },
        {
          campo: "B.data_provavel_do_parto",
          valor: "2027-03-10",
          trecho: "fala",
        },
      ],
      null,
    );

    const { transcricao } = repos("coordenacao");
    // a tela da sessão continua só de quem conduziu e da diretoria
    await expect(transcricao.sugestoes(origem)).rejects.toThrow(
      /venda:so_quem_conduziu/,
    );
    const daFamilia = await transcricao.sugestoes({
      familiaId: consulta.familiaId,
    });
    const daSessao = daFamilia.sugestoes.filter((s) => s.origem === "sessao");
    expect(daSessao.map((s) => [s.campo, s.valor, s.trecho])).toEqual([
      ["C.nome_do_bebe", "Lia Antiga", null],
      ["B.data_provavel_do_parto", "2027-03-10", null],
    ]);
    // a diretoria lê o trecho
    const comTrecho = await repos("diretoria").transcricao.sugestoes({
      familiaId: consulta.familiaId,
    });
    expect(comTrecho.sugestoes.find((s) => s.origem === "sessao")?.trecho).toBe(
      "fala",
    );

    // comercial que não conduziu continua de fora
    await expect(
      repos("comercial").transcricao.decidirSugestao(
        daSessao[1]!.id,
        "descartada",
      ),
    ).rejects.toMatchObject({ codigo: "sem_permissao" });
    await transcricao.decidirSugestao(daSessao[1]!.id, "confirmada");

    // duas origens no mesmo campo: confirmar uma descarta a outra pendente
    const nomeDaConsulta = daFamilia.sugestoes.find(
      (s) => s.origem === "prenatal" && s.campo === "C.nome_do_bebe",
    );
    await transcricao.decidirSugestao(nomeDaConsulta!.id, "confirmada");
    const depois = await transcricao.sugestoes({
      familiaId: consulta.familiaId,
    });
    expect(depois.sugestoes.map((s) => s.campo)).not.toContain(
      "C.nome_do_bebe",
    );
    const naSessao = await repos("diretoria").transcricao.sugestoes(origem);
    expect(naSessao.sugestoes.map((s) => [s.valor, s.status])).toEqual([
      ["Lia Antiga", "descartada"],
      ["2027-03-10", "confirmada"],
    ]);
  });

  it("busca nova troca as pendentes da reunião e guarda as já decididas", async () => {
    ligar(true);
    const id = consultaMarcada().id;
    const { transcricao } = repos("coordenacao");
    const antes = await transcricao.sugestoes({ consultaPrenatalId: id });
    await transcricao.decidirSugestao(antes.sugestoes[0]!.id, "confirmada");
    await transcricao.registrarSugestoes(
      { consultaPrenatalId: id },
      [{ campo: "C.nome_do_bebe", valor: "Lia Teste", trecho: null }],
      null,
    );
    const depois = await transcricao.sugestoes({ consultaPrenatalId: id });
    expect(depois.sugestoes.map((s) => [s.status, s.valor])).toEqual([
      ["confirmada", "Menina"],
      ["confirmada", "instagram"],
      ["pendente", "Lia Teste"],
    ]);
  });
});

describe("confirmar na família (R6c, 0087)", () => {
  const dppDaGruta = () => {
    const f = obterLoja().familias.find((x) => x.nome.includes("Gruta"))!;
    return f;
  };
  const daGruta = async (campo: string) => {
    const quadro = await repos("coordenacao").transcricao.sugestoes({
      sessaoVendaId: GRAVACAO_GRUTA.sessaoId,
    });
    return quadro.sugestoes.find((s) => s.campo === campo)!;
  };
  const somarDias = (data: string, dias: number) =>
    new Date(Date.parse(`${data}T00:00:00Z`) + dias * 86_400_000)
      .toISOString()
      .slice(0, 10);

  it("o destino de cada campo vem do parâmetro: só a DPP grava na família", async () => {
    ligar(true);
    const quadro = await repos("coordenacao").transcricao.sugestoes({
      sessaoVendaId: GRAVACAO_GRUTA.sessaoId,
    });
    expect(quadro.campos.filter((c) => c.destino).map((c) => c.campo)).toEqual([
      "B.data_provavel_do_parto",
    ]);
  });

  it("confirmar sem a escolha não muda a DPP; com a escolha, grava e deixa evento", async () => {
    ligar(true);
    const sem = await daGruta("C.sexo_do_bebe");
    const dppAntes = dppDaGruta().dpp;
    const { transcricao } = repos("coordenacao");
    expect(await transcricao.confirmarNaSessao(sem.id, false)).toEqual({
      mudou: false,
    });
    expect(dppDaGruta().dpp).toBe(dppAntes);

    const dpp = await daGruta("B.data_provavel_do_parto");
    expect(dpp.status).toBe("pendente");
    expect(await transcricao.confirmarNaSessao(dpp.id, true)).toEqual({
      mudou: true,
    });
    expect(dppDaGruta().dpp).toBe(dpp.valor);
    expect(
      obterLoja().eventos.some(
        (e) =>
          e.familiaId === dppDaGruta().id &&
          e.tipo === "dpp_atualizada" &&
          !JSON.stringify(e).includes(dpp.valor),
      ),
    ).toBe(true);
    const depois = await daGruta("B.data_provavel_do_parto");
    expect(depois.status).toBe("confirmada");
    expect(depois.familiaAtualizadaEm).toBeTruthy();
    expect(depois.aplicadaEm ?? null).toBeNull();
  });

  it("campo sem destino não atualiza a família, e a recusa não deixa nada decidido pela metade", async () => {
    ligar(true);
    const sexo = await daGruta("C.sexo_do_bebe");
    await expect(
      repos("coordenacao").transcricao.confirmarNaSessao(sexo.id, true),
    ).rejects.toThrow(/venda:sugestao_sem_destino/);
    expect((await daGruta("C.sexo_do_bebe")).status).toBe("pendente");
  });

  it("DPP fora da faixa do parâmetro é recusada; alargando o parâmetro, passa", async () => {
    ligar(true);
    const dpp = await daGruta("B.data_provavel_do_parto");
    const lt = obterLojaTranscricao();
    lt.sugestoes.find((s) => s.id === dpp.id)!.valor = somarDias(
      new Date().toISOString().slice(0, 10),
      500,
    );
    const { transcricao } = repos("coordenacao");
    await expect(transcricao.confirmarNaSessao(dpp.id, true)).rejects.toThrow(
      /venda:dpp_fora_da_faixa/,
    );
    expect((await daGruta("B.data_provavel_do_parto")).status).toBe("pendente");
    obterLoja().parametros.find(
      (p) => p.chave === "dpp_confirmada_faixa_dias",
    )!.valor = { antes: 60, depois: 600 };
    expect(await transcricao.confirmarNaSessao(dpp.id, true)).toEqual({
      mudou: true,
    });
  });

  it("família que já nasceu não muda de DPP", async () => {
    ligar(true);
    const dpp = await daGruta("B.data_provavel_do_parto");
    dppDaGruta().dataNascimento = "2026-11-01";
    await expect(
      repos("coordenacao").transcricao.confirmarNaSessao(dpp.id, true),
    ).rejects.toThrow(/venda:nascimento_registrado/);
  });

  it("quem pode: coordenação, diretoria e quem conduziu; AAL2; a sugestão da consulta se confirma na entrevista", async () => {
    ligar(true);
    const sexo = await daGruta("C.sexo_do_bebe");
    await expect(
      repos("coordenacao", "aal1").transcricao.confirmarNaSessao(
        sexo.id,
        false,
      ),
    ).rejects.toMatchObject({ codigo: "sem_permissao" });
    await expect(
      repos("comercial").transcricao.confirmarNaSessao(sexo.id, false),
    ).rejects.toThrow(/venda:so_quem_conduziu/);
    expect(
      await repos("diretoria").transcricao.confirmarNaSessao(sexo.id, false),
    ).toEqual({ mudou: false });

    const daConsulta = obterLojaTranscricao().sugestoes.find(
      (s) => s.consultaPrenatalId && s.status === "pendente",
    )!;
    await expect(
      repos("coordenacao").transcricao.confirmarNaSessao(daConsulta.id, false),
    ).rejects.toThrow(/venda:sugestao_da_consulta/);
    expect(daConsulta.status).toBe("pendente");
  });

  it("entrevista: atualizar a DPP da família só com sugestão confirmada, e marca como aplicada", async () => {
    ligar(true);
    const consulta = consultaMarcada();
    const { transcricao } = repos("coordenacao");
    const dpp = obterLojaTranscricao().sugestoes.find(
      (s) =>
        s.consultaPrenatalId === consulta.id &&
        s.campo === "B.data_provavel_do_parto",
    )!;
    await expect(transcricao.atualizarDppDaFamilia(dpp.id)).rejects.toThrow(
      /venda:sugestao_nao_confirmada/,
    );
    const outra = obterLojaTranscricao().sugestoes.find(
      (s) =>
        s.consultaPrenatalId === consulta.id && s.campo === "C.nome_do_bebe",
    )!;
    await transcricao.decidirSugestao(outra.id, "confirmada");
    await expect(transcricao.atualizarDppDaFamilia(outra.id)).rejects.toThrow(
      /venda:sugestao_sem_destino/,
    );
    await expect(
      repos("comercial").transcricao.atualizarDppDaFamilia(dpp.id),
    ).rejects.toMatchObject({ codigo: "sem_permissao" });

    await transcricao.decidirSugestao(dpp.id, "confirmada");
    expect(await transcricao.atualizarDppDaFamilia(dpp.id)).toEqual({
      mudou: true,
    });
    expect(
      obterLojaOperacao().familias.find((f) => f.id === consulta.familiaId)!
        .dpp,
    ).toBe(dpp.valor);
    expect(dpp.aplicadaEm).toBeTruthy();
    expect(await transcricao.atualizarDppDaFamilia(dpp.id)).toEqual({
      mudou: false,
    });
  });

  it("confirmadas na conversa esperam o DOC 1 até a entrevista marcar; extração desligada não devolve nada", async () => {
    ligar(false);
    const consulta = consultaMarcada();
    const { transcricao } = repos("coordenacao");
    expect(await transcricao.confirmadasParaFicha(consulta.familiaId)).toEqual(
      [],
    );
    ligar(true);
    const lista = await transcricao.confirmadasParaFicha(consulta.familiaId);
    expect(lista.map((c) => [c.campo, c.valor])).toEqual([
      ["A.como_chegou", "instagram"],
    ]);
    expect(Object.keys(lista[0]!).sort()).toEqual(["campo", "id", "valor"]);
    await expect(
      repos("comercial").transcricao.confirmadasParaFicha(consulta.familiaId),
    ).rejects.toMatchObject({ codigo: "sem_permissao" });

    await transcricao.marcarAplicadas("outra-familia", [lista[0]!.id]);
    expect(
      await transcricao.confirmadasParaFicha(consulta.familiaId),
    ).toHaveLength(1);
    await transcricao.marcarAplicadas(consulta.familiaId, [lista[0]!.id]);
    expect(await transcricao.confirmadasParaFicha(consulta.familiaId)).toEqual(
      [],
    );
  });
});
