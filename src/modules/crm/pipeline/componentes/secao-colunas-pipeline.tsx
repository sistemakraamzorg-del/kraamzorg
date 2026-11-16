import { lerColunasPipeline } from "../dados";
import { EditorColunasPipeline } from "./editor-colunas";

/**
 * Aba "Colunas de vendas" das Configurações (R6, ação 10; PRD 7.2 [v4.8]).
 * Lê o mesmo valor que o quadro usa, já consertado, e entrega ao editor.
 */
export async function SecaoColunasPipeline() {
  const colunas = await lerColunasPipeline();
  return <EditorColunasPipeline colunas={colunas} />;
}
