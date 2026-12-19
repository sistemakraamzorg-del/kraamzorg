import "server-only";
import type { SessaoUsuario } from "@/lib/auth/tipos";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { PainelExecutivo } from "@/lib/dados/tipos-gestao";
import { diferencaEmDias, somarDias } from "@/lib/agenda/datas";
import { somarMeses } from "@/lib/gestao/financeiro";
import { serieNpsMensal, type SerieNps } from "@/lib/gestao/nps-mensal";
import type { Intervalo } from "@/lib/periodo";
import { hojeBrasilia } from "@/modules/crm/pipeline/idade-gestacional";
import { mesesDoIntervalo } from "@/modules/financeiro/gestao/periodo";
import { combinarPaineis, metasProporcionais } from "./combinar";

/** Quantos meses o gráfico de NPS mostra, contando o mês aberto. */
const MESES_DO_NPS = 6;

/**
 * Dados da tela do painel executivo (P52). Só a diretoria, em AAL2 (PRD 13).
 * Traz também o período anterior, para cada número ter uma comparação (voz.md:
 * nada de número solto); se o anterior falhar, a tela segue sem comparar.
 *
 * Período: `api.painel_executivo` só aceita um mês (as funções `privado.painel_*`
 * por dentro já aceitam de/até, mas mudar a assinatura pede migration). Sem
 * migration, o painel fecha por mês: lê cada mês que o período toca e soma
 * (`combinarPaineis`); a comparação é o mesmo número de meses logo antes. O
 * `recorte` diz quais datas os números cobrem de fato, para a tela avisar.
 */
export interface DadosPainel {
  atual: PainelExecutivo;
  anterior: PainelExecutivo | null;
  /** Nulo quando as respostas da pesquisa não puderam ser lidas agora. */
  npsMensal: SerieNps | null;
  /**
   * Datas que os números cobrem (meses inteiros, o atual até hoje).
   * `metaProporcional`: o recorte não fecha os meses, e as metas de `atual`
   * já vêm reduzidas aos dias cobertos (`metasProporcionais`).
   */
  recorte: {
    atual: Intervalo;
    anterior: Intervalo;
    meses: number;
    metaProporcional: boolean;
  };
}

export type TelaPainel =
  | { situacao: "mfa" }
  | { situacao: "sem_permissao" }
  | { situacao: "ok"; dados: DadosPainel };

const fimDoMes = (m: string) => somarDias(somarMeses(m, 1), -1);

/** `periodo` nulo: o mês atual, como antes do filtro. */
export async function obterTelaPainel(
  usuario: SessaoUsuario,
  periodo: Intervalo | null,
): Promise<TelaPainel> {
  if (usuario.aal !== "aal2") return { situacao: "mfa" };
  const { gestao, posVenda } = await obterRepositorios();
  // ponytail: 1 chamada por mês e por período (até 26 no personalizado de 1
  // ano, cada uma com a capacidade); vira api.painel_executivo(de, ate) numa
  // migration se pesar.
  const lerMeses = (meses: string[]) =>
    Promise.all(meses.map((m) => gestao.painelExecutivo(m))).then(
      combinarPaineis,
    );
  try {
    // [v4.8, R6c] As respostas da pesquisa não dependem do mês: saem junto com
    // o painel do mês, em vez de esperar o anterior. Mesmos dados da tela de
    // pós-venda (api.pos_vendas), só contados por mês; falha deixa sem série.
    const respostas = posVenda
      .listar("todos")
      .then(({ itens }) => itens)
      .catch(() => null);
    let mesesAtual: string[];
    let atual: PainelExecutivo;
    let pedidoAnterior: Promise<PainelExecutivo | null>;
    if (periodo) {
      mesesAtual = mesesDoIntervalo(periodo);
      const k = mesesAtual.length;
      pedidoAnterior = lerMeses(mesesAtual.map((m) => somarMeses(m, -k))).catch(
        () => null,
      );
      atual = await lerMeses(mesesAtual);
    } else {
      atual = await gestao.painelExecutivo(null);
      mesesAtual = [atual.mes];
      pedidoAnterior = lerMeses([somarMeses(atual.mes, -1)]).catch(() => null);
    }
    const k = mesesAtual.length;
    const ultimoMes = mesesAtual[k - 1]!;
    const anterior = await pedidoAnterior;
    const itens = await respostas;
    let npsMensal: SerieNps | null = null;
    try {
      npsMensal = itens
        ? serieNpsMensal(
            itens,
            ultimoMes,
            MESES_DO_NPS,
            atual.experiencia.amostraMinima,
          )
        : null;
    } catch {
      npsMensal = null;
    }
    const hoje = hojeBrasilia();
    const ateAtual = fimDoMes(ultimoMes) < hoje ? fimDoMes(ultimoMes) : hoje;
    const cobertos = diferencaEmDias(mesesAtual[0]!, ateAtual) + 1;
    const total = diferencaEmDias(mesesAtual[0]!, fimDoMes(ultimoMes)) + 1;
    // Um mês só (Este mês, 7 ou 30 dias dentro do mês): os números já são do
    // mês até hoje, então vale a meta cheia do mês, como a equipe conhece.
    // Proporcional só quando o recorte soma vários meses e o último está aberto.
    const metaProporcional = k > 1 && cobertos < total;
    if (metaProporcional) {
      atual = {
        ...atual,
        metas: metasProporcionais(atual.metas, cobertos, total),
      };
    }
    const recorte = {
      atual: { desde: mesesAtual[0]!, ate: ateAtual },
      anterior: {
        desde: somarMeses(mesesAtual[0]!, -k),
        ate: fimDoMes(somarMeses(ultimoMes, -k)),
      },
      meses: k,
      metaProporcional,
    };
    return {
      situacao: "ok",
      dados: { atual, anterior, npsMensal, recorte },
    };
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return { situacao: "sem_permissao" };
    }
    throw erro;
  }
}
