import "server-only";
import { ESQUEMA_CLASSIFICAR_PEDIDO } from "./esquemas";
import { chamarNo, registrarConfirmado, respostaDeEnvio, respostaDeModelo } from "./no";
import { preencherPrompt } from "./prompts";
import {
  aplicarClassificacao,
  conferirEnvioAlerta,
  consolidarNotificacao,
  lerInstrucaoSemAviso,
  lerNaoLeadHandoff,
  lerRegistroHandoff,
  montarAvisoReserva,
  montarAvisosPlantao,
  montarRetorno,
  normalizarEntradaHandoff,
  prepararClassificacao,
  prepararRegistro,
  prepararTextoAlerta,
  subirParaAlerta,
} from "./regras";
import type { DepMotor } from "./tipos";

/**
 * [v4.9] Porta do fluxo 2 "Pausar IA e Notificar Equipe" (PRD 19.3) para o motor
 * nativo. Um único caminho para todo aviso à equipe: alerta de saúde e de perda
 * (filtro de termos e classificador de mensagem), áudio não transcrito, estado
 * sensível, acréscimo ao handoff aberto, parceiro médico, mídia, "IA fora do ar",
 * reescrita e validação, e as duas ferramentas `transferir_para_equipe` e
 * `acionar_equipe_saude`. Mesma ordem dos nós, mesmas funções puras
 * (`estado-handoff.js` e `normalizar-entrada-handoff.js`).
 *
 * Diferenças, todas por causa do motor e nenhuma de regra:
 * - não há cache de pausa no Redis (nó 14): a pausa já mora em
 *   `conversa.agente_pausado_ate`, gravada por `agente.registrar_handoff`, e
 *   `agente.pode_responder` e `agente.pode_enviar` a leem;
 * - o aviso ao grupo e ao plantão sai pela UAZAPI do servidor, sem `pode_enviar`
 *   (são avisos internos, sem pausa nem janela de horário, CLAUDE.md);
 * - o texto de alerta à família sai também sem `pode_enviar` (é o caminho do
 *   alerta de saúde, que não passa por pausa nem janela).
 *
 * Nunca lança: cada chamada externa que falha vira estado (`registro_ok` falso,
 * `notificacao_ok` falso), e quem chama recebe `ok` falso.
 */

export interface EntradaHandoff {
  acao?: "transferir" | "alerta_saude" | "perda";
  /** [revisão 2, achado do motor] Corta só o classificador de pedido no prazo da execução. */
  sinal?: AbortSignal;
  wa_jid: string;
  conversa_id: string;
  nome?: string;
  motivo?: string;
  resumo?: string;
  solicitacao?: string;
  dados?: Record<string, unknown>;
  texto_familia?: string;
  chave_texto?: string;
  enviar_texto?: boolean;
  origem_chamada?: "agente" | "filtro_termos" | "classificador" | "agendado" | "sistema";
  tipo?: string;
  modo?: string;
  telefone?: string;
  alerta_internacao_ativo?: boolean;
  alerta_emocional_ativo?: boolean;
  prioridade_minima?: string;
}

export interface RetornoHandoff {
  ok: boolean;
  handoff_id: string | null;
  instrucao: string | null;
  instrucao_chave: string;
  motivo: string | null;
  acao: string | null;
  /** O registro falhou num alerta e o aviso deveria ir para o grupo de reserva. */
  usar_grupo_reserva: boolean;
  /** O aviso ao grupo de reserva saiu de fato (a UAZAPI aceitou). */
  reserva_avisada: boolean;
  /** O registro do handoff aconteceu (a execução do fluxo 2 chegou ao banco). */
  rodou: boolean;
}

// Duas passadas no máximo: a segunda só existe quando o classificador de pedido
// sobe uma transferência para saúde ou perda (nó 8a).
const PASSADAS_DO_ALERTA = 2;

async function enviarTexto(
  dep: DepMotor,
  numero: string,
  texto: string,
): Promise<ReturnType<typeof respostaDeEnvio>> {
  try {
    return respostaDeEnvio(await dep.whatsapp.texto(numero, texto));
  } catch {
    return respostaDeEnvio({ ok: false, erro: "envio_lancou" });
  }
}

/**
 * Aviso ao grupo de reserva (PRD 19.1 e 23.3), quando o registro não aconteceu.
 * Devolve se o aviso saiu. Sem `grupo_reserva_jid` configurado não há para onde
 * avisar: log de nível erro, e quem chama decide (no alerta de saúde, a execução
 * falha e a varredura repete).
 */
export async function avisarGrupoDeReserva(
  dep: DepMotor,
  estado: Record<string, unknown>,
): Promise<boolean> {
  const jid = dep.config.textos.grupoReservaJid;
  if (!jid) {
    dep.log("grupo_reserva_sem_jid", { nivel: "erro" });
    return false;
  }
  // O estado pode ser o do pipeline (`jid`, `texto_agrupado`) ou o do handoff
  // (`wa_jid`, `texto_familia`): o aviso leva o telefone e a fala nos dois casos.
  const aviso = montarAvisoReserva(
    {
      ...estado,
      jid: estado.jid ?? estado.wa_jid,
      texto_agrupado: estado.texto_agrupado ?? estado.texto_familia,
    },
    { modelo: dep.config.textos.grupoReservaTexto, jid },
  );
  const resposta = await enviarTexto(dep, aviso.aviso_reserva_jid, aviso.aviso_reserva_texto);
  if ("error" in resposta) {
    dep.log("grupo_reserva_falhou", { nivel: "erro" });
    return false;
  }
  return true;
}

function retorno(
  estado: Record<string, unknown>,
  rodou: boolean,
  reservaAvisada = false,
): RetornoHandoff {
  return {
    ...(montarRetorno(estado) as Omit<
      RetornoHandoff,
      "usar_grupo_reserva" | "rodou" | "reserva_avisada"
    >),
    usar_grupo_reserva: estado.usar_grupo_reserva === true,
    reserva_avisada: reservaAvisada,
    rodou,
  };
}

export async function acionarHandoff(
  dep: DepMotor,
  entrada: EntradaHandoff,
): Promise<RetornoHandoff> {
  let estado = normalizarEntradaHandoff({ ...entrada }) as Record<string, unknown> & {
    conversa_id: string;
    wa_jid: string;
    telefone: string;
  };

  for (let passada = 0; passada < PASSADAS_DO_ALERTA; passada += 1) {
    // Nós 3 e 4: texto fixo de alerta à família (só `enviar_texto` verdadeiro).
    if (estado.enviar_texto_alerta === true) {
      const texto = await chamarNo(dep.banco, "mensagem_alerta", [
        estado.conversa_id,
        estado.acao,
        estado.chave_texto,
      ]);
      estado = prepararTextoAlerta(estado, texto);
      if (estado.tem_texto_alerta === true) {
        const envio = await enviarTexto(dep, estado.wa_jid, estado.texto_alerta as string);
        estado = conferirEnvioAlerta(estado, envio);
        if (estado.registrar_envio_alerta === true) {
          // [revisão 2, achado 47] O texto de alerta já saiu: o registro confere e repete uma vez.
          await registrarConfirmado(
            dep.banco,
            "registrar_mensagem",
            [
              estado.wa_jid,
              "saida",
              "sistema",
              estado.mensagem_enviada,
              "texto",
              estado.wa_message_id_alerta,
              null,
              estado.telefone || null,
              null,
              null,
            ],
            dep.log,
            true,
          );
        }
      }
    }

    // Nó 5: o classificador de pedido só roda para transferência do agente.
    if (estado.pular_classificador === true) break;

    const contexto = await chamarNo(dep.banco, "contexto_conversa", [estado.conversa_id, 50]);
    estado = prepararClassificacao(estado, contexto);
    const prompt = preencherPrompt(dep.prompt("classificar-pedido.md"), {
      pedido_atual: String(estado.pedido_atual ?? ""),
      contexto: String(estado.contexto_texto ?? ""),
      motivo_agente: String(estado.motivo_agente ?? ""),
      resumo_agente: String(estado.resumo_agente ?? ""),
      iniciada_por: String(estado.iniciada_por ?? ""),
    });
    const classificado = await dep.ia.estruturado({
      prompt,
      esquema: ESQUEMA_CLASSIFICAR_PEDIDO,
      esforco: dep.config.modelo.esforcoClassificador,
      maxTokens: dep.config.modelo.maxTokensClassificador,
      sinal: entrada.sinal,
    });
    // Falha ou recusa do classificador: vale o motivo do agente (o nó 8 já trata
    // resposta ausente como `classificador_falhou`).
    estado = aplicarClassificacao(
      estado,
      classificado.ok
        ? respostaDeModelo(classificado.texto)
        : respostaDeModelo(null, classificado.motivo),
    );

    if (estado.subiu_para_alerta === true) {
      estado = subirParaAlerta(estado);
      continue; // volta ao nó 3: o texto de saúde ou perda sai antes do registro
    }
    if (estado.eh_nao_lead === true) {
      const marcado = await chamarNo(dep.banco, "marcar_nao_lead", [
        estado.conversa_id,
        estado.tipo_nao_lead,
      ]);
      estado = lerNaoLeadHandoff(estado, marcado);
      return retorno(estado, true);
    }
    if (estado.avisar_equipe !== true) {
      const instrucao = await chamarNo(dep.banco, "mensagem_sistema", [
        estado.conversa_id,
        "instrucao_sem_aviso",
      ]);
      estado = lerInstrucaoSemAviso(estado, instrucao);
      return retorno(estado, true);
    }
    break;
  }

  // Nós 12 e 13: registro.
  estado = prepararRegistro(estado);
  const registro = await chamarNo(dep.banco, "registrar_handoff", [
    estado.conversa_id,
    estado.motivo,
    estado.resumo,
    estado.solicitacao,
    estado.registro_dados_json,
    estado.origem_chamada,
    estado.texto_familia,
  ]);
  estado = lerRegistroHandoff(estado, registro);

  if (estado.registro_ok !== true) {
    const reservaAvisada =
      estado.usar_grupo_reserva === true ? await avisarGrupoDeReserva(dep, estado) : false;
    return retorno(estado, false, reservaAvisada);
  }

  // Nós 15 a 18: aviso ao grupo e ao plantão (alerta repetido sempre reenvia; só
  // motivo comercial repetido não avisa de novo).
  if (estado.duplicado_sem_aviso !== true) {
    const grupo =
      estado.grupo_jid && estado.mensagem_grupo
        ? await enviarTexto(dep, estado.grupo_jid as string, estado.mensagem_grupo as string)
        : { error: { message: "sem grupo" } };
    const plantao: unknown[] = [];
    if (estado.tem_plantao === true) {
      for (const aviso of montarAvisosPlantao(estado) as { numero: string; texto: string }[]) {
        plantao.push(await enviarTexto(dep, aviso.numero, aviso.texto));
      }
    }
    estado = consolidarNotificacao(estado, grupo, plantao);
    await chamarNo(dep.banco, "registrar_notificacao_handoff", [
      estado.handoff_id,
      estado.notificacao_ok,
      estado.notificacao_erro,
    ]);
  }
  return retorno(estado, true);
}
