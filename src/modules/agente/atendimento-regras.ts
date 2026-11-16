import type { Mensagem } from "@/lib/dados/tipos";
import type {
  AtendenteConversa,
  AtendimentoDaConversa,
  AtendimentoGeral,
  CanalResposta,
  ItemFio,
  MencaoBruta,
  PessoaAtendimento,
  SituacaoConversa,
} from "./tipos";

/**
 * Regras puras de "um número, vários atendentes" (PRD 6.4 [v4.8], D-29):
 * a etiqueta de quem atende, quem pode receber menção e o histórico com as
 * passagens entre colegas. Sem React e sem servidor, para o teste ler direto.
 *
 * O nome de quem atende aparece só aqui, na tela da equipe. Nada disto entra
 * no texto que a família recebe (C-44).
 */

const NOME_DESCONHECIDO = "Alguém da equipe";
const CANAIS: readonly CanalResposta[] = ["manual", "uazapi", "cloud_api"];

/**
 * O que vale quando o banco ainda não tem as funções da 0076: nenhuma
 * etiqueta, nenhuma menção e a resposta só pelo WhatsApp do aparelho, como
 * era antes.
 */
export const ATENDIMENTO_PADRAO: AtendimentoGeral = {
  config: { respostaNoApp: false, canal: "manual", notaMax: null },
  pessoas: [],
  porConversa: {},
};

export const ATENDIMENTO_CONVERSA_PADRAO: AtendimentoDaConversa = {
  atendentePerfilId: null,
  autores: {},
  mencoes: [],
};

/**
 * Texto da resposta como a intenção de envio o compara (0086): espaço e quebra
 * de linha repetidos viram um espaço e as pontas saem, porque o WhatsApp pode
 * mexer nisso ao enviar. Acento, maiúscula e pontuação contam. É a mesma
 * conta que `privado.texto_resposta_hmac` faz no banco.
 */
export function normalizarTextoResposta(texto: string): string {
  return texto.replace(/\s+/g, " ").trim();
}

/**
 * Validade da intenção de envio, em minutos, de
 * `parametro.conversa_resposta_intencao.validade_minutos`. Null quando falta
 * ou não é um inteiro maior que zero (a mesma regra de
 * `privado.intencao_resposta_minutos`): sem validade, não há intenção. Sem
 * piso nem teto aqui; quem manda é o valor do parâmetro.
 */
export function validadeIntencaoMinutos(valor: unknown): number | null {
  const minutos = (valor as { validade_minutos?: unknown } | null)
    ?.validade_minutos;
  return typeof minutos === "number" && Number.isInteger(minutos) && minutos > 0
    ? minutos
    : null;
}

function objeto(valor: unknown): Record<string, unknown> {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};
}

function mapaDeTexto(valor: unknown): Record<string, string> {
  return Object.fromEntries(
    Object.entries(objeto(valor)).filter(
      (par): par is [string, string] => typeof par[1] === "string",
    ),
  );
}

/** Lê a resposta de `api.atendimento_conversas`, tolerando campo ausente. */
export function lerAtendimentoGeral(json: unknown): AtendimentoGeral {
  const raiz = objeto(json);
  const config = objeto(raiz.config);
  const canal = CANAIS.find((c) => c === config.canal) ?? "manual";
  return {
    config: {
      respostaNoApp: config.resposta_no_app === true,
      canal,
      notaMax:
        typeof config.nota_max === "number" && config.nota_max > 0
          ? config.nota_max
          : null,
    },
    pessoas: (Array.isArray(raiz.atendentes) ? raiz.atendentes : [])
      .map(objeto)
      .filter((p) => typeof p.id === "string")
      .map((p) => ({
        id: p.id as string,
        nome: typeof p.nome === "string" && p.nome ? p.nome : NOME_DESCONHECIDO,
        podeAtender: p.pode_atender === true,
      })),
    porConversa: mapaDeTexto(raiz.conversas),
  };
}

/** Lê a resposta de `api.atendimento_conversa`, tolerando campo ausente. */
export function lerAtendimentoDaConversa(json: unknown): AtendimentoDaConversa {
  const raiz = objeto(json);
  return {
    atendentePerfilId:
      typeof raiz.atendente_perfil_id === "string"
        ? raiz.atendente_perfil_id
        : null,
    autores: mapaDeTexto(raiz.autores),
    mencoes: (Array.isArray(raiz.mencoes) ? raiz.mencoes : [])
      .map(objeto)
      .filter(
        (m) =>
          typeof m.id === "string" &&
          typeof m.para_perfil_id === "string" &&
          typeof m.criado_em === "string",
      )
      .map((m): MencaoBruta => ({
        id: m.id as string,
        porPerfilId:
          typeof m.por_perfil_id === "string" ? m.por_perfil_id : null,
        dePerfilId: typeof m.de_perfil_id === "string" ? m.de_perfil_id : null,
        paraPerfilId: m.para_perfil_id as string,
        nota: typeof m.nota === "string" && m.nota ? m.nota : null,
        criadoEm: m.criado_em as string,
      })),
  };
}

function nomeDe(
  perfilId: string | null,
  pessoas: readonly PessoaAtendimento[],
): string {
  return pessoas.find((p) => p.id === perfilId)?.nome ?? NOME_DESCONHECIDO;
}

/** A etiqueta de quem atende, ou null quando ninguém assumiu. */
export function montarAtendente(
  perfilId: string | null | undefined,
  pessoas: readonly PessoaAtendimento[],
  usuarioId: string | null,
): AtendenteConversa | null {
  if (!perfilId) return null;
  return {
    id: perfilId,
    nome: nomeDe(perfilId, pessoas),
    souEu: perfilId === usuarioId,
  };
}

/**
 * A etiqueta só vale enquanto a Isadora não está respondendo: com ela
 * conduzindo, dizer que uma pessoa atende seria falso.
 */
export function etiquetaVisivel(
  situacao: SituacaoConversa,
  atendente: AtendenteConversa | null | undefined,
): atendente is AtendenteConversa {
  return Boolean(atendente) && situacao !== "isadora";
}

/** "Você está atendendo" ou "Fulana está atendendo". */
export function rotuloAtendente(atendente: AtendenteConversa): string {
  return atendente.souEu
    ? "Você está atendendo"
    : `${atendente.nome} está atendendo`;
}

/** Marcar um colega só faz sentido com a conversa na mão da equipe. */
export function podeMarcarColega(situacao: SituacaoConversa): boolean {
  return situacao !== "isadora";
}

/**
 * Quem aparece para ser marcado: quem lê conversas e está ativo, menos a
 * própria pessoa e quem já está na etiqueta. A menção não cria permissão
 * (PRD 13); o banco confere de novo.
 */
export function colegasParaMencao(
  pessoas: readonly PessoaAtendimento[],
  usuarioId: string | null,
  atendenteId: string | null | undefined,
): PessoaAtendimento[] {
  return pessoas.filter(
    (p) => p.podeAtender && p.id !== usuarioId && p.id !== atendenteId,
  );
}

function textoDaMencao(
  mencao: MencaoBruta,
  pessoas: readonly PessoaAtendimento[],
  usuarioId: string | null,
): string {
  const quem =
    mencao.porPerfilId && mencao.porPerfilId === usuarioId
      ? "Você"
      : nomeDe(mencao.porPerfilId, pessoas);
  const para =
    mencao.paraPerfilId === usuarioId
      ? "você"
      : nomeDe(mencao.paraPerfilId, pessoas);
  return `${quem} passou a conversa para ${para}.`;
}

/**
 * O histórico da conversa em ordem de tempo: cada mensagem com o nome de
 * quem da equipe a escreveu (quando saiu pelo sistema) e cada passagem
 * entre colegas no meio, com o recado interno.
 */
export function montarFio(
  mensagens: readonly Mensagem[],
  atendimento: AtendimentoDaConversa,
  pessoas: readonly PessoaAtendimento[],
  usuarioId: string | null,
): ItemFio[] {
  const itens: ItemFio[] = [
    ...mensagens.map((mensagem): ItemFio => {
      const autor = atendimento.autores[mensagem.id];
      return {
        tipo: "mensagem",
        chave: `m:${mensagem.id}`,
        em: mensagem.enviadaEm,
        mensagem,
        autorNome:
          autor && mensagem.enviadoPor === "humano"
            ? autor === usuarioId
              ? "Você"
              : nomeDe(autor, pessoas)
            : null,
      };
    }),
    ...atendimento.mencoes.map((mencao): ItemFio => ({
      tipo: "mencao",
      chave: `t:${mencao.id}`,
      em: mencao.criadoEm,
      texto: textoDaMencao(mencao, pessoas, usuarioId),
      nota: mencao.nota,
    })),
  ];
  // Por instante, não por string: o banco pode devolver "+00:00" ou "Z".
  return itens
    .map((item, i) => ({ item, i, t: new Date(item.em).getTime() }))
    .sort((a, b) => (a.t || 0) - (b.t || 0) || a.i - b.i)
    .map(({ item }) => item);
}
