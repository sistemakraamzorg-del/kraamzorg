import { describe, expect, it } from "vitest";
import { booleano, cliqueDoFormulario, dataIso, nomeAceitavel, normalizarCampos, todasAsRespostas, utmDoFormulario } from "./site-lead";

describe("formulário do site (D-37)", () => {
  it("checkbox de HTML e variações viram booleano", () => {
    expect(booleano("on")).toBe(true);
    expect(booleano("Sim")).toBe(true);
    expect(booleano(true)).toBe(true);
    expect(booleano("off")).toBe(false);
    expect(booleano(undefined)).toBe(false);
  });

  it("DPP aceita AAAA-MM-DD e DD/MM/AAAA e recusa o resto", () => {
    expect(dataIso("2027-03-10")).toBe("2027-03-10");
    expect(dataIso("10/03/2027")).toBe("2027-03-10");
    expect(dataIso("março")).toBeNull();
  });

  it("normaliza nomes alternativos e corta texto longo", () => {
    const d = normalizarCampos({ name: "Ana", phone: "(11) 98888-7766", como_conheceu: "google", conteudos: "on", bairro: "x".repeat(200) });
    expect(d).toMatchObject({ nome: "Ana", whatsapp: "(11) 98888-7766", origem: "google", aceita_conteudo: true, quer_reuniao: false });
    expect(d.bairro).toHaveLength(80);
  });

  it("[0109] junta só as cinco chaves de UTM, sem vazio, para o banco limpar e mapear", () => {
    const campos = { nome: "Ana", utm_source: " meta ", utm_medium: "paid", utm_campaign: "", utm_id: "123", utm_term: 5 };
    expect(utmDoFormulario(campos)).toEqual({ utm_source: "meta", utm_medium: "paid" });
    expect(normalizarCampos(campos).utm).toEqual({ utm_source: "meta", utm_medium: "paid" });
    expect(normalizarCampos({ nome: "Ana" }).utm).toEqual({});
  });

  it("[0116] identificador de clique: do campo próprio ou do endereço da página, só as chaves conhecidas", () => {
    expect(cliqueDoFormulario({ nome: "Ana", fbclid: " IwAR0abc ", msclkid: "x" })).toEqual({ fbclid: "IwAR0abc" });
    expect(normalizarCampos({ nome: "Ana", pagina: "https://site.invalid/contato?gclid=Cj0abc&x=1#topo" }).clique).toEqual({ gclid: "Cj0abc" });
    expect(cliqueDoFormulario({ page_url: "/lp?fbclid=doEndereco", fbclid: "doCampo" })).toEqual({ fbclid: "doCampo" });
    expect(cliqueDoFormulario({ referrer: "https://l.facebook.com/l.php?u=x&fbclid=doReferrer" })).toEqual({ fbclid: "doReferrer" });
    expect(cliqueDoFormulario({ nome: "Ana", url: "isto não é endereço ? %%%", pagina: 12 })).toEqual({});
    expect(normalizarCampos({ nome: "Ana" }).clique).toEqual({});
  });

  it("[0116] UTM do endereço da página vale quando o formulário não manda o campo próprio", () => {
    const campos = { url: "https://site.invalid/lp?utm_source=meta&utm_medium=paid&utm_campaign=dezembro", utm_campaign: "do_campo" };
    expect(utmDoFormulario(campos)).toEqual({ utm_source: "meta", utm_medium: "paid", utm_campaign: "do_campo" });
  });

  it("recusa nome com link, e-mail ou número e aceita nome comum", () => {
    expect(nomeAceitavel("Ana Maria d'Ávila")).toBe(true);
    expect(nomeAceitavel("Maria-José Silva")).toBe(true);
    expect(nomeAceitavel("https://exemplo.com/kz")).toBe(false);
    expect(nomeAceitavel("exemplo.com")).toBe(false);
    expect(nomeAceitavel("www.exemplo")).toBe(false);
    expect(nomeAceitavel("ana@exemplo")).toBe(false);
    expect(nomeAceitavel("Ana 119999")).toBe(false);
  });

  it("guarda todas as respostas, sem a chave nem a isca, com limite de tamanho", () => {
    const r = todasAsRespostas(
      { nome: "Ana", chave: "x", empresa: "", interesses: ["parto", "amamentação"], obs: "a".repeat(900), vazio: " ", objeto: { a: 1 } },
      ["chave", "empresa"],
    );
    expect(r).toEqual({ nome: "Ana", interesses: "parto, amamentação", obs: "a".repeat(500) });
  });
});
