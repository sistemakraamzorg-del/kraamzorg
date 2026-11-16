import "server-only";
import { criarClienteServico } from "@/lib/db/cliente-servico";
import { modoDados } from "@/lib/dados/modo";
import { BUCKET_AUDIOS } from "./audio";

/**
 * Onde o áudio da visita fica (P39 item 6): bucket privado `audios-visita`
 * do Supabase Storage (criado pela migration 0074), com URL assinada curta (o
 * parâmetro `audio_url_assinada_segundos`, 60 s). Na demonstração, a memória
 * do processo. Só o servidor toca aqui: o navegador nunca recebe credencial
 * de storage, só a URL assinada.
 *
 * Mesmo padrão do bucket `documentos` (0063): não há política de
 * storage.objects para quem está logado, então o servidor usa a chave de
 * serviço, e só DEPOIS de o banco conferir papel, AAL2 e família
 * (`api.registrar_anexo_audio`, `api.audio_da_visita_para_ouvir`,
 * `api.iniciar_transcricao_audio`). Quem chama este adaptador responde por
 * essa ordem; no envio, o arquivo sobe antes do registro e é apagado se o
 * banco recusar.
 */
export interface ArmazenamentoAudio {
  guardar(caminho: string, bytes: Uint8Array, tipo: string): Promise<void>;
  /** Apaga o arquivo que o banco recusou registrar. Falha fica calada. */
  remover(caminho: string): Promise<void>;
  /** URL para ouvir que vale `segundos`. */
  urlAssinada(caminho: string, segundos: number): Promise<string>;
  /** Bytes do áudio, só para o servidor (transcrição, 0074); nulo se não existe. */
  ler(caminho: string): Promise<{ bytes: Uint8Array; tipo: string } | null>;
}

/**
 * Áudio de exemplo da demonstração: um tom curto gerado na hora (WAV de 8 bits,
 * mono), para o botão Ouvir funcionar nos áudios fictícios sem arquivo de
 * ninguém no repositório.
 */
function audioDeExemplo(): { bytes: Uint8Array; tipo: string } {
  const taxa = 8000;
  const amostras = taxa * 2;
  const bytes = new Uint8Array(44 + amostras);
  const v = new DataView(bytes.buffer);
  const ascii = (pos: number, t: string) =>
    [...t].forEach((c, i) => v.setUint8(pos + i, c.charCodeAt(0)));
  ascii(0, "RIFF");
  v.setUint32(4, 36 + amostras, true);
  ascii(8, "WAVEfmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, taxa, true);
  v.setUint32(28, taxa, true);
  v.setUint16(32, 1, true);
  v.setUint16(34, 8, true);
  ascii(36, "data");
  v.setUint32(40, amostras, true);
  for (let i = 0; i < amostras; i += 1) {
    const some = Math.min(1, i / 800, (amostras - i) / 800);
    bytes[44 + i] =
      128 + Math.round(40 * some * Math.sin((i * 2 * Math.PI * 330) / taxa));
  }
  return { bytes, tipo: "audio/wav" };
}

const CHAVE_GLOBAL = "__kraamzorgAudiosDemonstracao";

function armazenamentoEmMemoria(): ArmazenamentoAudio {
  const g = globalThis as unknown as Record<
    string,
    Map<string, { bytes: Uint8Array; tipo: string }>
  >;
  g[CHAVE_GLOBAL] ??= new Map();
  const mapa = g[CHAVE_GLOBAL]!;
  return {
    async guardar(caminho, bytes, tipo) {
      mapa.set(caminho, { bytes, tipo });
    },
    async remover(caminho) {
      mapa.delete(caminho);
    },
    async urlAssinada(caminho) {
      const guardado = mapa.get(caminho) ?? audioDeExemplo();
      return `data:${guardado.tipo};base64,${Buffer.from(guardado.bytes).toString("base64")}`;
    },
    async ler(caminho) {
      return mapa.get(caminho) ?? null;
    },
  };
}

/** Só `visitas/<visita>/<arquivo>.<ext>`: a chave de serviço não toca em mais nada. */
const CAMINHO_DE_AUDIO =
  /^visitas\/[0-9a-f-]{36}\/[0-9a-f-]{36}\.[a-z0-9]{2,5}$/;

function armazenamentoSupabase(): ArmazenamentoAudio {
  const balde = (caminho: string) => {
    if (!CAMINHO_DE_AUDIO.test(caminho)) {
      throw new Error("storage: caminho fora do padrão");
    }
    return criarClienteServico("armazenamento_privado").storage.from(
      BUCKET_AUDIOS,
    );
  };
  return {
    async guardar(caminho, bytes, tipo) {
      const { error } = await balde(caminho).upload(caminho, bytes, {
        contentType: tipo,
        upsert: false,
      });
      if (error) throw new Error(`storage: ${error.message}`);
    },
    async remover(caminho) {
      try {
        await balde(caminho).remove([caminho]);
      } catch {
        // O arquivo fica para a rotina de retenção; o erro original é o que importa.
      }
    },
    async urlAssinada(caminho, segundos) {
      const { data, error } = await balde(caminho).createSignedUrl(
        caminho,
        segundos,
      );
      if (error || !data)
        throw new Error(`storage: ${error?.message ?? "sem URL"}`);
      return data.signedUrl;
    },
    async ler(caminho) {
      const { data, error } = await balde(caminho).download(caminho);
      if (error || !data) return null;
      return {
        bytes: new Uint8Array(await data.arrayBuffer()),
        tipo: data.type || "application/octet-stream",
      };
    },
  };
}

export async function criarArmazenamentoAudio(): Promise<ArmazenamentoAudio> {
  if (modoDados() === "demonstracao") return armazenamentoEmMemoria();
  return armazenamentoSupabase();
}
