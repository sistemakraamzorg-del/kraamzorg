// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("next/headers", () => ({
  headers: async () => new Headers({ host: "127.0.0.1:3000" }),
  cookies: async () => {
    throw new Error("cookies() não deveria ser chamado neste teste");
  },
}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/auth/sessao", () => {
  let atual: SessaoUsuario | null = null;
  return {
    obterSessao: async () => atual,
    exigirSessao: async () => {
      if (!atual) throw new Error("sem sessão no teste");
      return atual;
    },
    __definir: (s: SessaoUsuario | null) => {
      atual = s;
    },
  };
});

/** Autentique e InfinitePay de mentira: nada sai para API real. */
const fora = vi.hoisted(() => ({
  documentos: 0,
  links: 0,
  cobradorFalha: false,
}));

vi.mock("@/lib/integracoes/fabrica", () => ({
  obterAssinatura: () => ({
    ambienteDeTeste: true,
    async criarDocumento() {
      fora.documentos += 1;
      return {
        documentoId: `doc-ficha-${String(fora.documentos).padStart(4, "0")}`,
      };
    },
  }),
  obterCobrador: () => ({
    async criarLink(dados: { cobrancaId: string; parcelas: number }) {
      if (fora.cobradorFalha) throw new Error("InfinitePay fora do ar");
      fora.links += 1;
      return {
        url: `https://checkout.exemplo.invalid/${dados.cobrancaId}`,
        slug: `slug-${dados.parcelas}`,
      };
    },
  }),
}));

import type { SessaoUsuario } from "@/lib/auth/tipos";
import { reiniciarArmazenamentoMemoria } from "@/lib/armazenamento/memoria";
import {
  familiaPorNome,
  PACOTES,
  USUARIOS,
  VERSOES_PACOTE,
} from "@/lib/dados/demonstracao/fixtures";
import { obterLoja, reiniciarLoja } from "@/lib/dados/demonstracao/loja";
import {
  obterLojaVenda,
  reiniciarLojaVenda,
} from "@/lib/dados/demonstracao/venda";
import { acaoAprovarEEnviar, acaoRevisarPedido } from "./acoes";

const ORIGINAL = {
  KZ_DADOS: process.env.KZ_DADOS,
  NEXT_PUBLIC_APP_ENV: process.env.NEXT_PUBLIC_APP_ENV,
};

async function entrarComercial() {
  const usuario = USUARIOS.find((u) => u.papeis.includes("comercial"))!;
  const modulo = (await import("@/lib/auth/sessao")) as unknown as {
    __definir: (s: SessaoUsuario | null) => void;
  };
  modulo.__definir({
    usuarioId: usuario.id,
    nome: usuario.nome,
    email: usuario.email,
    papeis: [...usuario.papeis],
    ativo: true,
    aal: "aal2",
    aalPossivel: "aal2",
  });
}

const cedro = familiaPorNome("Cedro").id;

/** Ficha da Família Teste Cedro recebida, Pix, aguardando a aprovação. */
function prepararFichaRecebida() {
  const l = obterLoja();
  const lv = obterLojaVenda();
  const o = l.oportunidades.find((x) => x.familiaId === cedro)!;
  o.pipeline = 2;
  o.estagioP2 = "ganho";
  lv.contratos = lv.contratos.filter((k) => k.familiaId !== cedro);
  lv.cobrancas = lv.cobrancas.filter((c) => c.familiaId !== cedro);
  const mae = l.pessoas.find(
    (p) => p.familiaId === cedro && p.papel === "mae",
  )!;
  mae.email = "beatriz.ficha@exemplo.invalid";
  const endereco = {
    cep: "01310100",
    logradouro: "Rua de Teste",
    numero: "100",
    complemento: "",
    bairro: "Bairro de Teste",
    cidade: "São Paulo",
    uf: "SP",
  };
  lv.dadosContrato[mae.id] = {
    cpf: "11144477735",
    dataNascimento: "1994-05-17",
    endereco,
    estadoCivil: "casada",
    profissao: "Arquiteta de Teste",
  };
  lv.enderecoAtendimento[cedro] = endereco;
  const pacote = PACOTES.find((p) => p.nome === "Essencial")!;
  const versao = VERSOES_PACOTE.find(
    (v) => v.pacoteId === pacote.pacoteId && v.vigenciaFim === null,
  )!;
  const id = crypto.randomUUID();
  lv.contratos.push({
    id,
    familiaId: cedro,
    pacoteVersaoId: versao.versaoId,
    contratantePessoaId: mae.id,
    pagadorPessoaId: null,
    testemunhaPessoaId: null,
    valorCentavos: versao.valorCentavos,
    taxaCentavos: 0,
    descontoCentavos: Math.round(versao.valorCentavos * 0.05),
    parcelas: 1,
    templateVersao: "teste",
    tokenHash: null,
    expiraEm: new Date(Date.now() - 3_600_000).toISOString(),
    status: "aguardando_dados",
    criadoEm: new Date().toISOString(),
    ficha: true,
    modelo: "padrao",
    formaPagamento: "pix",
  });
  return { contratoId: id, versaoId: versao.versaoId };
}

beforeEach(async () => {
  process.env.KZ_DADOS = "demonstracao";
  process.env.NEXT_PUBLIC_APP_ENV = "desenvolvimento";
  reiniciarLoja();
  reiniciarLojaVenda();
  reiniciarArmazenamentoMemoria();
  fora.documentos = 0;
  fora.links = 0;
  fora.cobradorFalha = false;
  await entrarComercial();
});

afterEach(() => {
  process.env.KZ_DADOS = ORIGINAL.KZ_DADOS;
  process.env.NEXT_PUBLIC_APP_ENV = ORIGINAL.NEXT_PUBLIC_APP_ENV;
});

describe("ações do pedido de venda", () => {
  it("revisão: valor fora do formato e motivo vazio voltam com a frase, sem gravar", async () => {
    const { contratoId, versaoId } = prepararFichaRecebida();
    const form = (campos: Record<string, string>) => {
      const f = new FormData();
      for (const [k, v] of Object.entries({
        familiaId: cedro,
        contratoId,
        pacoteVersaoId: versaoId,
        formaPagamento: "cartao",
        modelo: "padrao",
        taxa: "350",
        desconto: "",
        condicoesEspeciais: "",
        motivo: "Família pediu cartão",
        ...campos,
      }))
        f.set(k, v);
      return f;
    };
    expect(await acaoRevisarPedido({}, form({ motivo: "" }))).toEqual({
      erro: "Escreva o motivo da revisão, para ficar registrado.",
    });
    expect(await acaoRevisarPedido({}, form({ taxa: "3,5,0" }))).toEqual({
      erro: "Escreva os valores em reais, como 350 ou 350,00.",
    });
    const ok = await acaoRevisarPedido({}, form({}));
    expect(ok.sucesso).toBeTruthy();
    const k = obterLojaVenda().contratos.find((x) => x.id === contratoId)!;
    expect(k.formaPagamento).toBe("cartao");
    expect(k.taxaCentavos).toBe(35000);
    expect(k.descontoCentavos).toBe(0);
  });

  it("aprovar e enviar: contrato, envio, cobrança e link; repetir depois de uma falha continua sem duplicar", async () => {
    const { contratoId } = prepararFichaRecebida();
    fora.cobradorFalha = true;

    const primeira = await acaoAprovarEEnviar(cedro, contratoId);
    expect(primeira.erro).toBeTruthy();
    const lv = obterLojaVenda();
    const k = lv.contratos.find((x) => x.id === contratoId)!;
    expect(k.aprovadoEm).toBeTruthy();
    expect(k.status).toBe("enviado");
    expect(fora.documentos).toBe(1);
    expect(
      lv.cobrancas.filter((c) => c.contratoId === contratoId),
    ).toHaveLength(1);

    fora.cobradorFalha = false;
    const segunda = await acaoAprovarEEnviar(cedro, contratoId);
    expect(segunda.sucesso).toBeTruthy();
    expect(fora.documentos).toBe(1);
    expect(fora.links).toBe(1);
    const cobrancas = lv.cobrancas.filter((c) => c.contratoId === contratoId);
    expect(cobrancas).toHaveLength(1);
    expect(cobrancas[0]!.linkPagamento).toContain("checkout.exemplo.invalid");
    expect(cobrancas[0]!.valorCentavos).toBe(
      k.valorCentavos - k.descontoCentavos,
    );

    expect((await acaoAprovarEEnviar(cedro, contratoId)).sucesso).toBeTruthy();
    expect(fora.documentos).toBe(1);
    expect(fora.links).toBe(1);
  });

  it("aprovar e enviar recusa id inválido sem chamar nada de fora", async () => {
    expect(await acaoAprovarEEnviar("x", "y")).toEqual({
      erro: "Atualize a tela e tente de novo.",
    });
    expect(fora.documentos + fora.links).toBe(0);
  });
});
