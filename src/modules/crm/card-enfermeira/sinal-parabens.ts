/**
 * [v5 6.3] Sinal em memória entre o formulário do Radar (designação ou
 * nascimento, que some da tela depois do registro) e o envio automático dos
 * parabéns. Só o ato de registrar arma; abrir a tela nunca envia.
 */

// ponytail: vale por pouco tempo, para um formulário que falhou na validação
// não disparar numa atualização da tela bem depois.
const VALIDADE_MS = 2 * 60 * 1000;
let armado: { familiaId: string; em: number } | null = null;

/** Chamado no envio do formulário de designação e do de nascimento. */
export function armarParabens(familiaId: string, agora = Date.now()) {
  armado = { familiaId, em: agora };
}

/** Consome o sinal: verdadeiro uma vez só, para a família certa e dentro da validade. */
export function consumirParabens(familiaId: string, agora = Date.now()) {
  const vale =
    armado !== null &&
    armado.familiaId === familiaId &&
    agora - armado.em <= VALIDADE_MS;
  if (vale) armado = null;
  return vale;
}
