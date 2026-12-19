import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  AVISO_SEM_VISITAS,
  AVISO_VISITAS_IGNORADAS,
  diasDosPacotes,
  lerCsvClientes,
  motivoImportada,
} from "./csv";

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
});
