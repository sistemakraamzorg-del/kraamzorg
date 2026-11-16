import { describe, expect, it } from "vitest";
import type { TitularDoCard } from "@/lib/dados/tipos-operacao";
import { ajustarTexto, quebrarTexto } from "./desenho";
import {
  ESTADOS_FICHA,
  ESTADOS_RADAR,
  montarCard,
  podeGerarCard,
  type TextosCard,
} from "./regras";

const TEXTOS: TextosCard = {
  titulo: "Quem vai cuidar de vocês",
  apresentacaoPadrao: "Texto padrão da Kraamzorg.",
  marca: "Kraamzorg Brasil",
  slogan: "Ao seu lado no pós-parto.",
  rascunho: true,
};

const TITULAR: TitularDoCard = {
  profissionalId: "00000000-0000-4000-8000-000000000001",
  nome: "Enfermeira Teste",
  funcao: "enfermeira_neonatal",
  apresentacao: "Cuida de recém-nascidos há dez anos.",
  fotoPath: "profissionais/00000000-0000-4000-8000-000000000001/foto.png",
};

const FAMILIA = "00000000-0000-4000-8000-0000000000aa";

describe("card da enfermeira: quem pode gerar", () => {
  it("coordenação e diretoria em AAL2, sem freio", () => {
    for (const papel of ["coordenacao", "diretoria"] as const) {
      expect(
        podeGerarCard({
          papeis: [papel],
          aal: "aal2",
          estadoSensivel: "normal",
          estadosPermitidos: ESTADOS_FICHA,
        }),
      ).toBe(true);
    }
  });

  it("comercial, financeiro e enfermeira não geram; sem MFA também não", () => {
    for (const papel of ["comercial", "financeiro", "enfermeira"] as const) {
      expect(
        podeGerarCard({
          papeis: [papel],
          aal: "aal2",
          estadoSensivel: "normal",
          estadosPermitidos: ESTADOS_FICHA,
        }),
      ).toBe(false);
    }
    expect(
      podeGerarCard({
        papeis: ["coordenacao"],
        aal: "aal1",
        estadoSensivel: "normal",
        estadosPermitidos: ESTADOS_FICHA,
      }),
    ).toBe(false);
  });

  it("freio puxado nunca gera; atenção só na ficha, como a arte de boas-vindas", () => {
    const base = { papeis: ["coordenacao"] as const, aal: "aal2" as const };
    expect(
      podeGerarCard({
        ...base,
        estadoSensivel: "bloqueio_total",
        estadosPermitidos: ESTADOS_FICHA,
      }),
    ).toBe(false);
    expect(
      podeGerarCard({
        ...base,
        estadoSensivel: "atencao",
        estadosPermitidos: ESTADOS_FICHA,
      }),
    ).toBe(true);
    expect(
      podeGerarCard({
        ...base,
        estadoSensivel: "atencao",
        estadosPermitidos: ESTADOS_RADAR,
      }),
    ).toBe(false);
  });
});

describe("card da enfermeira: o que vai no card", () => {
  it("sem titular aceita, ou sem textos, não há card", () => {
    expect(montarCard(null, TEXTOS, FAMILIA)).toBeNull();
    expect(montarCard(TITULAR, null, FAMILIA)).toBeNull();
  });

  it("usa a apresentação do cadastro e a formação da função", () => {
    const card = montarCard(TITULAR, TEXTOS, FAMILIA)!;
    expect(card.apresentacao).toBe("Cuida de recém-nascidos há dez anos.");
    expect(card.formacao).toBe("Enfermeira neonatal");
    expect(card.nome).toBe("Enfermeira Teste");
  });

  it("apresentação vazia ou em branco usa o texto padrão", () => {
    for (const apresentacao of [null, "", "   "]) {
      expect(
        montarCard({ ...TITULAR, apresentacao }, TEXTOS, FAMILIA)!.apresentacao,
      ).toBe("Texto padrão da Kraamzorg.");
    }
  });

  it("sem foto autorizada, o card fica sem foto e não aponta para rota nenhuma", () => {
    expect(
      montarCard({ ...TITULAR, fotoPath: null }, TEXTOS, FAMILIA)!.fotoUrl,
    ).toBeNull();
    expect(montarCard(TITULAR, TEXTOS, FAMILIA)!.fotoUrl).toBe(
      `/familias/${FAMILIA}/foto-enfermeira`,
    );
  });

  it("o nome da família nunca entra no card, só o id na rota da foto", () => {
    const card = montarCard(TITULAR, TEXTOS, FAMILIA)!;
    expect(JSON.stringify(card)).not.toMatch(/Família/);
  });
});

describe("card da enfermeira: texto que cabe", () => {
  // Largura falsa: cada letra ocupa metade do tamanho da fonte.
  const medir = (t: number, l: string) => (l.length * t) / 2;

  it("quebra por palavra e respeita a quebra de linha do texto", () => {
    const cabe = (l: string) => l.length <= 12;
    expect(quebrarTexto("uma frase bem curta", cabe)).toEqual([
      "uma frase",
      "bem curta",
    ]);
    expect(quebrarTexto("um\ndois", cabe)).toEqual(["um", "dois"]);
    expect(quebrarTexto("palavraenormedemais ok", cabe)).toEqual([
      "palavraenormedemais",
      "ok",
    ]);
  });

  it("diminui a fonte até caber nas linhas disponíveis", () => {
    // 40 letras; a 28 px cabem 10 letras por linha (140 / 14) e só 2 linhas.
    const texto = "abcd efgh ijkl mnop qrst uvwx yzab cdef";
    const r = ajustarTexto(texto, 140, (t) => (t <= 20 ? 4 : 2), 28, 20, medir);
    expect(r.tamanho).toBe(20);
    expect(r.linhas.length).toBeLessThanOrEqual(4);
  });

  it("no mínimo e ainda sem caber, corta e fecha com reticências", () => {
    const texto = Array.from({ length: 40 }, () => "palavra").join(" ");
    const r = ajustarTexto(texto, 140, () => 2, 28, 20, medir);
    expect(r.tamanho).toBe(20);
    expect(r.linhas).toHaveLength(2);
    expect(r.linhas[1]!.endsWith("…")).toBe(true);
  });
});
