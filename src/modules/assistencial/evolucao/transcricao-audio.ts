import "server-only";
import {
  criarArmazenamentoAudio,
  type ArmazenamentoAudio,
} from "@/lib/checklist/armazenamento-audio";
import { codigoDominio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type { EvolucaoRepositorio } from "@/lib/dados/tipos-evolucao";

/**
 * Transcrição do áudio do atendimento (PRD 6.5, 21.3 e L-04; migration 0074).
 * Caminho pronto e DESLIGADO: mandar áudio clínico a um provedor externo
 * exige a aprovação da controladora, então `parametro.transcricao_audio_ativa`
 * nasce falso. Quem decide é o banco (`api.iniciar_transcricao_audio` recusa
 * com o parâmetro em falso), e só depois dele o arquivo é lido e enviado.
 *
 * Só no servidor: a chave nunca chega ao navegador. Sem a chave
 * (OPENAI_API_KEY) ou sem o modelo (OPENAI_MODELO_TRANSCRICAO), nada sai e o
 * áudio nem é marcado. Nada do áudio nem do texto vai para log: em qualquer
 * falha, só o motivo volta.
 */
const URL_OPENAI = "https://api.openai.com/v1/audio/transcriptions";

export type ResultadoTranscricao =
  | { ok: true }
  | {
      ok: false;
      motivo: "desligada" | "sem_provedor" | "sem_arquivo" | "falhou";
    };

function configuracao(): { chave: string; modelo: string } | null {
  const chave = process.env.OPENAI_API_KEY?.trim();
  const modelo = process.env.OPENAI_MODELO_TRANSCRICAO?.trim();
  return chave && modelo ? { chave, modelo } : null;
}

export async function transcreverAudio(
  audioId: string,
  deps: {
    evolucoes?: Pick<
      EvolucaoRepositorio,
      "iniciarTranscricaoAudio" | "gravarTranscricaoAudio"
    >;
    armazenamento?: Pick<ArmazenamentoAudio, "ler">;
    fetchImpl?: typeof fetch;
  } = {},
): Promise<ResultadoTranscricao> {
  const config = configuracao();
  if (!config) return { ok: false, motivo: "sem_provedor" };
  const evolucoes = deps.evolucoes ?? (await obterRepositorios()).evolucoes;

  let arquivoPath: string;
  try {
    ({ arquivoPath } = await evolucoes.iniciarTranscricaoAudio(audioId));
  } catch (erro) {
    if (codigoDominio(erro, "audio") === "transcricao_desligada") {
      return { ok: false, motivo: "desligada" };
    }
    throw erro;
  }

  let texto: string | null = null;
  let motivo: "sem_arquivo" | "falhou" = "falhou";
  try {
    const armazenamento = deps.armazenamento ?? (await criarArmazenamentoAudio());
    const arquivo = await armazenamento.ler(arquivoPath);
    if (!arquivo) {
      motivo = "sem_arquivo";
    } else {
      const corpo = new FormData();
      corpo.set("model", config.modelo);
      corpo.set("language", "pt");
      corpo.set("response_format", "json");
      // Nome neutro: o caminho do storage não vai ao provedor.
      corpo.set(
        "file",
        new Blob([new Uint8Array(arquivo.bytes)], { type: arquivo.tipo }),
        "audio",
      );
      const resposta = await (deps.fetchImpl ?? fetch)(URL_OPENAI, {
        method: "POST",
        headers: { Authorization: `Bearer ${config.chave}` },
        body: corpo,
        signal: AbortSignal.timeout(120_000),
        cache: "no-store",
      });
      if (resposta.ok) {
        const saida = (await resposta.json()) as { text?: unknown };
        texto =
          typeof saida.text === "string" && saida.text.trim()
            ? saida.text.trim()
            : null;
      }
    }
  } catch {
    texto = null;
  }
  // Com ou sem texto o áudio sai de "transcrevendo": sem texto vira erro e pode tentar de novo.
  await evolucoes.gravarTranscricaoAudio(audioId, texto);
  return texto ? { ok: true } : { ok: false, motivo };
}
