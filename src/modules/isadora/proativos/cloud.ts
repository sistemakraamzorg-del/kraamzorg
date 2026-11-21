import "server-only";
import {
  criarMensageiroCloudApi,
  type ConfigCloudApi,
  type ModeloAprovado,
} from "@/lib/messaging/cloud-api";
import type { VerificadorFreio } from "@/lib/messaging/tipos";
import type { BancoAgente } from "../contratos";
import type { ModeloParaEnvio, ResultadoModelo } from "./tipos";

/**
 * [R7 proativos] Retorno fora da janela de 24 horas (PRD 4.1 D-08, T-01 e
 * P18b): a Cloud API só aceita o modelo aprovado pela Meta, com o texto fixo
 * do cadastro (`modelo_whatsapp`). Quem escolheu o modelo foi o banco
 * (`agente.janela_followup`): aqui só se monta o pedido e se usa o adaptador
 * que já existe, que nunca deixa texto livre sair fora da janela e, sem
 * credencial, captura em homologação.
 *
 * `janelaHoras: null` e nenhuma `ultimaMensagemFamiliaEm` fazem o adaptador
 * tratar o envio como fora da janela, sempre pelo modelo.
 */

/** Pergunta ao banco, imediatamente antes de a Cloud API ser chamada, se ainda pode enviar. */
export function verificadorPeloBanco(banco: BancoAgente, conversaId: string): VerificadorFreio {
  return async ({ categoria }) => {
    try {
      const r = await banco.chamar<{ pode?: boolean; motivo?: string }>("pode_enviar", [conversaId, categoria, null]);
      const motivo = typeof r.motivo === "string" ? r.motivo : "";
      return r.pode === true
        ? { pode: true, motivo: "" }
        : { pode: false, motivo: "O envio foi recusado agora pelo freio ou pela pausa.", codigo: motivo || "recusado" };
    } catch {
      // Falha do banco nunca libera o envio.
      return { pode: false, motivo: "Não deu para confirmar o freio agora. Nada foi enviado.", codigo: "banco_indisponivel" };
    }
  };
}

export function enviadorDeModelo(
  banco: BancoAgente,
  config: Partial<Pick<ConfigCloudApi, "credenciais" | "fetchImpl" | "urlBase" | "versaoGraph">> = {},
): (modelo: ModeloParaEnvio) => Promise<ResultadoModelo> {
  return async (modelo) => {
    const variaveis = modelo.parametros.map((_valor, i) => `p${i + 1}`);
    const aprovado: ModeloAprovado = {
      mensagemChave: "followup",
      nomeMeta: modelo.nome,
      idioma: modelo.idioma,
      variaveis,
      valoresPadrao: {},
      texto: modelo.texto,
    };
    const mensageiro = criarMensageiroCloudApi({
      ...config,
      janelaHoras: null,
      catalogo: { buscarAprovado: async () => aprovado },
    });
    const resultado = await mensageiro.enviar(
      {
        categoria: "conteudo",
        destinatario: "familia",
        telefoneOuJid: modelo.telefone,
        texto: modelo.texto,
        modelo: {
          mensagemChave: "followup",
          variaveis: Object.fromEntries(variaveis.map((nome, i) => [nome, modelo.parametros[i] ?? ""])),
        },
      },
      verificadorPeloBanco(banco, modelo.conversaId),
    );
    if (!resultado.ok) return { ok: false, erro: resultado.codigo ?? "falhou" };
    return { ok: true, idExterno: resultado.idExterno };
  };
}
