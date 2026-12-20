// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
const sessao = vi.fn(async () => ({ papeis: ["diretoria"] }));
vi.mock("@/lib/auth/sessao", () => ({ exigirSessao: () => sessao() }));
vi.mock("@/lib/dados/modo", () => ({ modoDados: () => "supabase" }));

const rpc = vi.fn();
vi.mock("@/lib/db/cliente-servidor", () => ({
  criarClienteServidor: async () => ({ schema: () => ({ rpc }) }),
}));

import * as modulo from "./acoes";
import { lerCsvClientes } from "./csv";

const V1 = "00000000-0000-4000-8000-000000000001";
const HOJE = new Date();
const dataBr = (d: Date) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo" }).format(d);
const dpp = dataBr(new Date(Date.now() + 60 * 86_400_000));
const ontem = dataBr(new Date(Date.now() - 86_400_000));
const iso = (br: string) => br.split("/").reverse().join("-");
const CSV =
  "nome,telefone,dpp,etapa,data_nascimento,data_alta,enfermeira,primeira_visita,dias_atendimento,periodo_visitas,valor,data_venda,pacote,forma_pagamento,data_entrevista,dpp_ficha,maternidade,tipo_de_parto\n" +
  `Cliente Exemplo Um,(11) 90000-0001,${dpp},Aguardando nascimento,,,,,,,"4.200,00",${ontem},Essencial,3x,${ontem},${dpp},Hospital Exemplo,Cesárea\n` +
  `Cliente Exemplo Dois,(11) 90000-0002,${dpp},Aguardando nascimento,,,,,,,3990,${ontem},Essencial,pix,,,,\n`;
const PACOTE = {
  pacote_versao_id: V1,
  nome: "Essencial",
  dias: 6,
  vigencia_inicio: "2026-10-30",
  vigencia_fim: null,
  valor_centavos: 420000,
  parcelas_max_sem_juros: 4,
  escolha: "nome",
};

function formulario(campos: Record<string, string>): FormData {
  const f = new FormData();
  for (const [k, v] of Object.entries(campos)) f.set(k, v);
  return f;
}

beforeEach(() => {
  rpc.mockReset();
  sessao.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("importar clientes: ações (0169)", () => {
  it('o arquivo "use server" exporta só funções assíncronas', () => {
    for (const [nome, valor] of Object.entries(modulo)) {
      expect((valor as () => unknown).constructor.name, nome).toBe(
        "AsyncFunction",
      );
    }
  });

  it("prévia: pergunta ao banco o pacote de cada linha e traduz os erros", async () => {
    rpc
      .mockResolvedValueOnce({ data: PACOTE, error: null })
      .mockResolvedValueOnce({
        data: { erro: "pacote_sem_versao_vigente" },
        error: null,
      });
    const { linhas } = lerCsvClientes(CSV, HOJE);
    const r = await modulo.acaoPreverPacotes(linhas);
    expect(rpc).toHaveBeenNthCalledWith(1, "previa_pacote_legado", {
      p_pacote: "Essencial",
      p_dias: undefined,
      p_data_venda: linhas[0]!.dataVenda,
    });
    expect(r).toEqual({
      2: { ok: true, pacote: PACOTE },
      3: {
        ok: false,
        motivo:
          "O pacote não tinha preço vigente na data da venda. Confira em Pacotes e preços.",
      },
    });
  });

  it("prévia: só a diretoria", async () => {
    sessao.mockResolvedValueOnce({ papeis: ["comercial"] });
    expect(await modulo.acaoPreverPacotes([])).toEqual({
      erro: "Só a diretoria importa clientes.",
    });
    expect(rpc).not.toHaveBeenCalled();
  });

  it("confirmação: manda a venda e a versão da prévia; linha sem versão não vai ao banco", async () => {
    rpc.mockResolvedValue({
      data: { familia_id: "x", consulta_id: "c" },
      error: null,
    });
    const r = await modulo.acaoImportarClientes(
      { situacao: "inicial" },
      formulario({ csv: CSV, versoes: JSON.stringify({ 2: V1 }) }),
    );
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith(
      "importar_cliente_legado",
      expect.objectContaining({
        nome: "Cliente Exemplo Um",
        p_valor_centavos: 420000,
        p_pacote: "Essencial",
        p_forma_pagamento: "cartao",
        p_parcelas: 3,
        p_versao_esperada: V1,
        p_data_entrevista: iso(ontem),
        p_dpp_ficha: iso(dpp),
        p_maternidade: "Hospital Exemplo",
        p_tipo_de_parto: "cesarea",
      }),
    );
    expect(r).toEqual({
      situacao: "feito",
      resultados: [
        {
          linha: 2,
          nome: "Cliente Exemplo Um",
          ok: true,
          motivo: "Importada, com a consulta pré-natal realizada.",
        },
        {
          linha: 3,
          nome: "Cliente Exemplo Dois",
          ok: false,
          motivo:
            "A prévia não confirmou o pacote desta linha. Escolha a planilha de novo.",
        },
      ],
    });
  });

  it("confirmação: erros novos do banco viram frase", async () => {
    rpc.mockResolvedValue({
      data: null,
      error: {
        code: "22023",
        message: "importar_cliente_legado: versao_divergente",
      },
    });
    const r = await modulo.acaoImportarClientes(
      { situacao: "inicial" },
      formulario({ csv: CSV, versoes: JSON.stringify({ 2: V1, 3: V1 }) }),
    );
    expect(r.situacao === "feito" && r.resultados.map((x) => x.motivo)).toEqual(
      [
        "O pacote mudou desde a prévia. Escolha a planilha de novo e confira.",
        "O pacote mudou desde a prévia. Escolha a planilha de novo e confira.",
      ],
    );
  });
});
