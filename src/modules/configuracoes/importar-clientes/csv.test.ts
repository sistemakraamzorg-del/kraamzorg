import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { lerCsvClientes } from "./csv";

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
      },
    ]);
  });

  it("aspas: vírgula dentro do nome não desloca as colunas; \"\" vira aspa", () => {
    const r = lerCsvClientes(
      'nome,telefone,dpp,etapa\n' +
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
    expect(r.linhas).toHaveLength(5);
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
});
