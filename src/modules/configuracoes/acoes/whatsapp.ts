"use server";

import { headers } from "next/headers";
import { exigirSessao } from "@/lib/auth/sessao";
import { bancoAgente, bancoAgenteConfigurado } from "@/modules/isadora/banco";
import { motorDoBanco } from "@/modules/isadora/config";
import {
  conectarInstancia,
  desconectarInstancia,
  ligarWebhookIsadora,
  situacaoConexao,
  type ResultadoConexao,
} from "@/modules/isadora/conexao-uazapi";

export type EstadoWhatsapp =
  | ResultadoConexao
  | { ok: false; erro: "sem_permissao" | "endereco_local" | "motor_desligado" };

/**
 * A tela fala com a UAZAPI usando o token do servidor, sem passar pelo banco:
 * a permissão é conferida aqui. Só a diretoria, com MFA (AAL2).
 */
async function podeMexer(): Promise<boolean> {
  const sessao = await exigirSessao("/configuracoes");
  return sessao.papeis.includes("diretoria") && sessao.aal === "aal2";
}

export async function situacaoWhatsappAction(): Promise<EstadoWhatsapp> {
  if (!(await podeMexer())) return { ok: false, erro: "sem_permissao" };
  return situacaoConexao();
}

export async function conectarWhatsappAction(): Promise<EstadoWhatsapp> {
  if (!(await podeMexer())) return { ok: false, erro: "sem_permissao" };
  return conectarInstancia();
}

export async function desconectarWhatsappAction(): Promise<EstadoWhatsapp> {
  if (!(await podeMexer())) return { ok: false, erro: "sem_permissao" };
  return desconectarInstancia();
}

export async function ligarWebhookAction(): Promise<EstadoWhatsapp> {
  if (!(await podeMexer())) return { ok: false, erro: "sem_permissao" };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  // A UAZAPI está na internet: endereço local nunca recebe o webhook.
  if (!host || /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(host) || host.endsWith(".localhost")) {
    return { ok: false, erro: "endereco_local" };
  }
  // Com o motor em "n8n" a rota do app ignora as mensagens: trazer o webhook antes
  // da virada deixaria a família sem resposta. Sem banco do agente, também recusa.
  const motor = bancoAgenteConfigurado()
    ? await motorDoBanco(bancoAgente()).catch(() => null)
    : null;
  if (motor !== "nativo") return { ok: false, erro: "motor_desligado" };
  return ligarWebhookIsadora(`https://${host}`);
}
