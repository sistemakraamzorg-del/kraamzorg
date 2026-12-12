import { segredoConfere } from "@/modules/isadora/webhook";
import { executarVarredura } from "@/modules/isadora/varredura";
import { lerEtapas } from "@/modules/isadora/leitura-etapa";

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
    const varredura = await executarVarredura();
    // [0108, D-39] Depois das respostas, a etapa por leitura das conversas com mensagem
    // nova. Falha aqui nunca derruba a varredura; ler não envia nada à família.
    // A resposta leva só contagens (os movimentos com ids ficam no log).
    const leitura = await lerEtapas({ backfill: false, aplicar: true }).then(
      ({ movimentos: _movimentos, proximo: _proximo, ...contagens }) => contagens,
      () => ({ motivo: "erro_interno" }),
    );
    return Response.json({ ok: true, ...varredura, leitura });
  } catch {
    return Response.json({ ok: false, erro: "erro_interno" }, { status: 500 });
  }
}

export const GET = tratar;
export const POST = tratar;
