import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { depsReais } from "@/modules/isadora/proativos/deps";
import { executarProativos, TAREFAS_PROATIVAS } from "@/modules/isadora/proativos";

export const runtime = "nodejs";
// Uma rodada pode escrever para várias famílias, uma de cada vez.
export const maxDuration = 300;

/**
 * [R7 proativos] Rota que o pg_cron do banco chama por pg_net (PRD 11.15, 19):
 * follow-up e agenda a cada 30 minutos, transcrição do Meet a cada 10
 * (migration 0094, `privado.chamar_rota_agente`, só com agente_motor = nativo).
 *
 * O segredo (`CRON_SECRET`, o mesmo valor guardado no Vault do banco em
 * `agente_rotas_segredo`) vem no cabeçalho Authorization e é comparado em
 * tempo constante. O corpo só diz qual tarefa roda; quem recebe mensagem, o
 * texto-base e o horário vêm do banco, nunca do corpo. A resposta traz só
 * contagens, nunca dado de família.
 */
const corpoSchema = z.object({ tarefa: z.enum(TAREFAS_PROATIVAS) });

function segredoValido(cabecalho: string | null): boolean {
  const esperado = process.env.CRON_SECRET;
  const recebido = cabecalho?.startsWith("Bearer ") ? cabecalho.slice("Bearer ".length) : null;
  if (!esperado || !recebido) return false;
  return timingSafeEqual(
    createHash("sha256").update(esperado).digest(),
    createHash("sha256").update(recebido).digest(),
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!segredoValido(request.headers.get("authorization"))) {
    return NextResponse.json({ erro: "segredo inválido" }, { status: 401 });
  }
  const corpo = corpoSchema.safeParse(await request.json().catch(() => null));
  if (!corpo.success) {
    return NextResponse.json({ erro: "corpo inválido" }, { status: 400 });
  }
  try {
    const resultado = await executarProativos(await depsReais(), corpo.data.tarefa);
    return NextResponse.json(resultado);
  } catch {
    // Sem detalhe na resposta; os itens reservados já foram fechados um a um.
    return NextResponse.json({ erro: "erro_interno" }, { status: 500 });
  }
}
