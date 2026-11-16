import "server-only";
import { obterSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { traduzirErroBanco } from "@/lib/dados/erros";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { modoDados } from "@/lib/dados/modo";
import { listarAreasNotificacao } from "./preferencias";
import type { CanalNotificacao, NotificacaoInterna } from "./tipos";

/**
 * Central de notificação (PRD 6.7 e item 3 do P18). A tabela `notificacao`
 * já tem RLS pronta desde 0007_permissoes.sql (usuário dono, papel sem
 * dono definido, ou diretoria; update só de `lida_em`), lê e marca como
 * lida direto pelo cliente de servidor, sem RPC. Quem cria a notificação é
 * o sistema (comentário da própria migration): as automações do banco
 * (P20) ou a rota `POST /api/interno/notificar` (item 4 deste prompt),
 * nunca a tela.
 *
 * Sem componente próprio montado ainda (a barra/cabeçalho é do P10,
 * `src/components/shell`, fora das pastas deste módulo): estas funções
 * ficam prontas para quem montar o sino da central importar.
 */
export async function listarNotificacoes(): Promise<NotificacaoInterna[]> {
  if (modoDados() === "demonstracao") {
    return listarNotificacoesDemonstracao();
  }
  // [v4.8] `api.minhas_notificacoes` (0078) roda com a RLS de `notificacao`
  // e tira os avisos das áreas que a pessoa desligou. Aviso sem área (alerta
  // clínico, saúde, freio, prioridade máxima) vem sempre.
  const cliente = await criarClienteServidor();
  const linhas = await rpcPendente(cliente, "minhas_notificacoes", {
    p_limite: 50,
  });
  return (Array.isArray(linhas) ? linhas : []).map((linha) => {
    const n = (linha ?? {}) as Record<string, unknown>;
    const texto = (v: unknown) => (typeof v === "string" ? v : null);
    return {
      id: String(n.id),
      usuarioId: texto(n.usuario_id),
      papel: texto(n.papel) as NotificacaoInterna["papel"],
      prioridade: (texto(n.prioridade) ??
        "normal") as NotificacaoInterna["prioridade"],
      titulo: texto(n.titulo) ?? "",
      corpo: texto(n.corpo),
      link: texto(n.link),
      canais: (Array.isArray(n.canais) ? n.canais : []) as CanalNotificacao[],
      lidaEm: texto(n.lida_em),
      criadaEm: texto(n.criado_em) ?? "",
      area: texto(n.area),
    };
  });
}

export async function marcarNotificacaoLida(id: string): Promise<void> {
  if (modoDados() === "demonstracao") {
    return marcarNotificacaoLidaDemonstracao(id);
  }
  const cliente = await criarClienteServidor();
  const resposta = await cliente
    .from("notificacao")
    .update({ lida_em: new Date().toISOString() })
    .eq("id", id);
  if (resposta.error)
    throw traduzirErroBanco(resposta.error, "marcar notificação como lida");
}

// --- Demonstração: sem tabela na loja da fundação (LojaDemonstracao não tem
// `notificacao`), guarda em memória própria deste módulo. -------------------

const notificacoesDemo: NotificacaoInterna[] = [];

/** Só para testes: repõe o estado da central de demonstração. */
export function reiniciarNotificacoesDemoParaTestes(): void {
  notificacoesDemo.length = 0;
}

/** Usado pela rota `/api/interno/notificar` e pelas automações de teste. */
export function registrarNotificacaoDemo(
  notificacao: Omit<NotificacaoInterna, "id" | "criadaEm" | "lidaEm">,
): NotificacaoInterna {
  const registro: NotificacaoInterna = {
    ...notificacao,
    id: crypto.randomUUID(),
    criadaEm: new Date().toISOString(),
    lidaEm: null,
  };
  notificacoesDemo.unshift(registro);
  return registro;
}

async function listarNotificacoesDemonstracao(): Promise<NotificacaoInterna[]> {
  const sessao = await obterSessao();
  if (!sessao) return [];
  // [v4.8] Área desligada pela pessoa some; aviso sem área aparece sempre.
  const desligadas = new Set(
    (await listarAreasNotificacao())
      .filter((a) => !a.ativa && !a.clinica)
      .map((a) => a.chave),
  );
  return notificacoesDemo.filter(
    (n) =>
      !(n.area && desligadas.has(n.area)) &&
      (n.usuarioId === sessao.usuarioId ||
        (n.usuarioId === null &&
          n.papel !== null &&
          sessao.papeis.includes(n.papel)) ||
        sessao.papeis.includes("diretoria")),
  );
}

async function marcarNotificacaoLidaDemonstracao(id: string): Promise<void> {
  // Mesma regra da política `alterar` de 0007: só marca a notificação que a
  // pessoa pode ler (dela, do papel dela sem dono, ou qualquer uma na diretoria).
  const visiveis = await listarNotificacoesDemonstracao();
  const notificacao = visiveis.find((n) => n.id === id);
  if (notificacao) notificacao.lidaEm = new Date().toISOString();
}
