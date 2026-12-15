// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import type { CartaoPipelineTela } from "../tipos";
import { CartaoOportunidadePipeline } from "./cartao-oportunidade";

vi.mock("./menu-mover", () => ({ MenuMover: () => null }));

const base: CartaoPipelineTela = {
  oportunidadeId: "o1",
  familiaId: "f1",
  nomeFamilia: "Família Teste",
  pipeline: 2,
  estagioP1: null,
  estagioP2: "aguardando_assinatura",
  classificacao: null,
  score: null,
  responsavelId: null,
  dpp: null,
  dataNascimento: null,
  cidade: null,
  uf: null,
  bairro: null,
  estadoSensivel: "normal",
  proximoContatoEm: null,
  pdfEnviadoEm: "2026-10-01T10:00:00Z",
  motivoPerda: null,
  atualizadoEm: "2026-10-02T10:00:00Z",
  transferenciaAberta: false,
  idadeGestacional: null,
  tempoNoEstagio: "Hoje",
  situacaoSessao: null,
  pendencias: null,
};

describe("CartaoOportunidadePipeline (auditoria 2, item 16)", () => {
  it("no P2 mostra a etiqueta da etapa, não a apresentação", () => {
    const pedido = { ...base, estagioP2: "ganho" as const };
    render(<CartaoOportunidadePipeline cartao={pedido} pipeline={2} papeis={[]} />);
    expect(screen.getByText("Aguardando contrato")).toBeTruthy();
    expect(screen.queryByText("Apresentação enviada")).toBeNull();
  });
  it("apresentação enviada só na entrada do P1", () => {
    const p1 = { ...base, pipeline: 1 as const, estagioP1: "qualificado" as const, estagioP2: null };
    render(<CartaoOportunidadePipeline cartao={p1} pipeline={1} papeis={[]} />);
    expect(screen.getByText("Apresentação enviada")).toBeTruthy();
  });
  it("freio vira selo discreto", () => {
    const f = { ...base, estadoSensivel: "bloqueio_total" as const };
    render(<CartaoOportunidadePipeline cartao={f} pipeline={2} papeis={[]} />);
    expect(screen.queryByText(/bloqueio total/i)).toBeNull();
    expect(screen.getByText("Em atenção")).toBeTruthy();
  });
});

describe("CartaoOportunidadePipeline depois da Revisão 2 (R6, ações 7, 8 e 9)", () => {
  const comNota = {
    ...base,
    score: 72,
    classificacao: "quente" as const,
    dpp: "2027-02-01",
    idadeGestacional: "30s2d",
  };

  it("antes do fechamento mostra a nota do lead e a semana na linha de baixo do nome", () => {
    const c = { ...comNota, estagioP2: "em_negociacao" as const };
    render(<CartaoOportunidadePipeline cartao={c} pipeline={2} papeis={[]} />);
    expect(screen.getByText("72")).toBeTruthy();
    expect(screen.getAllByText("30s2d")).toHaveLength(1);
    expect(screen.queryByText("Idade gestacional:")).toBeNull();
  });

  it("da venda realizada em diante a nota sai e a idade gestacional entra no lugar, uma vez só", () => {
    for (const estagioP2 of [
      "pagamento_confirmado",
      "nota_fiscal_emitida",
      "aguardando_consulta_prenatal",
      "consulta_prenatal_agendada",
    ] as const) {
      const { unmount } = render(
        <CartaoOportunidadePipeline
          cartao={{ ...comNota, estagioP2 }}
          pipeline={2}
          papeis={[]}
        />,
      );
      expect(screen.queryByText("72")).toBeNull();
      expect(screen.getAllByText("30s2d")).toHaveLength(1);
      expect(screen.getByText("Idade gestacional:")).toBeTruthy();
      unmount();
    }
  });

  it("depois do nascimento registrado a idade gestacional sai, e a nota não volta", () => {
    const c = {
      ...comNota,
      estagioP2: "bebe_nasceu" as const,
      dataNascimento: "2027-01-20",
      idadeGestacional: "Nasceu em 20/01",
    };
    render(<CartaoOportunidadePipeline cartao={c} pipeline={2} papeis={[]} />);
    expect(screen.queryByText("72")).toBeNull();
    expect(screen.queryByText("Idade gestacional:")).toBeNull();
    expect(screen.getByText("Nasceu em 20/01")).toBeTruthy();
  });

  it("perda ou intercorrência: nem semana da gestação nem nota, em nenhum estágio", () => {
    const c = {
      ...comNota,
      estagioP2: "aguardando_consulta_prenatal" as const,
      estadoSensivel: "bloqueio_total" as const,
    };
    render(<CartaoOportunidadePipeline cartao={c} pipeline={2} papeis={[]} />);
    expect(screen.queryByText("30s2d")).toBeNull();
    expect(screen.queryByText("72")).toBeNull();
  });

  it("na coluna de assinatura e pagamento as etiquetas vêm dos fatos, não do estágio", () => {
    // estágio diz "aguardando assinatura", mas a cobrança já foi paga (0051)
    const c = {
      ...base,
      pendencias: { contratoAssinado: false, pagamentoConfirmado: true },
    };
    render(<CartaoOportunidadePipeline cartao={c} pipeline={2} papeis={[]} />);
    expect(screen.getByText("Assinatura pendente")).toBeTruthy();
    expect(screen.getByText("Pagamento confirmado")).toBeTruthy();
    expect(screen.queryByText("Aguardando contrato")).toBeNull();
  });

  it("quem não recebe o estado de assinatura e pagamento vê o cartão sem etiqueta, nunca uma etiqueta chutada", () => {
    render(<CartaoOportunidadePipeline cartao={base} pipeline={2} papeis={[]} />);
    expect(screen.queryByText(/pendente|confirmado|assinado/i)).toBeNull();
    expect(screen.queryByText("Aguardando contrato")).toBeNull();
  });

  it("família em freio não leva etiqueta de pendência comercial", () => {
    const c = {
      ...base,
      estadoSensivel: "atencao" as const,
      pendencias: { contratoAssinado: false, pagamentoConfirmado: false },
    };
    render(<CartaoOportunidadePipeline cartao={c} pipeline={2} papeis={[]} />);
    expect(screen.queryByText("Assinatura pendente")).toBeNull();
    expect(screen.getByText("Em atenção")).toBeTruthy();
  });

  it("sem as etiquetas dos fatos, o cartão da coluna agrupada mostra a própria etapa", () => {
    render(
      <CartaoOportunidadePipeline
        cartao={base}
        pipeline={2}
        papeis={[]}
        etapaNaColuna="Aguardando assinatura"
      />,
    );
    expect(screen.getByText("Aguardando assinatura")).toBeTruthy();
    expect(screen.queryByText(/pendente|confirmado/i)).toBeNull();
  });

  it("com as etiquetas dos fatos, a etapa não aparece de novo", () => {
    const c = {
      ...base,
      pendencias: { contratoAssinado: true, pagamentoConfirmado: false },
    };
    render(
      <CartaoOportunidadePipeline
        cartao={c}
        pipeline={2}
        papeis={[]}
        etapaNaColuna="Aguardando assinatura"
      />,
    );
    expect(screen.queryByText("Aguardando assinatura")).toBeNull();
    expect(screen.getByText("Contrato assinado")).toBeTruthy();
  });

  it("DPP passada sem nascimento não entra no selo de idade gestacional", () => {
    const c = {
      ...base,
      estagioP2: "consulta_realizada" as const,
      idadeGestacional: "DPP passou há 6 dias",
    };
    render(<CartaoOportunidadePipeline cartao={c} pipeline={2} papeis={[]} />);
    expect(screen.getByText("DPP passou há 6 dias")).toBeTruthy();
    expect(screen.queryByTitle(/Idade gestacional/)).toBeNull();
  });
});

describe("CartaoOportunidadePipeline: etiqueta de origem (0116, D-42)", () => {
  it("mostra Meta Ads como etiqueta, com a campanha na dica", () => {
    const c = { ...base, origem: "meta_ads" as const, origemCampanha: "dezembro_2026" };
    render(<CartaoOportunidadePipeline cartao={c} pipeline={2} papeis={[]} />);
    expect(screen.getByText("Meta Ads")).toHaveAttribute("title", "De onde veio esta família. Campanha: dezembro_2026");
  });
  it("em perda ou intercorrência a etiqueta de origem sai do cartão", () => {
    const c = { ...base, origem: "meta_ads" as const, estadoSensivel: "encerrado_sensivel" as const };
    render(<CartaoOportunidadePipeline cartao={c} pipeline={2} papeis={[]} />);
    expect(screen.queryByTitle(/De onde veio/)).toBeNull();
  });
  it("origem desconhecida fica sem etiqueta", () => {
    render(<CartaoOportunidadePipeline cartao={{ ...base, origem: "desconhecida" as const }} pipeline={2} papeis={[]} />);
    expect(screen.queryByTitle(/De onde veio/)).toBeNull();
  });
});
