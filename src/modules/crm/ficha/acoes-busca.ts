"use server";

import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { BUSCA_MAXIMO } from "../pipeline/busca-fora-da-url";
import { listarFamiliasTela } from "./dados";
import type { FamiliaListaTela } from "./tipos";

/**
 * Busca de famílias no servidor (nome ou telefone, além do limite da lista)
 * por ação, e não por `?busca=`: o termo nunca vai para a URL (LGPD-03).
 * Devolve `null` quando a consulta falha. Recebe o formulário, e não o
 * texto solto: o registro de ações do Next em desenvolvimento mostra os
 * argumentos simples, e o termo não deve aparecer nem ali.
 */
export async function buscarFamilias(
  formulario: FormData,
): Promise<FamiliaListaTela[] | null> {
  await exigirSessao("/familias");
  const busca = z
    .string()
    .trim()
    .min(1)
    .max(BUSCA_MAXIMO)
    .safeParse(formulario.get("busca"));
  if (!busca.success) return [];
  try {
    return await listarFamiliasTela({ busca: busca.data });
  } catch {
    return null;
  }
}
