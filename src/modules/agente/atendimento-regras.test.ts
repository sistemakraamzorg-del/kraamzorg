import { describe, expect, it } from "vitest";
import type { Mensagem } from "@/lib/dados/tipos";
import {
  ATENDIMENTO_PADRAO,
  colegasParaMencao,
  etiquetaVisivel,
  lerAtendimentoDaConversa,
  lerAtendimentoGeral,
  montarAtendente,
  montarFio,
  podeMarcarColega,
  rotuloAtendente,
} from "./atendimento-regras";
import type { PessoaAtendimento } from "./tipos";

const EU = "p-eu";
const COLEGA = "p-colega";
const INATIVA = "p-inativa";

const PESSOAS: PessoaAtendimento[] = [
  { id: EU, nome: "Pessoa Teste Um", podeAtender: true },
  { id: COLEGA, nome: "Pessoa Teste Dois", podeAtender: true },
  { id: INATIVA, nome: "Pessoa Teste Três", podeAtender: false },
];

function mensagem(sobrescreve: Partial<Mensagem> & { id: string }): Mensagem {
  return {
    direcao: "saida",
    enviadoPor: "humano",
    tipo: "texto",
    conteudo: "Texto fictício",
    enviadaEm: "2026-11-16T12:00:00.000Z",
    ...sobrescreve,
  };
}

describe("leitura das funções do banco (0076)", () => {
  it("lê configuração, pessoas e etiquetas de api.atendimento_conversas", () => {
    const lido = lerAtendimentoGeral({
      config: { resposta_no_app: true, canal: "uazapi", nota_max: 500 },
      atendentes: [
        { id: EU, nome: "Pessoa Teste Um", pode_atender: true },
        { id: INATIVA, nome: "", pode_atender: false },
        { nome: "sem id" },
      ],
      conversas: { "c-1": COLEGA, "c-2": null },
    });
    expect(lido.config).toEqual({
      respostaNoApp: true,
      canal: "uazapi",
      notaMax: 500,
    });
    expect(lido.pessoas).toEqual([
      { id: EU, nome: "Pessoa Teste Um", podeAtender: true },
      { id: INATIVA, nome: "Alguém da equipe", podeAtender: false },
    ]);
    expect(lido.porConversa).toEqual({ "c-1": COLEGA });
  });

  it("resposta vazia ou canal desconhecido cai no caminho que não envia sozinho", () => {
    expect(lerAtendimentoGeral(null)).toEqual(ATENDIMENTO_PADRAO);
    expect(
      lerAtendimentoGeral({ config: { canal: "telegram" } }).config.canal,
    ).toBe("manual");
  });

  it("lê etiqueta, autores e menções de api.atendimento_conversa", () => {
    const lido = lerAtendimentoDaConversa({
      atendente_perfil_id: COLEGA,
      autores: { "m-1": EU },
      mencoes: [
        {
          id: "t-1",
          por_perfil_id: EU,
          de_perfil_id: null,
          para_perfil_id: COLEGA,
          nota: "",
          criado_em: "2026-11-16T12:00:00.000Z",
        },
        { id: "t-sem-destino" },
      ],
    });
    expect(lido.atendentePerfilId).toBe(COLEGA);
    expect(lido.autores).toEqual({ "m-1": EU });
    expect(lido.mencoes).toEqual([
      {
        id: "t-1",
        porPerfilId: EU,
        dePerfilId: null,
        paraPerfilId: COLEGA,
        nota: null,
        criadoEm: "2026-11-16T12:00:00.000Z",
      },
    ]);
  });
});

describe("etiqueta de quem atende (D-29)", () => {
  it("sem perfil não há etiqueta; com perfil, o nome e se sou eu", () => {
    expect(montarAtendente(null, PESSOAS, EU)).toBeNull();
    expect(montarAtendente(EU, PESSOAS, EU)).toEqual({
      id: EU,
      nome: "Pessoa Teste Um",
      souEu: true,
    });
    expect(montarAtendente(COLEGA, PESSOAS, EU)?.souEu).toBe(false);
  });

  it("perfil fora da lista não quebra: vira 'Alguém da equipe'", () => {
    expect(montarAtendente("p-sumiu", PESSOAS, EU)?.nome).toBe(
      "Alguém da equipe",
    );
  });

  it("com a Isadora conduzindo a etiqueta não aparece", () => {
    const atendente = montarAtendente(COLEGA, PESSOAS, EU);
    expect(etiquetaVisivel("isadora", atendente)).toBe(false);
    expect(etiquetaVisivel("equipe", atendente)).toBe(true);
    expect(etiquetaVisivel("pausada", atendente)).toBe(true);
    expect(etiquetaVisivel("equipe", null)).toBe(false);
  });

  it("o rótulo fala 'Você' para quem está vendo", () => {
    expect(rotuloAtendente({ id: EU, nome: "X", souEu: true })).toBe(
      "Você está atendendo",
    );
    expect(
      rotuloAtendente({ id: COLEGA, nome: "Pessoa Teste Dois", souEu: false }),
    ).toBe("Pessoa Teste Dois está atendendo");
  });
});

describe("quem pode ser marcado", () => {
  it("só com a conversa na mão da equipe", () => {
    expect(podeMarcarColega("isadora")).toBe(false);
    expect(podeMarcarColega("equipe")).toBe(true);
    expect(podeMarcarColega("pausada")).toBe(true);
    expect(podeMarcarColega("freio")).toBe(true);
  });

  it("fica de fora quem está vendo, quem já atende e quem está inativo", () => {
    expect(colegasParaMencao(PESSOAS, EU, null).map((p) => p.id)).toEqual([
      COLEGA,
    ]);
    expect(colegasParaMencao(PESSOAS, EU, COLEGA)).toEqual([]);
    expect(colegasParaMencao(PESSOAS, null, EU).map((p) => p.id)).toEqual([
      COLEGA,
    ]);
  });
});

describe("histórico com autor e passagens entre colegas", () => {
  const atendimento = {
    atendentePerfilId: COLEGA,
    autores: { "m-meu": EU, "m-dela": COLEGA, "m-ia": EU },
    mencoes: [
      {
        id: "t-1",
        porPerfilId: EU,
        dePerfilId: EU,
        paraPerfilId: COLEGA,
        nota: "Recado fictício",
        criadoEm: "2026-11-16T12:30:00+00:00",
      },
    ],
  };
  const mensagens = [
    mensagem({ id: "m-meu", enviadaEm: "2026-11-16T12:00:00.000Z" }),
    mensagem({ id: "m-aparelho", enviadaEm: "2026-11-16T12:10:00.000Z" }),
    mensagem({
      id: "m-ia",
      enviadoPor: "ia",
      enviadaEm: "2026-11-16T12:20:00.000Z",
    }),
    mensagem({ id: "m-dela", enviadaEm: "2026-11-16T13:00:00.000Z" }),
  ];

  it("resposta pelo sistema leva o nome; a digitada no aparelho fica sem autor", () => {
    const fio = montarFio(mensagens, atendimento, PESSOAS, EU);
    const autor = (chave: string) => {
      const item = fio.find((i) => i.chave === chave);
      return item?.tipo === "mensagem" ? item.autorNome : undefined;
    };
    expect(autor("m:m-meu")).toBe("Você");
    expect(autor("m:m-dela")).toBe("Pessoa Teste Dois");
    expect(autor("m:m-aparelho")).toBeNull();
    // autor só vale em mensagem humana
    expect(autor("m:m-ia")).toBeNull();
  });

  it("a passagem entra na hora em que aconteceu, com o recado interno", () => {
    const fio = montarFio(mensagens, atendimento, PESSOAS, EU);
    expect(fio.map((i) => i.chave)).toEqual([
      "m:m-meu",
      "m:m-aparelho",
      "m:m-ia",
      "t:t-1",
      "m:m-dela",
    ]);
    const passagem = fio.find((i) => i.tipo === "mencao");
    expect(passagem).toMatchObject({
      texto: "Você passou a conversa para Pessoa Teste Dois.",
      nota: "Recado fictício",
    });
  });

  it("quem foi marcado lê 'para você'", () => {
    const fio = montarFio([], atendimento, PESSOAS, COLEGA);
    expect(fio[0]).toMatchObject({
      texto: "Pessoa Teste Um passou a conversa para você.",
    });
  });
});
