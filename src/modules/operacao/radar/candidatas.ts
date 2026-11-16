import type {
  AlocacaoFamilia,
  Candidata,
  DesignacaoLinha,
} from "@/lib/dados/tipos-operacao";

/**
 * Regras de tela da designação (PRD 6.5 [v4.8], D-25), puras e testadas sem
 * tela: o que a coordenação lê de cada candidata, quem é a enfermeira de hoje
 * e em que passo a família está. Nenhuma regra de negócio mora aqui; o banco
 * recusa o que não pode (0073).
 */

/** O que ajuda a escolher, em notas curtas. "Backup" e "oferta pendente" não entram (D-25). */
export function notasDaCandidata(
  c: Candidata,
  rotuloEstado: Record<string, string>,
): string[] {
  const notas: string[] = [
    c.naRegiao ? "na praça da família" : "fora da praça",
  ];
  const estado = c.estadoHoje ? rotuloEstado[c.estadoHoje] : undefined;
  if (estado) notas.push(estado.toLowerCase());
  if (c.familiasEmCurso > 0) {
    notas.push(
      `${c.familiasEmCurso} ${c.familiasEmCurso === 1 ? "família em acompanhamento" : "famílias em acompanhamento"}`,
    );
  }
  if (c.bloqueioNaJanela) notas.push("com folga ou bloqueio perto da data");
  return notas;
}

/** A enfermeira designada hoje: a designação de titular aceita, se houver. */
export function titularAtual(
  designacoes: DesignacaoLinha[],
): DesignacaoLinha | null {
  return (
    designacoes.find((d) => d.papel === "titular" && d.status === "aceita") ??
    null
  );
}

/**
 * O histórico que a tela mostra: só o papel de titular (enfermeira backup saiu
 * da tela, D-25) e, com a oferta pelo app desligada, sem as ofertas antigas
 * que ficaram sem resposta.
 */
export function historicoDaDesignacao(
  designacoes: DesignacaoLinha[],
  ofertaAppAtiva: boolean,
): DesignacaoLinha[] {
  return designacoes.filter(
    (d) =>
      d.papel === "titular" &&
      d.status !== "aceita" &&
      (ofertaAppAtiva || d.status !== "oferecida"),
  );
}

export type PassoDesignacao =
  /** Ainda não nasceu: a designação abre depois do registro do nascimento. */
  | "aguarda_nascimento"
  /** Nasceu e ninguém foi designada: registrar quem vai atender. */
  | "registrar"
  /** Já tem enfermeira: mostra quem é e oferece a troca. */
  | "designada";

export function passoDaDesignacao(a: AlocacaoFamilia): PassoDesignacao {
  if (titularAtual(a.designacoes)) return "designada";
  return a.familia.dataNascimento ? "registrar" : "aguarda_nascimento";
}
