import type { Papel } from "@/lib/auth/papeis";

/**
 * Registro único da navegação por papel (PRD 20.4, DESIGN.md seção 6,
 * protótipo comercial-*.html e coordenacao-*.html).
 *
 * - Celular e tablet: abas inferiores, 4 ou 5 itens por papel, na ordem do
 *   PRD 20.4. A última é "Mais", que abre o resto do que o papel pode ver.
 * - Computador: barra lateral com os grupos do PRD 20.4, sempre nesta
 *   ordem: Comercial, Operação, Experiência, Gestão, Sistema. Cada papel
 *   só vê o que pode abrir.
 * - A mesma lista decide o acesso: o proxy (src/proxy.ts) manda para o
 *   início quem abre uma rota que a navegação do papel não tem. Isto é
 *   conforto de tela; a defesa é a RLS do banco (PRD 13).
 *
 * Este arquivo não importa React nem ícone: o proxy roda antes da tela e
 * precisa dele leve. O ícone de cada rota vai por nome
 * (src/components/shell/icones-navegacao.tsx).
 *
 * Cada rota tem um dono (o prompt do PROMPTS.md que preenche a tela). Um
 * módulo novo acrescenta a rota aqui e em NAVEGACAO, e nada mais da casca.
 */

export type GrupoLateral =
  "Comercial" | "Operação" | "Experiência" | "Gestão" | "Sistema";

export const ORDEM_GRUPOS: readonly GrupoLateral[] = [
  "Comercial",
  "Operação",
  "Experiência",
  "Gestão",
  "Sistema",
];

export type NomeIcone =
  | "inicio"
  | "pipeline"
  | "familias"
  | "conversas"
  | "transferencias"
  | "agente"
  | "tarefas"
  | "configuracoes"
  | "equipe"
  | "sessoes"
  | "sessoesVenda"
  | "radar"
  | "prenatal"
  | "agenda"
  | "cobrancas"
  | "notas"
  | "evolucoes"
  | "ocorrencias"
  | "posVenda"
  | "financeiro"
  | "capacidade"
  | "painel"
  | "alertas"
  | "perfil"
  | "marketing"
  | "copiloto"
  | "parceiros"
  | "medicos"
  | "portalFamilia"
  | "tarefasEquipe"
  | "manuais"
  | "talentos"
  | "treinamentos"
  | "auditoria"
  | "solicitacoes"
  | "mais";

export interface Rota {
  /** Caminho da rota; subcaminhos (ex: /familias/[id]) herdam o acesso. */
  caminho: string;
  rotulo: string;
  icone: NomeIcone;
  /** Prompt do PROMPTS.md que preenche a tela. */
  dono: string;
  /** Casca que a rota usa: painel (app) ou portal da enfermeira. */
  casca: "app" | "enfermeira";
}

export const ROTAS = {
  inicio: {
    caminho: "/inicio",
    rotulo: "Início",
    icone: "inicio",
    dono: "P18 e P27",
    casca: "app",
  },
  pipeline: {
    caminho: "/pipeline",
    rotulo: "Vendas",
    icone: "pipeline",
    dono: "P15",
    casca: "app",
  },
  familias: {
    caminho: "/familias",
    // [v4.8] D-27: a aba da equipe se chama "Clientes"; a rota não muda.
    rotulo: "Clientes",
    icone: "familias",
    dono: "P16",
    casca: "app",
  },
  conversas: {
    caminho: "/conversas",
    rotulo: "Conversas",
    icone: "conversas",
    dono: "P27",
    casca: "app",
  },
  transferencias: {
    caminho: "/transferencias",
    rotulo: "Transferências",
    icone: "transferencias",
    dono: "P27",
    casca: "app",
  },
  agente: {
    caminho: "/agente",
    rotulo: "Isadora",
    icone: "agente",
    dono: "P27",
    casca: "app",
  },
  // Consultas da Isadora à equipe sem transferir a conversa (PRD 11.14):
  // quem responde é comercial, coordenação ou diretoria (api.consultas_equipe).
  perguntasIsadora: {
    caminho: "/perguntas-isadora",
    rotulo: "Perguntas da Isadora",
    icone: "agente",
    dono: "P25b e R14",
    casca: "app",
  },
  tarefas: {
    caminho: "/tarefas",
    rotulo: "Tarefas",
    icone: "tarefas",
    dono: "P18",
    casca: "app",
  },
  configuracoes: {
    caminho: "/configuracoes",
    rotulo: "Configurações",
    icone: "configuracoes",
    dono: "P13",
    casca: "app",
  },
  equipe: {
    caminho: "/equipe",
    rotulo: "Equipe",
    icone: "equipe",
    dono: "P37",
    casca: "app",
  },
  sessoes: {
    caminho: "/sessoes",
    rotulo: "Acessos ao sistema",
    icone: "sessoes",
    dono: "P07",
    casca: "app",
  },
  sessoesVenda: {
    caminho: "/sessoes-venda",
    rotulo: "Reuniões",
    icone: "sessoesVenda",
    dono: "P29",
    casca: "app",
  },
  radar: {
    caminho: "/radar",
    rotulo: "Radar",
    icone: "radar",
    dono: "P36",
    casca: "app",
  },
  prenatal: {
    caminho: "/prenatal",
    rotulo: "Pré-natal",
    icone: "prenatal",
    dono: "P35",
    casca: "app",
  },
  agenda: {
    caminho: "/agenda",
    rotulo: "Agenda",
    icone: "agenda",
    dono: "P37",
    casca: "app",
  },
  cobrancas: {
    caminho: "/cobrancas",
    rotulo: "Cobranças",
    icone: "cobrancas",
    dono: "P32",
    casca: "app",
  },
  notas: {
    caminho: "/notas",
    rotulo: "Notas fiscais",
    icone: "notas",
    dono: "P43",
    casca: "app",
  },
  evolucoes: {
    caminho: "/evolucoes",
    rotulo: "Evoluções",
    icone: "evolucoes",
    dono: "P41",
    casca: "app",
  },
  ocorrencias: {
    caminho: "/ocorrencias",
    rotulo: "Ocorrências",
    icone: "ocorrencias",
    dono: "P42",
    casca: "app",
  },
  posVenda: {
    caminho: "/pos-venda",
    rotulo: "Pós-venda",
    icone: "posVenda",
    dono: "P42",
    casca: "app",
  },
  financeiro: {
    caminho: "/financeiro",
    rotulo: "Financeiro",
    icone: "financeiro",
    dono: "P46",
    casca: "app",
  },
  capacidade: {
    caminho: "/capacidade",
    rotulo: "Capacidade",
    icone: "capacidade",
    dono: "P45",
    casca: "app",
  },
  painel: {
    caminho: "/painel",
    rotulo: "Resultados",
    icone: "painel",
    dono: "P52",
    casca: "app",
  },
  marketing: {
    caminho: "/marketing",
    rotulo: "Marketing",
    icone: "marketing",
    dono: "P47",
    casca: "app",
  },
  copiloto: {
    caminho: "/copiloto",
    rotulo: "Copiloto",
    icone: "copiloto",
    dono: "P48",
    casca: "app",
  },
  portalFamilia: {
    caminho: "/portal-familia",
    rotulo: "Portal da família",
    icone: "portalFamilia",
    dono: "P49",
    casca: "app",
  },
  parceiros: {
    caminho: "/parceiros",
    rotulo: "Parceiros médicos",
    icone: "parceiros",
    dono: "P50",
    casca: "app",
  },
  medicos: {
    caminho: "/medicos",
    rotulo: "Médicos",
    icone: "medicos",
    dono: "P50 e Auditoria 2 (0064)",
    casca: "app",
  },
  tarefasEquipe: {
    caminho: "/tarefas-equipe",
    rotulo: "Tarefas da equipe",
    icone: "tarefasEquipe",
    dono: "P51",
    casca: "app",
  },
  manuais: {
    caminho: "/manuais",
    rotulo: "Manuais",
    icone: "manuais",
    dono: "P51",
    casca: "app",
  },
  talentos: {
    caminho: "/talentos",
    rotulo: "Banco de talentos",
    icone: "talentos",
    dono: "P51",
    casca: "app",
  },
  treinamentos: {
    caminho: "/treinamentos",
    rotulo: "Treinamentos",
    icone: "treinamentos",
    dono: "P51",
    casca: "enfermeira",
  },
  auditoria: {
    caminho: "/auditoria",
    rotulo: "Registro de auditoria",
    icone: "auditoria",
    dono: "P07 e Auditoria 2 S-06",
    casca: "app",
  },
  // [v4.8, R6c] Caixa de solicitações do suporte (ação 59): mora dentro de Mais.
  solicitacoes: {
    caminho: "/mais/solicitacoes",
    rotulo: "Solicitações",
    icone: "solicitacoes",
    dono: "P10 e R6c (ação 59)",
    casca: "app",
  },
  mais: {
    caminho: "/mais",
    rotulo: "Mais",
    icone: "mais",
    dono: "P10",
    casca: "app",
  },
  hoje: {
    caminho: "/hoje",
    rotulo: "Hoje",
    icone: "inicio",
    dono: "P38",
    casca: "enfermeira",
  },
  minhasFamilias: {
    caminho: "/minhas-familias",
    rotulo: "Famílias",
    icone: "familias",
    dono: "P38",
    casca: "enfermeira",
  },
  alertas: {
    caminho: "/alertas",
    rotulo: "Alertas",
    icone: "alertas",
    dono: "P40",
    casca: "enfermeira",
  },
  alertasClinicos: {
    caminho: "/alertas-clinicos",
    rotulo: "Alertas clínicos",
    icone: "alertas",
    dono: "P40",
    casca: "app",
  },
  perfil: {
    caminho: "/perfil",
    rotulo: "Perfil",
    icone: "perfil",
    dono: "P38",
    casca: "enfermeira",
  },
  minhasEvolucoes: {
    caminho: "/minhas-evolucoes",
    rotulo: "Evoluções",
    icone: "evolucoes",
    dono: "P41",
    casca: "enfermeira",
  },
  minhasAvaliacoes: {
    caminho: "/minhas-avaliacoes",
    rotulo: "Minhas avaliações",
    icone: "posVenda",
    dono: "P42",
    casca: "enfermeira",
  },
  ofertas: {
    caminho: "/ofertas",
    rotulo: "Ofertas",
    icone: "tarefas",
    dono: "P36",
    casca: "enfermeira",
  },
} as const satisfies Record<string, Rota>;

export type IdRota = keyof typeof ROTAS;

export interface NavegacaoPapel {
  /** Abas inferiores do celular, na ordem do PRD 20.4. */
  abas: readonly IdRota[];
  /** Grupos da barra lateral do computador (só os que o papel tem). */
  grupos: readonly { titulo: GrupoLateral; itens: readonly IdRota[] }[];
  /**
   * Telas que o papel abre sem que apareçam nas abas nem na barra lateral:
   * chegam por um cartão de outra tela (ex: as ofertas de designação, que o
   * Hoje da enfermeira, P38, aponta).
   */
  ocultas?: readonly IdRota[];
  /** Tela de entrada do papel depois do login. */
  inicio: IdRota;
}

/**
 * A fila de transferências mora dentro das conversas desde 30/09 (filtro
 * "Esperando alguém"; pedido do dono). O item saiu da barra lateral e o
 * número foi para o contador de Conversas, mas a rota `/transferencias`
 * continua aberta para quem já podia abri-la: ela leva para a lista com o
 * filtro, e as ações de transferência seguem checando esse acesso.
 */
const TRANSFERENCIAS_DENTRO_DAS_CONVERSAS: readonly IdRota[] = [
  "transferencias",
];

export const NAVEGACAO: Record<Papel, NavegacaoPapel> = {
  comercial: {
    abas: ["inicio", "pipeline", "conversas", "familias", "mais"],
    grupos: [
      {
        titulo: "Comercial",
        itens: [
          "inicio",
          "pipeline",
          "conversas",
          "sessoesVenda",
          "familias",
          "tarefas",
          "copiloto",
          "parceiros",
          "medicos",
          "portalFamilia",
        ],
      },
      {
        titulo: "Sistema",
        itens: ["agente", "perguntasIsadora", "manuais", "solicitacoes"],
      },
    ],
    ocultas: TRANSFERENCIAS_DENTRO_DAS_CONVERSAS,
    inicio: "inicio",
  },
  coordenacao: {
    abas: ["inicio", "radar", "agenda", "familias", "mais"],
    grupos: [
      {
        titulo: "Operação",
        // P29: a coordenação conduz a conversa de orientação e cuida da
        // gravação; a agenda das sessões fica com ela também (PRD 13).
        itens: [
          "inicio",
          "radar",
          "agenda",
          "equipe",
          "prenatal",
          "medicos",
          "sessoesVenda",
          "tarefas",
          "tarefasEquipe",
          "alertasClinicos",
          "evolucoes",
          "ocorrencias",
          "capacidade",
          "talentos",
        ],
      },
      {
        titulo: "Experiência",
        itens: [
          "familias",
          "conversas",
          "perguntasIsadora",
          "posVenda",
          "portalFamilia",
        ],
      },
      {
        titulo: "Sistema",
        itens: ["configuracoes", "manuais", "solicitacoes"],
      },
    ],
    ocultas: TRANSFERENCIAS_DENTRO_DAS_CONVERSAS,
    inicio: "inicio",
  },
  financeiro: {
    abas: ["inicio", "cobrancas", "notas", "mais"],
    grupos: [
      { titulo: "Comercial", itens: ["familias"] },
      {
        titulo: "Gestão",
        itens: [
          "inicio",
          "financeiro",
          "cobrancas",
          "notas",
          "tarefas",
          "marketing",
        ],
      },
      { titulo: "Sistema", itens: ["manuais", "solicitacoes"] },
    ],
    inicio: "inicio",
  },
  marketing: {
    abas: ["inicio", "mais"],
    grupos: [
      { titulo: "Gestão", itens: ["inicio", "marketing"] },
      { titulo: "Sistema", itens: ["manuais", "solicitacoes"] },
    ],
    inicio: "inicio",
  },
  diretoria: {
    abas: ["inicio", "pipeline", "radar", "financeiro", "mais"],
    grupos: [
      {
        titulo: "Comercial",
        itens: [
          "inicio",
          "pipeline",
          "conversas",
          "sessoesVenda",
          "familias",
          "tarefas",
          "copiloto",
          "parceiros",
          "medicos",
          "portalFamilia",
        ],
      },
      {
        titulo: "Operação",
        itens: [
          "radar",
          "agenda",
          "equipe",
          "prenatal",
          "alertasClinicos",
          "evolucoes",
          "ocorrencias",
          "capacidade",
          "tarefasEquipe",
          "talentos",
        ],
      },
      {
        titulo: "Experiência",
        itens: ["posVenda"],
      },
      {
        titulo: "Gestão",
        itens: ["painel", "financeiro", "cobrancas", "notas", "marketing"],
      },
      {
        titulo: "Sistema",
        itens: [
          "agente",
          "perguntasIsadora",
          "configuracoes",
          "sessoes",
          "auditoria",
          "manuais",
          "solicitacoes",
        ],
      },
    ],
    ocultas: TRANSFERENCIAS_DENTRO_DAS_CONVERSAS,
    inicio: "inicio",
  },
  // Auditoria 2 item 51: só a fila de notas e o guia de emissão (/notas/guia,
  // dentro de "notas"). Nada de família, conversa ou financeiro geral.
  // [v4.8, R6c] A aba Mais leva à caixa de solicitações (T-21).
  contadora: {
    abas: ["inicio", "notas", "mais"],
    grupos: [
      { titulo: "Gestão", itens: ["inicio", "notas"] },
      { titulo: "Sistema", itens: ["solicitacoes"] },
    ],
    inicio: "inicio",
  },
  enfermeira: {
    abas: ["hoje", "minhasFamilias", "alertas", "perfil"],
    grupos: [],
    ocultas: [
      "ofertas",
      "minhasEvolucoes",
      "minhasAvaliacoes",
      "treinamentos",
      "manuais",
      "solicitacoes",
    ],
    inicio: "hoje",
  },
};

/**
 * Ordem de precedência quando a pessoa tem mais de um papel (o Leonardo tem
 * diretoria, comercial e financeiro; a Edilaine, diretoria e coordenação).
 * As abas do celular são as do primeiro papel desta lista; a barra lateral
 * junta os itens de todos.
 */
const PRECEDENCIA: readonly Papel[] = [
  "diretoria",
  "coordenacao",
  "comercial",
  "financeiro",
  "marketing",
  "contadora",
  "enfermeira",
];

export function papelPrincipal(papeis: readonly Papel[]): Papel | null {
  return PRECEDENCIA.find((papel) => papeis.includes(papel)) ?? null;
}

/** Portal da enfermeira só para quem não tem outro papel. */
export function cascaDoUsuario(papeis: readonly Papel[]): "app" | "enfermeira" {
  return papelPrincipal(papeis) === "enfermeira" ? "enfermeira" : "app";
}

export interface ItemNavegacao {
  id: IdRota;
  caminho: string;
  rotulo: string;
  icone: NomeIcone;
}

function item(id: IdRota): ItemNavegacao {
  const rota = ROTAS[id];
  return { id, caminho: rota.caminho, rotulo: rota.rotulo, icone: rota.icone };
}

/** Abas inferiores de quem tem estes papéis. */
export function abasDe(papeis: readonly Papel[]): ItemNavegacao[] {
  const principal = papelPrincipal(papeis);
  return principal ? NAVEGACAO[principal].abas.map(item) : [];
}

/** Grupos da barra lateral, na ordem fixa, juntando os papéis sem repetir item. */
export function gruposDe(
  papeis: readonly Papel[],
): { titulo: GrupoLateral; itens: ItemNavegacao[] }[] {
  const principal = papelPrincipal(papeis);
  const ordenados = principal
    ? [principal, ...papeis.filter((papel) => papel !== principal)]
    : [];
  const vistos = new Set<IdRota>();
  const porGrupo = new Map<GrupoLateral, IdRota[]>();

  for (const papel of ordenados) {
    for (const grupo of NAVEGACAO[papel].grupos) {
      const lista = porGrupo.get(grupo.titulo) ?? [];
      for (const id of grupo.itens) {
        if (vistos.has(id)) continue;
        vistos.add(id);
        lista.push(id);
      }
      porGrupo.set(grupo.titulo, lista);
    }
  }

  // [v4.8] PRD 13, reunião de 10/11 (ação 43): quem soma o papel de
  // enfermeira a outro papel fica na casca do app, e o papel de enfermeira
  // não tem grupo na barra lateral. Sem este bloco a pessoa só chegaria ao
  // atendimento digitando o endereço. Entra só o Hoje, que leva às visitas:
  // "Famílias" do portal repetiria o rótulo de outro item do menu.
  if (principal !== "enfermeira" && papeis.includes("enfermeira")) {
    porGrupo.set("Operação", [...(porGrupo.get("Operação") ?? []), "hoje"]);
  }

  return ORDEM_GRUPOS.filter(
    (titulo) => (porGrupo.get(titulo) ?? []).length > 0,
  ).map((titulo) => ({
    titulo,
    itens: (porGrupo.get(titulo) ?? []).map(item),
  }));
}

/** O que a aba "Mais" mostra: tudo da barra lateral que não está nas abas. */
export function gruposDoMais(
  papeis: readonly Papel[],
): { titulo: GrupoLateral; itens: ItemNavegacao[] }[] {
  const nasAbas = new Set(abasDe(papeis).map((aba) => aba.id));
  return gruposDe(papeis)
    .map((grupo) => ({
      titulo: grupo.titulo,
      itens: grupo.itens.filter((it) => !nasAbas.has(it.id)),
    }))
    .filter((grupo) => grupo.itens.length > 0);
}

/** Caminho da tela de entrada de quem tem estes papéis. */
export function caminhoInicial(papeis: readonly Papel[]): string {
  const principal = papelPrincipal(papeis);
  return principal ? ROTAS[NAVEGACAO[principal].inicio].caminho : "/entrar";
}

/** Todas as rotas que estes papéis podem abrir (abas e barra lateral). */
export function rotasPermitidas(papeis: readonly Papel[]): Set<IdRota> {
  const ids = new Set<IdRota>();
  for (const papel of papeis) {
    NAVEGACAO[papel].abas.forEach((id) => ids.add(id));
    NAVEGACAO[papel].ocultas?.forEach((id) => ids.add(id));
    NAVEGACAO[papel].grupos.forEach((grupo) =>
      grupo.itens.forEach((id) => ids.add(id)),
    );
  }
  return ids;
}

/** A rota da navegação que contém este caminho (ex: /familias/abc é "familias"). */
export function rotaDoCaminho(caminho: string): IdRota | null {
  let melhor: IdRota | null = null;
  for (const [id, rota] of Object.entries(ROTAS) as [IdRota, Rota][]) {
    const casa =
      caminho === rota.caminho || caminho.startsWith(`${rota.caminho}/`);
    if (
      casa &&
      (!melhor || rota.caminho.length > ROTAS[melhor].caminho.length)
    ) {
      melhor = id;
    }
  }
  return melhor;
}

/**
 * Pode abrir este caminho? Caminho fora do registro (ex: /mfa, /api) não é
 * decidido aqui: devolve null e quem chama decide.
 */
export function podeAbrir(
  papeis: readonly Papel[],
  caminho: string,
): boolean | null {
  const id = rotaDoCaminho(caminho);
  if (!id) return null;
  return rotasPermitidas(papeis).has(id);
}

/** Item da navegação ativo para o caminho atual. */
export function ativo(item: ItemNavegacao, caminho: string): boolean {
  return rotaDoCaminho(caminho) === item.id;
}

/**
 * Sobretítulo do topo (`.crumb`): o grupo da barra lateral em que a tela
 * mora, na ordem de precedência dos papéis. O Início é da Operação.
 */
export function grupoDoCaminho(caminho: string): GrupoLateral | null {
  const id = rotaDoCaminho(caminho);
  if (!id) return null;
  if (id === "inicio") return "Operação";
  for (const papel of PRECEDENCIA)
    for (const grupo of NAVEGACAO[papel].grupos)
      if (grupo.itens.includes(id)) return grupo.titulo;
  return null;
}
