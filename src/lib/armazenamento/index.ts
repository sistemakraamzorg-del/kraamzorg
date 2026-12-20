import "server-only";
import { modoDados } from "@/lib/dados/modo";
import { criarArmazenamentoMemoria } from "./memoria";
import { criarArmazenamentoSupabase } from "./supabase";
import type { ArmazenamentoPrivado } from "./tipos";

export type { ArmazenamentoPrivado } from "./tipos";
export {
  caminhoAnexoCandidata,
  caminhoAnexoFamilia,
  caminhoComprovante,
  caminhoContrato,
  caminhoDocumentoProfissional,
  caminhoEvolucao,
  caminhoFotoProfissional,
  caminhoNota,
  caminhoValido,
  codigoAleatorio,
  ehComprovante,
  ehFotoProfissional,
  ErroPdfExistente,
  gravarPdfEVincular,
  LIMITE_PDF_BYTES,
  lerAnexoEnviado,
  lerFotoEnviada,
  lerPdfEnviado,
  sha256Hex,
  tipoDoArquivo,
  tipoDoArquivoNota,
} from "./caminhos";

/** Armazenamento do ambiente: Supabase Storage, ou memória na demonstração. */
export function obterArmazenamento(): ArmazenamentoPrivado {
  return modoDados() === "demonstracao"
    ? criarArmazenamentoMemoria()
    : criarArmazenamentoSupabase();
}

/** Segundos de vida da URL assinada de um documento (curta, CLAUDE.md). */
export const SEGUNDOS_URL_ASSINADA = 60;
