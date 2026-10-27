import {
  blocoVisivel,
  estaRespondido,
  lerValor,
  type BebeFormulario,
  type ContextoFormulario,
  type Pendencia,
  type RespostasFormulario,
} from "@/lib/instrumentos/respostas";
import type {
  Bloco,
  DefinicaoInstrumento,
  Secao,
} from "@/lib/instrumentos/schema";

/**
 * A ficha de visita no celular (reunião de 15/10): abertura no alto, três
 * blocos de navegação livre (um aberto por vez) e o encerramento embaixo.
 * Quem diz qual bloco do instrumento vai em qual seção é a própria
 * definição (`secoes`, validada pela Edilaine); aqui só se monta. Bloco
 * que nenhuma seção cita vira aba própria, para nunca ficar escondido.
 */
export interface EtapaChecklist {
  id: string;
  /** Nome curto da seção na aba e na lista de seções. */
  rotulo: string;
  /** Onde a seção aparece: acima das abas, como aba ou abaixo delas. */
  lugar: Secao["lugar"];
  /** Ids dos blocos da definição que esta seção reúne. */
  blocos: string[];
  /** Algum bloco é por bebê: uma aba por bebê em gêmeos. */
  porBebe?: boolean;
}

/** Blocos do sistema que fecham a visita: sem seção, vão para o encerramento. */
const BLOCOS_DO_FECHAMENTO = ["ultimo_dia", "resumo", "assinatura"];

export interface EtapaMontada extends EtapaChecklist {
  /** Blocos da definição, já sem os que não se aplicam a esta visita. */
  blocosDaDefinicao: Bloco[];
}

/**
 * As seções desta visita, na ordem da definição: as que têm ao menos um
 * bloco visível, mais uma aba por bloco sem seção, e sempre um
 * encerramento por último (é nele que a visita é assinada).
 */
export function montarEtapas(
  definicao: DefinicaoInstrumento,
  respostas: RespostasFormulario,
  contexto: ContextoFormulario,
): EtapaMontada[] {
  const ambiente = { definicao, respostas, contexto };
  const visiveis = definicao.blocos.filter((b) => blocoVisivel(b, ambiente));
  const porId = new Map(visiveis.map((b) => [b.id, b]));
  const secoes = definicao.secoes ?? [];
  const arranjados = new Set(secoes.flatMap((s) => s.blocos));

  const etapas: EtapaMontada[] = [];
  for (const s of secoes) {
    const blocos = s.blocos
      .map((id) => porId.get(id))
      .filter((b): b is Bloco => b !== undefined);
    if (blocos.length === 0 && s.lugar !== "encerramento") continue;
    etapas.push({
      id: s.id,
      rotulo: s.titulo,
      lugar: s.lugar,
      blocos: [...s.blocos],
      porBebe: blocos.some((b) => b.repete_por_bebe) || undefined,
      blocosDaDefinicao: blocos,
    });
  }

  let encerramento = etapas.find((e) => e.lugar === "encerramento");
  if (!encerramento) {
    encerramento = {
      id: "encerramento",
      rotulo: "Encerramento",
      lugar: "encerramento",
      blocos: [],
      blocosDaDefinicao: [],
    };
    etapas.push(encerramento);
  }
  for (const bloco of visiveis) {
    if (arranjados.has(bloco.id)) continue;
    if (BLOCOS_DO_FECHAMENTO.includes(bloco.id)) {
      encerramento.blocos.push(bloco.id);
      encerramento.blocosDaDefinicao.push(bloco);
      continue;
    }
    etapas.splice(etapas.indexOf(encerramento), 0, {
      id: `bloco_${bloco.id}`,
      rotulo: bloco.titulo,
      lugar: "bloco",
      blocos: [bloco.id],
      porBebe: bloco.repete_por_bebe,
      blocosDaDefinicao: [bloco],
    });
  }
  return etapas;
}

export type EstadoEtapa =
  "completa" | "com_pendencia" | "com_alerta" | "nao_iniciada";

/**
 * Estado de uma etapa para a lista de etapas (fluxo A, passo 2): completa
 * (todos os obrigatórios respondidos e algo respondido), com pendência,
 * com alerta (algum alerta aberto ligado aos seus blocos) ou não iniciada.
 */
export function estadoDaEtapa(entrada: {
  etapa: EtapaMontada;
  respostas: RespostasFormulario;
  bebes: BebeFormulario[];
  pendencias: Pendencia[];
  blocosComAlerta: Set<string>;
}): EstadoEtapa {
  const { etapa, respostas, bebes, pendencias, blocosComAlerta } = entrada;
  if (etapa.blocosDaDefinicao.some((b) => blocosComAlerta.has(b.id))) {
    return "com_alerta";
  }
  const respondeuAlgo = etapa.blocosDaDefinicao.some((bloco) => {
    const alvos = bloco.repete_por_bebe ? bebes.map((b) => b.id) : [undefined];
    return alvos.some((bebe) =>
      bloco.campos.some((campo) =>
        estaRespondido(
          campo,
          lerValor(respostas, { bloco: bloco.id, campo: campo.id, bebe }),
        ),
      ),
    );
  });
  const temPendencia = pendencias.some((p) => etapa.blocos.includes(p.bloco));
  if (temPendencia) return respondeuAlgo ? "com_pendencia" : "nao_iniciada";
  return respondeuAlgo ? "completa" : "nao_iniciada";
}
