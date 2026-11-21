import "server-only";
import type { BancoAgente, FuncaoAgente, ResultadoEnvio } from "./contratos";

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
