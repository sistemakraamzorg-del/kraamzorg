/* eslint-disable @typescript-eslint/no-explicit-any --
   O corpo do webhook da UAZAPI é de forma livre; `extrairDadosMensagem` (n8n) o lê. */
import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { after } from "next/server";
import { bancoAgente, bancoAgenteConfigurado } from "./banco";
import { criarDepMotor, logDoMotor } from "./ambiente";
import { motivoDaConfig, motorDoBanco } from "./config";
import type { BancoAgente } from "./contratos";
import { chamarNo } from "./no";
import { processarConversa } from "./pipeline";
import { avisarParada } from "./paradas";
import { detectarAnuncio } from "./anuncio";
import { extrairDadosMensagem } from "./regras";
import type { DepMotor, EventoDeLog } from "./tipos";
import { limitarTexto, mascararDocumentos } from "../../../n8n/src/code/mascarar-documentos.js";

/**
 * [v4.9] Entrada do motor nativo: o webhook da UAZAPI (PRD 11.15, D-31).
 *
 * Autenticação, em tempo constante: o `token` da instância que a UAZAPI manda no
 * corpo de cada entrega (igual a `UAZAPI_TOKEN`; a UAZAPI não manda cabeçalho
 * próprio), ou o segredo do cabeçalho `x-kz-uazapi-segredo`
 * (`UAZAPI_WEBHOOK_SEGREDO`) para quem chamar com cabeçalho. A rota de caminho (`/api/webhooks/uazapi/<segredo>`)
 * usa OUTRO segredo (`UAZAPI_WEBHOOK_SEGREDO_CAMINHO`) e não existe (404) enquanto
 * ele estiver vazio: o caminho de uma URL fica em log de acesso e de proxy, então
 * esse segredo é tratado como exposto, trocado com frequência, e nunca é o mesmo do
 * cabeçalho. A rota confere a instância
 * (`UAZAPI_INSTANCIA`), usa o mesmo `extrair-dados.js` do n8n, ignora grupo e o eco
 * do próprio envio, registra a fala da equipe (e pausa a Isadora, como o fluxo 3) e
 * grava a mensagem da família por `agente.registrar_mensagem`. Responde na hora; o
 * resto (transcrição, agrupamento, filtro de saúde, modelo, envio) roda depois da
 * resposta, em `after()` do Next, dentro do `maxDuration` da rota.
 *
 * Só age com `parametro.agente_motor = 'nativo'`: com `'n8n'`, o n8n é o dono do
 * webhook e esta rota não registra nada. Nenhuma mensagem da família se perde:
 * gravada a mensagem, quem a processa é este `after()` ou, se ele não terminar, a
 * varredura (`/api/agente/varredura`).
 */

export interface RespostaDoWebhook {
  status: number;
  corpo: Record<string, unknown>;
}

export interface DepWebhook {
  banco: () => BancoAgente;
  bancoConfigurado: () => boolean;
  /** Nome da instância da UAZAPI que este app atende. */
  instancia: () => string | null;
  montarDep: (banco: BancoAgente) => Promise<DepMotor>;
  /** `after()` do Next (o teste troca por uma função que guarda a tarefa). */
  agendar: (tarefa: () => Promise<unknown>) => void;
  log: EventoDeLog;
}

export const depDoWebhook: DepWebhook = {
  banco: bancoAgente,
  bancoConfigurado: bancoAgenteConfigurado,
  instancia: () => process.env.UAZAPI_INSTANCIA?.trim() || null,
  montarDep: (banco) => criarDepMotor(banco),
  agendar: (tarefa) => after(tarefa),
  log: logDoMotor,
};

// Saudação automática do WhatsApp Business (configurada no celular da Kraamzorg). Ela sai do próprio
// número sem passar pela API, então chega como `fromMe` sem eco e pausaria a Isadora como se a equipe
// tivesse digitado. Só é a saudação se o texto INTEIRO for igual (sem acento, caixa e pontuação): uma
// abertura digitada pela equipe que cite o slogan ("programar o pós-parto é tão importante...") é
// mensagem humana e precisa ser registrada (Camila 19/12, item 4). Se mudar o texto da saudação,
// atualizar aqui (ou mover para `parametro` numa migration).
const SAUDACOES_AUTOMATICAS_WHATSAPP = [
  "Bem-vindo a Kraamzorg Brasil. Programar o pós-parto é tão importante quanto programar o parto! " +
    "Responderemos assim que possível, enquanto isso te convidamos a explorar nosso site com informações completas. " +
    "kraamzorgbrasil.com.br",
];

function normalizar(texto: unknown): string {
  return String(texto ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

const SAUDACOES_NORMALIZADAS = new Set(SAUDACOES_AUTOMATICAS_WHATSAPP.map(normalizar));

/** Saudação automática do WhatsApp Business (texto igual ao configurado): não é a equipe digitando. */
export function ehMensagemAutomaticaDoWhatsApp(texto: unknown): boolean {
  const t = normalizar(texto);
  return t !== "" && SAUDACOES_NORMALIZADAS.has(t);
}

function ignorado(motivo: string): RespostaDoWebhook {
  return { status: 200, corpo: { ok: true, ignorado: motivo } };
}

/**
 * Pausa a Isadora porque a equipe digitou. Confere a resposta do banco (o `chamarNo`
 * engole a falha) e tenta mais uma vez. Se não confirmar, loga com nível erro e devolve
 * `false`: a resposta segue 200, porque a UAZAPI não reenvia e um reenvio cairia em
 * `duplicada` sem repetir a pausa.
 */
async function pausarPelaEquipe(banco: BancoAgente, dep: DepWebhook, conversaId: string): Promise<boolean> {
  for (let tentativa = 0; tentativa < 2; tentativa += 1) {
    const resposta = await chamarNo(banco, "pausar", [conversaId, null, "humano_digitou"]);
    if ("resultado" in resposta && (resposta.resultado as { ok?: unknown } | null)?.ok === true) return true;
  }
  dep.log("pausa_humano_falhou", { nivel: "erro", conversa_id: conversaId });
  return false;
}

/** Compara dois segredos em tempo constante (sha256 antes, para o tamanho não vazar). */
export function segredoConfere(
  recebido: string | null | undefined,
  esperado: string | null | undefined,
): boolean {
  if (!esperado || !recebido) return false;
  return timingSafeEqual(
    createHash("sha256").update(esperado).digest(),
    createHash("sha256").update(recebido).digest(),
  );
}

async function registrar(
  banco: BancoAgente,
  dados: any,
  direcao: "entrada" | "saida",
  enviadoPor: "cliente" | "humano",
) {
  const resposta = await chamarNo(banco, "registrar_mensagem", [
    dados.jid,
    direcao,
    enviadoPor,
    dados.texto,
    dados.tipo,
    dados.message_id || null,
    direcao === "entrada" ? dados.nome_whatsapp || null : null,
    dados.telefone || null,
    dados.lid || null,
    dados.nome_contato_salvo || null,
  ]);
  const resultado = "resultado" in resposta ? (resposta.resultado as any) : null;
  return resultado && resultado.ok === true && resultado.conversa_id ? resultado : null;
}

/** O que roda depois da resposta: transcrição, agrupamento e a execução da Isadora. */
async function processarDepoisDaResposta(
  dep: DepWebhook,
  banco: BancoAgente,
  dados: any,
  conversaId: string,
  mensagemId: string,
): Promise<void> {
  let depMotor: DepMotor;
  try {
    depMotor = await dep.montarDep(banco);
  } catch (erro) {
    // Config do motor ausente ou inválida: a mensagem já está gravada e a
    // varredura a retoma quando a config voltar.
    dep.log("config_motor_indisponivel", { nivel: "erro", conversa_id: conversaId, erro: motivoDaConfig(erro) });
    return;
  }
  let audioFalhou = false;
  if (dados.tipo_mensagem === "audio") {
    // A transcrição sai mascarada (CPF e cartão), como qualquer texto da família.
    const { texto } = await depMotor.whatsapp.transcreverAudio(dados.message_id);
    const limpo = texto ? mascararDocumentos(limitarTexto(texto)) : "";
    if (limpo) {
      await chamarNo(banco, "registrar_transcricao", [dados.message_id, limpo]);
    } else {
      audioFalhou = true;
    }
  }
  await processarConversa(depMotor, {
    conversaId,
    mensagemId,
    audioFalhou,
    esperarAgrupamento: true,
  });
}

export async function tratarMensagemUazapi(
  corpo: unknown,
  dep: DepWebhook = depDoWebhook,
): Promise<RespostaDoWebhook> {
  const c = (corpo ?? {}) as any;
  if (c.EventType !== "messages") return ignorado("evento");

  const instancia = dep.instancia();
  if (!instancia) {
    dep.log("webhook_sem_instancia");
    return { status: 503, corpo: { ok: false, erro: "instancia_nao_configurada" } };
  }
  if (![c.instanceName, c.instance].includes(instancia)) {
    // Nome da instância diferente de UAZAPI_INSTANCIA: sem este log, a mensagem some
    // em silêncio e parece que nada chegou.
    dep.log("webhook_outra_instancia", { nivel: "erro" });
    return ignorado("instancia");
  }

  if (!dep.bancoConfigurado()) {
    dep.log("webhook_sem_banco");
    return { status: 503, corpo: { ok: false, erro: "banco_nao_configurado" } };
  }
  const banco = dep.banco();

  let motor: "n8n" | "nativo";
  try {
    motor = await motorDoBanco(banco);
  } catch {
    dep.log("webhook_banco_indisponivel");
    return { status: 503, corpo: { ok: false, erro: "banco_indisponivel" } };
  }
  if (motor !== "nativo") {
    dep.log("webhook_motor_n8n");
    return ignorado("motor_n8n");
  }

  const dados = extrairDadosMensagem(c) as any;
  if (dados.eh_grupo === true) {
    // Só o ID do grupo (nunca o texto): é como se descobre o JID para grupo_whatsapp_por_destino.
    dep.log("webhook_grupo_ignorado", { grupo_jid: dados.jid || null });
    return ignorado("grupo");
  }

  // Mensagem da própria Kraamzorg (`fromMe`).
  if (dados.from_me === true) {
    if (dados.eh_eco === true) return ignorado("eco");
    // A saudação automática do WhatsApp Business não pausa a Isadora.
    if (ehMensagemAutomaticaDoWhatsApp(dados.texto)) return ignorado("automatica_whatsapp");
    // Reação dada pela equipe no celular não é fala: não registra, não pausa, não avisa.
    if (dados.tipo === "reacao") return ignorado("reacao_equipe");
    // Alguém da equipe digitou no celular: registra, pausa a Isadora, guarda na memória.
    const registro = await registrar(banco, dados, "saida", "humano");
    if (!registro) {
      dep.log("registro_humano_falhou");
      return { status: 500, corpo: { ok: false, erro: "registro_falhou" } };
    }
    // A UAZAPI reenvia evento já gravado. A pausa roda de novo (agente.pausar é idempotente e
    // nunca encurta): se a primeira tentativa falhou no banco, a reentrega é a chance de aplicá-la.
    // Aviso ao grupo e memória não se repetem.
    const pausou = await pausarPelaEquipe(banco, dep, registro.conversa_id);
    if (registro.duplicada === true) return ignorado("duplicada");
    // [0099] Avisa o grupo de que a Isadora pausou porque alguém respondeu pelo celular.
    const conversaPausada = registro.conversa_id;
    dep.agendar(async () => {
      try {
        await avisarParada(
          await dep.montarDep(banco),
          conversaPausada,
          "humano_digitou",
          pausou ? {} : { pausa_aplicada: false },
        );
      } catch {
        dep.log("parada_aviso_falhou", { nivel: "erro", conversa_id: conversaPausada });
      }
    });
    if (dados.texto) {
      await chamarNo(banco, "sincronizar_memoria", [registro.conversa_id, "equipe", dados.texto]);
    }
    return { status: 200, corpo: { ok: true, humano: true } };
  }

  // Mensagem da família: grava primeiro, antes de qualquer coisa que possa falhar.
  const registro = await registrar(banco, dados, "entrada", "cliente");
  if (!registro) {
    dep.log("registro_falhou");
    return { status: 500, corpo: { ok: false, erro: "registro_falhou" } };
  }
  if (registro.duplicada === true) return ignorado("duplicada");
  // [0116, D-42] Mensagem que chegou por anúncio de clique para o WhatsApp: guarda os
  // dados do anúncio na conversa (a origem da família sai daí). Só o id da conversa vai
  // para o log; falha aqui nunca impede a resposta à família.
  const anuncio = detectarAnuncio(c.message);
  if (anuncio) {
    const gravacao = await chamarNo(banco, "registrar_anuncio", [registro.conversa_id, anuncio]);
    const gravado = "resultado" in gravacao && (gravacao.resultado as { ok?: unknown } | null)?.ok === true;
    dep.log("anuncio_detectado", { conversa_id: registro.conversa_id, gravado, ...(gravado ? {} : { nivel: "erro" }) });
  }
  if (!dados.telefone) {
    // Só LID, sem telefone: a conversa não casa com a equipe nem com a lista de teste. Sem
    // este rastro, a causa some; o número não entra no log.
    dep.log("webhook_sem_telefone", { conversa_id: registro.conversa_id, lid_presente: Boolean(dados.lid) });
  }
  if (dados.tipo_mensagem === "ignorar" || !registro.mensagem_id) {
    // Figurinha, reação: registradas, sem resposta (como no fluxo 3).
    return { status: 200, corpo: { ok: true, registrada: true } };
  }

  dep.agendar(async () => {
    try {
      await processarDepoisDaResposta(dep, banco, dados, registro.conversa_id, registro.mensagem_id);
    } catch (erro) {
      dep.log("processamento_falhou", {
        conversa_id: registro.conversa_id,
        erro: erro instanceof Error ? erro.name : "erro",
      });
    }
  });
  return { status: 200, corpo: { ok: true, registrada: true } };
}

/** A mídia é baixada à parte (message/download), não vem no corpo: 1 MB sobra. */
const LIMITE_CORPO = 1_000_000;

/** A requisição inteira: segredo, corpo e resposta. */
export async function receberWebhookUazapi(
  requisicao: Request,
  segredoDoCaminho: string | null,
  dep: DepWebhook = depDoWebhook,
): Promise<Response> {
  // Cada entrada tem o próprio segredo: o do caminho nunca abre a rota sem caminho
  // e o do cabeçalho nunca vale no caminho.
  const peloCaminho = segredoDoCaminho !== null;
  if (peloCaminho) {
    const esperado = process.env.UAZAPI_WEBHOOK_SEGREDO_CAMINHO;
    // Rota de caminho desligada: responde como rota que não existe.
    if (!esperado) return Response.json({ ok: false }, { status: 404 });
    if (!segredoConfere(segredoDoCaminho, esperado)) {
      return Response.json({ ok: false }, { status: 401 });
    }
  }
  // Corpo grande não é lido antes de autenticar. ponytail: confia no
  // content-length; sem ele, vale o teto de 4,5 MB da Vercel.
  if (Number(requisicao.headers.get("content-length") ?? 0) > LIMITE_CORPO) {
    return Response.json({ ok: false }, { status: 413 });
  }
  const corpo: unknown = await requisicao.json().catch(() => null);
  if (!peloCaminho) {
    // A UAZAPI não manda cabeçalho próprio no webhook; cada entrega traz no corpo o
    // token da instância (o mesmo UAZAPI_TOKEN que o servidor usa para enviar). Vale
    // o segredo do cabeçalho, quando houver, ou esse token.
    const segredo = process.env.UAZAPI_WEBHOOK_SEGREDO;
    const tokenInstancia = process.env.UAZAPI_TOKEN;
    if (!segredo && !tokenInstancia) {
      dep.log("webhook_sem_segredo");
      return Response.json({ ok: false, erro: "segredo_nao_configurado" }, { status: 503 });
    }
    const tokenDoCorpo =
      corpo && typeof corpo === "object" && typeof (corpo as any).token === "string"
        ? (corpo as any).token
        : null;
    const autorizado =
      segredoConfere(requisicao.headers.get("x-kz-uazapi-segredo"), segredo) ||
      segredoConfere(tokenDoCorpo, tokenInstancia);
    if (!autorizado) return Response.json({ ok: false }, { status: 401 });
  }
  if (!corpo || typeof corpo !== "object") {
    return Response.json({ ok: false, erro: "corpo_invalido" }, { status: 400 });
  }
  const resposta = await tratarMensagemUazapi(corpo, dep);
  return Response.json(resposta.corpo, { status: resposta.status });
}
