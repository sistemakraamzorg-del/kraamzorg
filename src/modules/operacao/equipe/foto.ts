import type { SessaoUsuario } from "@/lib/auth/tipos";

/**
 * Quem envia ou remove a foto da profissional (0090, R6d): coordenação ou
 * diretoria com MFA. Conferido no servidor antes de gravar no storage, porque
 * a chave de serviço do storage não olha papel nenhum; o banco confere de
 * novo em api.trocar_foto_profissional. Devolve a frase de recusa, ou nulo.
 */
export function recusaFotoProfissional(
  sessao: Pick<SessaoUsuario, "papeis" | "aal">,
): string | null {
  if (!sessao.papeis.some((p) => p === "coordenacao" || p === "diretoria"))
    return "Só a coordenação e a diretoria enviam a foto da profissional.";
  if (sessao.aal !== "aal2")
    return "Confirme o código do aplicativo autenticador para enviar a foto.";
  return null;
}
