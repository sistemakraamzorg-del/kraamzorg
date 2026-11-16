import "server-only";
import { ErroRepositorio, codigoDominio } from "@/lib/dados/erros";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import {
  ErroSolicitacao,
  ESTADOS_SOLICITACAO,
  PRIORIDADES_SOLICITACAO,
  type ComentarioSolicitacao,
  type DetalheSolicitacao,
  type EntradaNovaSolicitacao,
  type EstadoSolicitacao,
  type LimitesSolicitacao,
  type ListaSolicitacoes,
  type PrioridadeSolicitacao,
  type ResumoSolicitacao,
} from "./tipos";

/**
 * Caixa de solicitações no Supabase (migration 0089). Toda leitura e escrita
 * passa por função do schema `api`, que confere papel e AAL dentro. O que o
 * banco devolve é conferido campo a campo: o que não bate vira o valor mais
 * seguro, nunca derruba a tela. As funções entram por `rpcPendente` até
 * `pnpm db:types:local` rodar depois de aplicada a 0089.
 */

type Objeto = Record<string, unknown>;

const objeto = (v: unknown): Objeto =>
  v && typeof v === "object" && !Array.isArray(v) ? (v as Objeto) : {};
const texto = (v: unknown, padrao = ""): string =>
  typeof v === "string" ? v : padrao;
const textoOuNulo = (v: unknown): string | null =>
  typeof v === "string" ? v : null;
const numero = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) ? v : 0;
const estado = (v: unknown): EstadoSolicitacao =>
  ESTADOS_SOLICITACAO.includes(v as EstadoSolicitacao)
    ? (v as EstadoSolicitacao)
    : "aberta";
const prioridade = (v: unknown): PrioridadeSolicitacao =>
  PRIORIDADES_SOLICITACAO.includes(v as PrioridadeSolicitacao)
    ? (v as PrioridadeSolicitacao)
    : "normal";

function limites(v: unknown): LimitesSolicitacao {
  const o = objeto(v);
  return {
    tituloMax: numero(o.titulo_max),
    descricaoMax: numero(o.descricao_max),
    comentarioMax: numero(o.comentario_max),
    telaMax: numero(o.tela_max),
  };
}

export function resumoDoBanco(v: unknown): ResumoSolicitacao {
  const o = objeto(v);
  return {
    id: texto(o.id),
    titulo: texto(o.titulo),
    estado: estado(o.estado),
    prioridade: prioridade(o.prioridade),
    telaOrigem: textoOuNulo(o.tela_origem),
    criadoEm: texto(o.criado_em),
    atualizadoEm: texto(o.atualizado_em),
    resolvidaEm: textoOuNulo(o.resolvida_em),
    abertaPorNome: texto(o.aberta_por_nome),
    respondidaPorNome: textoOuNulo(o.respondida_por_nome),
    comentarios: numero(o.comentarios),
    minha: o.minha === true,
  };
}

export function listaDoBanco(v: unknown): ListaSolicitacoes {
  const o = objeto(v);
  const c = objeto(o.contagem);
  return {
    veTodas: o.ve_todas === true,
    podeMudarEstado: o.pode_mudar_estado === true,
    contagem: {
      aberta: numero(c.aberta),
      aguardando: numero(c.aguardando),
      resolvida: numero(c.resolvida),
    },
    itens: Array.isArray(o.itens) ? o.itens.map(resumoDoBanco) : [],
    truncada: o.truncada === true,
    limites: limites(o.limites),
  };
}

export function detalheDoBanco(v: unknown): DetalheSolicitacao {
  const o = objeto(v);
  const s = objeto(o.solicitacao);
  const comentarios: ComentarioSolicitacao[] = Array.isArray(o.comentarios)
    ? o.comentarios.map((item) => {
        const c = objeto(item);
        return {
          id: texto(c.id),
          autorNome: texto(c.autor_nome),
          texto: textoOuNulo(c.texto),
          estadoPara:
            c.estado_para === null || c.estado_para === undefined
              ? null
              : estado(c.estado_para),
          criadoEm: texto(c.criado_em),
          meu: c.meu === true,
        };
      })
    : [];
  return {
    solicitacao: { ...resumoDoBanco(s), descricao: texto(s.descricao) },
    comentarios,
    podeComentar: o.pode_comentar === true,
    podeMudarEstado: o.pode_mudar_estado === true,
    podeReabrir: o.pode_reabrir === true,
    limites: { comentarioMax: numero(objeto(o.limites).comentario_max) },
  };
}

/** Recusa de negócio vira ErroSolicitacao; o resto sobe como está. */
function traduzir(erro: unknown): never {
  const codigo = codigoDominio(erro, "solicitacao");
  if (codigo) throw new ErroSolicitacao(codigo);
  if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
    throw new ErroSolicitacao("sem_permissao");
  }
  throw erro;
}

async function chamar(
  funcao: string,
  args: Record<string, unknown>,
): Promise<unknown> {
  const cliente = await criarClienteServidor();
  try {
    return await rpcPendente(cliente, funcao, args);
  } catch (erro) {
    return traduzir(erro);
  }
}

export async function listarSupabase(
  filtro?: EstadoSolicitacao | null,
): Promise<ListaSolicitacoes> {
  return listaDoBanco(
    await chamar("solicitacoes_suporte", filtro ? { p_estado: filtro } : {}),
  );
}

/** Nulo quando a solicitação não existe ou não é de quem pede. */
export async function detalheSupabase(
  id: string,
): Promise<DetalheSolicitacao | null> {
  try {
    return detalheDoBanco(await chamar("solicitacao_suporte", { p_id: id }));
  } catch (erro) {
    if (erro instanceof ErroSolicitacao && erro.codigo === "nao_encontrada")
      return null;
    throw erro;
  }
}

export async function abrirSupabase(
  entrada: EntradaNovaSolicitacao,
): Promise<{ id: string }> {
  const resposta = objeto(
    await chamar("abrir_solicitacao_suporte", {
      p_titulo: entrada.titulo,
      p_descricao: entrada.descricao,
      p_tela_origem: entrada.telaOrigem,
      p_prioridade: entrada.prioridade,
    }),
  );
  return { id: texto(resposta.id) };
}

export async function comentarSupabase(
  id: string,
  texto: string,
): Promise<void> {
  await chamar("comentar_solicitacao_suporte", { p_id: id, p_texto: texto });
}

export async function mudarEstadoSupabase(
  id: string,
  novo: EstadoSolicitacao,
  comentario?: string | null,
): Promise<{ alterado: boolean }> {
  const resposta = objeto(
    await chamar("mudar_estado_solicitacao_suporte", {
      p_id: id,
      p_estado: novo,
      p_texto: comentario ?? null,
    }),
  );
  return { alterado: resposta.alterado !== false };
}
