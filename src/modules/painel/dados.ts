import "server-only";
import type { SessaoUsuario } from "@/lib/auth/tipos";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { PainelExecutivo } from "@/lib/dados/tipos-gestao";
import { somarMeses } from "@/lib/gestao/financeiro";
import { serieNpsMensal, type SerieNps } from "@/lib/gestao/nps-mensal";

/** Quantos meses o gráfico de NPS mostra, contando o mês aberto. */
const MESES_DO_NPS = 6;

/**
 * Dados da tela do painel executivo (P52). Só a diretoria, em AAL2 (PRD 13).
 * Traz também o mês anterior, para cada número ter uma comparação (voz.md: nada
 * de número solto); se o mês anterior falhar, a tela segue sem comparar.
 */
export interface DadosPainel {
  atual: PainelExecutivo;
  anterior: PainelExecutivo | null;
  /** Nulo quando as respostas da pesquisa não puderam ser lidas agora. */
  npsMensal: SerieNps | null;
}

export type TelaPainel =
  | { situacao: "mfa" }
  | { situacao: "sem_permissao" }
  | { situacao: "ok"; dados: DadosPainel };

export async function obterTelaPainel(
  usuario: SessaoUsuario,
  mes: string | null,
): Promise<TelaPainel> {
  if (usuario.aal !== "aal2") return { situacao: "mfa" };
  const { gestao, posVenda } = await obterRepositorios();
  try {
    // [v4.8, R6c] As respostas da pesquisa não dependem do mês: saem junto com
    // o painel do mês, em vez de esperar o anterior. Mesmos dados da tela de
    // pós-venda (api.pos_vendas), só contados por mês; falha deixa sem série.
    const respostas = posVenda
      .listar("todos")
      .then(({ itens }) => itens)
      .catch(() => null);
    const atual = await gestao.painelExecutivo(mes);
    let anterior: PainelExecutivo | null = null;
    try {
      anterior = await gestao.painelExecutivo(somarMeses(atual.mes, -1));
    } catch {
      anterior = null;
    }
    const itens = await respostas;
    let npsMensal: SerieNps | null = null;
    try {
      npsMensal = itens
        ? serieNpsMensal(
            itens,
            atual.mes,
            MESES_DO_NPS,
            atual.experiencia.amostraMinima,
          )
        : null;
    } catch {
      npsMensal = null;
    }
    return { situacao: "ok", dados: { atual, anterior, npsMensal } };
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return { situacao: "sem_permissao" };
    }
    throw erro;
  }
}
