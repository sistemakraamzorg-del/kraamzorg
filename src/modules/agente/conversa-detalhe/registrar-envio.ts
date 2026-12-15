import "server-only";
import { obterSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { ErroRepositorio } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { obterLoja } from "@/lib/dados/demonstracao/loja";
import { registrarAutorDemonstracao } from "../atendimento";
import { FRASE_ENVIADA, type TipoMidiaRegistro } from "./midia";

/**
 * Grava a resposta que uma pessoa da equipe enviou pela conversa do app,
 * `enviado_por = 'humano'`, com quem escreveu (PRD 6.4 [v4.8], D-29). Só é
 * chamado depois de o adaptador de mensageria ter enviado, com o freio
 * conferido lá.
 *
 * No banco, `api.registrar_resposta_conversa` (0076): confere papel e AAL,
 * mascara CPF e cartão e grava `enviada_por_perfil_id`. `authenticated` não
 * tem INSERT em `mensagem` (0007), então não existe caminho direto. O
 * `idExterno` é o id da mensagem no provedor: quando o provedor devolve a
 * mesma mensagem pelo webhook, ela não duplica.
 */
export async function registrarEnvioConversa(
  conversaId: string,
  texto: string,
  idExterno?: string | null,
): Promise<void> {
  if (modoDados() === "demonstracao") {
    const sessao = await obterSessao();
    if (!sessao) throw new ErroRepositorio("sem_permissao", "sem sessão");
    const l = obterLoja();
    const conversa = l.conversas.find((c) => c.id === conversaId);
    if (!conversa) {
      throw new ErroRepositorio("nao_encontrado", "demonstração: conversa");
    }
    const agora = new Date().toISOString();
    const id = crypto.randomUUID();
    l.mensagens.push({
      id,
      conversaId,
      direcao: "saida",
      enviadoPor: "humano",
      tipo: "texto",
      conteudo: texto,
      enviadaEm: agora,
    });
    conversa.ultimaSaidaEm = agora;
    registrarAutorDemonstracao(id, sessao.usuarioId);
    return;
  }

  const cliente = await criarClienteServidor();
  await rpcPendente(cliente, "registrar_resposta_conversa", {
    conversa_id: conversaId,
    texto,
    wa_message_id: idExterno ?? null,
  });
}

/**
 * [R11, D-41] Grava a mídia que a equipe enviou: o tipo, a legenda e quem
 * enviou. O arquivo não vem para cá nem vai a lugar nenhum. No banco,
 * `api.registrar_midia_conversa` (0115). Enquanto a 0115 não estiver
 * aplicada, o registro cai no caminho de texto (0076), com a frase do tipo
 * na frente da legenda: a mensagem já saiu e precisa aparecer na conversa.
 */
export async function registrarEnvioMidiaConversa(
  conversaId: string,
  tipo: TipoMidiaRegistro,
  legenda: string,
  idExterno?: string | null,
): Promise<void> {
  if (modoDados() === "demonstracao") {
    const sessao = await obterSessao();
    if (!sessao) throw new ErroRepositorio("sem_permissao", "sem sessão");
    const l = obterLoja();
    const conversa = l.conversas.find((c) => c.id === conversaId);
    if (!conversa) {
      throw new ErroRepositorio("nao_encontrado", "demonstração: conversa");
    }
    const agora = new Date().toISOString();
    const id = crypto.randomUUID();
    l.mensagens.push({
      id,
      conversaId,
      direcao: "saida",
      enviadoPor: "humano",
      tipo,
      conteudo: legenda || null,
      enviadaEm: agora,
    });
    conversa.ultimaSaidaEm = agora;
    registrarAutorDemonstracao(id, sessao.usuarioId);
    return;
  }

  const cliente = await criarClienteServidor();
  try {
    await rpcPendente(cliente, "registrar_midia_conversa", {
      conversa_id: conversaId,
      tipo,
      legenda: legenda || null,
      wa_message_id: idExterno ?? null,
    });
  } catch (erro) {
    if (!(erro instanceof ErroRepositorio && erro.codigo === "funcao_pendente")) {
      throw erro;
    }
    await registrarEnvioConversa(
      conversaId,
      legenda ? `${FRASE_ENVIADA[tipo]}: ${legenda}` : `${FRASE_ENVIADA[tipo]}.`,
      idExterno,
    );
  }
}
