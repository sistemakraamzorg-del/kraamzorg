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
      },
      {
        linha: 3,
        nome: "Cliente Exemplo Dois",
        telefoneE164: "+5521900000002",
        dpp: "2027-03-01",
        etapa: "assinado",
      },
    ]);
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
    expect(r.linhas).toHaveLength(3);
  });
});
