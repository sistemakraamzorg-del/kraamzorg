import type { Papel } from "@/lib/auth/papeis";
import type { NivelAutenticacao } from "@/lib/auth/tipos";
import type { EstadoSensivel } from "@/lib/dados/tipos";
import type { TitularDoCard } from "@/lib/dados/tipos-operacao";
import { ROTULO_FUNCAO } from "@/modules/operacao/equipe/textos";

/**
 * Regras do card de apresentação da enfermeira (0090, R6d). Funções puras:
 * a página decide se oferece o botão e o que vai no card.
 */

/** Textos do card (mensagem_modelo); a marca e o slogan são os da arte de boas-vindas. */
export interface TextosCard {
  titulo: string;
  apresentacaoPadrao: string;
  marca: string;
  slogan: string;
  /** Título ou texto padrão ainda não aprovados (a tela avisa). */
  rascunho: boolean;
}

export interface CardEnfermeira {
  /** Chave do botão: trocar a titular monta o card do zero (foto inclusive). */
  profissionalId: string;
  nome: string;
  formacao: string;
  apresentacao: string;
  /** Rota da foto autorizada; null mostra o estado sem foto. */
  fotoUrl: string | null;
  textos: TextosCard;
}

/** Ficha da família: como a arte de boas-vindas, normal ou atenção. */
export const ESTADOS_FICHA: readonly EstadoSensivel[] = ["normal", "atencao"];
/** Alocação do Radar: como os outros registros de lá, só normal. */
export const ESTADOS_RADAR: readonly EstadoSensivel[] = ["normal"];

/**
 * Quem pode gerar: coordenação e diretoria em AAL2 (as mesmas que registram
 * a designação e leem a equipe) e nunca com o freio puxado. O banco confere
 * de novo (api.card_enfermeira).
 */
export function podeGerarCard({
  papeis,
  aal,
  estadoSensivel,
  estadosPermitidos,
}: {
  papeis: readonly Papel[];
  aal: NivelAutenticacao | null;
  estadoSensivel: EstadoSensivel;
  estadosPermitidos: readonly EstadoSensivel[];
}): boolean {
  return (
    (papeis.includes("coordenacao") || papeis.includes("diretoria")) &&
    aal === "aal2" &&
    estadosPermitidos.includes(estadoSensivel)
  );
}

/**
 * O card só existe com a titular aceita e os textos completos. Sem
 * apresentação no cadastro, vale o texto padrão; sem foto autorizada, o
 * estado sem foto. Nome da família nunca entra aqui.
 */
export function montarCard(
  titular: TitularDoCard | null,
  textos: TextosCard | null,
  familiaId: string,
): CardEnfermeira | null {
  if (!titular || !textos || !titular.nome.trim()) return null;
  return {
    profissionalId: titular.profissionalId,
    nome: titular.nome.trim(),
    formacao: ROTULO_FUNCAO[titular.funcao] ?? "",
    apresentacao: titular.apresentacao?.trim() || textos.apresentacaoPadrao,
    fotoUrl: titular.fotoPath ? `/familias/${familiaId}/foto-enfermeira` : null,
    textos,
  };
}
