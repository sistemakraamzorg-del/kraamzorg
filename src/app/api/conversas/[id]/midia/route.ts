import { NextResponse } from "next/server";
import { z } from "zod";
import { decidirAcesso } from "@/lib/auth/acesso";
import { obterSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import { enviarMidiaDaConversa } from "@/modules/agente/conversa-detalhe/enviar-midia";

export const runtime = "nodejs";
// Subir o arquivo para a UAZAPI leva mais que um texto.
export const maxDuration = 60;

/**
 * `POST /api/conversas/[id]/midia` (R11, PRD D-41): a equipe envia foto,
 * documento ou nota de voz pela conversa. Multipart com `arquivo` e `legenda`.
 * Rota e não Server Action porque a ação tem limite de 1 MB de corpo. Quem
 * pode é quem abre `/conversas` (mesma regra do proxy, com o AAL do perfil);
 * o banco confere o papel de novo ao ler a conversa e ao registrar. O
 * arquivo não é guardado e o nome original não é lido.
 */
function hostDe(origem: string): string | null {
  try {
    return new URL(origem).host;
  } catch {
    return null;
  }
}

export async function POST(
  request: Request,
  contexto: { params: Promise<{ id: string }> },
) {
  const { id } = await contexto.params;
  if (!z.uuid().safeParse(id).success) {
    return NextResponse.json({ erro: "Conversa inválida." }, { status: 400 });
  }
  // Só o próprio app envia: pedido de outra origem é recusado antes de tudo.
  // Mesma conta das Server Actions do Next: o host do Origin contra o host pedido.
  const origem = request.headers.get("origin");
  const host =
    request.headers.get("x-forwarded-host") ?? request.headers.get("host");
  if (origem && host && hostDe(origem) !== host) {
    return NextResponse.json({ erro: "Origem não permitida." }, { status: 403 });
  }
  const sessao = await obterSessao();
  if (!sessao) {
    return NextResponse.json(
      { erro: "Sua sessão terminou. Entre de novo e tente outra vez." },
      { status: 401 },
    );
  }
  if (decidirAcesso("/conversas", sessao).tipo !== "seguir") {
    return NextResponse.json(
      { erro: "Seu acesso não permite enviar por esta conversa." },
      { status: 403 },
    );
  }

  let formulario: FormData;
  try {
    formulario = await request.formData();
  } catch {
    return NextResponse.json(
      { erro: "O arquivo não chegou inteiro. Tente de novo." },
      { status: 400 },
    );
  }
  const arquivo = formulario.get("arquivo");
  if (!(arquivo instanceof File)) {
    return NextResponse.json({ erro: "Falta o arquivo." }, { status: 400 });
  }
  const legenda = formulario.get("legenda");

  try {
    const r = await enviarMidiaDaConversa(
      id,
      arquivo,
      typeof legenda === "string" ? legenda : "",
    );
    return NextResponse.json(
      r.erro ? { erro: r.erro } : { sucesso: r.sucesso },
      { status: r.status },
    );
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
      return NextResponse.json(
        { erro: "Seu acesso não permite enviar por esta conversa." },
        { status: 403 },
      );
    }
    return NextResponse.json(
      { erro: "Não foi possível enviar agora. Tente de novo em instantes." },
      { status: 500 },
    );
  }
}
