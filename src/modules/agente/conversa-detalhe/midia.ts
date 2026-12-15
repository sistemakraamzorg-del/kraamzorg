/**
 * [R11, D-41] Regras da mídia do chat da equipe, sem servidor nem navegador:
 * a tela e a rota usam as mesmas. O arquivo nunca é guardado; aqui só se
 * decide se ele pode sair, por qual tipo da UAZAPI e com que nome neutro.
 */

/**
 * Teto técnico, não regra de negócio: a Vercel recusa corpo de requisição
 * acima de cerca de 4,5 MB, e o arquivo sobe em binário (multipart).
 * `parametro.conversa_midia.max_bytes` só reduz este valor.
 */
export const TETO_TECNICO_BYTES = 4_000_000;

/**
 * Tipos de `mensagem.tipo` que têm arquivo para abrir. A tela e a rota de
 * abrir usam a mesma lista: "outro" e "reacao" chegam com id do provedor,
 * mas não têm arquivo.
 */
export const TIPOS_COM_ARQUIVO: readonly string[] = [
  "imagem",
  "audio",
  "documento",
  "video",
  "figurinha",
];

/** O que fica em `mensagem.tipo` (0003). */
export type TipoMidiaRegistro = "imagem" | "audio" | "documento";

export interface ClasseMidia {
  /** `type` do `/send/media` da UAZAPI. Todo áudio sai como nota de voz. */
  envio: "image" | "document" | "ptt";
  registro: TipoMidiaRegistro;
  extensao: string;
}

const d = (extensao: string): ClasseMidia => ({
  envio: "document",
  registro: "documento",
  extensao,
});
const i = (extensao: string): ClasseMidia => ({
  envio: "image",
  registro: "imagem",
  extensao,
});
// A UAZAPI converte qualquer áudio comum para OGG/Opus (doc do /send/media):
// o `audio/webm` do Chrome e o `audio/mp4` do Safari do iPhone saem como `ptt`.
const a = (extensao: string): ClasseMidia => ({
  envio: "ptt",
  registro: "audio",
  extensao,
});

const CLASSES: Record<string, ClasseMidia> = {
  "image/jpeg": i("jpg"),
  "image/png": i("png"),
  "image/webp": i("webp"),
  "application/pdf": d("pdf"),
  "application/msword": d("doc"),
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document":
    d("docx"),
  "application/vnd.ms-excel": d("xls"),
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
    d("xlsx"),
  "text/plain": d("txt"),
  "audio/webm": a("webm"),
  "audio/mp4": a("m4a"),
  "audio/x-m4a": a("m4a"),
  "audio/aac": a("aac"),
  "audio/ogg": a("ogg"),
  "audio/mpeg": a("mp3"),
  "audio/wav": a("wav"),
};

/** O `accept` do botão de anexar (o áudio entra pelo microfone). */
export const ACEITA_ANEXO = Object.entries(CLASSES)
  .filter(([, c]) => c.envio !== "ptt")
  .map(([mime]) => mime)
  .join(",");

/** `audio/webm;codecs=opus` vira `audio/webm`. */
export function tipoBase(mime: string): string {
  return mime.split(";")[0]!.trim().toLowerCase();
}

export function classificarMidia(mime: string): ClasseMidia | null {
  return CLASSES[tipoBase(mime)] ?? null;
}

/** O parâmetro só reduz o teto técnico; sem parâmetro válido, vale o teto. */
export function limiteMidiaBytes(parametro: number | null | undefined): number {
  return typeof parametro === "number" && parametro > 0
    ? Math.min(Math.floor(parametro), TETO_TECNICO_BYTES)
    : TETO_TECNICO_BYTES;
}

export function megas(bytes: number): string {
  return (bytes / 1_000_000).toLocaleString("pt-BR", {
    maximumFractionDigits: 1,
  });
}

export type ConferenciaMidia =
  | { ok: true; classe: ClasseMidia }
  | { ok: false; erro: string };

export function conferirMidia(
  arquivo: { tipo: string; tamanho: number },
  maxBytes: number,
): ConferenciaMidia {
  const classe = classificarMidia(arquivo.tipo);
  if (!classe) {
    return {
      ok: false,
      erro: "Este tipo de arquivo não sai por aqui. Envie foto (JPG, PNG), PDF, Word, Excel ou texto.",
    };
  }
  if (arquivo.tamanho <= 0) {
    return { ok: false, erro: "O arquivo está vazio. Escolha outro." };
  }
  if (arquivo.tamanho > maxBytes) {
    return {
      ok: false,
      erro: `O arquivo tem ${megas(arquivo.tamanho)} MB e o limite é ${megas(maxBytes)} MB. Envie um arquivo menor.`,
    };
  }
  return { ok: true, classe };
}

/**
 * Nome que a família vê no documento: neutro, com data e hora de Brasília.
 * O nome original do arquivo nunca sai do aparelho (pode ter nome de paciente).
 */
export function nomeNeutro(extensao: string, agora: Date = new Date()): string {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
      .formatToParts(agora)
      .map((parte) => [parte.type, parte.value]),
  );
  return `kraamzorg-${p.year}${p.month}${p.day}-${p.hour}${p.minute}.${extensao}`;
}

/** Como a mídia enviada aparece quando o registro cai no caminho de texto (sem a 0115). */
export const FRASE_ENVIADA: Record<TipoMidiaRegistro, string> = {
  imagem: "Foto enviada pelo sistema",
  audio: "Áudio enviado pelo sistema",
  documento: "Documento enviado pelo sistema",
};
