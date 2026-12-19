import { FolhaLupa } from "@/components/ilustracoes";
import { EstadoVazio } from "@/components/ui/estado-vazio";

/**
 * Período sem dado nas telas de métricas (ficha de 19/12, seção 4). Não usar
 * em tela de família em estado sensível (o EstadoVazio pede sem ilustração).
 */
export function VazioPeriodo({ className }: { className?: string }) {
  return (
    <EstadoVazio
      titulo="Nenhum registro neste período"
      texto="Tente 90 dias."
      ilustracao={<FolhaLupa tamanho={112} />}
      className={className}
    />
  );
}
