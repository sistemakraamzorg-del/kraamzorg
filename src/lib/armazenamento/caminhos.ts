import type { ArmazenamentoPrivado } from "./tipos";
import { ErroRepositorio } from "@/lib/dados/erros";

/**
 * Caminhos do armazenamento privado (CLAUDE.md: "nome de paciente nunca em
 * nome de arquivo, caminho de storage, URL, query string..."). Só existem
 * três formatos, e os três são montados a partir de ids:
 *
 * - contratos/<id do contrato>.pdf e contratos/<id do contrato>-assinado.pdf
 * - comprovantes/<id da cobrança>-<código>.<pdf|png|jpg|jpeg>
 * - profissionais/<id da profissional>/foto-<uuid>.<jpg|png> (0090: a foto
 *   enviada no cadastro da equipe; o formato antigo da P49,
 *   profissionais/<id>/foto.<jpg|jpeg|png|webp>, continua aceito na leitura)
 *
 * - profissionais/<id da profissional>/documentos/<id do documento>-<código>.<pdf|png|jpg|jpeg>
 *   (0063: arquivo do documento da equipe)
 * - candidatas/<id da candidata>/<código>.<pdf|png|jpg|jpeg> (0063: currículo e
 *   diplomas do banco de talentos)
 * - familias/<id da família>/<id do anexo>.pdf (0171: PDF anexado à família)
 *
 * O banco confere os mesmos formatos (0019_contrato_cobranca.sql); aqui a
 * checagem vem antes de qualquer gravação ou leitura no storage.
 */

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";

const RE_CONTRATO = new RegExp(`^contratos/${UUID}(-assinado)?\\.pdf$`);
const RE_COMPROVANTE = new RegExp(
  `^comprovantes/${UUID}-[a-z0-9]{8,32}\\.(pdf|png|jpg|jpeg)$`,
);

const RE_EVOLUCAO = new RegExp(`^evolucoes/${UUID}\\.pdf$`);
const RE_NOTA = new RegExp(`^notas/${UUID}\\.(pdf|xml)$`);
const RE_FOTO_PROFISSIONAL = new RegExp(
  `^profissionais/${UUID}/foto(-${UUID})?\\.(jpg|jpeg|png|webp)$`,
);

const RE_DOCUMENTO_PROFISSIONAL = new RegExp(
  `^profissionais/${UUID}/documentos/${UUID}-[a-z0-9]{8,32}\\.(pdf|png|jpg|jpeg)$`,
);
const RE_ANEXO_CANDIDATA = new RegExp(
  `^candidatas/${UUID}/[a-z0-9]{16,32}\\.(pdf|png|jpg|jpeg)$`,
);
const RE_ANEXO_FAMILIA = new RegExp(`^familias/${UUID}/${UUID}\\.pdf$`);

export type ExtensaoComprovante = "pdf" | "png" | "jpg";

export function caminhoContrato(contratoId: string, assinado: boolean): string {
  return `contratos/${contratoId}${assinado ? "-assinado" : ""}.pdf`;
}

export function caminhoComprovante(
  cobrancaId: string,
  extensao: ExtensaoComprovante,
  codigo: string,
): string {
  return `comprovantes/${cobrancaId}-${codigo}.${extensao}`;
}

export function caminhoDocumentoProfissional(
  profissionalId: string,
  documentoId: string,
  extensao: ExtensaoComprovante,
  codigo: string,
): string {
  return `profissionais/${profissionalId}/documentos/${documentoId}-${codigo}.${extensao}`;
}

export function caminhoAnexoCandidata(
  candidataId: string,
  extensao: ExtensaoComprovante,
  codigo: string,
): string {
  return `candidatas/${candidataId}/${codigo}.${extensao}`;
}

/** PDF anexado à família (0171): só ids; o banco deriva o mesmo caminho. */
export function caminhoAnexoFamilia(familiaId: string, anexoId: string): string {
  return `familias/${familiaId}/${anexoId}.pdf`;
}

/** Foto da profissional (0090): só o id dela e um uuid novo a cada envio. */
export function caminhoFotoProfissional(
  profissionalId: string,
  extensao: "jpg" | "png",
): string {
  return `profissionais/${profissionalId}/foto-${crypto.randomUUID()}.${extensao}`;
}

export function caminhoEvolucao(relatorioId: string): string {
  return `evolucoes/${relatorioId}.pdf`;
}

export function caminhoNota(notaId: string, extensao: "pdf" | "xml"): string {
  return `notas/${notaId}.${extensao}`;
}

/** Código aleatório de 16 caracteres [a-z0-9] para o nome do comprovante. */
export function codigoAleatorio(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return Array.from(bytes, (b) => (b % 36).toString(36)).join("");
}

export function caminhoValido(caminho: string): boolean {
  return (
    RE_CONTRATO.test(caminho) ||
    RE_COMPROVANTE.test(caminho) ||
    RE_EVOLUCAO.test(caminho) ||
    RE_NOTA.test(caminho) ||
    RE_FOTO_PROFISSIONAL.test(caminho) ||
    RE_DOCUMENTO_PROFISSIONAL.test(caminho) ||
    RE_ANEXO_CANDIDATA.test(caminho) ||
    RE_ANEXO_FAMILIA.test(caminho)
  );
}

/** Foto autorizada de uma profissional (P49), pelo id dela, nunca pelo nome. */
export function ehFotoProfissional(caminho: string): boolean {
  return RE_FOTO_PROFISSIONAL.test(caminho);
}

export function ehComprovante(caminho: string): boolean {
  return RE_COMPROVANTE.test(caminho);
}

/** Tipo do arquivo pelos primeiros bytes (a extensão e o tipo do navegador não bastam). */
export function tipoDoArquivo(
  bytes: Uint8Array,
): { extensao: ExtensaoComprovante; contentType: string } | null {
  if (
    bytes.length > 4 &&
    bytes[0] === 0x25 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x44 &&
    bytes[3] === 0x46
  ) {
    return { extensao: "pdf", contentType: "application/pdf" };
  }
  if (
    bytes.length > 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47
  ) {
    return { extensao: "png", contentType: "image/png" };
  }
  if (
    bytes.length > 3 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[2] === 0xff
  ) {
    return { extensao: "jpg", contentType: "image/jpeg" };
  }
  return null;
}

/** Arquivo de nota fiscal (PDF ou XML), reconhecido pelo começo do conteúdo. */
export function tipoDoArquivoNota(
  bytes: Uint8Array,
): { extensao: "pdf" | "xml"; contentType: string } | null {
  const pdf = tipoDoArquivo(bytes);
  if (pdf?.extensao === "pdf")
    return { extensao: "pdf", contentType: pdf.contentType };
  const inicio = new TextDecoder("utf-8", { fatal: false })
    .decode(bytes.subarray(0, 64))
    .replace(/^\uFEFF/, "")
    .trimStart();
  if (inicio.startsWith("<?xml") || /^<[A-Za-z]/.test(inicio)) {
    return { extensao: "xml", contentType: "application/xml" };
  }
  return null;
}

/**
 * Confere um arquivo enviado pela tela (documento da equipe, anexo da
 * candidata): tamanho pelo limite do parâmetro e tipo pelo conteúdo (PDF,
 * PNG ou JPG); a extensão e o tipo que o navegador diz não valem.
 */
export async function lerAnexoEnviado(
  arquivo: File,
  maxBytes: number | null,
): Promise<
  | {
      ok: true;
      bytes: Uint8Array;
      extensao: ExtensaoComprovante;
      contentType: string;
    }
  | { ok: false; erro: string }
> {
  if (maxBytes !== null && arquivo.size > maxBytes) {
    return { ok: false, erro: erroTamanho(maxBytes) };
  }
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const tipo = tipoDoArquivo(bytes);
  if (!tipo) return { ok: false, erro: "Envie um arquivo PDF, PNG ou JPG." };
  return { ok: true, bytes, ...tipo };
}

/**
 * Confere a foto da profissional (0090): tamanho pelo parâmetro e tipo pelo
 * conteúdo, só JPG ou PNG. A extensão e o tipo que o navegador diz não valem.
 */
export async function lerFotoEnviada(
  arquivo: File,
  maxBytes: number | null,
): Promise<
  | { ok: true; bytes: Uint8Array; extensao: "jpg" | "png"; contentType: string }
  | { ok: false; erro: string }
> {
  if (maxBytes !== null && arquivo.size > maxBytes) {
    return { ok: false, erro: erroTamanho(maxBytes) };
  }
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  const tipo = tipoDoArquivo(bytes);
  if (!tipo || tipo.extensao === "pdf")
    return { ok: false, erro: "Envie uma foto em JPG ou PNG." };
  return { ok: true, bytes, extensao: tipo.extensao, contentType: tipo.contentType };
}

function erroTamanho(maxBytes: number): string {
  return `O arquivo é grande demais. Use um de até ${(maxBytes / 1024 / 1024).toLocaleString("pt-BR", { maximumFractionDigits: 1 })} MB.`;
}

/** Limite de um PDF enviado (0171, 0172): o mesmo do bucket `documentos`. */
export const LIMITE_PDF_BYTES = 4 * 1024 * 1024;

const CABECALHO_PDF = [0x25, 0x50, 0x44, 0x46, 0x2d]; // "%PDF-"

/**
 * Confere um PDF enviado pela tela (anexo da família, contrato assinado da
 * venda legada): tamanho até 4 MB, conteúdo que começa com "%PDF-", inteiro
 * (%%EOF e xref) e com páginas. A extensão e o tipo que o navegador diz não
 * valem. Devolve o sha256 em hex.
 */
export async function lerPdfEnviado(
  arquivo: File,
): Promise<
  | { ok: true; bytes: Uint8Array; sha256: string }
  | { ok: false; erro: string }
> {
  if (arquivo.size < 1) return { ok: false, erro: "O arquivo está vazio." };
  if (arquivo.size > LIMITE_PDF_BYTES) {
    return { ok: false, erro: erroTamanho(LIMITE_PDF_BYTES) };
  }
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (!CABECALHO_PDF.every((b, i) => bytes[i] === b)) {
    return { ok: false, erro: "Envie um arquivo PDF." };
  }
  // ponytail: sem pdf-lib/pdfjs no projeto, a conferência é de estrutura
  // (não renderiza): %%EOF no fim, tabela xref e ao menos um /Type /Page, às
  // claras ou dentro de object stream comprimido (FlateDecode).
  const texto = new TextDecoder("latin1").decode(bytes);
  if (
    !texto.slice(-1024).includes("%%EOF") ||
    !/startxref|(^|\s)xref\s/.test(texto)
  ) {
    return {
      ok: false,
      erro: "O PDF está incompleto (cortado). Baixe o arquivo de novo e envie.",
    };
  }
  if (!RE_PAGINA.test(texto) && !(await paginaComprimida(bytes, texto))) {
    return { ok: false, erro: "O PDF não tem páginas. Confira o arquivo." };
  }
  return { ok: true, bytes, sha256: await sha256Hex(bytes) };
}

const RE_PAGINA = /\/Type\s*\/Page(?![A-Za-z])/;

/** Procura /Type /Page nos object streams (PDF 1.5+), até 50 deles. */
async function paginaComprimida(
  bytes: Uint8Array,
  texto: string,
): Promise<boolean> {
  let desde = 0;
  for (let n = 0; n < 50; n++) {
    const marca = texto.indexOf("/ObjStm", desde);
    if (marca < 0) return false;
    const palavra = texto.indexOf("stream", marca);
    let fim = texto.indexOf("endstream", palavra);
    if (palavra < 0 || fim < 0) return false;
    desde = fim;
    // o fim de linha antes de endstream não é do stream; o inflate recusa sobra
    if (texto[fim - 1] === "\n") fim--;
    if (texto[fim - 1] === "\r") fim--;
    let inicio = palavra + "stream".length;
    if (texto[inicio] === "\r") inicio++;
    if (texto[inicio] === "\n") inicio++;
    // /Length direto manda; sem ele (ou indireto), vale o corte pelo endstream
    const tamanho = /\/Length\s+(\d+)(?!\s+\d+\s+R)/.exec(
      texto.slice(texto.lastIndexOf("obj", marca), palavra),
    );
    if (tamanho && inicio + Number(tamanho[1]) <= fim) fim = inicio + Number(tamanho[1]);
    try {
      const aberto = await new Response(
        new Blob([bytes.slice(inicio, fim)])
          .stream()
          .pipeThrough(new DecompressionStream("deflate")),
      ).arrayBuffer();
      if (RE_PAGINA.test(new TextDecoder("latin1").decode(aberto))) return true;
    } catch {
      // stream que não abre: segue para o próximo
    }
  }
  return false;
}

/** Resumo sha256 em hex minúsculo (o formato que o banco confere). */
export async function sha256Hex(bytes: Uint8Array): Promise<string> {
  const resumo = new Uint8Array(
    await crypto.subtle.digest("SHA-256", bytes as Uint8Array<ArrayBuffer>),
  );
  return Array.from(resumo, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** Já existe outro arquivo (outro sha256) no caminho: nada foi trocado. */
export class ErroPdfExistente extends Error {
  constructor() {
    super("armazenamento: já existe outro arquivo neste caminho");
    this.name = "ErroPdfExistente";
  }
}

/**
 * Grava um PDF sem sobrescrever e só então liga ao registro no banco. Na
 * dúvida, o PDF fica:
 * - o caminho já tem um objeto (conflito do upsert false, ex.: dois envios ao
 *   mesmo contratos/<id>-assinado.pdf): mesmo sha256 segue para o vínculo sem
 *   regravar; outro sha256 lança ErroPdfExistente; sem objeto legível, o erro
 *   do storage sobe e o banco nem é chamado;
 * - o banco falhou: reconcilia com `confirmarVinculo` (o vínculo existe com
 *   este caminho e este sha256?). Vinculado é sucesso (o banco gravou e a
 *   resposta se perdeu). Só um "não" certo apaga, e só o objeto que esta
 *   chamada criou. Se a conferência falha, nada é apagado.
 */
export async function gravarPdfEVincular({
  armazenamento,
  caminho,
  caminhoExclusivo = false,
  bytes,
  sha256,
  vincular,
  confirmarVinculo,
}: {
  armazenamento: Pick<ArmazenamentoPrivado, "salvar" | "remover" | "ler">;
  caminho: string;
  /** true só quando o caminho traz um id novo, que nenhum outro envio conhece. */
  caminhoExclusivo?: boolean;
  bytes: Uint8Array;
  sha256: string;
  vincular: () => Promise<unknown>;
  confirmarVinculo: () => Promise<boolean>;
}): Promise<void> {
  let criado = true;
  try {
    await armazenamento.salvar(caminho, bytes, "application/pdf", false);
  } catch (erroGravar) {
    const existente = await armazenamento.ler(caminho).catch(() => null);
    if (!existente) throw erroGravar;
    if ((await sha256Hex(existente)) !== sha256) throw new ErroPdfExistente();
    criado = false;
  }
  try {
    await vincular();
  } catch (erro) {
    let vinculado: boolean;
    try {
      vinculado = await confirmarVinculo();
    } catch {
      throw erro;
    }
    if (vinculado) return;
    // Apaga só com certeza: caminho que ninguém mais conhece e recusa
    // respondida pelo banco (a transação terminou sem commit). Caminho fixo
    // (outro envio pode ter vinculado os mesmos bytes) ou falha de rede
    // (commit tardio): o objeto fica para reconciliação.
    if (criado && caminhoExclusivo && recusaRespondida(erro)) {
      await armazenamento.remover(caminho).catch(() => undefined);
    }
    throw erro;
  }
}

function recusaRespondida(erro: unknown): boolean {
  return (
    erro instanceof ErroRepositorio &&
    ["recusado", "sem_permissao", "nao_encontrado", "funcao_pendente"].includes(
      erro.codigo,
    )
  );
}
