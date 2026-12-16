"use server";

import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { exigirSessao } from "@/lib/auth/sessao";
import { COOKIE_BUSCA_PIPELINE, destinoDoFiltro } from "./busca-fora-da-url";

/**
 * Filtros de Vendas por POST (LGPD-03): o termo da busca vai para o cookie
 * e o endereço fica só com os outros filtros e a chave. Ver
 * `busca-fora-da-url.ts`.
 */
export async function filtrarPipeline(formulario: FormData): Promise<void> {
  await exigirSessao("/pipeline");
  const { caminho, cookie } = destinoDoFiltro(formulario, () =>
    randomUUID().slice(0, 8),
  );
  const loja = await cookies();
  if (cookie) {
    loja.set(COOKIE_BUSCA_PIPELINE, cookie, {
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      path: "/pipeline",
    });
  } else {
    loja.delete({ name: COOKIE_BUSCA_PIPELINE, path: "/pipeline" });
  }
  redirect(caminho);
}
