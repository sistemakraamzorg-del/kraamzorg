import { NextResponse } from "next/server";
import { ErroPdfExistente } from "@/lib/armazenamento";
import { ErroRepositorio } from "@/lib/dados/erros";
import { ErroApiAutentique } from "@/lib/integracoes/autentique/cliente";
import { ErroBusca } from "@/modules/crm/contrato/busca-autentique";
import { respostaErroAnexo } from "@/modules/crm/ficha/anexos";

const FRASES: Record<string, string> = {
  autentique_sem_token: "A conexão com a Autentique não está configurada.",
  lote_divergente: "Os 14 contratos não estão como na importação. Nada foi feito.",
  indice_instavel: "A lista da Autentique mudou durante a leitura. Tente de novo; nada foi gravado.",
  indice_grande_demais: "A conta tem documentos demais para esta busca. Nada foi feito.",
  venda_fora_do_lote: "Esta venda não está no lote. Nada foi feito.",
  par_nao_confirmado: "Este par não é mais candidato na prévia. Refaça a prévia; nada foi gravado.",
  detalhe_divergente: "O documento da Autentique não confere com a mãe do cadastro. Nada foi gravado.",
  pdf_mudou: "O PDF da Autentique não é o mesmo que foi conferido. Revise de novo; nada foi gravado.",
  ja_reservado: "Este documento, contrato ou PDF já está reservado. Nada foi feito.",
  contrato_com_pdf: "O contrato já tem PDF. Nada foi trocado.",
  reserva_inexistente: "Reserva não encontrada para esta sessão. Revise o par de novo.",
  reserva_divergente: "O par não é o mesmo que foi conferido. Revise de novo; nada foi gravado.",
  reserva_vencida: "A conferência venceu (15 minutos). Revise o par de novo.",
  cadastro_mudou: "O cadastro da mãe mudou depois da conferência. Revise de novo.",
  sessao_indefinida: "Sessão sem identificação. Entre de novo e revise o par.",
  origem_divergente: "Esta ligação não veio da busca na Autentique. Nada foi desfeito.",
  contrato_com_autentique: "O contrato mudou de estado. Nada foi feito.",
  contrato_nao_legado: "O contrato mudou de estado. Nada foi feito.",
  contrato_nao_assinado: "O contrato mudou de estado. Nada foi feito.",
  familia_divergente: "A família do contrato mudou. Nada foi feito.",
  fora_do_manifesto: "Esta reserva não tem ligação ativa para desfazer.",
  pdf_mudou_no_contrato: "O contrato aponta para outro PDF. Nada foi desfeito.",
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
  const reserva = erro instanceof ErroRepositorio ? /reserva_pdf_legado: ([a-z_]+)/.exec(erro.message)?.[1] : undefined;
  if (reserva) {
    const codigo = reserva === "pdf_mudou" ? "pdf_mudou_no_contrato" : reserva;
    return NextResponse.json(
      { erro: FRASES[codigo] ?? "O banco recusou. Nada foi gravado.", codigo },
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
  // inesperado: só tipo, mensagem curta e o primeiro ponto do código, para
  // achar a causa no log da Vercel (nunca o objeto inteiro nem dado de pessoa)
  if (erro instanceof Error) {
    const ponto = erro.stack?.split("\n").find((l) => l.includes("/src/") || l.includes("webpack")) ?? "";
    console.error(`[busca-autentique] ${erro.name}: ${erro.message.slice(0, 160)} ${ponto.trim().slice(0, 160)}`);
  } else {
    console.error("[busca-autentique] erro sem tipo");
  }
  return respostaErroAnexo(erro);
}
