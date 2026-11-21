import { segredoConfere } from "@/modules/isadora/webhook";
import { executarVarredura } from "@/modules/isadora/varredura";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * Varredura das entradas sem processamento do motor nativo da Isadora (PRD
 * 11.15): reprocessa as conversas cuja última mensagem de entrada ficou sem
 * resposta. Chamada pelo `pg_cron` do banco (a frente de proativos agenda) ou pelo
 * cron da Vercel, com `Authorization: Bearer <CRON_SECRET>`, comparado em tempo
 * constante. A resposta traz só contagens, nunca dado de família.
 */
async function tratar(requisicao: Request): Promise<Response> {
  const cabecalho = requisicao.headers.get("authorization");
  const recebido = cabecalho?.startsWith("Bearer ") ? cabecalho.slice("Bearer ".length) : null;
  if (!segredoConfere(recebido, process.env.CRON_SECRET)) {
    return Response.json({ ok: false }, { status: 401 });
  }
  try {
    return Response.json({ ok: true, ...(await executarVarredura()) });
  } catch {
    return Response.json({ ok: false, erro: "erro_interno" }, { status: 500 });
  }
}

export const GET = tratar;
export const POST = tratar;
