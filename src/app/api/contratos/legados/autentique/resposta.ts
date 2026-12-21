import { NextResponse } from "next/server";
import { ErroPdfExistente } from "@/lib/armazenamento";
import { ErroApiAutentique } from "@/lib/integracoes/autentique/cliente";
import { ErroBusca } from "@/modules/crm/contrato/busca-autentique";
import { respostaErroAnexo } from "@/modules/crm/ficha/anexos";

const FRASES: Record<string, string> = {
  autentique_sem_token: "A conexão com a Autentique não está configurada.",
  lote_divergente: "Os 14 contratos não estão como na importação. Nada foi feito.",
  indice_instavel: "A lista da Autentique mudou durante a leitura. Tente de novo; nada foi gravado.",
  indice_grande_demais: "A conta tem documentos demais para esta busca. Nada foi feito.",
  venda_fora_do_lote: "Esta venda não está no lote. Nada foi feito.",
  par_nao_confirmado: "Este par não está mais pronto na prévia. Refaça a prévia; nada foi gravado.",
  documento_incompleto: "O documento não está concluído ou não tem PDF assinado. Nada foi gravado.",
  pdf_invalido: "O PDF da Autentique não passou na conferência. Nada foi gravado.",
};

export const SEM_CACHE = { "Cache-Control": "no-store" };

export function respostaErroBusca(erro: unknown): Response {
  if (erro instanceof ErroBusca) {
    return NextResponse.json(
      { erro: FRASES[erro.codigo] ?? "Não deu certo. Nada foi gravado.", codigo: erro.codigo },
      { status: 409, headers: SEM_CACHE },
    );
  }
  if (erro instanceof ErroPdfExistente) {
    return NextResponse.json(
      { erro: "Já existe outro PDF para este contrato. Nada foi trocado.", codigo: "pdf_existente" },
      { status: 409, headers: SEM_CACHE },
    );
  }
  if (erro instanceof ErroApiAutentique || (erro instanceof Error && erro.message.startsWith("Autentique:"))) {
    // só a mensagem fixa do adaptador (sem token, link ou dado de pessoa)
    return NextResponse.json(
      { erro: "A Autentique não respondeu como esperado. Nada foi gravado.", codigo: "autentique", detalhe: (erro as Error).message.slice(0, 160) },
      { status: 502, headers: SEM_CACHE },
    );
  }
  return respostaErroAnexo(erro);
}
