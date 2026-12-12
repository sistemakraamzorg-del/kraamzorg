import type { Mensageiro } from "@/lib/messaging";

/**
 * [v5 6.3, D-38] A regra do envio automático dos parabéns pelo nascimento,
 * sem sessão nem banco: preparar (o banco confere e reserva), enviar pelo
 * adaptador com o freio reconsultado no instante de sair, registrar. Fora de
 * acoes.ts de propósito: arquivo "use server" só exporta ação.
 */

/** Motivos em que não há o que avisar: os parabéns já foram ou não são daqui. */
const SILENCIOSOS = new Set([
  "sem_tarefa",
  "ja_tentado",
  "nao_automatico",
  "sem_nascimento",
  "sem_titular",
  "demonstracao",
]);

const FRASES: Record<string, string> = {
  texto_nao_aprovado: "o texto dos parabéns ou do card ainda está em revisão",
  sem_telefone: "a família não tem telefone de WhatsApp no cadastro",
  fora_da_lista_de_teste:
    "em homologação o envio só vale para os números de teste",
  conversa_nao_iniciada_pela_familia:
    "a família ainda não escreveu para o número da Kraamzorg",
  fora_da_janela: "está fora do horário de envio de mensagens",
  nao_contatar: "a família pediu para não ser contatada",
};
const FRASE_FREIO = "a família está num momento que pede cuidado";
const FRASE_PADRAO = "o envio pelo WhatsApp não respondeu";

export type ResultadoParabens =
  { enviado: true } | { enviado: false; aviso: string | null };

export function naoSaiu(motivo: string): ResultadoParabens {
  if (SILENCIOSOS.has(motivo)) return { enviado: false, aviso: null };
  const porque =
    FRASES[motivo] ??
    (motivo.startsWith("freio") || motivo === "familia_em_estado_sensivel"
      ? FRASE_FREIO
      : FRASE_PADRAO);
  return {
    enviado: false,
    aviso: `Os parabéns não saíram sozinhos: ${porque}. A tarefa continua aberta com o texto, e o card está logo abaixo.`,
  };
}

/** O banco, como a ação precisa dele (trocado nos testes). */
export interface PortaParabens {
  preparar(familiaId: string): Promise<{
    enviar: boolean;
    motivo?: string;
    execucaoId?: string;
    telefone?: string;
    legenda?: string;
  }>;
  liberado(execucaoId: string): Promise<{ pode: boolean; motivo: string }>;
  registrar(
    execucaoId: string,
    enviado: boolean,
    motivo: string | null,
  ): Promise<void>;
}

/** A regra do envio, sem sessão nem banco (testada em envio-parabens.test.ts). */
export async function enviarParabens(
  familiaId: string,
  imagemBase64: string,
  porta: PortaParabens,
  mensageiro: Mensageiro,
): Promise<ResultadoParabens> {
  const preparo = await porta.preparar(familiaId);
  if (
    !preparo.enviar ||
    !preparo.execucaoId ||
    !preparo.telefone ||
    !preparo.legenda
  ) {
    // Reserva feita e dado faltando: devolve a vez à tarefa humana.
    if (preparo.enviar && preparo.execucaoId) {
      await porta
        .registrar(preparo.execucaoId, false, "preparo_incompleto")
        .catch(() => undefined);
    }
    return naoSaiu(preparo.motivo ?? "");
  }
  const execucaoId = preparo.execucaoId;

  let motivo: string | null = null;
  let enviado = false;
  try {
    const resultado = await mensageiro.enviar(
      {
        familiaId,
        categoria: "operacional",
        destinatario: "familia",
        telefoneOuJid: preparo.telefone,
        texto: preparo.legenda,
        imagemBase64,
        contexto: "parabens_nascimento",
      },
      // O freio de novo, no instante de sair (invariante 3).
      async () => {
        const agora = await porta.liberado(execucaoId);
        if (!agora.pode) motivo = agora.motivo || "freio";
        return { pode: agora.pode, motivo: agora.motivo, codigo: agora.motivo };
      },
    );
    if (!resultado.ok) motivo ??= resultado.codigo ?? "falha_no_envio";
    // Captura de homologação não é envio: a tarefa continua aberta.
    else if (resultado.capturado) motivo = "capturado";
    else enviado = true;
  } catch {
    motivo ??= "falha_no_envio";
  }

  // A imagem já saiu (ou não): falha no registro não volta atrás nem reenvia.
  await porta.registrar(execucaoId, enviado, motivo).catch(() => undefined);
  return enviado ? { enviado: true } : naoSaiu(motivo ?? "");
}
