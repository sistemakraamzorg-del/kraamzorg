import "server-only";
// Configurar somente depois da confirmação da coordenação. Nunca consultar lista de plantão.
export function telefoneInstitucional() {
  const numero = process.env.KZ_TELEFONE_INSTITUCIONAL?.trim() ?? "";
  return process.env.KZ_LINHA_VALIDADA === numero && /^\+55[1-9]\d[2-9]\d{7,8}$/.test(numero) ? numero : "";
}
