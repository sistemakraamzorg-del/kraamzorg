import type { EspecialidadeMedico } from "@/lib/dados/tipos-relacao";
import type { DefinicaoInstrumento } from "@/lib/instrumentos/schema";

export interface CampoMedico {
  especialidade: EspecialidadeMedico;
  campoTelefone: string | null;
}

/**
 * Campos de nome de médico da definição (destino "medico.obstetra" e afins,
 * o que não é teclado de telefone), por "bloco.campo", com o telefone irmão.
 * Sai da definição aprovada, sem id de campo escrito aqui.
 */
export function camposDeMedico(
  definicao: DefinicaoInstrumento,
): Record<string, CampoMedico> {
  const mapa: Record<string, CampoMedico> = {};
  const telefone = (c: { tipo: string }) =>
    c.tipo === "texto" && (c as { teclado?: string }).teclado === "telefone";
  for (const b of definicao.blocos) {
    for (const c of b.campos) {
      const destino = c.destino ?? "";
      if (!destino.startsWith("medico.") || telefone(c)) continue;
      const especialidade = destino.slice("medico.".length);
      if (!["obstetra", "pediatra", "outro"].includes(especialidade)) continue;
      mapa[`${b.id}.${c.id}`] = {
        especialidade: especialidade as EspecialidadeMedico,
        campoTelefone:
          b.campos.find((x) => x.destino === destino && telefone(x))?.id ??
          null,
      };
    }
  }
  return mapa;
}
