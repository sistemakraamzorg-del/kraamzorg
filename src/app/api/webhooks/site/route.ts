import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { criarClienteServico } from "@/lib/db/cliente-servico";
import { origemDaRequisicao } from "@/modules/crm/formulario/origem";
import { nomeAceitavel, normalizarCampos, textoOuNulo, todasAsRespostas } from "@/modules/captacao/site-lead";

export const runtime = "nodejs";

/**
 * [0100, 0102, D-37] Formulário do site entra no CRM. Serve para qualquer
 * formulário, de qualquer domínio, que leve a chave de API.
 *
 * A chave (uma ou mais em `SITE_LEAD_CHAVES`, separadas por vírgula) vem no
 * cabeçalho `X-Api-Key`, em `Authorization: Bearer`, no campo `chave` ou em
 * `?chave=` na URL. Ela fica no HTML do formulário, então funciona como
 * identificador, não como segredo: a proteção de verdade é o limite por IP
 * (HMAC), o teto diário de mensagens, uma mensagem por telefone, o filtro do
 * nome e nunca sobrescrever quem já existe.
 *
 * Todas as respostas do formulário vão para a linha do tempo da família.
 * A resposta da rota só diz se foi aceito. Nada do corpo vai para log.
 */

const TAMANHO_MAX = 16_000;
// Campo isca: escondido no formulário; pessoa não preenche, robô preenche.
const CAMPO_ISCA = "empresa";

// Sem credencial (cookie), então qualquer origem pode chamar: quem decide é a chave.
const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, X-Api-Key, Authorization",
  "Access-Control-Max-Age": "86400",
};

function chaveValida(recebida: string | null): boolean {
  if (!recebida) return false;
  const alvo = createHash("sha256").update(recebida).digest();
  return (process.env.SITE_LEAD_CHAVES ?? "")
    .split(",")
    .map((c) => c.trim())
    .filter((c) => c.length >= 16)
    .some((c) => timingSafeEqual(createHash("sha256").update(c).digest(), alvo));
}

function chaveDoPedido(request: NextRequest, campos: Record<string, unknown> | null): string | null {
  const auth = request.headers.get("authorization");
  const campo = campos?.chave;
  return (
    request.headers.get("x-api-key") ??
    (auth?.startsWith("Bearer ") ? auth.slice(7) : null) ??
    (typeof campo === "string" ? campo : null) ??
    request.nextUrl.searchParams.get("chave")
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

export function OPTIONS(): NextResponse {
  return new NextResponse(null, { status: 204, headers: CORS });
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  const responder = (status: number, corpo: Record<string, unknown>) =>
    NextResponse.json(corpo, { status, headers: CORS });

  const campos = await lerCampos(request);
  if (!chaveValida(chaveDoPedido(request, campos))) return responder(403, { ok: false });
  if (!campos) return responder(400, { ok: false, erro: "corpo_invalido" });
  // Robô: finge que deu certo e não grava nada.
  if (textoOuNulo(campos[CAMPO_ISCA], 200)) return responder(202, { ok: true });

  const dados = normalizarCampos(campos);
  if (!dados.nome || !dados.whatsapp) return responder(400, { ok: false, erro: "nome_e_whatsapp_obrigatorios" });
  if (!nomeAceitavel(dados.nome)) return responder(400, { ok: false, erro: "dados_invalidos" });

  const formulario =
    textoOuNulo(campos.formulario, 80) ??
    textoOuNulo(request.headers.get("origin"), 80) ??
    "sem nome";

  try {
    const { data, error } = await criarClienteServico("webhook_site").rpc("site_lead_receber", {
      dados: { ...dados, formulario, respostas: todasAsRespostas(campos, [CAMPO_ISCA, "chave"]) },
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
