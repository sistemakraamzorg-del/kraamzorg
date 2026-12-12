/* eslint-disable @typescript-eslint/no-explicit-any --
   as funções do n8n recebem e devolvem o estado livre de uma execução. */
import "server-only";
import { agrupamento as agrupamentoDoN8n } from "../../../n8n/src/code/agrupamento.js";
import { lerRetornoFluxo2 as lerRetornoFluxo2DoN8n } from "../../../n8n/src/code/chamadas-fluxo2.js";

/**
 * [v4.9] Regras puras do fluxo 2 e do fluxo 3 do n8n, reaproveitadas pelo motor
 * nativo sem reescrita (as funções já têm teste em n8n/*.test.mjs). Este arquivo é
 * o único ponto de contato com `n8n/src/code/`: os tipos que o TypeScript infere
 * dos arquivos .js ficam daqui para dentro.
 *
 * Cada função recebe o estado do passo anterior e a "resposta" de uma chamada
 * externa no formato do n8n: `{ resultado }` para uma função do banco, `{ error }`
 * para falha, `{ choices: [...] }` para o modelo. `no.ts` monta esses formatos.
 */

export {
  extrairDadosMensagem,
  TRACK_SOURCES_PROPRIOS,
} from "../../../n8n/src/code/extrair-dados.js";
export {
  iniciarEstado,
  fecharAgrupamento,
  lerPausa,
} from "../../../n8n/src/code/entrada-mensagem.js";
export {
  lerPodeResponder,
  lerTermos,
  prepararClassificacaoMensagem,
  aplicarClassificacaoMensagem,
  rotaDoModo,
} from "../../../n8n/src/code/modo-agente.js";
export { enviarTextoPorModo } from "../../../n8n/src/code/modos.js";
export {
  prepararAlerta,
  prepararAudioNaoTranscrito,
  prepararEstadoSensivel,
  prepararAcrescimo,
  prepararParceiroMedico,
  prepararMidia,
  prepararIaForaDoAr,
  prepararTransferenciaReescrita,
  prepararTransferenciaValidacao,
  montarAvisoReserva,
  lerTransferenciaMidia,
} from "../../../n8n/src/code/chamadas-fluxo2.js";
export {
  lerTextoDoSistema,
  lerNaoLead,
  lerPodeEnviar,
} from "../../../n8n/src/code/envio-sistema.js";
export {
  prepararEntradaAgente,
  linhaDeMidia,
  camposDoPrompt,
  VARIAVEIS_PROMPT_ISADORA,
} from "../../../n8n/src/code/contexto-agente.js";
export {
  lerSaidaAgente,
  prepararEnvioDoAgente,
} from "../../../n8n/src/code/saida-agente.js";
export {
  validarRespostaDoAgente,
  lerReescrita,
  lerFallback,
  lerAnotacaoDaReescrita,
  lerConsultaDeHorario,
} from "../../../n8n/src/code/resposta-agente.js";
export { prepararEnvio } from "../../../n8n/src/code/preparar-envio.js";
export { tempoDeDigitacao } from "../../../n8n/src/code/preparar-envio.js";
export { temSilencio } from "../../../n8n/src/code/marcas-sistema.js";
export {
  normalizarEntradaHandoff,
} from "../../../n8n/src/code/normalizar-entrada-handoff.js";
export {
  prepararTextoAlerta,
  conferirEnvioAlerta,
  prepararClassificacao,
  aplicarClassificacao,
  subirParaAlerta,
  prepararRegistro,
  lerRegistroHandoff,
  consolidarNotificacao,
  montarAvisosPlantao,
  lerNaoLead as lerNaoLeadHandoff,
  lerInstrucaoSemAviso,
  montarRetorno,
} from "../../../n8n/src/code/estado-handoff.js";
export { DESCRICOES } from "../../../n8n/src/lib/descricoes-ferramentas.mjs";
export { conferirEmails } from "../../../n8n/src/code/agenda.js";
export { extrairPrompt } from "../../../n8n/src/lib/prompts.mjs";

// O JavaScript do n8n declara os padrões como `null`, e o TypeScript os infere assim.
// Aqui os tipos dizem o que as funções de fato aceitam.
export const agrupamento = agrupamentoDoN8n as (argumentos: {
  buffer: Record<string, any>[] | null;
  idExecucaoAtual: string;
  textoAtual: string;
  falhaRedis?: boolean;
  entradaAtual?: Record<string, any> | null;
}) => {
  deveResponder: boolean;
  texto: string;
  agrupado: boolean;
  quantidade: number;
  midia: boolean;
  tiposMidia: string[];
  audioNaoTranscrito: boolean;
};

export const lerRetornoFluxo2 = lerRetornoFluxo2DoN8n as (
  estado: Record<string, any>,
  resposta: unknown,
  opcoes?: { reserva?: "se_nao_rodou" | "se_nao_registrou" | null },
) => Record<string, any>;
