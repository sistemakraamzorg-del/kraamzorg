import { NextResponse } from "next/server";
import { z } from "zod";
import { decidirAcesso } from "@/lib/auth/acesso";
import { obterSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { modoDados } from "@/lib/dados/modo";
import { rpcPendente } from "@/lib/dados/supabase/comum";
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
 *
 * [R13] Limite de taxa por usuário, conferido no banco antes de ler o corpo
 * (`api.conferir_envio_midia`, 0121; teto em `parametro.conversa_midia`).
 * Sem a 0121 aplicada o envio segue sem limite, como o texto e como o
 * registro sem a 0115. Qualquer outra falha ao conferir não envia, como o
 * texto faz quando o banco falha.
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

  if (modoDados() !== "demonstracao") {
    try {
      const limite = (await rpcPendente(
        await criarClienteServidor(),
        "conferir_envio_midia",
        {},
      )) as { ok?: boolean } | null;
      if (limite?.ok !== true) {
        return NextResponse.json(
          {
            erro: "Muitos envios em pouco tempo. Espere um pouco e tente de novo.",
          },
          { status: 429 },
        );
      }
    } catch (erro) {
      const codigo = erro instanceof ErroRepositorio ? erro.codigo : null;
      if (codigo === "sem_permissao") {
        return NextResponse.json(
          { erro: "Seu acesso não permite enviar por esta conversa." },
          { status: 403 },
        );
      }
      if (codigo !== "funcao_pendente") {
        return NextResponse.json(
          { erro: "Não foi possível enviar agora. Tente de novo em instantes." },
          { status: 500 },
        );
      }
    }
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
