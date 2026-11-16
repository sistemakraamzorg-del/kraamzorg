import "server-only";
import { obterSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { ErroRepositorio, traduzirErroBanco } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { obterLoja } from "@/lib/dados/demonstracao/loja";
import { registrarNotificacaoDemo } from "@/modules/mensageria/notificacoes/central";
import {
  ATENDIMENTO_CONVERSA_PADRAO,
  ATENDIMENTO_PADRAO,
  lerAtendimentoDaConversa,
  lerAtendimentoGeral,
  normalizarTextoResposta,
  validadeIntencaoMinutos,
} from "./atendimento-regras";
import { obterLojaExtra } from "./loja-extra";
import type {
  AtendimentoDaConversa,
  AtendimentoGeral,
  CanalResposta,
} from "./tipos";

/**
 * Um número, vários atendentes (PRD 6.4 [v4.8], D-29; migration 0076): a
 * etiqueta de quem atende, a menção a um colega e o autor de cada resposta.
 * Mesma regra do resto do módulo: a tela nunca sabe se lê do Supabase ou da
 * demonstração, e toda escrita passa por função do schema `api`, que confere
 * papel e AAL.
 *
 * Enquanto a 0076 não estiver aplicada, as leituras caem no padrão (sem
 * etiqueta, sem menção, resposta pelo aparelho) em vez de derrubar a tela.
 */

const PAPEIS_QUE_ATENDEM = ["comercial", "coordenacao", "diretoria"] as const;
/** Canais que o aviso da menção aceita, como em `api.transferir_conversa`. */
const CANAIS_AVISO = ["app", "push", "whatsapp_interno", "email"] as const;

function atende(papeis: readonly string[]): boolean {
  return PAPEIS_QUE_ATENDEM.some((p) => papeis.includes(p));
}

async function exigirQuemAtende() {
  const sessao = await obterSessao();
  if (!sessao || !atende(sessao.papeis)) {
    throw new ErroRepositorio("sem_permissao", "conversas: papel sem acesso");
  }
  return sessao;
}

function semFuncaoOuSemAcesso(erro: unknown): boolean {
  return (
    erro instanceof ErroRepositorio &&
    (erro.codigo === "funcao_pendente" || erro.codigo === "sem_permissao")
  );
}

// --- Demonstração -----------------------------------------------------------

function parametroDemo(chave: string): unknown {
  return obterLoja().parametros.find((p) => p.chave === chave)?.valor;
}

function configMencaoDemo(): Record<string, unknown> {
  const valor = parametroDemo("conversa_mencao");
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Record<string, unknown>)
    : {};
}

/**
 * Quem atende a conversa na demonstração: o que foi gravado por assumir ou
 * por menção; sem isso, quem assumiu a transferência de uma conversa que
 * está com a equipe (o gatilho da 0076 faz o mesmo no banco).
 */
function atendenteDemo(conversaId: string): string | null {
  const extra = obterLojaExtra();
  if (conversaId in extra.atendente) return extra.atendente[conversaId] ?? null;
  const l = obterLoja();
  const conversa = l.conversas.find((c) => c.id === conversaId);
  if (!conversa?.agenteEncerradoEm) return null;
  return (
    l.transferencias.find(
      (t) =>
        t.conversaId === conversaId && t.status === "assumido" && t.assumidoPor,
    )?.assumidoPor ?? null
  );
}

/** Usado por assumir e por devolver à Isadora, na demonstração. */
export function definirAtendenteDemonstracao(
  conversaId: string,
  perfilId: string | null,
): void {
  obterLojaExtra().atendente[conversaId] = perfilId;
}

/** Usado pelo registro do envio, na demonstração. */
export function registrarAutorDemonstracao(
  mensagemId: string,
  perfilId: string,
): void {
  obterLojaExtra().autorMensagem[mensagemId] = perfilId;
}

// --- Leituras ---------------------------------------------------------------

/** Configuração da resposta, quem atende e a etiqueta de cada conversa. */
export async function obterAtendimentoGeral(): Promise<AtendimentoGeral> {
  if (modoDados() === "demonstracao") {
    const sessao = await obterSessao();
    if (!sessao || !atende(sessao.papeis)) return ATENDIMENTO_PADRAO;
    const l = obterLoja();
    const notaMax = configMencaoDemo().nota_max;
    const canal = parametroDemo("conversa_resposta_canal");
    return {
      config: {
        respostaNoApp: parametroDemo("comercial_resposta_no_app") === true,
        canal: (["manual", "uazapi", "cloud_api"] as const).includes(
          canal as CanalResposta,
        )
          ? (canal as CanalResposta)
          : "manual",
        notaMax: typeof notaMax === "number" && notaMax > 0 ? notaMax : null,
      },
      pessoas: l.usuarios
        .filter((u) => atende(u.papeis))
        .map((u) => ({ id: u.id, nome: u.nome, podeAtender: u.ativo })),
      porConversa: Object.fromEntries(
        l.conversas.flatMap((c) => {
          const perfilId = atendenteDemo(c.id);
          return perfilId ? [[c.id, perfilId]] : [];
        }),
      ),
    };
  }
  try {
    const cliente = await criarClienteServidor();
    return lerAtendimentoGeral(
      await rpcPendente(cliente, "atendimento_conversas", {}),
    );
  } catch (erro) {
    if (semFuncaoOuSemAcesso(erro)) return ATENDIMENTO_PADRAO;
    throw erro;
  }
}

/** Etiqueta, autores das respostas e menções de uma conversa. */
export async function obterAtendimentoDaConversa(
  conversaId: string,
): Promise<AtendimentoDaConversa> {
  if (modoDados() === "demonstracao") {
    const sessao = await obterSessao();
    if (!sessao || !atende(sessao.papeis)) return ATENDIMENTO_CONVERSA_PADRAO;
    const extra = obterLojaExtra();
    const idsDaConversa = new Set(
      obterLoja()
        .mensagens.filter((m) => m.conversaId === conversaId)
        .map((m) => m.id),
    );
    return {
      atendentePerfilId: atendenteDemo(conversaId),
      autores: Object.fromEntries(
        Object.entries(extra.autorMensagem).filter(([id]) =>
          idsDaConversa.has(id),
        ),
      ),
      mencoes: extra.mencoes
        .filter((m) => m.conversaId === conversaId)
        .map(({ conversaId: _conversaId, ...m }) => m),
    };
  }
  try {
    const cliente = await criarClienteServidor();
    return lerAtendimentoDaConversa(
      await rpcPendente(cliente, "atendimento_conversa", {
        conversa_id: conversaId,
      }),
    );
  } catch (erro) {
    if (semFuncaoOuSemAcesso(erro)) return ATENDIMENTO_CONVERSA_PADRAO;
    throw erro;
  }
}

// --- Menção: passar a conversa a um colega ------------------------------------

/**
 * Transferência por menção (`api.transferir_conversa`): o colega vira a
 * etiqueta, recebe o aviso e a troca fica no histórico. A nota é interna.
 * Não muda quem conduz (Isadora, pausa, equipe) nem devolve à Isadora.
 */
export async function transferirConversa(
  conversaId: string,
  paraPerfilId: string,
  nota: string | null,
): Promise<void> {
  const sessao = await exigirQuemAtende();
  const recado = nota?.trim() || null;

  if (modoDados() === "demonstracao") {
    const l = obterLoja();
    const extra = obterLojaExtra();
    const conversa = l.conversas.find((c) => c.id === conversaId);
    if (!conversa) {
      throw new ErroRepositorio("nao_encontrado", "demonstração: conversa");
    }
    if (paraPerfilId === sessao.usuarioId) {
      throw new ErroRepositorio("recusado", "demonstração: marcou a si mesmo");
    }
    const colega = l.usuarios.find((u) => u.id === paraPerfilId);
    if (!colega || !colega.ativo || !atende(colega.papeis)) {
      throw new ErroRepositorio(
        "recusado",
        "demonstração: a pessoa marcada não tem acesso às conversas",
      );
    }
    const anterior = atendenteDemo(conversaId);
    if (anterior === paraPerfilId) return;
    const config = configMencaoDemo();
    // Como no banco: sem o texto do parâmetro, recusa em vez de mostrar a
    // chave técnica como título.
    const avisoTitulo = config.aviso_titulo;
    const eventoTitulo = config.evento_titulo;
    if (
      typeof avisoTitulo !== "string" ||
      !avisoTitulo ||
      typeof eventoTitulo !== "string" ||
      !eventoTitulo
    ) {
      throw new ErroRepositorio(
        "recusado",
        "demonstração: conversa_mencao_incompleto",
      );
    }
    const notaMax = config.nota_max;
    if (recado && typeof notaMax === "number" && recado.length > notaMax) {
      throw new ErroRepositorio("recusado", "demonstração: nota longa demais");
    }

    const agora = new Date().toISOString();
    extra.atendente[conversaId] = paraPerfilId;
    extra.mencoes.push({
      id: crypto.randomUUID(),
      conversaId,
      porPerfilId: sessao.usuarioId,
      dePerfilId: anterior,
      paraPerfilId,
      nota: recado,
      criadoEm: agora,
    });
    const canais = (Array.isArray(config.canais) ? config.canais : []).filter(
      (c): c is (typeof CANAIS_AVISO)[number] =>
        (CANAIS_AVISO as readonly unknown[]).includes(c),
    );
    registrarNotificacaoDemo({
      usuarioId: paraPerfilId,
      papel: null,
      prioridade: "normal",
      titulo: avisoTitulo,
      corpo: typeof config.aviso_corpo === "string" ? config.aviso_corpo : null,
      link: `/conversas/${conversaId}`,
      canais: canais.length > 0 ? canais : ["app"],
    });
    if (conversa.familiaId) {
      l.eventos.push({
        id: l.proximoEvento++,
        familiaId: conversa.familiaId,
        tipo: "conversa_transferida",
        titulo: eventoTitulo,
        restrito: false,
        criadoEm: agora,
        dados: {},
      });
    }
    return;
  }

  const cliente = await criarClienteServidor();
  await rpcPendente(cliente, "transferir_conversa", {
    conversa_id: conversaId,
    para_perfil_id: paraPerfilId,
    nota: recado,
  });
}

// --- Resposta manual com autor: a intenção de envio ----------------------------

/**
 * A pessoa tocou em "Abrir no WhatsApp" com este texto (`api.registrar_intencao_resposta`,
 * 0086). Se a mensagem humana voltar pelo webhook nesta conversa, com o mesmo
 * texto e dentro da validade (`parametro.conversa_resposta_intencao`), ela
 * recebe o nome de quem tocou. Não envia nada nem muda a conversa. O banco
 * guarda só o HMAC do texto.
 */
export async function registrarIntencaoResposta(
  conversaId: string,
  texto: string,
): Promise<void> {
  const sessao = await exigirQuemAtende();
  const normalizado = normalizarTextoResposta(texto);
  if (!normalizado) {
    throw new ErroRepositorio("recusado", "intenção: texto vazio");
  }

  if (modoDados() === "demonstracao") {
    if (!obterLoja().conversas.some((c) => c.id === conversaId)) {
      throw new ErroRepositorio("nao_encontrado", "demonstração: conversa");
    }
    const minutos = validadeIntencaoMinutos(
      parametroDemo("conversa_resposta_intencao"),
    );
    if (minutos === null) {
      throw new ErroRepositorio(
        "recusado",
        "demonstração: falta a validade da intenção de envio",
      );
    }
    const extra = obterLojaExtra();
    const agora = Date.now();
    extra.intencoes = extra.intencoes.filter((i) => i.expiraEm >= agora);
    const viva = extra.intencoes.find(
      (i) =>
        !i.usada &&
        i.conversaId === conversaId &&
        i.perfilId === sessao.usuarioId &&
        i.textoNormalizado === normalizado,
    );
    const expiraEm = agora + minutos * 60_000;
    if (viva) viva.expiraEm = expiraEm;
    else {
      extra.intencoes.push({
        conversaId,
        perfilId: sessao.usuarioId,
        textoNormalizado: normalizado,
        expiraEm,
        usada: false,
      });
    }
    return;
  }

  const cliente = await criarClienteServidor();
  await rpcPendente(cliente, "registrar_intencao_resposta", {
    conversa_id: conversaId,
    texto,
  });
}

/**
 * Por quantos minutos vale a intenção de envio, para a tela dizer quando o
 * nome aparece (`api.intencao_resposta_minutos`, 0086). O comercial não lê
 * `parametro`, então vem por função. Null quando não há validade (sem a 0086
 * no banco, sem acesso ou parâmetro inválido): a tela não promete prazo.
 */
export async function obterMinutosIntencaoResposta(): Promise<number | null> {
  if (modoDados() === "demonstracao") {
    const sessao = await obterSessao();
    if (!sessao || !atende(sessao.papeis)) return null;
    return validadeIntencaoMinutos(parametroDemo("conversa_resposta_intencao"));
  }
  try {
    const cliente = await criarClienteServidor();
    const minutos = await rpcPendente(cliente, "intencao_resposta_minutos", {});
    return validadeIntencaoMinutos({ validade_minutos: minutos });
  } catch (erro) {
    if (semFuncaoOuSemAcesso(erro)) return null;
    throw erro;
  }
}

/**
 * Só demonstração: o par de `agente.registrar_mensagem` para a mensagem que a
 * equipe digitou no aparelho e voltou pelo número da Kraamzorg. Não existe
 * webhook na demonstração, então nada na tela chama isto; fica para a regra
 * ser a mesma nas duas camadas e testada. Casa com a intenção viva da mesma
 * conversa e do mesmo texto, de uma pessoa só que ainda atende; com zero ou
 * duas pessoas a mensagem fica sem autor ("Equipe").
 */
export function receberMensagemDoAparelhoDemonstracao(
  conversaId: string,
  texto: string,
  agora: number = Date.now(),
): { mensagemId: string; autorPerfilId: string | null } {
  const l = obterLoja();
  const conversa = l.conversas.find((c) => c.id === conversaId);
  if (!conversa) {
    throw new ErroRepositorio("nao_encontrado", "demonstração: conversa");
  }
  const extra = obterLojaExtra();
  const normalizado = normalizarTextoResposta(texto);
  const candidatas = extra.intencoes.filter(
    (i) =>
      !i.usada &&
      i.conversaId === conversaId &&
      i.textoNormalizado === normalizado &&
      i.expiraEm > agora &&
      l.usuarios.some(
        (u) => u.id === i.perfilId && u.ativo && atende(u.papeis),
      ),
  );
  const unica =
    new Set(candidatas.map((i) => i.perfilId)).size === 1
      ? candidatas[0]
      : undefined;
  if (unica) unica.usada = true;

  const mensagemId = crypto.randomUUID();
  const enviadaEm = new Date(agora).toISOString();
  l.mensagens.push({
    id: mensagemId,
    conversaId,
    direcao: "saida",
    enviadoPor: "humano",
    tipo: "texto",
    conteudo: texto,
    enviadaEm,
  });
  conversa.ultimaSaidaEm = enviadaEm;
  if (unica) registrarAutorDemonstracao(mensagemId, unica.perfilId);
  return { mensagemId, autorPerfilId: unica?.perfilId ?? null };
}

// --- Destino da resposta, lido no servidor -------------------------------------

export interface DestinoResposta {
  familiaId: string | null;
  telefoneE164: string | null;
  ultimaEntradaEm: string | null;
  /** A equipe assumiu e a Isadora saiu (`agente_encerrado_em`). */
  assumida: boolean;
}

/**
 * Para onde a resposta da conversa vai. Lido no servidor pelo id da conversa:
 * o telefone e a família nunca vêm do formulário, porque a resposta sai pelo
 * número da Kraamzorg e o freio é conferido pela família certa.
 */
export async function obterDestinoResposta(
  conversaId: string,
): Promise<DestinoResposta | null> {
  await exigirQuemAtende();
  if (modoDados() === "demonstracao") {
    const c = obterLoja().conversas.find((x) => x.id === conversaId);
    return c
      ? {
          familiaId: c.familiaId,
          telefoneE164: c.telefoneE164,
          ultimaEntradaEm: c.ultimaEntradaEm,
          assumida: Boolean(c.agenteEncerradoEm),
        }
      : null;
  }
  const cliente = await criarClienteServidor();
  const resposta = await cliente
    .from("conversa")
    .select("familia_id, telefone_e164, ultima_entrada_em, agente_encerrado_em")
    .eq("id", conversaId)
    .maybeSingle();
  if (resposta.error) throw traduzirErroBanco(resposta.error, "conversa");
  return resposta.data
    ? {
        familiaId: resposta.data.familia_id,
        telefoneE164: resposta.data.telefone_e164,
        ultimaEntradaEm: resposta.data.ultima_entrada_em,
        assumida: Boolean(resposta.data.agente_encerrado_em),
      }
    : null;
}
