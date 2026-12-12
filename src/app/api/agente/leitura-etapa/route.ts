import { segredoConfere } from "@/modules/isadora/webhook";
import { lerEtapas } from "@/modules/isadora/leitura-etapa";

export const runtime = "nodejs";
export const maxDuration = 300;

/**
 * [0108, PRD D-39] Backfill da etapa por leitura da conversa: a mesma leitura da
 * varredura, uma vez, sobre as conversas que já existem (sem a janela da leitura
 * contínua). Protegida como a varredura (`Authorization: Bearer <CRON_SECRET>`).
 *
 * Corpo JSON opcional: `{ "dry_run": true, "limite": 50, "apos": "<conversa_id>" }`.
 * `dry_run` é verdadeiro por padrão: devolve as mudanças propostas sem mover nada nem
 * gravar a marca de leitura (roda com a leitura desligada). Só `"dry_run": false`
 * aplica, e só com `parametro.agente_leitura_etapa.ativo` ligado. Cada chamada lê até
 * `limite` conversas em ordem de id; `proximo` é o cursor da próxima chamada (`apos`).
 * A resposta traz só ids e códigos de etapa, nunca texto de conversa.
 */
export async function POST(requisicao: Request): Promise<Response> {
  const cabecalho = requisicao.headers.get("authorization");
  const recebido = cabecalho?.startsWith("Bearer ") ? cabecalho.slice("Bearer ".length) : null;
  if (!segredoConfere(recebido, process.env.CRON_SECRET)) {
    return Response.json({ ok: false }, { status: 401 });
  }
  let corpo: { dry_run?: unknown; limite?: unknown; apos?: unknown } = {};
  try {
    corpo = (await requisicao.json()) ?? {};
  } catch {
    // sem corpo: dry run com o limite do parâmetro
  }
  const apos = typeof corpo.apos === "string" && /^[0-9a-f-]{36}$/i.test(corpo.apos) ? corpo.apos : null;
  const limite = typeof corpo.limite === "number" && Number.isInteger(corpo.limite) && corpo.limite > 0 ? corpo.limite : null;
  const dryRun = corpo.dry_run !== false;
  try {
    const r = await lerEtapas({ backfill: true, aplicar: !dryRun, limite, apos });
    return Response.json({ ok: true, dry_run: dryRun, ...r });
  } catch {
    return Response.json({ ok: false, erro: "erro_interno" }, { status: 500 });
  }
}
