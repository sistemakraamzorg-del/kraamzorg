"use server";

import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { modoDados } from "@/lib/dados/modo";
import { ErroRepositorio } from "@/lib/dados/erros";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { criarMensageiro } from "@/lib/messaging";

/**
 * [R8, D-35] "Enviar pelo WhatsApp" do cartão de nascimento: a imagem montada
 * no aparelho vai direto ao WhatsApp da família pelo número oficial. Ela só
 * passa pela memória do servidor: nunca vai ao banco nem ao storage, e a
 * conversa guarda só a legenda.
 *
 * O banco decide (api.preparar_envio_arte, 0095): papel, AAL2, acesso à
 * família, nascimento registrado, legenda aprovada e o freio. A mesma
 * conferência roda de novo no instante de sair (invariante 3).
 */

// ponytail: teto técnico do corpo da ação (next.config, serverActions 4 MB,
// com o base64 33% maior); não é regra de negócio.
const BYTES_MAX = 2_900_000;
const ASSINATURA_PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const FRASES: Record<string, string> = {
  texto_nao_aprovado:
    "A legenda do cartão ainda está em revisão. Use Compartilhar ou Baixar por enquanto.",
  sem_telefone:
    "A família não tem telefone de WhatsApp no cadastro. Use Compartilhar ou Baixar.",
  sem_nascimento: "O cartão sai depois do nascimento registrado na ficha.",
  fora_da_lista_de_teste:
    "Em homologação o envio só vale para os números de teste. Use Compartilhar.",
  conversa_nao_iniciada_pela_familia:
    "A família ainda não escreveu para o número da Kraamzorg. Use Compartilhar ou Baixar.",
};
const FRASE_FREIO =
  "Esta família está num momento que pede cuidado. Nada sai automaticamente agora.";
const FRASE_PADRAO =
  "Não deu para enviar agora. Tente de novo ou use Compartilhar.";

export type ResultadoEnvioArte =
  | { ok: true }
  | { ok: false; erro: string };

function frase(motivo: string): string {
  if (FRASES[motivo]) return FRASES[motivo];
  if (motivo.startsWith("freio") || motivo === "nao_contatar") return FRASE_FREIO;
  return FRASE_PADRAO;
}

function pngValido(base64: string): boolean {
  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) return false;
  const bytes = Buffer.from(base64, "base64");
  if (bytes.length === 0 || bytes.length > BYTES_MAX) return false;
  return ASSINATURA_PNG.every((b, i) => bytes[i] === b);
}

export async function acaoEnviarArte(
  familiaId: string,
  imagemBase64: string,
): Promise<ResultadoEnvioArte> {
  await exigirSessao("/familias");
  if (!z.uuid().safeParse(familiaId).success || typeof imagemBase64 !== "string") {
    return { ok: false, erro: "Atualize a tela e tente de novo." };
  }
  if (!pngValido(imagemBase64)) {
    return { ok: false, erro: "A imagem não saiu inteira. Feche e abra a arte de novo." };
  }
  if (modoDados() === "demonstracao") {
    return { ok: false, erro: "Na demonstração o cartão não sai pelo WhatsApp. Use Compartilhar." };
  }

  try {
    const cliente = await criarClienteServidor();
    const preparar = async () =>
      (await rpcPendente(cliente, "preparar_envio_arte", {
        p_familia_id: familiaId,
      })) as { enviar?: boolean; motivo?: string; telefone?: string; legenda?: string };

    const preparo = await preparar();
    if (preparo.enviar !== true || !preparo.telefone || !preparo.legenda) {
      return { ok: false, erro: frase(preparo.motivo ?? "") };
    }

    const resultado = await criarMensageiro("uazapi").enviar(
      {
        familiaId,
        categoria: "operacional",
        destinatario: "familia",
        telefoneOuJid: preparo.telefone,
        texto: preparo.legenda,
        imagemBase64,
        contexto: "arte_boas_vindas",
      },
      async () => {
        const agora = await preparar();
        const pode = agora.enviar === true;
        return { pode, motivo: pode ? "" : frase(agora.motivo ?? ""), codigo: agora.motivo };
      },
    );
    if (!resultado.ok) return { ok: false, erro: resultado.motivo || FRASE_PADRAO };

    // A imagem já saiu: falha no registro não volta atrás nem reenvia.
    await rpcPendente(cliente, "registrar_envio_arte", {
      p_familia_id: familiaId,
    }).catch(() => null);
    return { ok: true };
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return {
        ok: false,
        erro: "O envio pelo WhatsApp é do comercial, da coordenação e da diretoria, com o código do aplicativo de verificação. Use Compartilhar.",
      };
    }
    return { ok: false, erro: FRASE_PADRAO };
  }
}
