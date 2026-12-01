import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServico } from "@/lib/db/cliente-servico";
import { origemDaRequisicao } from "@/modules/crm/formulario/origem";
import { nomeAceitavel, normalizarCampos, textoOuNulo } from "@/modules/captacao/site-lead";

export const runtime = "nodejs";

/**
 * [0100, D-37] Formulário do site (nome, WhatsApp, cidade, bairro, DPP, como
 * conheceu, quer a reunião online, aceita conteúdo) entra no CRM.
 *
 * Quem pode chamar:
 * - o navegador, com o cabeçalho Origin numa das origens de
 *   `SITE_LEAD_ORIGENS` (lista separada por vírgula, ex.
 *   "https://kraamzorg.com.br,https://www.kraamzorg.com.br");
 * - um servidor (ferramenta de formulário), sem Origin, com
 *   `Authorization: Bearer <SITE_LEAD_SEGREDO>`.
 *
 * O banco limita por IP (HMAC), deduplica pelo telefone e nunca sobrescreve
 * quem já existe. A resposta só diz se foi aceito: nunca dado nem se o
 * telefone já existia. Nada do corpo vai para log.
 */

const TAMANHO_MAX = 8_000;
// Campo isca: escondido no formulário; pessoa não preenche, robô preenche.
const CAMPO_ISCA = "empresa";

function origensPermitidas(): string[] {
  return (process.env.SITE_LEAD_ORIGENS ?? "")
    .split(",")
    .map((o) => o.trim().replace(/\/$/, ""))
    .filter(Boolean);
}

function cabecalhosCors(origem: string | null): Record<string, string> {
  if (!origem || !origensPermitidas().includes(origem)) return {};
  return {
    "Access-Control-Allow-Origin": origem,
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
}

function segredoValido(cabecalho: string | null): boolean {
  const esperado = process.env.SITE_LEAD_SEGREDO;
  const recebido = cabecalho?.startsWith("Bearer ") ? cabecalho.slice(7) : null;
  if (!esperado || !recebido) return false;
  return timingSafeEqual(
    createHash("sha256").update(esperado).digest(),
    createHash("sha256").update(recebido).digest(),
  );
}

async function lerCampos(request: NextRequest): Promise<Record<string, unknown> | null> {
  const bruto = await request.text().catch(() => null);
  if (bruto === null || bruto.length > TAMANHO_MAX) return null;
  const tipo = request.headers.get("content-type") ?? "";
  if (tipo.includes("application/x-www-form-urlencoded")) {
    return Object.fromEntries(new URLSearchParams(bruto));
  }
  try {
    const json: unknown = JSON.parse(bruto);
    if (!json || typeof json !== "object" || Array.isArray(json)) return null;
    // Algumas ferramentas mandam { fields: {...} } ou { form_fields: {...} }
    const obj = json as Record<string, unknown>;
    const dentro = obj.fields ?? obj.form_fields;
    return dentro && typeof dentro === "object" && !Array.isArray(dentro)
      ? (dentro as Record<string, unknown>)
      : obj;
  } catch {
    return null;
  }
}

export function OPTIONS(request: NextRequest): NextResponse {
  const cors = cabecalhosCors(request.headers.get("origin"));
  return new NextResponse(null, { status: Object.keys(cors).length ? 204 : 403, headers: cors });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const origem = request.headers.get("origin");
  const cors = cabecalhosCors(origem);
  const responder = (status: number, corpo: Record<string, unknown>) =>
    NextResponse.json(corpo, { status, headers: cors });

  const autorizado = origem ? Object.keys(cors).length > 0 : segredoValido(request.headers.get("authorization"));
  if (!autorizado) return responder(403, { ok: false });

  const campos = await lerCampos(request);
  if (!campos) return responder(400, { ok: false, erro: "corpo_invalido" });
  // Robô: finge que deu certo e não grava nada.
  if (textoOuNulo(campos[CAMPO_ISCA], 200)) return responder(202, { ok: true });

  const dados = normalizarCampos(campos);
  if (!dados.nome || !dados.whatsapp) return responder(400, { ok: false, erro: "nome_e_whatsapp_obrigatorios" });
  if (!nomeAceitavel(dados.nome)) return responder(400, { ok: false, erro: "dados_invalidos" });

  try {
    const { data, error } = await criarClienteServico("webhook_site").rpc("site_lead_receber", {
      dados,
      origem: origemDaRequisicao(request.headers) ?? undefined,
    });
    if (error) throw new Error("rpc");
    const situacao = (data as { situacao?: string } | null)?.situacao;
    if (situacao === "ok") return responder(202, { ok: true });
    if (situacao === "invalido") return responder(400, { ok: false, erro: "dados_invalidos" });
    if (situacao === "limite") return responder(429, { ok: false, erro: "muitas_tentativas" });
    throw new Error(situacao ?? "sem_situacao");
  } catch {
    console.error("[webhook/site] falhou");
    return responder(500, { ok: false });
  }
}
