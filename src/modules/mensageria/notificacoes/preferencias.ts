import "server-only";
import { ErroRepositorio } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { obterSessao } from "@/lib/auth/sessao";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { criarClienteServico } from "@/lib/db/cliente-servico";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import type { Prioridade } from "@/lib/dados/tipos";
import {
  PREFERENCIAS_PADRAO,
  type AreaNotificacao,
  type PreferenciasNotificacao,
} from "./tipos";

/**
 * Preferências de notificação por pessoa (P18 item 3: "Preferências por
 * usuário"). O banco ainda não tem onde guardar isso, `perfil` (0002) não
 * tem coluna própria e uma tabela nova é migration, fora do que 0001 a
 * 0011 cobrem e fora do que esta sessão pode mexer (0012 a 0014 são de
 * outra trilha, em andamento). Por padrão os três canais extras (push,
 * WhatsApp interno, e-mail) vêm ligados: uma central que nasce calada não
 * avisa ninguém.
 *
 * Demonstração: guarda de verdade, em memória, só para esta tela ser
 * testável agora. Supabase: lê sempre o padrão e recusa gravar
 * (`funcao_pendente`) até existir uma coluna ou tabela real, documentado
 * aqui para quem acrescentar essa migration.
 */
export interface PreferenciasRepositorio {
  obter(usuarioId: string): Promise<PreferenciasNotificacao>;
  salvar(preferencias: PreferenciasNotificacao): Promise<void>;
}

const memoriaDemonstracao = new Map<string, PreferenciasNotificacao>();

/** Só para testes: volta a memória de demonstração ao estado vazio. */
export function reiniciarPreferenciasDemoParaTestes(): void {
  memoriaDemonstracao.clear();
}

const repositorioDemonstracao: PreferenciasRepositorio = {
  async obter(usuarioId) {
    return memoriaDemonstracao.get(usuarioId) ?? PREFERENCIAS_PADRAO(usuarioId);
  },
  async salvar(preferencias) {
    memoriaDemonstracao.set(preferencias.usuarioId, preferencias);
  },
};

const repositorioSupabase: PreferenciasRepositorio = {
  async obter(usuarioId) {
    return PREFERENCIAS_PADRAO(usuarioId);
  },
  async salvar() {
    throw new ErroRepositorio(
      "funcao_pendente",
      "preferências de notificação: falta coluna ou tabela no banco",
    );
  },
};

export function obterPreferenciasRepositorio(): PreferenciasRepositorio {
  return modoDados() === "demonstracao"
    ? repositorioDemonstracao
    : repositorioSupabase;
}

// --- [v4.8] Áreas que cada pessoa liga e desliga (PRD 6.7, migration 0078) ----

/** Frase da recusa do banco (`notificacao:area_nao_desliga`) e da demonstração. */
export const FRASE_AREA_NAO_DESLIGA =
  "Os alertas clínicos, de saúde e de freio ficam sempre ligados.";

export class ErroAreaNotificacao extends Error {}

/**
 * Áreas da demonstração: espelho do valor de `parametro.notificacao_areas`
 * que a 0078 grava. No Supabase a lista vem sempre do parâmetro.
 */
const AREAS_DEMONSTRACAO: (Omit<AreaNotificacao, "ativa"> & {
  /** Começos de link da área (o que `privado.notificacao_area` casa). */
  links: string[];
})[] = [
  {
    chave: "clinico",
    rotulo: "Alertas clínicos, de saúde e de freio",
    clinica: true,
    links: [
      "/alertas",
      "/alertas-clinicos",
      "/transferencias",
      "/conversas",
      "/agente",
      "/prenatal",
      "/ocorrencias",
      "/familias",
    ],
  },
  {
    chave: "assistencial",
    rotulo: "Assistencial",
    clinica: false,
    links: ["/evolucoes", "/minhas-evolucoes"],
  },
  {
    chave: "comercial",
    rotulo: "Comercial",
    clinica: false,
    links: [
      "/pipeline",
      "/sessoes-venda",
      "/sessoes",
      "/marketing",
      "/parceiros",
      "/medicos",
    ],
  },
  {
    chave: "financeiro",
    rotulo: "Financeiro",
    clinica: false,
    links: ["/financeiro", "/cobrancas", "/notas"],
  },
  {
    chave: "operacao",
    rotulo: "Operação",
    clinica: false,
    links: [
      "/radar",
      "/agenda",
      "/equipe",
      "/talentos",
      "/capacidade",
      "/hoje",
      "/minhas-familias",
      "/ofertas",
    ],
  },
  {
    chave: "pos_venda",
    rotulo: "Pós-venda",
    clinica: false,
    links: ["/pos-venda"],
  },
  {
    chave: "sistema",
    rotulo: "Sistema",
    clinica: false,
    links: ["/configuracoes", "/auditoria"],
  },
];

/**
 * Área de um aviso pelo começo do link, como `privado.notificacao_area`
 * (0078): o mais comprido vence, área clínica ganha, prioridade máxima e
 * link fora de qualquer área não têm área (nunca se desligam).
 */
function areaDoLinkDemonstracao(
  link: string,
  prioridade: Prioridade,
): string | null {
  if (prioridade === "maxima") return null;
  const casadas = AREAS_DEMONSTRACAO.flatMap((a) =>
    a.links
      .filter(
        (p) =>
          link === p || link.startsWith(`${p}/`) || link.startsWith(`${p}?`),
      )
      .map((p) => ({ chave: a.chave, clinica: a.clinica, tamanho: p.length })),
  );
  if (casadas.length === 0 || casadas.some((c) => c.clinica)) return null;
  return casadas.sort((a, b) => b.tamanho - a.tamanho)[0]!.chave;
}

/**
 * usuarioId -> áreas desligadas. Em globalThis, como a loja de demonstração:
 * a ação que grava e a página que lê precisam enxergar o mesmo estado, e ele
 * tem de sobreviver à recarga de módulo do `next dev`.
 */
const desligadasDemo = ((
  globalThis as unknown as Record<string, Map<string, Set<string>> | undefined>
).__kraamzorgAreasDesligadas ??= new Map<string, Set<string>>());

/** Só para testes: volta as áreas da demonstração ao estado inicial. */
export function reiniciarAreasDemoParaTestes(): void {
  desligadasDemo.clear();
}

/** O que `api.minhas_preferencias_notificacao` devolve, conferido campo a campo. */
export function areasDoBanco(valor: unknown): AreaNotificacao[] {
  if (!Array.isArray(valor)) return [];
  return valor.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const r = item as Record<string, unknown>;
    if (typeof r.chave !== "string" || r.chave === "") return [];
    // Falha para o lado seguro: o que não for claramente comum é clínico.
    const clinica = r.clinica !== false;
    return [
      {
        chave: r.chave,
        rotulo: typeof r.rotulo === "string" ? r.rotulo : r.chave,
        clinica,
        ativa: clinica || r.ativa !== false,
      },
    ];
  });
}

/** As áreas de notificação de quem está logado, com o que está ligado. */
export async function listarAreasNotificacao(): Promise<AreaNotificacao[]> {
  if (modoDados() === "demonstracao") {
    const sessao = await obterSessao();
    if (!sessao) return [];
    const desligadas = desligadasDemo.get(sessao.usuarioId);
    return AREAS_DEMONSTRACAO.map((a) => ({
      ...a,
      ativa: a.clinica || !desligadas?.has(a.chave),
    }));
  }
  const cliente = await criarClienteServidor();
  return areasDoBanco(
    await rpcPendente(cliente, "minhas_preferencias_notificacao", {}),
  );
}

/**
 * Liga ou desliga uma área para quem está logado. Área clínica não se
 * desliga: o banco recusa (gatilho `guardar` da 0078) e aqui vira
 * `ErroAreaNotificacao`, com a frase pronta para a tela.
 */
export async function definirAreaNotificacao(
  area: string,
  ativa: boolean,
): Promise<void> {
  if (modoDados() === "demonstracao") {
    const sessao = await obterSessao();
    if (!sessao) throw new ErroRepositorio("sem_permissao", "sem sessão");
    const alvo = AREAS_DEMONSTRACAO.find((a) => a.chave === area);
    if (!alvo) throw new ErroAreaNotificacao("Essa área não existe.");
    if (alvo.clinica && !ativa)
      throw new ErroAreaNotificacao(FRASE_AREA_NAO_DESLIGA);
    const desligadas =
      desligadasDemo.get(sessao.usuarioId) ?? new Set<string>();
    if (ativa) desligadas.delete(area);
    else desligadas.add(area);
    desligadasDemo.set(sessao.usuarioId, desligadas);
    return;
  }
  const cliente = await criarClienteServidor();
  try {
    await rpcPendente(cliente, "definir_preferencia_notificacao", {
      p_area: area,
      p_ativa: ativa,
    });
  } catch (erro) {
    const texto = erro instanceof Error ? erro.message : "";
    if (texto.includes("area_nao_desliga"))
      throw new ErroAreaNotificacao(FRASE_AREA_NAO_DESLIGA);
    if (texto.includes("area_inexistente"))
      throw new ErroAreaNotificacao(
        "Essa área não existe mais. Atualize a tela.",
      );
    throw erro;
  }
}

/**
 * A área está ligada para esta pessoa? Usada pela rota interna de despacho
 * (sem sessão, por isso o cliente de serviço e `public.notificacao_area_ligada`).
 * Sem área, ou se a consulta falhar, responde ligado: na dúvida o aviso sai.
 */
export async function areaLigadaPara(
  usuarioId: string,
  area: string | null | undefined,
): Promise<boolean> {
  if (!area) return true;
  if (modoDados() === "demonstracao") {
    const alvo = AREAS_DEMONSTRACAO.find((a) => a.chave === area);
    if (!alvo || alvo.clinica) return true;
    return !desligadasDemo.get(usuarioId)?.has(area);
  }
  try {
    const cliente = criarClienteServico("rotas_internas") as unknown as {
      rpc(
        nome: string,
        args: Record<string, unknown>,
      ): PromiseLike<{ data: unknown; error: unknown }>;
    };
    const { data, error } = await cliente.rpc("notificacao_area_ligada", {
      p_usuario_id: usuarioId,
      p_area: area,
    });
    return error ? true : data !== false;
  } catch {
    return true;
  }
}

/**
 * O aviso sai para esta pessoa? Ponto único da preferência por área no
 * despacho de push, WhatsApp interno e e-mail (R6b, ação 46). A área vem
 * pronta (`area`) ou sai do `link`, no banco, do mesmo jeito do gatilho da
 * 0078; nenhuma chave de área mora fora do banco. Sem área, sem link ou se a
 * consulta falhar, sai: o alerta clínico, de saúde e de freio nunca se
 * desliga, e na dúvida o aviso chega.
 */
export async function avisoLigadoPara(
  usuarioId: string,
  aviso: {
    area?: string | null;
    link?: string | null;
    prioridade?: Prioridade;
  },
): Promise<boolean> {
  const prioridade = aviso.prioridade ?? "normal";
  // Prioridade máxima nunca se desliga, venha o aviso com área ou com link.
  if (prioridade === "maxima") return true;
  if (aviso.area) return areaLigadaPara(usuarioId, aviso.area);
  if (!aviso.link) return true;
  if (modoDados() === "demonstracao") {
    return areaLigadaPara(
      usuarioId,
      areaDoLinkDemonstracao(aviso.link, prioridade),
    );
  }
  try {
    const cliente = criarClienteServico("rotas_internas") as unknown as {
      rpc(
        nome: string,
        args: Record<string, unknown>,
      ): PromiseLike<{ data: unknown; error: unknown }>;
    };
    const { data, error } = await cliente.rpc("notificacao_ligada_por_link", {
      p_usuario_id: usuarioId,
      p_link: aviso.link,
      p_prioridade: prioridade,
    });
    return error ? true : data !== false;
  } catch {
    return true;
  }
}
