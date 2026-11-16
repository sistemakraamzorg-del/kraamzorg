"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { definirAreaNotificacao, ErroAreaNotificacao } from "./preferencias";

export interface EstadoAreaNotificacao {
  erro?: string;
}

const esquema = z.object({
  area: z.string().trim().min(1).max(60),
  ativa: z.enum(["true", "false"]),
});

/**
 * [v4.8] Liga ou desliga uma área de notificação para quem está logado
 * (PRD 6.7). A pessoa só mexe na própria preferência: o banco usa o
 * `auth.uid()`, nada vem do formulário além da área. Área clínica é recusada
 * pelo banco, mesmo que alguém monte o pedido à mão.
 */
export async function alternarAreaNotificacaoAction(
  _anterior: EstadoAreaNotificacao,
  formulario: FormData,
): Promise<EstadoAreaNotificacao> {
  await exigirSessao();
  const entrada = esquema.safeParse({
    area: formulario.get("area"),
    ativa: formulario.get("ativa"),
  });
  if (!entrada.success) {
    return { erro: "Não deu para entender o pedido. Atualize a tela." };
  }
  try {
    await definirAreaNotificacao(
      entrada.data.area,
      entrada.data.ativa === "true",
    );
  } catch (erro) {
    if (erro instanceof ErroAreaNotificacao) return { erro: erro.message };
    return {
      erro: "Não deu para salvar agora. Tente de novo em instantes.",
    };
  }
  revalidatePath("/mais/notificacoes");
  return {};
}
