import type {
  EquipeVisao,
  EscalaSemana,
  EstadoCelulaEscala,
  EstadoProfissional,
} from "./tipos-equipe";

/**
 * PRD 6.5 e 20.6 [v4.8], D-25 (reunião de 10/11): enfermeira backup e oferta
 * pendente saem do selo, da semana, da legenda e da síntese da equipe. Os
 * valores continuam no enum `status_profissional` e na função do banco, que
 * não mudam; a tela lê os dois como "livre". Um lugar só, usado pelas duas
 * camadas de dados (Supabase e demonstração), para nenhuma tela decidir isso
 * sozinha.
 */

export function estadoProfissionalNaTela(
  estado: EstadoProfissional,
): EstadoProfissional {
  return estado === "backup" || estado === "oferta_pendente" ? "livre" : estado;
}

export function celulaNaTela(estado: EstadoCelulaEscala): EstadoCelulaEscala {
  return estado === "backup" || estado === "oferta" ? "livre" : estado;
}

export function equipeNaTela(visao: EquipeVisao): EquipeVisao {
  const { resumo } = visao;
  return {
    ...visao,
    resumo: {
      ...resumo,
      livre: resumo.livre + resumo.backup + resumo.ofertaPendente,
      backup: 0,
      ofertaPendente: 0,
      ofertaMaisAntigaHoras: null,
    },
    profissionais: visao.profissionais.map((p) => ({
      ...p,
      status: p.status ? estadoProfissionalNaTela(p.status) : p.status,
      semana: p.semana.map((d) => ({
        ...d,
        status: estadoProfissionalNaTela(d.status),
      })),
      familias: p.familias.filter((f) => f.papel !== "backup"),
      ofertasPendentes: 0,
    })),
  };
}

export function escalaNaTela(escala: EscalaSemana): EscalaSemana {
  return {
    ...escala,
    profissionais: escala.profissionais.map((linha) => ({
      ...linha,
      dias: linha.dias.map((d) => ({
        ...d,
        manha: { ...d.manha, estado: celulaNaTela(d.manha.estado) },
        tarde: { ...d.tarde, estado: celulaNaTela(d.tarde.estado) },
      })),
    })),
  };
}
