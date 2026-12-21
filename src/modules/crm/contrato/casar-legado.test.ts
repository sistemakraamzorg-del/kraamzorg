import { describe, expect, it } from "vitest";
import type { DocumentoAutentique } from "@/lib/integracoes/autentique/tipos";
import { casarLote, detalheCanonico, diaEmSaoPaulo, diagnosticoIndice, normalizarNome, pendenciasDosIncompletos, type ContratoDoLote } from "./casar-legado";

const k = (venda: number, nomeMae: string, extra: Partial<ContratoDoLote> = {}): ContratoDoLote => ({
  venda,
  contratoId: `c-${venda}`,
  familiaId: `f-${venda}`,
  nomeMae,
  emailMae: null,
  dataVenda: "2026-11-10",
  jaTemPdf: false,
  ...extra,
});

const assinou = (nome: string, quando: string | null = "2026-11-10T15:00:00Z", extra = {}) => ({
  publicId: nome,
  nome,
  papel: "assinar" as const,
  acao: "SIGN",
  assinadoEm: quando,
  recusadoEm: null,
  ...extra,
});

const doc = (id: string, signatarios: DocumentoAutentique["signatarios"]): DocumentoAutentique => ({
  id,
  nome: "Contrato",
  criadoEm: "2026-11-09T12:00:00Z",
  signatarios,
  concluido: signatarios.length > 0 && signatarios.every((s) => s.assinadoEm && !s.recusadoEm),
});

const kraam = assinou("Representante Teste");

describe("casarLote: só casa sem dúvida", () => {
  it("nome completo igual sem acento e caixa, assinado no dia, com a Kraamzorg: candidato", () => {
    const [r] = casarLote([k(51, "Maria  José da Silva")], [doc("d1", [assinou("MARIA JOSÉ DA SILVA"), kraam])]);
    expect(r).toMatchObject({ venda: 51, estado: "candidato", documentos: ["d1"], assinaturaMae: "2026-11-10" });
  });

  it("primeiro nome ou nome parcial não casa", () => {
    const [r] = casarLote([k(51, "Maria José da Silva")], [doc("d1", [assinou("Maria José"), kraam])]);
    expect(r!.estado).toBe("nao_encontrado");
  });

  it("partícula e ordem contam", () => {
    const [r] = casarLote([k(51, "Maria da Silva")], [doc("d1", [assinou("Maria Silva"), kraam])]);
    expect(r!.estado).toBe("nao_encontrado");
  });

  it("dois documentos com o nome: conferir", () => {
    const [r] = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("Ana Lima"), kraam]), doc("d2", [assinou("Ana Lima"), kraam])]);
    expect(r).toMatchObject({ estado: "conferir", documentos: ["d1", "d2"] });
  });

  it("homônimas no lote: as duas vão para conferência", () => {
    const rs = casarLote([k(51, "Ana Lima"), k(52, "Ana  Lima")], [doc("d1", [assinou("Ana Lima"), kraam])]);
    expect(rs.map((r) => r.estado)).toEqual(["conferir", "conferir"]);
  });

  it("um documento com duas mães do lote: bloqueia as duas", () => {
    const rs = casarLote([k(51, "Ana Lima"), k(52, "Bia Rocha")], [doc("d1", [assinou("Ana Lima"), assinou("Bia Rocha"), kraam])]);
    expect(rs.map((r) => r.estado)).toEqual(["conferir", "conferir"]);
  });

  it("assinatura faltando ou recusa: incompleto", () => {
    const falta = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("Ana Lima"), assinou("Representante Teste", null)])]);
    const recusa = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("Ana Lima"), assinou("Rep", null, { recusadoEm: "2026-11-10T16:00:00Z" })])]);
    expect(falta[0]!.estado).toBe("incompleto");
    expect(recusa[0]!.estado).toBe("incompleto");
  });

  it("só a mãe assina: conferir", () => {
    const [r] = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("Ana Lima")])]);
    expect(r!.estado).toBe("conferir");
  });

  it("mãe como testemunha não conta", () => {
    const [r] = casarLote([k(51, "Ana Lima")], [doc("d1", [{ ...assinou("Ana Lima"), papel: "testemunha" }, kraam])]);
    expect(r!.estado).toBe("nao_encontrado");
  });

  it("assinou em outro dia, inclusive na virada em São Paulo: conferir", () => {
    // 02:30 UTC do dia 11 ainda é dia 10 em São Paulo
    const virada = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("Ana Lima", "2026-11-11T02:30:00Z"), kraam])]);
    expect(virada[0]!.estado).toBe("candidato");
    const outro = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("Ana Lima", "2026-11-11T15:00:00Z"), kraam])]);
    expect(outro[0]).toMatchObject({ estado: "conferir", assinaturaMae: "2026-11-11" });
  });

  it("e-mail do cadastro diferente do da signatária: conferir; igual: candidato", () => {
    const docs = [doc("d1", [assinou("Ana Lima", undefined, { email: "Ana@Exemplo.invalid " }), kraam])];
    expect(casarLote([k(51, "Ana Lima", { emailMae: "outra@exemplo.invalid" })], docs)[0]!.estado).toBe("conferir");
    expect(casarLote([k(51, "Ana Lima", { emailMae: "ana@exemplo.invalid" })], docs)[0]!.estado).toBe("candidato");
  });

  it("contrato que já tem PDF não muda", () => {
    const [r] = casarLote([k(51, "Ana Lima", { jaTemPdf: true })], [doc("d1", [assinou("Ana Lima"), kraam])]);
    expect(r!.estado).toBe("ja_anexado");
  });

  it("devolve um resultado por venda, na ordem do lote", () => {
    const rs = casarLote([k(1, "A B"), k(2, "C D"), k(3, "E F")], []);
    expect(rs.map((r) => [r.venda, r.estado])).toEqual([[1, "nao_encontrado"], [2, "nao_encontrado"], [3, "nao_encontrado"]]);
  });

  it("normaliza e converte o dia", () => {
    expect(normalizarNome("  Mária   SINTÉTICA-Silva ")).toBe("maria sintetica-silva");
    expect(diaEmSaoPaulo("2026-12-01T01:00:00Z")).toBe("2026-11-30");
  });
});

describe("casarLote: revisão do Analisador (21/12)", () => {
  it("nada sai pronto sozinho: o melhor estado é candidato, para conferência humana", () => {
    const [r] = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("Ana Lima"), kraam])]);
    expect(r!.estado).toBe("candidato");
  });

  it("distrato de outro serviço, mãe sem e-mail e outra empresa: não é candidato", () => {
    const d = { ...doc("d1", [assinou("Ana Lima"), assinou("Empresa Outra")]), nome: "Distrato de outro serviço" };
    const [r] = casarLote([k(51, "Ana Lima")], [d]);
    expect(r!.estado).not.toBe("candidato");
    expect(r!.estado).not.toBe("pronto");
  });

  it.each(["Proposta comercial", "TESTE contrato", "Cancelamento do contrato", "Distrato"])(
    "título excluído (%s): fora dos candidatos",
    (nome) => {
      const [r] = casarLote([k(51, "Ana Lima")], [{ ...doc("d1", [assinou("Ana Lima"), kraam]), nome }]);
      expect(r!.estado).toBe("nao_encontrado");
      expect(r!.motivo).toMatch(/exclu/i);
    },
  );

  it("ação desconhecida em qualquer assinatura: conferir", () => {
    const [r] = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("Ana Lima", undefined, { acao: "SIGN" }), assinou("Rep", undefined, { acao: "APPROVE" })])]);
    expect(r!.estado).toBe("conferir");
  });

  it("mãe sem ação SIGN explícita: conferir", () => {
    const [r] = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("Ana Lima", undefined, { acao: undefined }), kraam])]);
    expect(r!.estado).toBe("conferir");
  });
});

describe("diagnosticoIndice: só números, por campo, sem mudar o critério", () => {
  it("separa nome da assinatura, nome do usuário e e-mail; conta coincidências exatas com o lote", () => {
    const lote = [k(51, "Ana Lima", { emailMae: "ana@exemplo.invalid" }), k(52, "Bia Souza")];
    const docs = [
      doc("d1", [assinou("ANA LIMA"), kraam]),
      doc("d2", [assinou("", undefined, { nomeUsuario: "Bia Souza" }), assinou("", undefined, { publicId: "x" })]),
      doc("d3", [assinou("Outra", undefined, { email: "ANA@exemplo.invalid", nomeUsuario: "Ana Lima" })]),
      doc("d4", [assinou("Ana Lima", undefined, { acao: "SIGN_AS_A_WITNESS", papel: "testemunha" })]),
      doc("d5", []),
    ];
    const d = diagnosticoIndice(lote, docs);
    expect(d).toEqual({
      documentos: 5,
      documentosSemAssinatura: 1,
      assinaturasSign: 5,
      signComNome: 3,
      signSoNomeUsuario: 1,
      signSemNome: 1,
      signComEmail: 1,
      coincidemNome: 1,
      coincidemNomeUsuario: 2,
      coincidemEmail: 1,
      vendasPorNome: 1,
      vendasPorNomeUsuario: 2,
      vendasPorEmail: 1,
    });
    expect(JSON.stringify(d)).not.toMatch(/Ana|Bia|exemplo/);
    // 9ª rodada: nome só no usuário vale quando o da assinatura vem vazio
    expect(casarLote(lote, docs).find((r) => r.venda === 52)!.estado).toBe("candidato");
  });
});

describe("9ª rodada: nome do usuário da Autentique quando a assinatura vem sem nome", () => {
  it("assinatura sem nome e usuário com o nome completo da mãe: candidato, com as mesmas travas", () => {
    const [r] = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("", undefined, { nomeUsuario: "ANA  LIMA" }), kraam])]);
    expect(r).toMatchObject({ estado: "candidato", documentos: ["d1"] });
  });

  it("nome da assinatura preenchido vence: usuário com o nome da mãe não basta", () => {
    const [r] = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("Outra Pessoa", undefined, { nomeUsuario: "Ana Lima" }), kraam])]);
    expect(r!.estado).toBe("nao_encontrado");
  });

  it("as outras travas seguem: dia diferente vai para conferência; sem outra parte, conferência", () => {
    const outroDia = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("", "2026-11-12T15:00:00Z", { nomeUsuario: "Ana Lima" }), kraam])]);
    expect(outroDia[0]!.estado).toBe("conferir");
    const sozinha = casarLote([k(51, "Ana Lima")], [doc("d1", [assinou("", undefined, { nomeUsuario: "Ana Lima" })])]);
    expect(sozinha[0]!.estado).toBe("conferir");
  });

  it("o detalhe conferido inclui o nome do usuário (troca muda o hash)", () => {
    const a = doc("d1", [assinou("", undefined, { nomeUsuario: "Ana Lima" }), kraam]);
    const b = doc("d1", [assinou("", undefined, { nomeUsuario: "Ana Lima Souza" }), kraam]);
    expect(detalheCanonico(a)).not.toBe(detalheCanonico(b));
  });
});

describe("10ª/11ª rodada: pendências dos incompletos, só números", () => {
  const lote = [k(51, "Ana Lima"), k(52, "Bia Souza"), k(53, "Cris Dias")];
  const docs = [
    doc("d1", [assinou("", undefined, { nomeUsuario: "Ana Lima" }), assinou("Rep", null, { email: "CONTA@exemplo.invalid" })]),
    doc("d2", [
      assinou("", undefined, { nomeUsuario: "Bia Souza" }),
      assinou("", null, { publicId: "y" }),
      assinou("Test", null, { acao: "SIGN_AS_A_WITNESS", papel: "testemunha" }),
      assinou("Sem", null, { publicId: "z", acao: undefined }),
      assinou("Outra", null, { publicId: "w", acao: "APPROVE" }),
    ]),
    doc("d3", [assinou("Cris Dias"), kraam]),
  ];

  it("parte só SIGN, testemunha só SIGN_AS_A_WITNESS, ação ausente ou desconhecida à parte", () => {
    const resultados = casarLote(lote, docs);
    expect(resultados.map((r) => r.estado)).toEqual(["incompleto", "incompleto", "candidato"]);
    const p = pendenciasDosIncompletos(resultados, docs, "conta@exemplo.invalid");
    expect(p).toEqual({
      documentosConcluidos: 1,
      contaConectadaConhecida: 1,
      vendas: [
        { venda: 51, assinaturas: 2, assinadas: 1, pendentesParte: 1, pendentesTestemunha: 0, pendentesAcaoIndefinida: 0, pendentesContaConectada: 1, pendentesSemNome: 0, recusadas: 0 },
        { venda: 52, assinaturas: 5, assinadas: 1, pendentesParte: 1, pendentesTestemunha: 1, pendentesAcaoIndefinida: 2, pendentesContaConectada: 0, pendentesSemNome: 1, recusadas: 0 },
      ],
    });
    expect(JSON.stringify(p)).not.toMatch(/Ana|Bia|exemplo|"Rep"|"Test"|"Sem"|"Outra"|"d1"|"d2"/);
  });

  it("sem e-mail da conta conectada: indeterminado (null), nunca zero", () => {
    const p = pendenciasDosIncompletos(casarLote(lote, docs), docs, null);
    expect(p.contaConectadaConhecida).toBe(0);
    expect(p.vendas.every((v) => v.pendentesContaConectada === null)).toBe(true);
  });
});

describe("12ª rodada: única pendência tolerada é a assinatura sem ação da conta conectada", () => {
  const CONTA = "conta@exemplo.invalid";
  const criador = (extra = {}) => assinou("Criador", null, { publicId: "zz", acao: undefined, email: "CONTA@exemplo.invalid", ...extra });
  const lote = [k(51, "Ana Lima")];

  it("mãe e outra parte SIGN assinadas, só falta a conta conectada sem ação: candidato", () => {
    const [r] = casarLote(lote, [doc("d1", [assinou("Ana Lima"), kraam, criador()])], CONTA);
    expect(r).toMatchObject({ estado: "candidato", documentos: ["d1"] });
    expect(r!.motivo).toMatch(/conta conectada/);
  });

  it("sem e-mail da conta conectada: continua incompleto", () => {
    expect(casarLote(lote, [doc("d1", [assinou("Ana Lima"), kraam, criador()])], null)[0]!.estado).toBe("incompleto");
    expect(casarLote(lote, [doc("d1", [assinou("Ana Lima"), kraam, criador()])])[0]!.estado).toBe("incompleto");
  });

  it("pendente com ação conhecida ou desconhecida, ou de outro e-mail: incompleto", () => {
    for (const extra of [{ acao: "APPROVE" }, { acao: "SIGN" }, { acao: "SIGN_AS_A_WITNESS", papel: "testemunha" }, { email: "outra@exemplo.invalid" }]) {
      expect(casarLote(lote, [doc("d1", [assinou("Ana Lima"), kraam, criador(extra)])], CONTA)[0]!.estado).toBe("incompleto");
    }
  });

  it("duas pendências (a da conta e uma parte): incompleto", () => {
    const parte = assinou("Rep 2", null, { publicId: "r2" });
    expect(casarLote(lote, [doc("d1", [assinou("Ana Lima"), kraam, parte, criador()])], CONTA)[0]!.estado).toBe("incompleto");
  });

  it("as outras travas seguem: sem outra parte SIGN vai para conferência; recusa é incompleto", () => {
    expect(casarLote(lote, [doc("d1", [assinou("Ana Lima"), criador()])], CONTA)[0]!.estado).toBe("conferir");
    const recusou = assinou("Rep", "2026-11-10T15:00:00Z", { recusadoEm: "2026-11-10T16:00:00Z" });
    expect(casarLote(lote, [doc("d1", [assinou("Ana Lima"), recusou, criador()])], CONTA)[0]!.estado).toBe("incompleto");
  });

  it("assinatura sem ação já assinada (documento concluído) continua em conferência", () => {
    const assinadoSemAcao = assinou("Criador", undefined, { publicId: "zz", acao: undefined, email: CONTA });
    expect(casarLote(lote, [doc("d1", [assinou("Ana Lima"), kraam, assinadoSemAcao])], CONTA)[0]!.estado).toBe("conferir");
  });
});
