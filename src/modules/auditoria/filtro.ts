import type { FiltroLog } from "@/lib/dados/tipos";

/**
 * Filtro da tela do log de auditoria (Auditoria 2 S-06) a partir da busca
 * da URL. As datas são dias de Brasília (`AAAA-MM-DD`, campo de data
 * nativo): o início conta desde a meia-noite e o fim inclui o dia inteiro.
 * Sem data, os últimos 7 dias. Data inválida vira o padrão, nunca erro.
 */
export interface BuscaLog {
  de?: string;
  ate?: string;
  pessoa?: string;
  acao?: string;
  entidade?: string;
  pagina?: string;
}

export const DIAS_PADRAO_LOG = 7;

const DIA = /^\d{4}-\d{2}-\d{2}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
// Nome de tabela ou de ação: letras, números, ponto e sublinhado.
const IDENTIFICADOR = /^[a-z0-9_.]{1,80}$/;

function somarDias(dia: string, dias: number): string {
  const d = new Date(`${dia}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + dias);
  return d.toISOString().slice(0, 10);
}

function diaValido(valor: string | undefined): string | null {
  if (!valor || !DIA.test(valor)) return null;
  return Number.isNaN(new Date(`${valor}T12:00:00Z`).getTime()) ? null : valor;
}

export interface FiltroLogTela {
  /** Dias como o campo de data mostra. */
  de: string;
  ate: string;
  /** O que vai para o banco. */
  filtro: FiltroLog;
}

export function filtroLogDaBusca(busca: BuscaLog, hoje: string): FiltroLogTela {
  let ate = diaValido(busca.ate) ?? hoje;
  let de = diaValido(busca.de) ?? somarDias(ate, -(DIAS_PADRAO_LOG - 1));
  if (de > ate) [de, ate] = [ate, de];
  const pagina = Math.max(1, Math.floor(Number(busca.pagina)) || 1);
  const texto = (v: string | undefined) =>
    v && IDENTIFICADOR.test(v) ? v : null;
  return {
    de,
    ate,
    filtro: {
      desde: `${de}T00:00:00-03:00`,
      ate: `${somarDias(ate, 1)}T00:00:00-03:00`,
      usuarioId: busca.pessoa && UUID.test(busca.pessoa) ? busca.pessoa : null,
      acao: texto(busca.acao),
      entidade: texto(busca.entidade),
      pagina,
    },
  };
}

/** Busca da URL para outra página, com os mesmos filtros. */
export function buscaDaPagina(tela: FiltroLogTela, pagina: number): string {
  const p = new URLSearchParams({ de: tela.de, ate: tela.ate });
  if (tela.filtro.usuarioId) p.set("pessoa", tela.filtro.usuarioId);
  if (tela.filtro.acao) p.set("acao", tela.filtro.acao);
  if (tela.filtro.entidade) p.set("entidade", tela.filtro.entidade);
  if (pagina > 1) p.set("pagina", String(pagina));
  return `?${p.toString()}`;
}

/** Rótulo das ações mais comuns; as demais aparecem como estão no log. */
// Nome de tabela e de campo em texto de gente (linguagem.spec: nada de
// sublinhado na tela). ponytail: só os mais comuns; o resto cai no
// legivel(), que troca o sublinhado por espaço.
const ROTULO_DADO: Record<string, string> = {
  familia: "Família",
  pessoa: "Pessoa",
  pessoa_dados_contrato: "Dados de contrato da pessoa",
  contrato: "Contrato",
  cobranca: "Cobrança",
  nota_fiscal: "Nota fiscal",
  log_auditoria: "Registro de auditoria",
  parametro: "Configuração",
  visita: "Visita",
  evento_familia: "Linha do tempo da família",
  cpf: "CPF",
  estado_sensivel: "estado sensível",
  cobranca_id: "cobrança",
  status: "situação",
  acao: "ação",
  ate: "até",
  funcao: "função",
  pagina: "página",
  entidade: "dado",
  usuario_id: "pessoa",
};

export function legivel(nome: string): string {
  return (
    ROTULO_DADO[nome] ??
    nome
      .replace(/_id$/, "")
      .replaceAll("_", " ")
      .replace(/^./, (c) => c.toLocaleUpperCase("pt-BR"))
  );
}

export const ROTULO_ACAO: Record<string, string> = {
  insert: "Criou",
  update: "Alterou",
  delete: "Apagou",
  leitura: "Abriu",
};
