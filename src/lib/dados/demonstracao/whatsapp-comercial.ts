import { noIntervalo, type Periodo } from "@/lib/periodo";
import type { WhatsappComercial } from "../tipos";
import type { LojaDemonstracao } from "./loja";

const COMERCIAIS = ["lead", "cliente", "nao_classificado"];

/** Mesmas regras de privado.whatsapp_comercial (0163), na loja da demonstração. */
export function whatsappComercialDemonstracao(
  l: Pick<LojaDemonstracao, "conversas" | "mensagens">,
  periodo: Periodo,
): WhatsappComercial {
  const conversas = l.conversas.filter((c) =>
    COMERCIAIS.includes(c.classificacao),
  );
  const ids = new Set(conversas.map((c) => c.id));
  const entradas = l.mensagens.filter(
    (m) => m.direcao === "entrada" && ids.has(m.conversaId),
  );
  const primeira = (id: string) =>
    l.mensagens
      .filter((m) => m.conversaId === id)
      .map((m) => m.enviadaEm)
      .sort()[0];
  const semLead = conversas
    .filter(
      (c) =>
        !c.familiaId &&
        c.classificacao !== "cliente" &&
        c.telefoneE164 &&
        c.ultimaEntradaEm &&
        noIntervalo(primeira(c.id), periodo),
    )
    .sort((a, b) =>
      (b.ultimaEntradaEm ?? "").localeCompare(a.ultimaEntradaEm ?? ""),
    );
  return {
    recebidas: entradas.filter((m) => noIntervalo(m.enviadaEm, periodo)).length,
    recebidasAnterior: entradas.filter((m) =>
      noIntervalo(m.enviadaEm, periodo.anterior),
    ).length,
    aguardando: conversas.filter(
      (c) =>
        noIntervalo(c.ultimaEntradaEm, periodo) &&
        (!c.ultimaSaidaEm || c.ultimaSaidaEm < c.ultimaEntradaEm!),
    ).length,
    semLead: semLead.length,
    semLeadLista: semLead.slice(0, 5).map((c) => ({
      conversaId: c.id,
      primeiroNome: c.nomeContato?.trim().split(/\s+/)[0] || null,
      finalTelefone: (c.telefoneE164 ?? "").replace(/\D/g, "").slice(-4),
      ultimaEntradaEm: c.ultimaEntradaEm!,
    })),
    // ponytail: a demonstração não tem automacao_execucao; conta o lead com
    // família, fora da equipe, cuja última mensagem foi nossa (o silêncio que
    // a cadência cobre). Se a loja ganhar execuções, troque por elas.
    emCadencia: conversas.filter(
      (c) =>
        c.classificacao === "lead" &&
        c.familiaId &&
        !c.agenteEncerradoEm &&
        c.ultimaEntradaEm &&
        c.ultimaSaidaEm &&
        c.ultimaSaidaEm > c.ultimaEntradaEm,
    ).length,
  };
}
