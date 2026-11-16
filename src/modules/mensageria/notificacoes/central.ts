import "server-only";
import { obterSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { modoDados } from "@/lib/dados/modo";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { listarAreasNotificacao } from "./preferencias";
import type {
  AvisoCentral,
  CentralNotificacoes,
  NotificacaoInterna,
} from "./tipos";

/**
 * Central de notificação (PRD 6.7 e item 3 do P18; R6b, ações 36 e 46). A
 * lista e o "lido" são por pessoa: `api.minhas_notificacoes` (0081) devolve
 * só o que é endereçado a quem chama (dele, ou do papel dele), sem as áreas
 * que ele desligou, e `api.marcar_notificacoes_lidas` marca só para ele. A
 * coluna `lida_em` é da linha e não serve para isso: o aviso do papel
 * coordenação ficaria lido para todas quando uma abrisse.
 *
 * Quem cria a notificação é o sistema (as automações do banco, P20, e as
 * funções de `api`), nunca a tela. O sino das cascas e a tela
 * `/mais/notificacoes` leem por aqui.
 */
const PRIORIDADES = new Set(["normal", "alta", "maxima"]);

/** O que `api.minhas_notificacoes` devolve, conferido campo a campo. */
export function centralDoBanco(valor: unknown): CentralNotificacoes {
  const bruto = (valor ?? {}) as Record<string, unknown>;
  const lista = Array.isArray(bruto.avisos) ? bruto.avisos : [];
  const avisos = lista.flatMap((item): AvisoCentral[] => {
    if (!item || typeof item !== "object") return [];
    const r = item as Record<string, unknown>;
    if (typeof r.id !== "string" || typeof r.titulo !== "string") return [];
    if (typeof r.criado_em !== "string") return [];
    return [
      {
        id: r.id,
        prioridade: PRIORIDADES.has(String(r.prioridade))
          ? (r.prioridade as AvisoCentral["prioridade"])
          : "normal",
        titulo: r.titulo,
        link: typeof r.link === "string" ? r.link : null,
        area: typeof r.area === "string" ? r.area : null,
        lida: r.lida === true,
        criadaEm: r.criado_em,
      },
    ];
  });
  const naoLidas =
    typeof bruto.nao_lidas === "number" && bruto.nao_lidas >= 0
      ? Math.floor(bruto.nao_lidas)
      : avisos.filter((a) => !a.lida).length;
  return { naoLidas, avisos };
}

/** Os avisos de quem está logado e quantos ainda não foram lidos por ele. */
export async function lerCentral(): Promise<CentralNotificacoes> {
  if (modoDados() === "demonstracao") return lerCentralDemonstracao();
  const cliente = await criarClienteServidor();
  return centralDoBanco(await rpcPendente(cliente, "minhas_notificacoes", {}));
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Marca como lidos, só para quem está logado, os avisos pedidos (sem lista,
 * todos os da central). Aviso que não é dele o banco ignora.
 */
export async function marcarNotificacoesLidas(ids?: string[]): Promise<void> {
  if (modoDados() === "demonstracao") {
    return marcarLidasDemonstracao(ids);
  }
  // O banco recebe uuid[]: id velho ou adulterado (não uuid) é descartado aqui,
  // senão o 22P02 derrubaria a chamada inteira. Lista pedida que sobra vazia
  // não marca nada (nunca vira "todas").
  const validos = ids?.filter((id) => UUID.test(id));
  if (validos && validos.length === 0) return;
  const cliente = await criarClienteServidor();
  await rpcPendente(cliente, "marcar_notificacoes_lidas", {
    p_ids: validos ?? null,
  });
}

// --- Demonstração: sem tabela na loja da fundação (LojaDemonstracao não tem
// `notificacao`), guarda em memória própria deste módulo, com a mesma regra
// do banco: o aviso é de quem é endereçado, o lido é por pessoa. -----------

// Em globalThis, como a loja de demonstração: sobrevive à recarga de módulo do
// `next dev` e é o mesmo estado para a página e para a rota interna.
const HORA = 3_600_000;
const notificacoesDemo = ((
  globalThis as unknown as Record<string, NotificacaoInterna[] | undefined>
).__kraamzorgNotificacoesDemo ??=
  // Avisos fictícios para a central mostrar o efeito de desligar uma área e o
  // de marcar como lido. O clínico vai sem área: nunca some.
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
        "coordenacao",
        "normal",
        "Evolução entregue para a sua revisão",
        "/evolucoes",
        "assistencial",
        2,
      ],
      [
        "enfermeira",
        "normal",
        "Evolução aprovada. Já pode enviar ao médico.",
        "/minhas-evolucoes",
        "assistencial",
        3,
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
      // A diretoria também abre o sino com avisos (R6).
      [
        "diretoria",
        "normal",
        "Check-in da data provável do parto para conferir",
        "/radar",
        "operacao",
        4,
      ],
      [
        "diretoria",
        "normal",
        "Pagamento confirmado antes da assinatura do contrato",
        "/pipeline",
        "comercial",
        7,
      ],
      [
        "diretoria",
        "normal",
        "Nota fiscal emitida",
        "/cobrancas",
        "financeiro",
        20,
      ],
      [
        "diretoria",
        "normal",
        "Nova resposta da pesquisa",
        "/pos-venda",
        "pos_venda",
        30,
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
      lidoPor: [],
    }),
  ));

/** Só para testes: repõe o estado da central de demonstração. */
export function reiniciarNotificacoesDemoParaTestes(): void {
  notificacoesDemo.length = 0;
}

/** Só para testes: as notificações de demonstração como foram gravadas (com o corpo e os canais). */
export function notificacoesDemoParaTestes(): NotificacaoInterna[] {
  return [...notificacoesDemo];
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
    lidoPor: [],
  };
  notificacoesDemo.unshift(registro);
  return registro;
}

/**
 * Os avisos que são da pessoa (dela, ou do papel dela, sem dono), sem as
 * áreas que ela desligou, do mais novo para o mais antigo. Mesma regra de
 * `privado.notificacoes_da_pessoa` (0081); a diretoria não lê tudo aqui.
 */
async function avisosDaPessoaDemonstracao(): Promise<{
  usuarioId: string;
  avisos: NotificacaoInterna[];
} | null> {
  const sessao = await obterSessao();
  if (!sessao) return null;
  const desligadas = new Set(
    (await listarAreasNotificacao())
      .filter((a) => !a.ativa && !a.clinica)
      .map((a) => a.chave),
  );
  const avisos = notificacoesDemo
    .filter(
      (n) =>
        !(n.area && desligadas.has(n.area)) &&
        (n.usuarioId === sessao.usuarioId ||
          (n.usuarioId === null &&
            n.papel !== null &&
            sessao.papeis.includes(n.papel))),
    )
    .sort((a, b) => b.criadaEm.localeCompare(a.criadaEm));
  return { usuarioId: sessao.usuarioId, avisos };
}

async function lerCentralDemonstracao(): Promise<CentralNotificacoes> {
  const da = await avisosDaPessoaDemonstracao();
  if (!da) return { naoLidas: 0, avisos: [] };
  const avisos = da.avisos.map((n): AvisoCentral => ({
    id: n.id,
    prioridade: n.prioridade,
    titulo: n.titulo,
    link: n.link,
    area: n.area ?? null,
    lida: n.lidoPor?.includes(da.usuarioId) ?? false,
    criadaEm: n.criadaEm,
  }));
  return { naoLidas: avisos.filter((a) => !a.lida).length, avisos };
}

async function marcarLidasDemonstracao(ids?: string[]): Promise<void> {
  const da = await avisosDaPessoaDemonstracao();
  if (!da) return;
  for (const n of da.avisos) {
    if (ids && !ids.includes(n.id)) continue;
    n.lidoPor ??= [];
    if (!n.lidoPor.includes(da.usuarioId)) n.lidoPor.push(da.usuarioId);
  }
}
