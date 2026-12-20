import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import doc1 from "../../../../supabase/dados/instrumentos/doc1.json";
import { lerDefinicao } from "@/lib/instrumentos/schema";
import { respostasDaFicha } from "@/lib/dados/supabase/operacao";
import { respostasEmTexto } from "@/modules/operacao/prenatal/respostas";
import {
  alertasVenda,
  argumentosImportacao,
  argumentosPrevia,
  AVISO_SEM_VISITAS,
  AVISO_VISITAS_IGNORADAS,
  diasDosPacotes,
  fichaImportada,
  lerCsvClientes,
  lerFormaPagamento,
  lerTipoDeParto,
  lerValor,
  OPCOES_PARTO,
  type PacoteResolvido,
  motivoImportada,
} from "./csv";

vi.mock("server-only", () => ({}));

const HOJE = new Date("2026-12-18T12:00:00Z");

describe("planilha de clientes antigas", () => {
  it("lê as linhas boas: telefone vira +55, data dd/mm/aaaa, etapa pelo nome da tela", () => {
    const r = lerCsvClientes(
      "nome,telefone,dpp,etapa\n" +
        "Cliente Exemplo Um,(11) 90000-0001,15/02/2027,Aguardando nascimento\n" +
        "Cliente Exemplo Dois;+5521900000002;2027-03-01;assinado\n",
      HOJE,
    );
    expect(r.erros).toEqual([]);
    expect(r.linhas).toEqual([
      {
        linha: 2,
        nome: "Cliente Exemplo Um",
        telefoneE164: "+5511900000001",
        dpp: "2027-02-15",
        etapa: "aguardando_nascimento",
        dataNascimento: null,
        dataAlta: null,
        enfermeira: null,
        primeiraVisita: null,
        diasAtendimento: null,
        periodoVisitas: null,
        valorCentavos: null,
        dataVenda: null,
        pacote: null,
        formaPagamento: null,
        parcelas: 1,
        dataEntrevista: null,
        dppFicha: null,
        maternidade: null,
        tipoDeParto: null,
        aviso: null,
      },
      {
        linha: 3,
        nome: "Cliente Exemplo Dois",
        telefoneE164: "+5521900000002",
        dpp: "2027-03-01",
        etapa: "assinado",
        dataNascimento: null,
        dataAlta: null,
        enfermeira: null,
        primeiraVisita: null,
        diasAtendimento: null,
        periodoVisitas: null,
        valorCentavos: null,
        dataVenda: null,
        pacote: null,
        formaPagamento: null,
        parcelas: 1,
        dataEntrevista: null,
        dppFicha: null,
        maternidade: null,
        tipoDeParto: null,
        aviso: null,
      },
    ]);
  });

  it('aspas: vírgula dentro do nome não desloca as colunas; "" vira aspa', () => {
    const r = lerCsvClientes(
      "nome,telefone,dpp,etapa\n" +
        '"Exemplo, Cliente ""Um""",(11) 90000-0001,15/02/2027,Aguardando nascimento\n',
      HOJE,
    );
    expect(r.erros).toEqual([]);
    expect(r.linhas[0]).toMatchObject({
      nome: 'Exemplo, Cliente "Um"',
      telefoneE164: "+5511900000001",
      dpp: "2027-02-15",
    });
  });

  it("telefone ruim", () => {
    const r = lerCsvClientes(
      "nome,telefone,dpp,etapa\nCliente A,1234,15/02/2027,assinado",
      HOJE,
    );
    expect(r.linhas).toEqual([]);
    expect(r.erros).toEqual([
      { linha: 2, motivo: expect.stringMatching(/telefone/i) },
    ]);
  });

  it("data ruim: formato e dia que não existe", () => {
    const r = lerCsvClientes(
      "nome,telefone,dpp,etapa\nCliente A,11900000001,2027/02/15,assinado\nCliente B,11900000002,31/02/2027,assinado",
      HOJE,
    );
    expect(r.linhas).toEqual([]);
    expect(r.erros.map((e) => e.linha)).toEqual([2, 3]);
    expect(r.erros[0]!.motivo).toMatch(/data/i);
  });

  it("data longe demais de hoje", () => {
    const r = lerCsvClientes(
      "nome,telefone,dpp,etapa\nCliente A,11900000001,15/02/2030,assinado",
      HOJE,
    );
    expect(r.erros).toEqual([
      { linha: 2, motivo: expect.stringMatching(/data/i) },
    ]);
  });

  it("etapa desconhecida ou antes da assinatura", () => {
    const r = lerCsvClientes(
      "nome,telefone,dpp,etapa\nCliente A,11900000001,15/02/2027,quase fechado\nCliente B,11900000002,15/02/2027,Pedido de venda",
      HOJE,
    );
    expect(r.linhas).toEqual([]);
    expect(r.erros.map((e) => e.linha)).toEqual([2, 3]);
    expect(r.erros[0]!.motivo).toMatch(/etapa/i);
  });

  it("telefone repetido na planilha: a segunda linha é recusada", () => {
    const r = lerCsvClientes(
      "nome,telefone,dpp,etapa\nCliente A,11900000001,15/02/2027,assinado\nCliente B,+55 11 90000-0001,20/02/2027,assinado",
      HOJE,
    );
    expect(r.linhas.map((l) => l.linha)).toEqual([2]);
    expect(r.erros).toEqual([
      { linha: 3, motivo: expect.stringMatching(/repetido/i) },
    ]);
  });

  it("nome vazio e cabeçalho errado", () => {
    expect(
      lerCsvClientes(
        "nome,telefone,dpp,etapa\n,11900000001,15/02/2027,assinado",
        HOJE,
      ).erros[0]!.motivo,
    ).toMatch(/nome/i);
    const r = lerCsvClientes("cliente,fone\nA,1", HOJE);
    expect(r.linhas).toEqual([]);
    expect(r.erros).toEqual([
      { linha: 1, motivo: expect.stringMatching(/nome, telefone, dpp, etapa/) },
    ]);
  });

  it("o modelo em docs/ entra inteiro", () => {
    const r = lerCsvClientes(
      readFileSync("docs/modelo-importacao-clientes.csv", "utf8"),
      HOJE,
    );
    expect(r.erros).toEqual([]);
    expect(r.linhas).toHaveLength(6);
    expect(
      r.linhas.map((l) => [l.diasAtendimento, l.periodoVisitas, l.aviso]),
    ).toEqual([
      [null, null, null],
      [null, null, null],
      [null, null, null],
      [null, null, null],
      [6, "manha", null],
      [12, "tarde", null],
    ]);
    expect(
      r.linhas.map((l) => [
        l.valorCentavos,
        l.dataVenda,
        l.pacote,
        l.formaPagamento,
        l.parcelas,
      ]),
    ).toEqual([
      [399000, "2026-11-10", "Essencial", "pix", 1],
      [420000, "2026-12-01", "Essencial", "cartao", 3],
      [null, null, "Essencial", null, 1],
      [810000, "2026-10-21", "Continuado", "cartao", 4],
      [420000, "2026-09-30", "Essencial", "cartao", 1],
      [810000, "2026-10-05", "Continuado", "pix", 1],
    ]);
  });

  const CAB = "nome,telefone,dpp,etapa,data_nascimento,data_alta,enfermeira\n";

  it("bebê já nascido: datas e enfermeira das colunas opcionais", () => {
    const r = lerCsvClientes(
      CAB +
        "Cliente A,11900000001,20/12/2026,Bebê nasceu,17/12/2026,,Enfermeira Exemplo\n" +
        "Cliente B,11900000002,14/12/2026,Atendimento liberado,12/12/2026,15/12/2026,enf@exemplo.invalid\n" +
        "Cliente C,11900000003,15/02/2027,Aguardando nascimento,,,\n",
      HOJE,
    );
    expect(r.erros).toEqual([]);
    expect(
      r.linhas.map((l) => [
        l.etapa,
        l.dataNascimento,
        l.dataAlta,
        l.enfermeira,
      ]),
    ).toEqual([
      ["bebe_nasceu", "2026-12-17", null, "Enfermeira Exemplo"],
      [
        "atendimento_liberado",
        "2026-12-12",
        "2026-12-15",
        "enf@exemplo.invalid",
      ],
      ["aguardando_nascimento", null, null, null],
    ]);
  });

  it("datas que a etapa pede ou não aceita", () => {
    const r = lerCsvClientes(
      CAB +
        "Cliente A,11900000001,20/12/2026,Bebê nasceu,,,\n" +
        "Cliente B,11900000002,20/12/2026,Atendimento liberado,12/12/2026,,\n" +
        "Cliente C,11900000003,20/12/2026,Aguardando nascimento,12/12/2026,,\n" +
        "Cliente D,11900000004,20/12/2026,Aguardando alta,12/12/2026,15/12/2026,\n" +
        "Cliente E,11900000005,20/12/2026,Atendimento liberado,15/12/2026,12/12/2026,\n" +
        "Cliente F,11900000006,20/12/2026,Bebê nasceu,25/12/2026,,\n" +
        "Cliente G,11900000007,20/02/2027,Assinado,,,Enfermeira Exemplo\n",
      HOJE,
    );
    expect(r.linhas).toEqual([]);
    expect(r.erros.map((e) => e.motivo)).toEqual([
      expect.stringMatching(/pede a data do nascimento/),
      expect.stringMatching(/pede a data da alta/),
      expect.stringMatching(/já nasceu/),
      expect.stringMatching(/alta só entra/),
      expect.stringMatching(/alta está antes do nascimento/),
      expect.stringMatching(/nascimento inválida/),
      expect.stringMatching(/depois do pagamento/),
    ]);
  });

  it("enfermeira designada aceita com ou sem nascimento", () => {
    const r = lerCsvClientes(
      CAB +
        "Cliente A,11900000001,20/12/2026,Enfermeira designada,17/12/2026,,Enfermeira Exemplo\n" +
        "Cliente B,11900000002,20/01/2027,Enfermeira designada,,,Enfermeira Exemplo\n",
      HOJE,
    );
    expect(r.erros).toEqual([]);
    expect(r.linhas).toHaveLength(2);
  });
  it("hoje é o de Brasília: 18/12 às 23h30 em Brasília já é 19/12 em UTC", () => {
    const noite = new Date("2026-12-19T02:30:00Z");
    // nascimento em 19/12 ainda é futuro em Brasília
    expect(
      lerCsvClientes(
        CAB + "Cliente A,11900000001,20/12/2026,Bebê nasceu,19/12/2026,,\n",
        noite,
      ).erros[0]!.motivo,
    ).toMatch(/nascimento inválida/);
    // 90 dias atrás contam a partir de 18/12: 19/09 entra, 18/09 não
    const r = lerCsvClientes(
      CAB +
        "Cliente A,11900000001,20/12/2026,Bebê nasceu,19/09/2026,,\n" +
        "Cliente B,11900000002,20/12/2026,Bebê nasceu,18/09/2026,,\n",
      noite,
    );
    expect(r.linhas.map((l) => l.linha)).toEqual([2]);
    expect(r.erros).toEqual([
      { linha: 3, motivo: expect.stringMatching(/nascimento inválida/) },
    ]);
  });

  it("bebê nascido há quase 90 dias: DPP aceita até 60 dias antes do nascimento", () => {
    const r = lerCsvClientes(
      CAB +
        "Cliente A,11900000001,01/09/2026,Bebê nasceu,25/09/2026,,\n" +
        "Cliente B,11900000002,20/07/2026,Bebê nasceu,25/09/2026,,\n" +
        "Cliente C,11900000003,01/09/2026,Aguardando nascimento,,,\n",
      HOJE,
    );
    expect(r.linhas.map((l) => l.linha)).toEqual([2]);
    expect(r.erros.map((e) => e.linha)).toEqual([3, 4]);
    expect(r.erros[0]!.motivo).toMatch(/DPP/);
  });

  describe("visitas de quem já teve alta (0168)", () => {
    const CAB_V =
      "nome,telefone,dpp,etapa,data_nascimento,data_alta,enfermeira,primeira_visita,dias_atendimento,periodo_visitas\n";
    const ALTA =
      "11900000001,14/12/2026,Atendimento liberado,12/12/2026,15/12/2026";
    const ler = (resto: string, enf = "Enfermeira Exemplo") =>
      lerCsvClientes(
        `${CAB_V}Cliente,${ALTA},${enf},${resto}\n`,
        HOJE,
        [6, 12],
      );

    it("as três colunas: entram na linha, sem aviso", () => {
      const r = ler("16/12/2026,12,Manhã");
      expect(r.erros).toEqual([]);
      expect(r.linhas[0]).toMatchObject({
        primeiraVisita: "2026-12-16",
        diasAtendimento: 12,
        periodoVisitas: "manha",
        aviso: null,
      });
    });

    it("só uma ou duas das colunas: não entra", () => {
      for (const resto of ["16/12/2026,,", ",6,", "16/12/2026,6,", ",,tarde"]) {
        expect(ler(resto).erros[0]?.motivo, resto).toMatch(/vão juntas/);
      }
    });

    it("primeira visita antes da alta, ou mais de 30 dias depois: não entra", () => {
      expect(ler("14/12/2026,6,tarde").erros[0]?.motivo).toBe(
        "A primeira visita está antes da alta.",
      );
      expect(ler("15/01/2027,6,tarde").erros[0]?.motivo).toMatch(/30 dias/);
      expect(ler("31/02/2026,6,tarde").erros[0]?.motivo).toMatch(
        /primeira visita inválida/,
      );
      expect(ler("15/12/2026,6,tarde").erros).toEqual([]);
    });

    it("dias fora dos pacotes ativos: não entra e diz quais valem", () => {
      expect(ler("16/12/2026,8,tarde").erros[0]?.motivo).toBe(
        "Dias de atendimento: use 6 ou 12, os dias dos pacotes ativos.",
      );
      expect(ler("16/12/2026,seis,tarde").erros[0]?.motivo).toMatch(/6 ou 12/);
    });

    it("período que não é manhã nem tarde, ou sem enfermeira: não entra", () => {
      expect(ler("16/12/2026,6,noite").erros[0]?.motivo).toMatch(
        /manhã.*tarde/,
      );
      expect(ler("16/12/2026,6,tarde", "").erros[0]?.motivo).toMatch(
        /enfermeira/,
      );
    });

    it("com alta e sem as colunas: entra com o aviso de que as visitas não serão criadas", () => {
      const r = ler(",,");
      expect(r.erros).toEqual([]);
      expect(r.linhas[0]!.aviso).toBe(AVISO_SEM_VISITAS);
      expect(AVISO_SEM_VISITAS).toMatch(/NÃO serão criadas/);
    });

    it("sem alta com as colunas: entra, colunas ignoradas, com aviso", () => {
      const r = lerCsvClientes(
        `${CAB_V}Cliente,11900000001,20/12/2026,Bebê nasceu,17/12/2026,,Enfermeira Exemplo,18/12/2026,6,manhã\n`,
        HOJE,
        [6, 12],
      );
      expect(r.erros).toEqual([]);
      expect(r.linhas[0]).toMatchObject({
        primeiraVisita: null,
        diasAtendimento: null,
        periodoVisitas: null,
        aviso: AVISO_VISITAS_IGNORADAS,
      });
    });

    it("planilha antiga, sem as colunas novas: igual a antes para quem não tem alta", () => {
      const r = lerCsvClientes(
        "nome,telefone,dpp,etapa\nCliente,11900000001,15/02/2027,Aguardando nascimento\n",
        HOJE,
      );
      expect(r.linhas[0]!.aviso).toBeNull();
    });

    it("resultado da importação diz se as visitas nasceram", () => {
      expect(
        motivoImportada(
          { primeiraVisita: "2026-12-16", aviso: null },
          { visitas: 6 },
        ),
      ).toBe("Importada, com 6 visitas marcadas.");
      expect(
        motivoImportada(
          { primeiraVisita: "2026-12-16", aviso: null },
          { visitas: null },
        ),
      ).toMatch(/não foram marcadas/);
      expect(
        motivoImportada({ primeiraVisita: null, aviso: AVISO_SEM_VISITAS }, {}),
      ).toBe("Importada, sem visitas.");
      expect(motivoImportada({ primeiraVisita: null, aviso: null }, {})).toBe(
        "Importada.",
      );
    });

    it("dias dos pacotes: só ativos com versão vigente hoje, sem repetir", () => {
      const v = (vigenciaInicio: string, vigenciaFim: string | null) => ({
        vigenciaInicio,
        vigenciaFim,
      });
      expect(
        diasDosPacotes(
          [
            { dias: 12, ativo: true, versoes: [v("2026-03-01", null)] },
            { dias: 6, ativo: true, versoes: [v("2026-03-01", null)] },
            { dias: 6, ativo: true, versoes: [v("2026-03-01", null)] },
            { dias: 8, ativo: false, versoes: [v("2026-03-01", null)] },
            { dias: 10, ativo: true, versoes: [v("2026-03-01", "2026-11-30")] },
            { dias: 14, ativo: true, versoes: [v("2027-01-01", null)] },
          ],
          HOJE,
        ),
      ).toEqual([6, 12]);
    });
  });

  describe("venda (0169)", () => {
    const CAB_V =
      "nome,telefone,dpp,etapa,data_nascimento,data_alta,enfermeira,primeira_visita,dias_atendimento,periodo_visitas,valor,data_venda,pacote,forma_pagamento\n";
    const linha = (venda: string) =>
      lerCsvClientes(
        CAB_V +
          `Cliente Exemplo,(11) 90000-0001,15/02/2027,Aguardando nascimento,,,,,,,${venda}\n`,
        HOJE,
      );
    const PAC: PacoteResolvido = {
      pacote_versao_id: "00000000-0000-4000-8000-000000000001",
      nome: "Essencial",
      dias: 6,
      vigencia_inicio: "2026-10-30",
      vigencia_fim: null,
      valor_centavos: 420000,
      parcelas_max_sem_juros: 4,
      escolha: "nome",
    };

    it("valor em reais brasileiro, por dígitos", () => {
      expect(lerValor("4.200,00")).toBe(420000);
      expect(lerValor("R$ 3.990")).toBe(399000);
      expect(lerValor("4200")).toBe(420000);
      expect(lerValor("4370,5")).toBe(437050);
      expect(lerValor("0,10")).toBe(10);
      // ponto flutuante quebraria aqui: 0,29 * 100 = 28,999...
      expect(lerValor("1.234.567,29")).toBe(123456729);
    });

    it("valor zero, negativo, fração de centavo, texto e estouro: recusa", () => {
      for (const v of [
        "0",
        "0,00",
        "-10",
        "4.200,001",
        "4,2,0",
        "abc",
        "21474837",
        "99999999999",
      ])
        expect(lerValor(v), v).toBeNull();
      expect(lerValor("21474836,47")).toBe(2147483647);
    });

    it("forma de pagamento: pix, Nx, vazio; fração, zero e estouro recusados", () => {
      expect(lerFormaPagamento("pix")).toEqual({ forma: "pix", parcelas: 1 });
      expect(lerFormaPagamento(" PIX ")).toEqual({ forma: "pix", parcelas: 1 });
      expect(lerFormaPagamento("3x")).toEqual({ forma: "cartao", parcelas: 3 });
      expect(lerFormaPagamento("6X")).toEqual({ forma: "cartao", parcelas: 6 });
      expect(lerFormaPagamento("")).toEqual({ forma: null, parcelas: 1 });
      for (const f of [
        "0x",
        "2,5x",
        "2.5x",
        "13x",
        "100x",
        "x",
        "cartao",
        "boleto",
        "-1x",
      ])
        expect(lerFormaPagamento(f), f).toBeNull();
    });

    it("linha com a venda inteira entra", () => {
      const r = linha('"4.200,00",01/12/2026,Essencial,3x');
      expect(r.erros).toEqual([]);
      expect(r.linhas[0]).toMatchObject({
        valorCentavos: 420000,
        dataVenda: "2026-12-01",
        pacote: "Essencial",
        formaPagamento: "cartao",
        parcelas: 3,
      });
    });

    it("data da venda: dd/mm/aaaa, até hoje em São Paulo", () => {
      expect(linha("4200,18/12/2026,Essencial,pix").erros).toEqual([]);
      expect(linha("4200,19/12/2026,Essencial,pix").erros[0]?.motivo).toMatch(
        /Data da venda inválida/,
      );
      expect(linha("4200,31/11/2026,Essencial,pix").erros[0]?.motivo).toMatch(
        /Data da venda inválida/,
      );
      expect(linha("4200,2026/12/01,Essencial,pix").erros[0]?.motivo).toMatch(
        /Data da venda inválida/,
      );
      // 18/12 às 23h30 em São Paulo já é 19/12 em UTC: 19/12 ainda é futuro
      expect(
        lerCsvClientes(
          CAB_V +
            "Cliente Exemplo,(11) 90000-0001,15/02/2027,Aguardando nascimento,,,,,,,4200,19/12/2026,Essencial,pix\n",
          new Date("2026-12-19T02:30:00Z"),
        ).erros[0]?.motivo,
      ).toMatch(/Data da venda inválida/);
    });

    it("combinações incoerentes e campos vazios", () => {
      expect(linha("4200,,Essencial,pix").erros[0]?.motivo).toMatch(
        /vão juntos/,
      );
      expect(linha(",01/12/2026,Essencial,").erros[0]?.motivo).toMatch(
        /vão juntos/,
      );
      expect(linha(",,Essencial,pix").erros[0]?.motivo).toMatch(/sem valor/);
      expect(linha("0,01/12/2026,Essencial,pix").erros[0]?.motivo).toMatch(
        /Valor inválido/,
      );
      expect(linha("4200,01/12/2026,Essencial,2.5x").erros[0]?.motivo).toMatch(
        /Forma de pagamento/,
      );
      expect(linha("4200,01/12/2026,,pix").erros[0]?.motivo).toMatch(
        /coluna pacote/,
      );
      // sem venda nenhuma: entra com 0/hoje (0168), pacote ainda exigido pela coluna
      expect(linha(",,Essencial,").linhas[0]).toMatchObject({
        valorCentavos: null,
        formaPagamento: null,
        parcelas: 1,
      });
    });

    it("planilha antiga (sem a coluna pacote): pacote não é exigido", () => {
      const r = lerCsvClientes(
        "nome,telefone,dpp,etapa\nCliente Exemplo,(11) 90000-0001,15/02/2027,Aguardando nascimento\n",
        HOJE,
      );
      expect(r.erros).toEqual([]);
      expect(r.linhas[0]!.pacote).toBeNull();
    });

    it("alertas da prévia: valor fora da tabela, parcelas acima das sem juros, mais barato, sem valor", () => {
      const [l] = linha('"2.394,00",29/10/2026,Essencial,6x').linhas;
      expect(alertasVenda(l!, PAC)).toEqual([
        "Venda 43% abaixo da tabela (R$ 4.200): entra o valor vendido, sem recalcular.",
        "6 parcelas, acima das 4 sem juros da tabela: fica como histórico, sem juros.",
      ]);
      const [igual] = linha("4200,01/12/2026,Essencial,3x").linhas;
      expect(alertasVenda(igual!, PAC)).toEqual([]);
      const [antiga] = lerCsvClientes(
        "nome,telefone,dpp,etapa\nCliente Exemplo,(11) 90000-0001,15/02/2027,Aguardando nascimento\n",
        HOJE,
      ).linhas;
      expect(alertasVenda(antiga!, { ...PAC, escolha: "mais_barato" })).toEqual(
        [
          "Sem pacote na planilha: entra no Essencial, o mais barato vigente.",
          "Sem valor: o contrato entra com valor 0 e a data de hoje.",
        ],
      );
    });

    it("prévia igual ao envio: mesmo pacote, dias e data; a versão da prévia vai junto", () => {
      const r = lerCsvClientes(
        CAB_V +
          "Cliente Exemplo,(11) 90000-0005,14/12/2026,Atendimento liberado,12/12/2026,15/12/2026,enf@exemplo.invalid,16/12/2026,6,manhã,4200,30/09/2026, Essencial ,pix\n",
        HOJE,
        [6, 12],
      );
      expect(r.erros).toEqual([]);
      const l = r.linhas[0]!;
      const previa = argumentosPrevia(l);
      const envio = argumentosImportacao(l, PAC.pacote_versao_id);
      expect(previa).toEqual({
        p_pacote: "Essencial",
        p_dias: 6,
        p_data_venda: "2026-09-30",
      });
      expect({
        p_pacote: envio.p_pacote,
        p_dias: envio.dias_atendimento,
        p_data_venda: envio.p_data_venda,
      }).toEqual(previa);
      expect(envio).toMatchObject({
        p_valor_centavos: 420000,
        p_forma_pagamento: "pix",
        p_parcelas: 1,
        p_versao_esperada: PAC.pacote_versao_id,
      });
    });
  });

  describe("entrevista pré-natal já feita (0170)", () => {
    const CAB_P =
      "nome,telefone,dpp,etapa,data_nascimento,data_alta,enfermeira,primeira_visita,dias_atendimento,periodo_visitas,valor,data_venda,pacote,forma_pagamento,data_entrevista,dpp_ficha,maternidade,tipo_de_parto\n";
    const ler = (etapa: string, ficha: string, dpp = "15/01/2027") =>
      lerCsvClientes(
        CAB_P +
          `Cliente Exemplo,(11) 90000-0001,${dpp},${etapa},,,,,,,4200,01/10/2026,Essencial,pix,${ficha}\n`,
        HOJE,
      );

    it("opções de tipo de parto vêm do DOC 1, com ou sem acento", () => {
      expect(OPCOES_PARTO.map((o) => o.valor)).toEqual(["vaginal", "cesarea"]);
      expect(lerTipoDeParto("Cesárea")).toBe("cesarea");
      expect(lerTipoDeParto(" CESAREA ")).toBe("cesarea");
      expect(lerTipoDeParto("vaginal")).toBe("vaginal");
      expect(lerTipoDeParto("Cesárea agendada 14/12")).toBeNull();
    });

    it("as quatro colunas viram a consulta e vão ao banco", () => {
      const r = ler(
        "Consulta realizada",
        "12/12/2026,15/01/2027,Hospital Exemplo,Cesárea",
      );
      expect(r.erros).toEqual([]);
      const l = r.linhas[0]!;
      expect(l).toMatchObject({
        dataEntrevista: "2026-12-12",
        dppFicha: "2027-01-15",
        maternidade: "Hospital Exemplo",
        tipoDeParto: "cesarea",
      });
      expect(argumentosImportacao(l, "v")).toMatchObject({
        p_data_entrevista: "2026-12-12",
        p_dpp_ficha: "2027-01-15",
        p_maternidade: "Hospital Exemplo",
        p_tipo_de_parto: "cesarea",
      });
    });

    it("sem as colunas, nada de consulta", () => {
      const l = ler("Consulta realizada", ",,,").linhas[0]!;
      expect(fichaImportada(l)).toBeNull();
      const envio = argumentosImportacao(l, "v");
      expect(envio.p_data_entrevista).toBeUndefined();
      expect(envio.p_tipo_de_parto).toBeUndefined();
    });

    it("recusa as mesmas coisas que o banco", () => {
      const motivo = (etapa: string, ficha: string) =>
        ler(etapa, ficha).erros[0]?.motivo;
      expect(
        motivo("Consulta realizada", "12/12/2026,,Hospital,Vaginal"),
      ).toMatch(/vão juntas/);
      expect(
        motivo("Consulta realizada", "19/12/2026,15/01/2027,Hospital,Vaginal"),
      ).toMatch(/entrevista inválida/);
      expect(
        motivo(
          "Consulta realizada",
          '12/12/2026,15/01/2027,Hospital,"Cesárea, entre 8 e 18/01/2027"',
        ),
      ).toMatch(/Tipo de parto: use/);
      expect(
        motivo("Consulta realizada", "12/12/2026,15/01/2027,Hospital,Fórceps"),
      ).toMatch(/Tipo de parto: use Vaginal ou Cesárea/);
      expect(
        motivo(
          "Aguardando consulta pré-natal",
          "12/12/2026,15/01/2027,Hospital,Vaginal",
        ),
      ).toMatch(/Use Consulta realizada/);
      expect(
        motivo("Consulta realizada", "12/12/2026,31/01/2027,Hospital,Vaginal"),
      ).toMatch(/DPP da ficha é diferente/);
    });

    it("a ficha gravada aparece no app pela leitura real do DOC 1", () => {
      const l = ler(
        "Aguardando nascimento",
        "12/12/2026,15/01/2027,Hospital Exemplo,Cesárea",
      ).linhas[0]!;
      const texto = respostasEmTexto(
        lerDefinicao(doc1),
        respostasDaFicha(fichaImportada(l)),
      );
      expect(texto).toHaveLength(1);
      expect(texto[0]!.bloco).toBe("B");
      expect(
        Object.fromEntries(texto[0]!.linhas.map((x) => [x.campo, x.texto])),
      ).toEqual({
        data_da_entrevista: "12/12/2026",
        data_provavel_do_parto: "15/01/2027",
        local_maternidade: "Hospital Exemplo",
        tipo_de_parto_esperado: "Cesárea",
      });
    });

    it("mensagem final cita a consulta", () => {
      const l = ler(
        "Consulta realizada",
        "12/12/2026,15/01/2027,Hospital,Vaginal",
      ).linhas[0]!;
      expect(motivoImportada(l, { consulta_id: "c" })).toMatch(
        /com a consulta pré-natal realizada\.$/,
      );
      expect(motivoImportada(l, { consulta_id: null })).toMatch(
        /consulta pré-natal não foi criada/,
      );
    });
  });
});
