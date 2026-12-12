import type { CanaisMarketing, CanalCaptacao } from "@/lib/dados/tipos-relacao";
import { montarLinkWhatsApp } from "@/lib/messaging/link-whatsapp";

/** Código de origem que vai no texto: prefixo, traço e o código do canal. */
export function codigoDeOrigem(prefixo: string | null, codigo: string): string {
  return prefixo ? `${prefixo}-${codigo}` : codigo;
}

/** Texto pré-preenchido do canal: o texto-modelo com o código no lugar de {codigo}. */
export function textoDoCanal(
  canais: Pick<CanaisMarketing, "prefixo" | "textoModelo">,
  canal: Pick<CanalCaptacao, "codigo">,
): string | null {
  if (!canais.textoModelo) return null;
  return canais.textoModelo.replaceAll(
    "{codigo}",
    codigoDeOrigem(canais.prefixo, canal.codigo),
  );
}

/** Link wa.me do canal, com o texto pré-preenchido. */
export function linkWhatsAppDoCanal(
  canais: Pick<CanaisMarketing, "numeroE164" | "prefixo" | "textoModelo">,
  canal: Pick<CanalCaptacao, "codigo">,
): string | null {
  const texto = textoDoCanal(canais, canal);
  if (!canais.numeroE164 || !texto) return null;
  return montarLinkWhatsApp(canais.numeroE164, texto);
}

/** Endereço da página de captação do canal. */
export function linkDaPagina(enderecoBase: string, codigo: string): string {
  return `${enderecoBase}/c/${codigo.toLowerCase()}`;
}

/**
 * [D-39] Página do canal com o modelo de UTM: a agência troca as palavras em
 * maiúsculas pelos valores da campanha (só letras sem acento, números, _ e -).
 */
export function linkDaPaginaComUtm(enderecoBase: string, codigo: string): string {
  return `${linkDaPagina(enderecoBase, codigo)}?utm_source=FONTE&utm_medium=MEIO&utm_campaign=CAMPANHA`;
}

/** [D-39] Parâmetros de URL prontos para o campo do Gerenciador de Anúncios da Meta. */
export const PARAMETROS_UTM_META =
  "utm_source=meta&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}";
