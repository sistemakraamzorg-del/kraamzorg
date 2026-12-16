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
    const soContagens = (p: ReturnType<typeof lerEtapas>) =>
      p.then(
        ({ movimentos: _movimentos, proximo: _proximo, ...contagens }) => contagens,
        () => ({ motivo: "erro_interno" }),
      );
    const leitura = await soContagens(lerEtapas({ backfill: false, aplicar: true }));
    const leitura_antigos = await lerAntigos();
    return Response.json({ ok: true, ...varredura, leitura, leitura_antigos });
  } catch {
    return Response.json({ ok: false, erro: "erro_interno" }, { status: 500 });
  }
}

/**
 * [D-39] "A mesma leitura roda uma vez nos leads que já existem": a cada rodada, uma
 * leva das conversas antigas ainda sem marca de leitura (fora da janela da contínua).
 * Conversa lida ganha a marca e sai da lista, então a fila esvazia sozinha e depois
 * custa só a consulta. Com a leitura desligada, nada roda (leitura_desligada).
 * Uma leva em que nada pôde ser lido (falha de contexto ou de modelo, etapa sem lista)
 * não ganha marca e voltaria sempre ao começo da fila: nesse caso a rodada segue pelo
 * cursor até achar o que ler, a fila acabar ou o prazo vencer.
 * ponytail: prazo fixo de 90 s por rodada; vira parâmetro se a fila antiga for grande.
 */
const PRAZO_ANTIGOS_MS = 90_000;
async function lerAntigos(): Promise<Record<string, unknown>> {
  const fim = Date.now() + PRAZO_ANTIGOS_MS;
  const soma = { ativo: false, lidas: 0, movidas: 0, falhas: 0 };
  let apos: string | null = null;
  try {
    for (;;) {
      const r = await lerEtapas({ backfill: true, aplicar: true, apos });
      soma.ativo = r.ativo;
      soma.lidas += r.lidas;
      soma.movidas += r.movidas;
      soma.falhas += r.falhas;
      if (r.motivo) return { ...soma, motivo: r.motivo };
      if (r.lidas > 0 || !r.proximo || Date.now() >= fim) return soma;
      apos = r.proximo;
    }
  } catch {
    return { ...soma, motivo: "erro_interno" };
  }
}

export const GET = tratar;
export const POST = tratar;
