import { describe, expect, it } from "vitest";
import type {
  OcorrenciaResumo,
  PosVendaItem,
} from "@/lib/dados/tipos-ocorrencia";
import {
  listaOcorrenciasDoPeriodo,
  listaPosVendaDoPeriodo,
  numerosOcorrencias,
  numerosPosVenda,
} from "./periodo";

const P = { desde: "2026-12-01", ate: "2026-12-19" };
const ANTERIOR = { desde: "2026-11-12", ate: "2026-11-30" };

function oc(dados: Partial<OcorrenciaResumo>): OcorrenciaResumo {
  return {
    id: Math.random().toString(),
    familiaId: null,
    familiaNome: null,
    profissionalId: null,
    profissionalNome: null,
    tipo: "outro",
    prioridade: "normal",
    privada: false,
    titulo: "t",
    status: "aberta",
    responsavelId: null,
    responsavelNome: null,
    slaVenceEm: null,
    vencida: false,
    criadoEm: "2026-12-10T12:00:00Z",
    versao: 1,
    ...dados,
  };
}

function pv(dados: Partial<PosVendaItem>): PosVendaItem {
  return {
    id: Math.random().toString(),
    acompanhamentoId: "a",
    familiaId: "f",
    familiaNome: "Família",
    estagio: "protocolo_ultimo_dia_concluido",
    nps: null,
    classificacao: null,
    depoimentoAutorizado: null,
    autorizacaoImagem: null,
    pesquisaEnviadaEm: null,
    pesquisaRespondidaEm: null,
    pesquisaExpiraEm: null,
    linkAtivo: false,
    bloqueio: null,
    podeGerarLink: false,
    acaoExecutadaEm: null,
    criadoEm: "2026-12-10T12:00:00Z",
    ...dados,
  };
}

describe("ocorrências por período", () => {
  const todas = [
    oc({ vencida: true }),
    oc({ status: "resolvida", privada: true }),
    // 30/11 às 22h em Brasília já é 01/12 em UTC: conta como antes do período
    oc({ criadoEm: "2026-12-01T01:00:00Z" }),
    oc({ criadoEm: "2026-11-20T12:00:00Z", status: "encerrada" }),
  ];

  it("conta só o que foi aberto em cada período", () => {
    expect(numerosOcorrencias(todas, P)).toEqual({
      registradas: 2,
      fechadas: 1,
      privadas: 1,
      vencidas: 1,
    });
    expect(numerosOcorrencias(todas, ANTERIOR)).toEqual({
      registradas: 2,
      fechadas: 1,
      privadas: 0,
      vencidas: 0,
    });
  });

  it("recorta a aba e avisa das abertas de antes", () => {
    const { lista, abertasAntes } = listaOcorrenciasDoPeriodo(
      todas,
      "abertas",
      P,
    );
    expect(lista.ocorrencias).toHaveLength(1);
    expect(lista.resumo).toEqual({ abertas: 1, vencidas: 1, privadas: 0 });
    expect(abertasAntes).toBe(1);
    expect(
      listaOcorrenciasDoPeriodo(todas, "fechadas", P).lista.ocorrencias,
    ).toHaveLength(1);
  });
});

describe("pós-venda por período", () => {
  const itens = [
    pv({
      nps: 10,
      classificacao: "promotor",
      depoimentoAutorizado: true,
      pesquisaEnviadaEm: "2026-12-02T12:00:00Z",
      pesquisaRespondidaEm: "2026-12-05T12:00:00Z",
      estagio: "classificado",
    }),
    pv({
      nps: 3,
      classificacao: "detrator",
      pesquisaEnviadaEm: "2026-11-25T12:00:00Z",
      pesquisaRespondidaEm: "2026-12-03T12:00:00Z",
      estagio: "arquivado",
    }),
    pv({ pesquisaEnviadaEm: "2026-12-04T12:00:00Z", estagio: "pesquisa_enviada" }),
    pv({ criadoEm: "2026-11-01T12:00:00Z" }),
  ];

  it("NPS pela data da resposta e taxa pelas enviadas no período", () => {
    expect(numerosPosVenda(itens, P)).toEqual({
      respondidas: 2,
      promotores: 1,
      detratores: 1,
      nps: 0,
      enviadas: 2,
      voltaram: 1,
      taxa: 50,
      depoimentos: 1,
      comImagem: 0,
    });
    expect(numerosPosVenda(itens, ANTERIOR).nps).toBeNull();
    expect(numerosPosVenda(itens, ANTERIOR).taxa).toBe(100);
  });

  it("colunas com quem terminou no período e aviso das de antes", () => {
    const r = listaPosVendaDoPeriodo(
      { resumo: {} as never, itens },
      P,
    );
    expect(r.lista.itens).toHaveLength(3);
    expect(r.lista.resumo.respondidas).toBe(2);
    expect(r.lista.resumo.aguardandoResposta).toBe(1);
    expect(r.abertasAntes).toBe(1);
  });
});
