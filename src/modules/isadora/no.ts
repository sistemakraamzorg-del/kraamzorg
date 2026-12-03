import "server-only";
import type { BancoAgente, FuncaoAgente, ResultadoEnvio } from "./contratos";
import type { EventoDeLog } from "./tipos";

/**
 * [v4.9] Adaptadores de formato entre o motor nativo e as funções puras do n8n
 * (`regras.ts`). Aquelas funções esperam a "resposta" de um nó: `{ resultado }`
 * para uma função do banco, `{ error }` quando a chamada falhou (nunca uma
 * exceção: o n8n usava `continueRegularOutput`), `{ choices }` para o modelo e
 * `{ messageid }` ou `{ error }` para a UAZAPI.
 */

export type RespostaNo =
  | { resultado: unknown }
  | { error: { message: string } };

/** `select agente.f(...)` no formato de nó: a falha vira `{ error }`, sem lançar. */
export async function chamarNo(
  banco: BancoAgente,
  funcao: FuncaoAgente,
  args: unknown[],
): Promise<RespostaNo> {
  try {
    return { resultado: await banco.chamar(funcao, args) };
  } catch (erro) {
    return {
      error: { message: erro instanceof Error ? erro.message : String(erro) },
    };
  }
}

/**
 * [revisão 2, achado 47] Registro de algo que já saiu (mensagem, marco, memória). O banco
 * confirma com `ok` verdadeiro. Sem confirmação, repete uma vez quando `repetir` (só para
 * os que o banco deduplica) e loga com nível erro. Nunca lança: a mensagem já foi enviada.
 */
export async function registrarConfirmado(
  banco: BancoAgente,
  funcao: FuncaoAgente,
  args: unknown[],
  log: EventoDeLog,
  repetir: boolean,
): Promise<void> {
  const tentativas = repetir ? 2 : 1;
  for (let tentativa = 0; tentativa < tentativas; tentativa += 1) {
    const resposta = await chamarNo(banco, funcao, args);
    if ("resultado" in resposta && (resposta.resultado as { ok?: unknown } | null)?.ok === true) return;
  }
  log("registro_sem_confirmacao", { nivel: "erro", funcao });
}

/** Resultado de envio da UAZAPI no formato que `conferirEnvio` lê. */
export function respostaDeEnvio(
  r: ResultadoEnvio,
): { messageid: string | null } | { error: { message: string } } {
  return r.ok
    ? { messageid: r.messageId ?? null }
    : { error: { message: r.erro ?? "envio falhou" } };
}

/** Texto do modelo no formato da API de chat que `conteudoOpenAi` lê. */
export function respostaDeModelo(
  texto: string | null,
  erro?: string,
):
  | { choices: { message: { content: string } }[] }
  | { error: { message: string } } {
  return texto === null
    ? { error: { message: erro ?? "modelo sem resposta" } }
    : { choices: [{ message: { content: texto } }] };
}
