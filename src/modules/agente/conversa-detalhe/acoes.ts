"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import type { EstadoAcaoAgente, EstadoEnvioConversa } from "../estado-acoes";
import { exigirSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { criarMensageiro, type ResultadoEnvio } from "@/lib/messaging";
import { criarMensageiroCloudApiDoApp } from "@/modules/mensageria/cloud-api";
import { criarVerificadorFreio } from "@/modules/mensageria/tarefas/verificador-freio";
import {
  obterAtendimentoGeral,
  obterDestinoResposta,
  registrarIntencaoResposta,
  transferirConversa,
} from "../atendimento";
import type { CanalResposta } from "../tipos";
import { registrarEnvioConversa } from "./registrar-envio";

const ERRO_GENERICO =
  "Não foi possível enviar agora. Tente de novo em instantes.";

/**
 * Envia pelo canal de `parametro.conversa_resposta_canal`. Toda mensagem do
 * app para a família passa pelo adaptador e pelo freio (CLAUDE.md). Na
 * demonstração não existe provedor: o freio é conferido e o envio é
 * simulado, para a tela mostrar a resposta com o nome de quem escreveu.
 */
async function enviarPeloCanal(
  canal: Exclude<CanalResposta, "manual">,
  pedido: {
    familiaId: string;
    telefoneE164: string;
    texto: string;
    ultimaEntradaEm: string | null;
  },
): Promise<ResultadoEnvio> {
  const verificar = criarVerificadorFreio();
  if (modoDados() === "demonstracao") {
    const freio = await verificar({
      familiaId: pedido.familiaId,
      categoria: "conteudo",
      canal,
    });
    return freio.pode
      ? { ok: true, canal, modo: "enviado", texto: pedido.texto }
      : { ok: false, motivo: freio.motivo };
  }
  const mensageiro =
    canal === "cloud_api"
      ? await criarMensageiroCloudApiDoApp()
      : criarMensageiro("uazapi");
  return mensageiro.enviar(
    {
      familiaId: pedido.familiaId,
      categoria: "conteudo",
      destinatario: "familia",
      telefoneOuJid: pedido.telefoneE164,
      texto: pedido.texto,
      ultimaMensagemFamiliaEm: pedido.ultimaEntradaEm,
    },
    verificar,
  );
}

/**
 * "Enviar" pelo app (C2; PRD 6.4 [v4.8], D-29: a equipe responde pelo
 * sistema). Sai pelo adaptador de mensageria (`src/lib/messaging`, PRD 4.1
 * D-08), que confere o freio antes. O canal vem de
 * `parametro.conversa_resposta_canal`: com `manual`, devolve o link para a
 * pessoa enviar do aparelho e não grava nada; com `uazapi` ou `cloud_api`,
 * a mensagem sai pelo número da Kraamzorg e fica gravada com quem escreveu,
 * e só em conversa que a equipe já assumiu.
 * O nome de quem escreveu aparece só na tela da equipe: o texto que a
 * família recebe sai como foi digitado, sem assinatura (C-44).
 *
 * O telefone e a família são lidos no servidor, pelo id da conversa, e
 * nunca do formulário.
 */
export async function acaoEnviarMensagemConversa(
  _anterior: EstadoEnvioConversa,
  formulario: FormData,
): Promise<EstadoEnvioConversa> {
  const sessao = await exigirSessao("/conversas");

  const dados = z
    .object({
      conversaId: z.string().min(1),
      texto: z.string().trim().min(1, "Escreva alguma coisa antes de enviar."),
    })
    .safeParse({
      conversaId: formulario.get("conversaId"),
      texto: formulario.get("texto"),
    });
  if (!dados.success) {
    return {
      erro:
        dados.error.issues[0]?.message ?? "Confira os dados e tente de novo.",
    };
  }
  const { conversaId, texto } = dados.data;

  let resultado: ResultadoEnvio;
  try {
    const [destino, atendimento] = await Promise.all([
      obterDestinoResposta(conversaId),
      obterAtendimentoGeral(),
    ]);
    if (!destino) {
      return {
        erro: "Essa conversa não está mais disponível. Atualize a tela.",
      };
    }
    if (!destino.telefoneE164) {
      return { erro: "Esta conversa não tem telefone cadastrado." };
    }
    // Sem família ligada não há freio para conferir, então o app não envia:
    // a resposta segue pelo WhatsApp do aparelho.
    if (!destino.familiaId) {
      return {
        erro: "Esta conversa ainda não está ligada a uma família. Responda pelo botão Abrir no WhatsApp.",
      };
    }

    const canal = atendimento.config.canal;
    // A tela esconde o campo com `comercial_resposta_no_app` desligado; o
    // servidor confere de novo, para a ação chamada direto não enviar pelo
    // número da Kraamzorg. O canal manual só monta o link do aparelho.
    if (canal !== "manual" && !atendimento.config.respostaNoApp) {
      return {
        erro: "A resposta pelo sistema está desligada. Responda pelo botão Abrir no WhatsApp.",
      };
    }
    // Pelo número da Kraamzorg só responde quem já assumiu: o envio do app
    // não pausa a Isadora (o n8n descarta o eco), e ela responderia junto.
    // Conferido antes de enviar, não no registro, que roda depois.
    if (canal !== "manual" && !destino.assumida) {
      return {
        erro: "Assuma a conversa antes de responder por aqui, para a Isadora não responder junto. O botão Assumir conversa fica no topo.",
      };
    }
    if (canal === "manual") {
      resultado = await criarMensageiro("manual").enviar(
        {
          familiaId: destino.familiaId,
          categoria: "conteudo",
          destinatario: "familia",
          telefoneOuJid: destino.telefoneE164,
          texto,
        },
        criarVerificadorFreio(),
      );
    } else {
      resultado = await enviarPeloCanal(canal, {
        familiaId: destino.familiaId,
        telefoneE164: destino.telefoneE164,
        texto,
        ultimaEntradaEm: destino.ultimaEntradaEm,
      });
    }
  } catch {
    return { erro: ERRO_GENERICO };
  }

  if (!resultado.ok) return { erro: resultado.motivo };
  if (resultado.modo === "link") {
    // Canal manual (PRD 4.1 D-08): o app só confere o freio e monta o
    // link; quem envia é a pessoa, no WhatsApp do aparelho, e a mensagem
    // volta para cá pelo número da Kraamzorg. Gravar aqui duplicaria o
    // registro e diria que a família recebeu algo que ainda não saiu.
    // Só guarda a intenção (quem vai enviar, com este texto): se a mensagem
    // voltar igual dentro da validade, leva o nome de quem pediu o link.
    await registrarIntencaoResposta(conversaId, texto).catch(() => {});
    return {
      sucesso:
        "Pronto para enviar. Toque em Enviar no WhatsApp para a família receber.",
      link: resultado.link,
    };
  }

  // A mensagem já saiu. Se o registro falhar, não peça para tentar de novo:
  // a família receberia duas vezes. Ela volta pelo número da Kraamzorg, sem
  // o nome de quem escreveu.
  try {
    await registrarEnvioConversa(
      conversaId,
      resultado.texto,
      resultado.idExterno,
    );
  } catch {
    revalidatePath(`/conversas/${conversaId}`);
    return {
      sucesso:
        "A mensagem saiu, mas não deu para registrar quem escreveu. Ela aparece na conversa como Equipe. Não envie de novo.",
    };
  }

  revalidatePath(`/conversas/${conversaId}`);
  revalidatePath("/conversas");
  return { sucesso: `Enviado por ${sessao.nome.split(" ")[0]}.` };
}

/**
 * A pessoa tocou em "Abrir no WhatsApp" (resposta manual, D-29): guarda a
 * intenção de envio, para a mensagem que voltar igual pelo webhook, dentro da
 * validade, aparecer com o nome dela e não como "Equipe". Melhor esforço: o
 * link do WhatsApp abre de qualquer jeito, e se a intenção não ficar gravada a
 * mensagem só chega como "Equipe". Nada é enviado e nenhum texto é guardado
 * (o banco guarda só o HMAC).
 */
export async function acaoRegistrarIntencaoResposta(
  conversaId: string,
  texto: string,
): Promise<void> {
  await exigirSessao("/conversas");
  const dados = z
    .object({ conversaId: z.string().min(1), texto: z.string().trim().min(1) })
    .safeParse({ conversaId, texto });
  if (!dados.success) return;
  try {
    await registrarIntencaoResposta(dados.data.conversaId, dados.data.texto);
  } catch {
    // sem a 0086 no banco, sem validade no parâmetro ou sem acesso: nada a fazer
  }
}

/**
 * "Marcar colega" (PRD 6.4 [v4.8], D-29): passa a conversa a outra pessoa da
 * equipe. O colega é avisado no app e vira a etiqueta de quem atende; o
 * recado é interno e nunca vai à família. Quem conduz (Isadora, pausa,
 * equipe) não muda.
 */
export async function acaoTransferirConversa(
  _anterior: EstadoAcaoAgente,
  formulario: FormData,
): Promise<EstadoAcaoAgente> {
  await exigirSessao("/conversas");
  const dados = z
    .object({
      conversaId: z.string().min(1, "Falta saber qual conversa é essa."),
      paraPerfilId: z.string().min(1, "Escolha para quem passar a conversa."),
      nota: z.string().trim().nullable(),
    })
    .safeParse({
      conversaId: formulario.get("conversaId"),
      paraPerfilId: formulario.get("paraPerfilId") ?? "",
      nota: formulario.get("nota") ?? null,
    });
  if (!dados.success) {
    return {
      erro:
        dados.error.issues[0]?.message ?? "Confira os dados e tente de novo.",
    };
  }

  try {
    await transferirConversa(
      dados.data.conversaId,
      dados.data.paraPerfilId,
      dados.data.nota,
    );
  } catch (erro) {
    if (erro instanceof ErroRepositorio) {
      if (erro.codigo === "sem_permissao") {
        return {
          erro: "Seu acesso não permite passar esta conversa. Se deveria permitir, entre de novo com o código do aplicativo de verificação e tente outra vez.",
        };
      }
      if (erro.codigo === "nao_encontrado") {
        return {
          erro: "Essa conversa não está mais disponível. Atualize a tela.",
        };
      }
      if (
        erro.codigo === "recusado" &&
        erro.message.includes("conversa_mencao_incompleto")
      ) {
        return {
          erro: "Falta o texto do aviso de menção em Configurações. Nada foi alterado; avise a diretoria.",
        };
      }
      if (erro.codigo === "recusado") {
        return {
          erro: "Não deu para passar a conversa a essa pessoa. Confira se ela ainda tem acesso às conversas e se o recado não ficou longo demais.",
        };
      }
      if (erro.codigo === "funcao_pendente") {
        return {
          erro: "Esta ação ainda não está disponível no sistema. Nada foi alterado; avise a equipe técnica.",
        };
      }
    }
    return {
      erro: "Não foi possível passar a conversa agora. Tente de novo em instantes.",
    };
  }

  revalidatePath("/conversas");
  revalidatePath(`/conversas/${dados.data.conversaId}`);
  return {
    sucesso: "Conversa passada. A pessoa marcada foi avisada no sistema.",
  };
}
