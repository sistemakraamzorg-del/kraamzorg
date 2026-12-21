import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

import type { SituacaoContrato } from "@/lib/dados/tipos-contrato";
import { PainelContrato } from "@/modules/crm/contrato/componentes/painel-contrato";
import { AnexosFamilia } from "./anexos-familia";

const FAMILIA = "b1710000-0000-4000-8000-000000000001";
const ANEXO = "b1710000-0000-4000-8000-000000000002";
const pdf = () =>
  new File(["%PDF-1.7\n%%EOF\n"], "ficha.pdf", { type: "application/pdf" });

afterEach(() => {
  vi.unstubAllGlobals();
  refresh.mockReset();
});

async function escolherEEnviar(rotulo: string, marcar = false) {
  const usuario = userEvent.setup();
  await usuario.upload(
    document.querySelector('input[type="file"]') as HTMLInputElement,
    pdf(),
  );
  if (marcar) await usuario.click(screen.getByRole("checkbox"));
  await usuario.click(screen.getByRole("button", { name: rotulo }));
}

describe("AnexosFamilia (0171): estados", () => {
  it("vazio: diz que não há PDF e oferece anexar só PDF", () => {
    render(
      <AnexosFamilia
        familiaId={FAMILIA}
        anexos={{ situacao: "ok", itens: [] }}
      />,
    );
    expect(screen.getByText("Nenhum PDF anexado ainda.")).toBeInTheDocument();
    expect(screen.getByText("PDF, até 4 MB.")).toBeInTheDocument();
    expect(document.querySelector('input[type="file"]')).toHaveAttribute(
      "accept",
      "application/pdf",
    );
  });

  it("com anexo: abre pela rota do servidor, nunca pelo caminho do storage", () => {
    render(
      <AnexosFamilia
        familiaId={FAMILIA}
        anexos={{
          situacao: "ok",
          itens: [
            {
              id: ANEXO,
              categoria: "ficha_entrevista",
              bytes: 2048,
              sha256: "a".repeat(64),
              criadoEm: "2026-12-20T12:00:00Z",
            },
          ],
        }}
      />,
    );
    expect(screen.getByText("Ficha da entrevista")).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: /Abrir o arquivo/ }),
    ).toHaveAttribute("href", `/api/familias/${FAMILIA}/anexos/${ANEXO}`);
  });

  it("sem permissão (sem o código): pede o código e não mostra o envio", () => {
    render(
      <AnexosFamilia
        familiaId={FAMILIA}
        anexos={{ situacao: "sem_permissao" }}
      />,
    );
    expect(
      screen.getByText(/pedem o código do aplicativo/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Anexar" }),
    ).not.toBeInTheDocument();
  });

  it("erro ao abrir a lista: faixa de erro e nada para enviar", () => {
    render(<AnexosFamilia familiaId={FAMILIA} anexos={{ situacao: "erro" }} />);
    expect(
      screen.getByText("Os documentos não abriram agora"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Anexar" }),
    ).not.toBeInTheDocument();
  });

  it("carregando e concluído: botão ocupado enquanto envia, depois sucesso e a tela recarrega", async () => {
    let responder: (r: Response) => void = () => {};
    const busca = vi.fn(() => new Promise<Response>((r) => (responder = r)));
    vi.stubGlobal("fetch", busca);
    render(
      <AnexosFamilia
        familiaId={FAMILIA}
        anexos={{ situacao: "ok", itens: [] }}
      />,
    );
    await escolherEEnviar("Anexar");
    expect(busca).toHaveBeenCalledWith(
      `/api/familias/${FAMILIA}/anexos`,
      expect.objectContaining({ method: "POST" }),
    );
    expect(screen.getByRole("button", { name: /Enviando/ })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    responder(Response.json({ sucesso: "PDF anexado à família." }));
    expect(
      await screen.findByText("PDF anexado à família."),
    ).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
  });

  it("erro do envio: mostra a frase da rota e não recarrega", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        Response.json(
          { erro: "Este PDF já está anexado a esta família." },
          { status: 409 },
        ),
      ),
    );
    render(
      <AnexosFamilia
        familiaId={FAMILIA}
        anexos={{ situacao: "ok", itens: [] }}
      />,
    );
    await escolherEEnviar("Anexar");
    expect(
      await screen.findByText("Este PDF já está anexado a esta família."),
    ).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("sem conexão: erro que diz que nada foi guardado", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Promise.reject(new TypeError("rede"))),
    );
    render(
      <AnexosFamilia
        familiaId={FAMILIA}
        anexos={{ situacao: "ok", itens: [] }}
      />,
    );
    await escolherEEnviar("Anexar");
    expect(await screen.findByText(/Nada foi guardado/)).toBeInTheDocument();
  });
});

describe("PainelContrato (0172): Anexar contrato assinado", () => {
  const situacao = (pdfGerado: boolean) =>
    ({
      familia: {
        id: FAMILIA,
        nome: "Família Teste",
        estadoSensivel: "normal",
        naoContatar: false,
      },
      oportunidade: null,
      contrato: {
        id: "c1720000-0000-4000-8000-000000000001",
        status: "assinado",
        etapa: "assinado",
        templateVersao: "v-teste",
        variante: "padrao",
        conta: null,
        pdfGerado,
        formularioRecebidoEm: null,
        enviadoEm: null,
        assinadoEm: "2026-12-01T15:00:00Z",
      },
      assinantes: [],
      modelo: { versao: "v-teste", aprovado: true },
      cobrancas: [],
      podeGerar: false,
      podeEnviar: false,
      podeVerCobranca: false,
      sensivel: false,
    }) as unknown as SituacaoContrato;

  it("legado sem PDF, diretoria: botão com a conferência obrigatória; envia para a rota do contrato", async () => {
    const busca = vi.fn(async () =>
      Response.json({ sucesso: "PDF assinado guardado no contrato." }),
    );
    vi.stubGlobal("fetch", busca);
    render(
      <PainelContrato
        situacao={situacao(false)}
        demonstracao={false}
        podeAnexarAssinado
      />,
    );
    expect(screen.queryByText("Abrir o PDF assinado")).not.toBeInTheDocument();
    expect(
      screen.getByRole("checkbox", {
        name: /assinaturas e o nome da gestante/,
      }),
    ).toBeRequired();
    await escolherEEnviar("Anexar contrato assinado", true);
    const [url, init] = busca.mock.calls[0]! as unknown as [
      string,
      RequestInit,
    ];
    expect(url).toBe(
      "/api/contratos/c1720000-0000-4000-8000-000000000001/assinado",
    );
    const corpo = init.body as FormData;
    expect([corpo.get("familiaId"), corpo.get("conferido")]).toEqual([
      FAMILIA,
      "sim",
    ]);
    expect(
      await screen.findByText("PDF assinado guardado no contrato."),
    ).toBeInTheDocument();
  });

  it("legado sem PDF, outro papel: só o aviso, sem envio", () => {
    render(<PainelContrato situacao={situacao(false)} demonstracao={false} />);
    const bloco = screen.getByRole("heading", {
      name: "Anexar contrato assinado",
    }).parentElement!;
    expect(
      within(bloco).getByText(/A diretoria anexa o PDF assinado/),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Anexar contrato assinado" }),
    ).not.toBeInTheDocument();
  });

  it("com PDF: continua abrindo o PDF assinado, sem botão de anexar", async () => {
    render(
      <PainelContrato
        situacao={situacao(true)}
        demonstracao={false}
        podeAnexarAssinado
      />,
    );
    await waitFor(() =>
      expect(screen.getByText("Abrir o PDF assinado")).toBeInTheDocument(),
    );
    expect(
      screen.queryByRole("button", { name: "Anexar contrato assinado" }),
    ).not.toBeInTheDocument();
  });
});

describe("PainelContrato (0173): Gerar a cobrança", () => {
  const situacao = (assinadoForaDoSistema: boolean, pdfGerado = false) =>
    ({
      familia: {
        id: FAMILIA,
        nome: "Família Teste",
        estadoSensivel: "normal",
        naoContatar: false,
      },
      oportunidade: null,
      contrato: {
        id: "c1730000-0000-4000-8000-000000000001",
        status: "assinado",
        etapa: "assinado",
        templateVersao: "v-teste",
        variante: "padrao",
        conta: null,
        pdfGerado,
        formularioRecebidoEm: null,
        enviadoEm: null,
        assinadoEm: "2026-12-01T15:00:00Z",
        assinadoForaDoSistema,
      },
      assinantes: [],
      modelo: { versao: "v-teste", aprovado: true },
      cobrancas: [],
      podeGerar: false,
      podeEnviar: false,
      podeVerCobranca: true,
      sensivel: false,
    }) as unknown as SituacaoContrato;

  it("assinado no sistema e sem cobrança: o financeiro vê o botão", () => {
    render(<PainelContrato situacao={situacao(false, true)} demonstracao={false} />);
    expect(
      screen.getByRole("button", { name: "Gerar a cobrança" }),
    ).toBeInTheDocument();
  });

  it.each([
    ["sem PDF", false],
    ["com o PDF assinado anexado", true],
  ])("venda antiga (%s): sem botão, diz que nenhuma cobrança sai", (_n, pdf) => {
    render(<PainelContrato situacao={situacao(true, pdf)} demonstracao={false} />);
    expect(
      screen.queryByRole("button", { name: "Gerar a cobrança" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Nenhuma cobrança sai por\s+aqui/),
    ).toBeInTheDocument();
  });

  it("assinado e pago: mostra Paga e não oferece gerar outra", () => {
    const s = situacao(false, true);
    s.cobrancas = [
      { id: "c1730000-0000-4000-8000-000000000002", status: "paga", vencimento: "2026-12-05", valorCentavos: 100, pagoEm: "2026-12-02" },
    ] as unknown as SituacaoContrato["cobrancas"];
    render(<PainelContrato situacao={s} demonstracao={false} />);
    expect(screen.getByText("Paga")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Gerar a cobrança" }),
    ).not.toBeInTheDocument();
  });
});
