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
  type FalhaConexao,
  type ResultadoConexao,
  type SituacaoConexao,
} from "@/modules/isadora/conexao-uazapi";

export type EstadoWhatsapp =
  | (SituacaoConexao & {
      /** Motor da Isadora em "nativo": a tela pode trazer o webhook sozinha. */
      motorNativo: boolean;
    })
  | FalhaConexao
  | { ok: false; erro: "sem_permissao" | "endereco_local" | "motor_desligado" };

/**
 * A tela fala com a UAZAPI usando o token do servidor, sem passar pelo banco:
 * a permissão é conferida aqui. Só a diretoria, com MFA (AAL2).
 */
async function podeMexer(): Promise<boolean> {
  const sessao = await exigirSessao("/configuracoes");
  return sessao.papeis.includes("diretoria") && sessao.aal === "aal2";
}

// Com o motor em "n8n" a rota do app ignora as mensagens. Sem banco do agente,
// conta como desligado.
async function motorNativo(): Promise<boolean> {
  if (!bancoAgenteConfigurado()) return false;
  return (await motorDoBanco(bancoAgente()).catch(() => null)) === "nativo";
}

async function comMotor(r: ResultadoConexao): Promise<EstadoWhatsapp> {
  return r.ok ? { ...r, motorNativo: await motorNativo() } : r;
}

export async function situacaoWhatsappAction(): Promise<EstadoWhatsapp> {
  if (!(await podeMexer())) return { ok: false, erro: "sem_permissao" };
  return comMotor(await situacaoConexao());
}

export async function conectarWhatsappAction(): Promise<EstadoWhatsapp> {
  if (!(await podeMexer())) return { ok: false, erro: "sem_permissao" };
  return comMotor(await conectarInstancia());
}

export async function desconectarWhatsappAction(): Promise<EstadoWhatsapp> {
  if (!(await podeMexer())) return { ok: false, erro: "sem_permissao" };
  return comMotor(await desconectarInstancia());
}

export async function ligarWebhookAction(): Promise<EstadoWhatsapp> {
  if (!(await podeMexer())) return { ok: false, erro: "sem_permissao" };
  const h = await headers();
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "";
  // A UAZAPI está na internet: endereço local nunca recebe o webhook.
  if (!host || /^(localhost|127\.|\[::1\]|0\.0\.0\.0)/.test(host) || host.endsWith(".localhost")) {
    return { ok: false, erro: "endereco_local" };
  }
  // Trazer o webhook antes da virada do motor deixaria a família sem resposta.
  if (!(await motorNativo())) return { ok: false, erro: "motor_desligado" };
  return comMotor(await ligarWebhookIsadora(`https://${host}`));
}
