import { textoLimpoDeCodigos } from "@/lib/formatacao/texto-interno";
import { EstadoVazio } from "@/components/ui/estado-vazio";
import { FaixaAlerta } from "@/components/ui/faixa-alerta";
import { Selo } from "@/components/ui/selo";
import { TabelaLista } from "@/components/ui/tabela-lista";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { formatarDataHora } from "@/lib/formatacao";
import { obterRepositorioModulo } from "../dados";
import { classificarTipoParametro } from "../dados/parametro-tipo";
import { FormularioParametro } from "./formulario-parametro";

const ROTULO_TIPO: Record<string, string> = {
  inteiro: "Número",
  decimal: "Número",
  booleano: "Ligado/desligado",
  texto: "Texto",
  lista_texto: "Lista",
  objeto: "Objeto",
  nulo: "Sem valor",
};

function resumoValor(valor: unknown): string {
  const texto = JSON.stringify(valor);
  if (!texto) return "";
  return texto.length > 60 ? `${texto.slice(0, 57)}...` : texto;
}

/**
 * Aviso de que os ajustes da Isadora não moram aqui (PRD 6.8 e 13 [v4.5]):
 * a linha do parâmetro do agente nunca chega a esta tela, e quem entra
 * procurando o modo, a pausa ou a agenda precisa saber com quem falar.
 */
function AvisoAjustesDaIsadora() {
  return (
    <FaixaAlerta
      variante="info"
      titulo="Os ajustes da Isadora ficam com a equipe técnica"
      className="mb-4"
    >
      Os horários em que ela responde, os números de teste, as pausas, a
      retomada e a agenda da Edilaine são ajustados fora do sistema, para
      nenhuma mudança por engano chegar às famílias. Por isso esses ajustes não
      aparecem na lista abaixo e não podem ser editados aqui. Todos os outros
      parâmetros da lista você edita pelo lápis. Para pedir uma alteração nos da
      Isadora, fale com a equipe técnica.
    </FaixaAlerta>
  );
}

/**
 * Parâmetros (P13, "Fazer" item 1): validação por tipo e histórico vindo
 * do log de auditoria. Só a diretoria (PRD 13), e nenhum parâmetro do
 * agente: o banco não os entrega (`parametro.restrito`, [v4.5]).
 */
export async function SecaoParametros() {
  const { configuracoes } = await obterRepositorios();
  const repositorioModulo = await obterRepositorioModulo();
  const parametros = await configuracoes.listarParametros();

  if (parametros.length === 0) {
    return (
      <>
        <AvisoAjustesDaIsadora />
        <EstadoVazio
          titulo="Nenhum parâmetro visível"
          texto="Os ajustes aparecem aqui só para a diretoria. Se você é da diretoria e a lista está vazia, saia e entre de novo com o código do aplicativo de verificação."
        />
      </>
    );
  }

  const comHistorico = await Promise.all(
    parametros.map(async (parametro) => ({
      parametro: {
        ...parametro,
        tipo: classificarTipoParametro(parametro.valor),
      },
      historico: await repositorioModulo.historicoParametro(parametro.chave),
    })),
  );

  return (
    <>
      <AvisoAjustesDaIsadora />
      <TabelaLista
        rotulo="Parâmetros do sistema"
        colunas={[
          { chave: "chave", rotulo: "Chave", principal: true },
          { chave: "tipo", rotulo: "Tipo", canto: true },
          { chave: "valor", rotulo: "Valor" },
          { chave: "atualizado", rotulo: "Atualizado", numerica: true },
          { chave: "acao", rotulo: "Ação" },
        ]}
        linhas={comHistorico.map(({ parametro, historico }) => ({
          id: parametro.chave,
          valores: {
            chave: (
              <span className="flex flex-col">
                <span className="text-texto font-mono font-semibold wrap-anywhere">
                  {parametro.chave}
                </span>
                {parametro.descricao ? (
                  <span className="text-apoio text-texto-2 font-normal">
                    {textoLimpoDeCodigos(parametro.descricao)}
                  </span>
                ) : null}
              </span>
            ),
            tipo: <Selo variante="neutro">{ROTULO_TIPO[parametro.tipo]}</Selo>,
            valor: (
              // wrap-anywhere: valor em JSON não tem espaço para quebrar e
              // empurrava a página para o lado (390 px e 1280 px).
              <span className="text-apoio font-mono wrap-anywhere">
                {resumoValor(parametro.valor)}
              </span>
            ),
            atualizado: (
              <span className="font-mono">
                {formatarDataHora(parametro.atualizadoEm)}
              </span>
            ),
            acao: (
              <FormularioParametro
                parametro={parametro}
                historico={historico}
              />
            ),
          },
        }))}
      />
    </>
  );
}
