import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { origemPublicaDoApp } from "@/lib/integracoes/fabrica";
import { enviarPesquisaAutomatica } from "@/modules/operacao/ocorrencias/envio-pesquisa";

export const runtime = "nodejs";

/**
 * [v4.8] Envio automático da pesquisa (PRD 7.4, D-11 ajustada). O banco chama
 * esta rota por `pg_net` quando o pós-venda abre (gatilho `pedir_envio_pesquisa`
 * da 0078, por `privado.chamar_rota_automacao`: a base vem de
 * `parametro.automacao_rota_interna` e o token do Vault,
 * `automacao_interno_token`). O mesmo valor fica no servidor do app em
 * `AUTOMACAO_INTERNO_TOKEN` (supabase/LIGAR.md, seção 6).
 *
 * A rota só recebe o id do pós-venda. Telefone, texto, canal e freio vêm do
 * banco, nunca do corpo do pedido. Token comparado em tempo constante, como
 * em `/api/interno/notificar`. A resposta nunca traz dado da família.
 */
const corpoSchema = z.object({ pos_venda_id: z.uuid() });

function tokenValido(cabecalho: string | null): boolean {
  const esperado = process.env.AUTOMACAO_INTERNO_TOKEN;
  const recebido = cabecalho?.startsWith("Bearer ")
    ? cabecalho.slice("Bearer ".length)
    : null;
  if (!esperado || !recebido) return false;
  return timingSafeEqual(
    createHash("sha256").update(esperado).digest(),
    createHash("sha256").update(recebido).digest(),
  );
}

export async function POST(request: NextRequest): Promise<NextResponse> {
  if (!tokenValido(request.headers.get("authorization"))) {
    return NextResponse.json({ erro: "token inválido" }, { status: 401 });
  }
  const corpo = corpoSchema.safeParse(await request.json().catch(() => null));
  if (!corpo.success) {
    return NextResponse.json({ erro: "corpo inválido" }, { status: 400 });
  }
  try {
    const resultado = await enviarPesquisaAutomatica(
      corpo.data.pos_venda_id,
      origemPublicaDoApp(request.nextUrl.origin),
    );
    return NextResponse.json(resultado);
  } catch {
    // Sem detalhe na resposta: a tarefa humana de enviar a pesquisa segue aberta.
    return NextResponse.json(
      { enviado: false, motivo: "erro_interno" },
      { status: 500 },
    );
  }
}
