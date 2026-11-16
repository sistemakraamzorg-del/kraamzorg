import "server-only";
import { obterSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { traduzirErroBanco } from "@/lib/dados/erros";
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
 * [v4.8] Quem mostra a lista é a tela `/mais/notificacoes` ("Avisos
 * recentes"). O sino no cabeçalho da casca continua por fazer.
 */
export async function listarNotificacoes(): Promise<NotificacaoInterna[]> {
  if (modoDados() === "demonstracao") {
    return listarNotificacoesDemonstracao();
  }
  // [v4.8] Select direto, com a RLS de `notificacao` (0007). As áreas que a
  // pessoa desligou saem no próprio filtro, antes do limite; aviso sem área
  // (alerta clínico, saúde, freio, prioridade máxima) vem sempre. Se a lista
  // de áreas não vier (0078 ainda não aplicada), nada é escondido.
  const desligadas = (await listarAreasNotificacao().catch(() => []))
    .filter((a) => !a.ativa && !a.clinica && /^[a-z0-9_]+$/.test(a.chave))
    .map((a) => a.chave);
  const cliente = await criarClienteServidor();
  let consulta = cliente
    .from("notificacao")
    .select(
      "id, usuario_id, papel, prioridade, titulo, corpo, link, canais, lida_em, criado_em",
    );
  if (desligadas.length > 0) {
    consulta = consulta.or(
      `area.is.null,area.not.in.(${desligadas.join(",")})`,
    );
  }
  const resposta = await consulta
    .order("criado_em", { ascending: false })
    .limit(50);
  if (resposta.error)
    throw traduzirErroBanco(resposta.error, "listar notificações");
  return resposta.data.map((n) => ({
    id: n.id,
    usuarioId: n.usuario_id,
    papel: n.papel,
    prioridade: n.prioridade,
    titulo: n.titulo,
    corpo: n.corpo,
    link: n.link,
    canais: n.canais as CanalNotificacao[],
    lidaEm: n.lida_em,
    criadaEm: n.criado_em,
  }));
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

// Em globalThis, como a loja de demonstração: sobrevive à recarga de módulo do
// `next dev` e é o mesmo estado para a página e para a rota interna.
const HORA = 3_600_000;
const notificacoesDemo = ((
  globalThis as unknown as Record<string, NotificacaoInterna[] | undefined>
).__kraamzorgNotificacoesDemo ??=
  // Avisos fictícios, um por área, para a tela Notificações mostrar o efeito
  // de desligar uma área. O clínico vai sem área: nunca some.
  (
    [
      [
        "coordenacao",
        "alta",
        "Alerta clínico aguardando conduta",
        "/alertas-clinicos",
        null,
        1,
      ],
      [
        "financeiro",
        "normal",
        "Cobrança vencida há 3 dias",
        "/cobrancas",
        "financeiro",
        5,
      ],
      [
        "comercial",
        "normal",
        "Proposta aguardando retorno",
        "/pipeline",
        "comercial",
        9,
      ],
      [
        "coordenacao",
        "normal",
        "Nascimento previsto para esta semana",
        "/radar",
        "operacao",
        26,
      ],
      [
        "coordenacao",
        "normal",
        "Nova resposta da pesquisa",
        "/pos-venda",
        "pos_venda",
        50,
      ],
    ] as const
  ).map(
    (
      [papel, prioridade, titulo, link, area, horasAtras],
      i,
    ): NotificacaoInterna => ({
      id: `demo-aviso-${i + 1}`,
      usuarioId: null,
      papel,
      prioridade,
      titulo,
      corpo: null,
      link,
      canais: ["app"],
      lidaEm: null,
      criadaEm: new Date(Date.now() - horasAtras * HORA).toISOString(),
      area,
    }),
  ));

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
