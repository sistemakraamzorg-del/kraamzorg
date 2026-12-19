import "server-only";
import { revalidatePath } from "next/cache";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { modoDados } from "@/lib/dados/modo";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { criarMensageiro, type ResultadoEnvio } from "@/lib/messaging";
import { criarVerificadorFreio } from "@/modules/mensageria/tarefas/verificador-freio";
import { conferirMidia, limiteMidiaBytes, nomeNeutro } from "./midia";
import { ERRO_RESPOSTA_DESLIGADA, conferirEnvioDaConversa } from "./porta-envio";
import { registrarEnvioMidiaConversa } from "./registrar-envio";

/**
 * `parametro.conversa_midia.max_bytes` por `api.conversa_midia_limites`
 * (0115), limitado ao teto técnico. Sem a função ou sem o parâmetro, o teto.
 */
export async function obterLimiteMidiaBytes(): Promise<number> {
  if (modoDados() === "demonstracao") return limiteMidiaBytes(null);
  try {
    const r = (await rpcPendente(
      await criarClienteServidor(),
      "conversa_midia_limites",
      {},
    )) as { max_bytes?: number | null } | null;
    return limiteMidiaBytes(r?.max_bytes);
  } catch {
    return limiteMidiaBytes(null);
  }
}

export interface ResultadoMidia {
  /** Status HTTP da rota. */
  status: number;
  erro?: string;
  sucesso?: string;
}

/**
 * [R11, D-41] Foto, documento ou nota de voz que a equipe envia pela conversa.
 * Mesmo caminho do texto: as conferências de `porta-envio.ts`, o adaptador de
 * mensageria (que confere o freio) e o registro com quem enviou. Só o canal
 * `uazapi` leva mídia. O arquivo passa pela memória do servidor e some: não
 * vai ao banco, ao storage nem ao log, e o nome original nunca é lido.
 */
export async function enviarMidiaDaConversa(
  conversaId: string,
  arquivo: File,
  legendaBruta: string,
): Promise<ResultadoMidia> {
  const porta = await conferirEnvioDaConversa(conversaId);
  if (porta.erro !== undefined) return { status: 409, erro: porta.erro };
  if (porta.canal === "manual") {
    return { status: 409, erro: ERRO_RESPOSTA_DESLIGADA };
  }
  if (porta.canal !== "uazapi") {
    return {
      status: 409,
      erro: "Este canal ainda não envia foto, arquivo nem áudio. Responda pelo botão Abrir no WhatsApp.",
    };
  }

  const conferencia = conferirMidia(
    { tipo: arquivo.type, tamanho: arquivo.size },
    await obterLimiteMidiaBytes(),
  );
  if (!conferencia.ok) return { status: 422, erro: conferencia.erro };
  const { classe } = conferencia;
  // Nota de voz não tem legenda no WhatsApp.
  const legenda = classe.envio === "ptt" ? "" : legendaBruta.trim();

  // Mídia enviada pela equipe na conversa é envio manual: passa fora da janela.
  const verificar = criarVerificadorFreio({ origem: "manual" });
  let resultado: ResultadoEnvio;
  if (modoDados() === "demonstracao") {
    // Sem provedor na demonstração: o freio é conferido e o envio, simulado.
    const freio = await verificar({
      familiaId: porta.familiaId,
      categoria: "conteudo",
      canal: "uazapi",
    });
    resultado = freio.pode
      ? { ok: true, canal: "uazapi", modo: "enviado", texto: legenda }
      : { ok: false, motivo: freio.motivo };
  } else {
    resultado = await criarMensageiro("uazapi").enviar(
      {
        familiaId: porta.familiaId,
        categoria: "conteudo",
        destinatario: "familia",
        telefoneOuJid: porta.telefoneE164,
        texto: legenda,
        midia: {
          tipo: classe.envio,
          base64: Buffer.from(await arquivo.arrayBuffer()).toString("base64"),
          mimetype: arquivo.type.split(";")[0]!.trim().toLowerCase(),
          nomeArquivo: nomeNeutro(classe.extensao),
        },
      },
      verificar,
    );
  }
  if (!resultado.ok) return { status: 409, erro: resultado.motivo };

  // Já saiu. Se o registro falhar, não peça para tentar de novo: a família
  // receberia duas vezes.
  revalidatePath(`/conversas/${conversaId}`);
  revalidatePath("/conversas");
  try {
    await registrarEnvioMidiaConversa(
      conversaId,
      classe.registro,
      legenda,
      resultado.idExterno,
    );
  } catch {
    return {
      status: 200,
      sucesso:
        "O arquivo saiu, mas não deu para registrar na conversa. Não envie de novo.",
    };
  }
  return { status: 200, sucesso: "Enviado." };
}
