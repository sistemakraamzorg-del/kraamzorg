import { lerColunasPipeline, lerRotuloMaxColunas } from "../dados";
import { EditoresColunasPipeline } from "./editor-colunas";

/**
 * Aba "Colunas de vendas" das Configurações (R6, ação 10, e R6c; PRD 7.2
 * [v4.8]). Lê o mesmo valor que cada quadro usa, já consertado, e o limite do
 * nome da coluna (`parametro.pipeline_colunas_rotulo_max`), e entrega aos
 * editores.
 */
export async function SecaoColunasPipeline() {
  const [entrada, venda, rotuloMax] = await Promise.all([
    lerColunasPipeline(1),
    lerColunasPipeline(2),
    lerRotuloMaxColunas(),
  ]);
  return (
    <EditoresColunasPipeline
      entrada={entrada}
      venda={venda}
      rotuloMax={rotuloMax}
    />
  );
}
