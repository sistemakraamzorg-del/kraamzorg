/** Ata 17/12. Decisões puras, sem acesso a dados, transporte ou mudança de modo. */
export function agenda(semanas: number | null) {
  if (semanas === null || !Number.isSafeInteger(semanas) || semanas < 0)
    return null;
  // Pré-reserva não garante vaga. A confirmação continua no fluxo de contratação.
  return {
    bloquearVenda: semanas < 20,
    preReserva: semanas >= 20,
    ideal: semanas >= 26 && semanas <= 34,
  };
}

/** Recebe classificação já validada. Não substitui triagem, pausa ou transferência. */
export function intercorrencia(
  contexto: "mencao" | "pergunta" | "incerta",
  alerta: boolean,
  textoValidado = false,
) {
  if (alerta !== false) return { rota: "protocolo_existente" } as const;
  if (contexto === "mencao") return { rota: "seguir" } as const;
  if (contexto === "pergunta" && textoValidado === true) {
    return {
      rota: "humano",
      texto:
        "Para qualquer intercorrência na gestação, procure atendimento médico com seu obstetra ou em um pronto-socorro obstétrico. Nós realizamos apenas os cuidados pós-natais.",
    } as const;
  }
  return { rota: "humano" } as const;
}

/** Só consulta pré-natal online da Edilaine. Reserva persistente cabe ao integrador. */
export function avisoPrenatal(
  plano: "gemeos" | "unica" | null,
  semanas: number | null,
  jaAvisado: boolean,
): boolean {
  return (
    jaAvisado === false &&
    ((plano === "gemeos" && semanas === 32) ||
      (plano === "unica" && semanas === 34))
  );
}

/** Termo da comemoração, nunca inferir vínculo ou sexo pelo nome. */
export function comemoracao(
  vinculo: "marido" | "avo" | "amiga" | null,
  sexo: "f" | "m" | null,
) {
  if (vinculo === "amiga") return "que legal";
  if (sexo !== "f" && sexo !== "m") return null;
  if (vinculo === "marido") return sexo === "f" ? "filha" : "filho";
  if (vinculo === "avo") return sexo === "f" ? "neta" : "neto";
  return null;
}
