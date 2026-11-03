// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import type { Papel } from "@/lib/auth/papeis";
import type { DadosFormularioContrato } from "../tipos-venda";
import { criarRepositoriosDemonstracao } from "./index";
import {
  cobrancaDoContratoDemonstracao,
  simularAssinaturaDemonstracao,
  simularPagamentoDemonstracao,
} from "./contrato";
import { USUARIOS, familiaPorNome } from "./fixtures";
import { obterLoja, reiniciarLoja } from "./loja";
import {
  criarFormularioDemonstracao,
  obterLojaVenda,
  reiniciarLojaVenda,
} from "./venda";

/**
 * Pedido de venda na demonstração (ficha, 0051): as mesmas regras que o
 * pgTAP prova no banco (supabase/tests/051_ficha_pedido_venda.sql), na loja
 * em memória que as telas usam. Dado 100% sintético.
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

/** Família Cedro de volta ao P1 qualificado, sem contrato. */
function prepararP1() {
  const l = obterLoja();
  const lv = obterLojaVenda();
  const familia = familiaPorNome("Cedro");
  const o = l.oportunidades.find((x) => x.familiaId === familia.id)!;
  o.pipeline = 1;
  o.estagioP1 = "qualificado";
  o.estagioP2 = null;
  lv.contratos = lv.contratos.filter((k) => k.familiaId !== familia.id);
  lv.cobrancas = lv.cobrancas.filter((c) => c.familiaId !== familia.id);
  return { familiaId: familia.id, oportunidadeId: o.id };
}

const endereco = {
  cep: "01310100",
  logradouro: "Rua de Teste",
  numero: "100",
  complemento: "",
  bairro: "Bairro de Teste",
  cidade: "São Paulo",
  uf: "SP",
};

function dias(n: number) {
  return new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
}

function dadosFicha(
  pacoteVersaoId: string,
  forma: "pix" | "cartao",
  ajuste: Partial<NonNullable<DadosFormularioContrato["ficha"]>> = {},
): DadosFormularioContrato {
  return {
    gestante: {
      nomeCompleto: "Juliana Teste Ficha",
      cpf: "11144477735",
      dataNascimento: "1994-05-17",
      email: "juliana.ficha@exemplo.invalid",
      endereco,
    },
    atendimentoNoMesmoEndereco: true,
    enderecoAtendimento: null,
    pagador: null,
    testemunha: null,
    consentimento: { aceito: true, versao: "1-rascunho" },
    ficha: {
      estadoCivil: "casada",
      profissao: "Arquiteta de Teste",
      dpp: dias(45),
      pacoteVersaoId,
      formaPagamento: forma,
      ...ajuste,
    },
  };
}

beforeEach(() => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  reiniciarLojaVenda();
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("pedido de venda na demonstração", () => {
  it("pede AAL2 e papel comercial", async () => {
    const { familiaId } = prepararP1();
    await expect(
      repos("comercial", "aal1").pedido.obter(familiaId),
    ).rejects.toMatchObject({
      codigo: "sem_permissao",
    });
    await expect(
      repos("enfermeira").pedido.obter(familiaId),
    ).rejects.toMatchObject({
      codigo: "sem_permissao",
    });
  });

  it("link da ficha: P1 direto para o pedido de venda, ficha, revisão, aprovação e venda só com os dois fatos", async () => {
    const { familiaId, oportunidadeId } = prepararP1();
    const { pedido, contratos } = repos("comercial");
    const formulario = criarFormularioDemonstracao();

    const link = await pedido.gerarLinkFicha({
      oportunidadeId,
      paraQuem: "propria",
      pagadorPessoaId: null,
      pagadorNome: null,
      gestanteNome: null,
    });
    expect(link.token.length).toBeGreaterThanOrEqual(40);
    let tela = await pedido.obter(familiaId);
    expect(tela.oportunidade?.estagioP2).toBe("ganho");
    expect(tela.contrato?.ficha).toBe(true);

    const aberto = await formulario.abrir(link.token, "203.0.113.1");
    expect(aberto.situacao).toBe("valido");
    const ficha = aberto.situacao === "valido" ? aberto.ficha : null;
    expect(ficha?.pacotes.length).toBeGreaterThan(0);
    expect(ficha?.pixDescontoPct).toBe(5);
    const pacote = ficha!.pacotes[0]!;

    const corrigir = await formulario.enviar(
      link.token,
      dadosFicha(pacote.pacoteVersaoId, "pix", {
        estadoCivil: "noiva",
        dpp: "2001-01-01",
      }),
      "203.0.113.1",
    );
    expect(corrigir).toMatchObject({ situacao: "corrigir" });
    expect(
      Object.keys(corrigir.situacao === "corrigir" ? corrigir.erros : {}),
    ).toEqual(expect.arrayContaining(["ficha.estado_civil", "ficha.dpp"]));

    expect(
      await formulario.enviar(
        link.token,
        dadosFicha(pacote.pacoteVersaoId, "pix"),
        "203.0.113.1",
      ),
    ).toEqual({ situacao: "recebido" });

    tela = await pedido.obter(familiaId);
    expect(tela.contrato?.etapa).toBe("aguardando_aprovacao");
    expect(tela.contrato?.formaPagamento).toBe("pix");
    expect(tela.contrato?.conta.descontoCentavos).toBe(
      Math.round(pacote.valorCentavos * 0.05),
    );
    expect(tela.contrato?.conta.parcelas).toBe(1);
    expect(tela.ficha?.contratante.cpf).toBe("***.444.777-**");
    expect(tela.ficha?.contratante.estadoCivil).toBe("casada");
    expect(obterLoja().familias.find((f) => f.id === familiaId)?.dpp).toBe(
      dias(45),
    );

    const contratoId = tela.contrato!.id;
    await expect(contratos.dadosParaContrato(contratoId)).rejects.toThrow(
      /pedido_sem_aprovacao/,
    );
    await expect(
      pedido.revisar({
        contratoId,
        pacoteVersaoId: pacote.pacoteVersaoId,
        formaPagamento: "cartao",
        modelo: "padrao",
        taxaCentavos: 0,
        descontoCentavos: null,
        condicoesEspeciais: "Entrada — resto depois",
        motivo: "teste",
      }),
    ).rejects.toThrow(/condicoes_com_travessao/);

    const conta = await pedido.revisar({
      contratoId,
      pacoteVersaoId: pacote.pacoteVersaoId,
      formaPagamento: "cartao",
      modelo: "padrao",
      taxaCentavos: 10000,
      descontoCentavos: null,
      condicoesEspeciais: "Taxa combinada com a família.",
      motivo: "Família pediu cartão",
    });
    expect(conta.parcelas).toBe(pacote.parcelasMaxSemJuros);
    expect(conta.descontoCentavos).toBe(0);
    expect(conta.totalCentavos).toBe(pacote.valorCentavos + 10000);

    // desconto manual fora da tabela: o comercial não aprova sozinho (0056)
    const revisao = {
      contratoId,
      pacoteVersaoId: pacote.pacoteVersaoId,
      formaPagamento: "cartao" as const,
      modelo: "padrao" as const,
      taxaCentavos: 10000,
      condicoesEspeciais: "Taxa combinada com a família.",
      motivo: "Família pediu cartão",
    };
    await pedido.revisar({ ...revisao, descontoCentavos: 5000 });
    await expect(pedido.aprovar(contratoId)).rejects.toThrow(
      /pedido_precisa_diretoria/,
    );
    await pedido.revisar({ ...revisao, descontoCentavos: null });
    expect(await pedido.aprovar(contratoId)).toEqual({ jaAprovado: false });
    expect(await pedido.aprovar(contratoId)).toEqual({ jaAprovado: true });
    const dados = await contratos.dadosParaContrato(contratoId);
    expect(dados.contrato.formaPagamento).toBe("cartao");
    expect(dados.contratante.profissao).toBe("Arquiteta de Teste");

    await contratos.registrarGerado(
      contratoId,
      `contratos/${contratoId}.pdf`,
      "a".repeat(64),
    );
    await contratos.reservarEnvio(contratoId);
    await contratos.concluirEnvio(contratoId, "doc-ficha-0001");

    const cobranca = await pedido.cobranca(contratoId);
    expect(cobranca.valorCentavos).toBe(pacote.valorCentavos + 10000);
    expect(cobranca.parcelas).toBe(pacote.parcelasMaxSemJuros);
    expect((await pedido.cobranca(contratoId)).cobrancaId).toBe(
      cobranca.cobrancaId,
    );
    await pedido.registrarLink(
      cobranca.cobrancaId,
      "https://checkout.exemplo.invalid/ficha",
      null,
    );

    // pago antes de assinar: a venda espera a assinatura
    simularPagamentoDemonstracao(cobranca.cobrancaId);
    tela = await pedido.obter(familiaId);
    expect(tela.cobranca?.status).toBe("paga");
    expect(tela.oportunidade?.estagioP2).toBe("aguardando_assinatura");
    expect(
      obterLojaVenda().cobrancas.find((c) => c.id === cobranca.cobrancaId)
        ?.notaStatus,
    ).toBeNull();

    simularAssinaturaDemonstracao(contratoId);
    tela = await pedido.obter(familiaId);
    expect(tela.oportunidade?.estagioP2).toBe("pagamento_confirmado");
    expect(cobrancaDoContratoDemonstracao(contratoId)).toBe(
      cobranca.cobrancaId,
    );
    expect(
      obterLojaVenda().cobrancas.find((c) => c.id === cobranca.cobrancaId)
        ?.notaStatus,
    ).toBe("pendente");
  });

  it("cláusula trocada caso a caso: só a diretoria troca, o modelo fica, a aprovação volta para a diretoria (0065)", async () => {
    const { familiaId, oportunidadeId } = prepararP1();
    const comercial = repos("comercial");
    const diretoria = repos("diretoria");
    const formulario = criarFormularioDemonstracao();
    const link = await comercial.pedido.gerarLinkFicha({
      oportunidadeId,
      paraQuem: "propria",
      pagadorPessoaId: null,
      pagadorNome: null,
      gestanteNome: null,
    });
    const aberto = await formulario.abrir(link.token, "203.0.113.2");
    const pacote =
      aberto.situacao === "valido" ? aberto.ficha!.pacotes[0]! : null;
    await formulario.enviar(
      link.token,
      dadosFicha(pacote!.pacoteVersaoId, "pix"),
      "203.0.113.2",
    );
    const contratoId = (await comercial.pedido.obter(familiaId)).contrato!.id;
    const quinta = "Cláusula quinta. Do valor e da forma de pagamento";

    const vistaComercial = await comercial.pedido.clausulas(contratoId);
    expect(vistaComercial.editavel).toBe(true);
    expect(vistaComercial.podeAlterar).toBe(false);
    expect(
      vistaComercial.clausulas.every((c) => c.textoAlterado === null),
    ).toBe(true);
    const alteracao = {
      contratoId,
      titulo: quinta,
      texto: "Pelo serviço, a CONTRATANTE pagará {total_extenso}, em 2 vezes.",
      motivo: "Pagamento em duas vezes",
    };
    await expect(
      comercial.pedido.alterarClausula(alteracao),
    ).rejects.toMatchObject({
      codigo: "sem_permissao",
    });
    await expect(
      diretoria.pedido.alterarClausula({
        ...alteracao,
        texto: "Entrada — resto.",
      }),
    ).rejects.toThrow(/clausula_com_travessao/);
    await expect(
      diretoria.pedido.alterarClausula({
        ...alteracao,
        titulo: "Cláusula inventada",
      }),
    ).rejects.toThrow(/clausula_inexistente/);
    await expect(
      diretoria.pedido.alterarClausula({ ...alteracao, motivo: " " }),
    ).rejects.toThrow(/revisao_sem_motivo/);

    expect(await comercial.pedido.aprovar(contratoId)).toEqual({
      jaAprovado: false,
    });
    await diretoria.pedido.alterarClausula(alteracao);
    const vista = await diretoria.pedido.clausulas(contratoId);
    expect(vista.podeAlterar).toBe(true);
    expect(
      vista.clausulas.find((c) => c.titulo === quinta)?.textoAlterado,
    ).toBe(alteracao.texto);
    expect(
      vista.clausulas.find((c) => c.titulo === quinta)?.textoModelo,
    ).toContain("{total_extenso}");
    // a troca apaga a aprovação e o comercial não aprova sozinho
    expect(
      (await comercial.pedido.obter(familiaId)).contrato?.aprovadoEm,
    ).toBeNull();
    await expect(comercial.pedido.aprovar(contratoId)).rejects.toThrow(
      /pedido_precisa_diretoria/,
    );
    expect(await diretoria.pedido.aprovar(contratoId)).toEqual({
      jaAprovado: false,
    });
    const dados = await diretoria.contratos.dadosParaContrato(contratoId);
    expect(dados.contrato.clausulasAlteradas).toEqual({
      [quinta]: alteracao.texto,
    });
    expect(
      dados.modelo.clausulas.find((c) => c.titulo === quinta)?.texto,
    ).not.toContain("em 2 vezes");

    // voltar ao modelo apaga a troca
    await diretoria.pedido.alterarClausula({ ...alteracao, texto: null });
    expect(
      (await diretoria.pedido.clausulas(contratoId)).clausulas.every(
        (c) => c.textoAlterado === null,
      ),
    ).toBe(true);
  });

  it("presente sem quem presenteia é recusado; com o nome, cria o presenteador", async () => {
    const { familiaId, oportunidadeId } = prepararP1();
    const { pedido } = repos("comercial");
    await expect(
      pedido.gerarLinkFicha({
        oportunidadeId,
        paraQuem: "presente",
        pagadorPessoaId: null,
        pagadorNome: null,
        gestanteNome: null,
      }),
    ).rejects.toThrow(/presente_sem_pagador/);
    await pedido.gerarLinkFicha({
      oportunidadeId,
      paraQuem: "presente",
      pagadorPessoaId: null,
      pagadorNome: "Tia Teste Presenteadora",
      gestanteNome: null,
    });
    const tela = await pedido.obter(familiaId);
    expect(tela.pessoas.some((p) => p.papel === "presenteador")).toBe(true);
  });
});
