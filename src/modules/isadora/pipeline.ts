/* eslint-disable @typescript-eslint/no-explicit-any --
   O estado de uma execução é o mesmo objeto que as funções puras do n8n
   (`regras.ts`) passam de um passo ao outro: campos soltos, de forma livre. */
import "server-only";
import {
  ESQUEMA_CLASSIFICAR_MENSAGEM,
  ESQUEMA_REESCRITA,
} from "./esquemas";
import { acionarHandoff, avisarGrupoDeReserva, type RetornoHandoff } from "./handoff";
import { criarFerramentas } from "./ferramentas";
import { executarPlano, planejarEnvio } from "./envio";
import { chamarNo, respostaDeModelo } from "./no";
import {
  baseDeConhecimentoEmTexto,
  contextoDaConversa,
  preencherPrompt,
  promptDeSistemaDaIsadora,
  type ItemDaBase,
} from "./prompts";
import {
  agrupamento,
  aplicarClassificacaoMensagem,
  fecharAgrupamento,
  iniciarEstado,
  lerAnotacaoDaReescrita,
  lerConsultaDeHorario,
  lerFallback,
  lerNaoLead,
  lerPodeEnviar,
  lerPodeResponder,
  lerReescrita,
  lerRetornoFluxo2,
  lerSaidaAgente,
  lerTermos,
  lerTextoDoSistema,
  lerTransferenciaMidia,
  prepararAcrescimo,
  prepararAlerta,
  prepararAudioNaoTranscrito,
  prepararClassificacaoMensagem,
  prepararEntradaAgente,
  prepararEstadoSensivel,
  prepararIaForaDoAr,
  prepararMidia,
  prepararParceiroMedico,
  prepararTransferenciaReescrita,
  prepararTransferenciaValidacao,
  validarRespostaDoAgente,
} from "./regras";
import type { ResultadoEnvio } from "./contratos";
import type { DepMotor, TurnoDoHistorico } from "./tipos";

/**
 * [v4.9] Uma execução da Isadora para uma conversa (PRD 11.15, 19.4), na MESMA
 * ORDEM do fluxo 3 do n8n (`n8n/src/fluxo-3-agente-isadora.mjs`):
 *
 *   reivindicar a execução (agrupamento: só a última entrada segue; trava no banco)
 *   -> pode_responder (para só `desligado` e número da equipe ou do plantão)
 *   -> FILTRO DE SAÚDE: checar_termos_alerta, depois o classificador de mensagem
 *      (Claude, saída estruturada)  <- antes de qualquer decisão de modo, mídia ou agenda
 *   -> alerta: caminho de alerta e FIM (nenhum ramo do alerta chega ao modelo)
 *   -> áudio não transcrito
 *   -> decidir modo (humano_nominal, humano_comercial, parar)
 *   -> não lead no início (parceiro médico, ou encaminhamento)
 *   -> mídia (sem legenda: texto do sistema e FIM; com legenda: segue)
 *   -> ficha_para_agente -> modelo (ferramentas) -> validar -> reescrever
 *   -> enviar em mensagens curtas -> liberar a execução.
 *
 * Todo aviso à equipe passa por `acionarHandoff` (a porta do fluxo 2). A chave de
 * toda chamada ao banco é o `conversa_id` que o banco devolveu; o jid só serve para
 * enviar. Nada aqui lança para o chamador: falha vira "IA fora do ar" (transferência
 * para a equipe), nunca silêncio.
 */

type Estado = Record<string, any>;

export interface ReivindicacaoDoBanco {
  ok?: boolean;
  reivindicada?: boolean;
  motivo?: string;
  mensagens?: {
    id: string;
    wa_message_id: string | null;
    tipo: string;
    texto: string;
    transcricao: string | null;
    audio_nao_transcrito: boolean;
    carimbo: number;
  }[];
  conversa?: {
    wa_jid: string | null;
    lid: string | null;
    telefone: string | null;
    nome_whatsapp: string | null;
    nome_contato_salvo: string | null;
    classificacao: string | null;
    numero_equipe: boolean;
    numero_plantao: boolean;
  };
  agrupamento_segundos?: number | null;
  /** Vezes seguidas em que esta mensagem foi reivindicada (1 na primeira). */
  tentativa?: number;
}

export interface EntradaDoProcessamento {
  conversaId: string;
  mensagemId: string;
  /** A transcrição desta mensagem de áudio falhou: grava a marca no banco. */
  audioFalhou?: boolean;
  /** Espera `agente_debounce_segundos` antes de reivindicar (o agrupamento). */
  esperarAgrupamento: boolean;
}

export interface ResultadoDoProcessamento {
  reivindicada: boolean;
  /** Voltas dadas (entrada pendente que chegou durante a execução). */
  rodadas: number;
  motivo?: string;
  ok: boolean;
}

const MIDIAS = ["imagem", "video", "documento"];

/**
 * A UAZAPI não entregou e nenhuma mensagem desta resposta saiu. A execução termina
 * com `ok=false`: a trava solta sem marcar a entrada como processada e a varredura
 * tenta de novo (até `tentativas_max`); na última tentativa a equipe é avisada.
 */
class EnvioNaoSaiu extends Error {
  constructor(readonly erro: string) {
    super("envio_nao_saiu");
    this.name = "EnvioNaoSaiu";
  }
}

function entradaDoHandoff(estado: Estado, conversaId: string) {
  return {
    ...estado.fluxo2,
    conversa_id: conversaId,
    wa_jid: estado.jid ?? "",
    nome: estado.nome_whatsapp ?? "",
  };
}

/** Handoff no formato do retorno do fluxo 2, com a falha de execução dentro do tipo. */
async function transferir(
  dep: DepMotor,
  estado: Estado,
  conversaId: string,
): Promise<RetornoHandoff> {
  try {
    return await acionarHandoff(dep, entradaDoHandoff(estado, conversaId));
  } catch {
    dep.log("handoff_lancou");
    return {
      ok: false,
      handoff_id: null,
      instrucao: null,
      instrucao_chave: "instrucao_erro",
      motivo: null,
      acao: null,
      usar_grupo_reserva: false,
      rodou: false,
    };
  }
}

/** Texto aprovado do sistema (mídia sem legenda, não lead, áudio): `pode_enviar` e envio. */
async function enviarTextoDoSistema(
  dep: DepMotor,
  estado: Estado,
  conversaId: string,
): Promise<void> {
  if (estado.tem_texto_sistema !== true || !estado.texto_sistema) return;
  const liberado = lerPodeEnviar(
    estado,
    await chamarNo(dep.banco, "pode_enviar", [
      conversaId,
      "resposta",
      estado.handoff_id_execucao || null,
    ]),
  );
  if (liberado.pode_enviar !== true) {
    dep.log("texto_do_sistema_bloqueado", { motivo: liberado.pode_enviar_motivo });
    return;
  }
  let r: ResultadoEnvio;
  try {
    r = await dep.whatsapp.texto(estado.jid, estado.texto_sistema);
  } catch {
    r = { ok: false, erro: "envio_lancou" };
  }
  if (!r.ok) {
    dep.log("texto_do_sistema_nao_saiu", { erro: r.erro });
    throw new EnvioNaoSaiu(r.erro ?? "envio");
  }
  await chamarNo(dep.banco, "registrar_mensagem", [
    estado.jid,
    "saida",
    "sistema",
    estado.texto_sistema,
    "texto",
    r.messageId ?? null,
    null,
    estado.telefone || null,
    null,
    null,
  ]);
}

/** "IA fora do ar": transferência de prioridade alta, nada vai à família (PRD 19.4 nó 26). */
async function iaForaDoAr(
  dep: DepMotor,
  estado: Estado,
  conversaId: string,
  falha: string,
): Promise<void> {
  dep.log("ia_fora_do_ar", { conversa_id: conversaId, falha });
  const preparado = prepararIaForaDoAr(
    { ...estado, falha_agente: falha },
    { resumo: dep.config.textos.resumoIaForaDoAr },
  );
  const retorno = await transferir(dep, preparado, conversaId);
  const lido = lerRetornoFluxo2(preparado, retorno, { reserva: "se_nao_registrou" });
  if (lido.usar_grupo_reserva === true) await avisarGrupoDeReserva(dep, lido);
}

function turnosDoHistorico(
  mensagens: unknown,
  prefixoEquipe: string,
): TurnoDoHistorico[] {
  const lista = Array.isArray(mensagens) ? mensagens : [];
  const turnos: TurnoDoHistorico[] = [];
  for (const m of lista) {
    const texto = typeof m?.texto === "string" ? m.texto.trim() : "";
    if (!texto) continue;
    if (m.de === "familia") turnos.push({ papel: "user", texto });
    else if (m.de === "equipe") turnos.push({ papel: "assistant", texto: `${prefixoEquipe}${texto}` });
    else turnos.push({ papel: "assistant", texto });
  }
  // As mensagens novas da família são a entrada desta execução, não histórico.
  while (turnos.length > 0 && turnos[turnos.length - 1]?.papel === "user") turnos.pop();
  return turnos;
}

async function executarReivindicada(
  dep: DepMotor,
  conversaId: string,
  mensagemId: string,
  reivindicacao: ReivindicacaoDoBanco,
): Promise<void> {
  const { config } = dep;
  const conversa = reivindicacao.conversa;
  const mensagens = reivindicacao.mensagens ?? [];
  const ultima = mensagens[mensagens.length - 1];
  if (!conversa || !ultima) throw new Error("reivindicação sem conversa ou sem mensagens");

  // --- Estado inicial: o que o webhook entregava ao fluxo 3, vindo agora do banco ---
  const entradas = mensagens.map((m) => ({
    id: m.id,
    texto: m.texto,
    carimbo: m.carimbo,
    midia: MIDIAS.includes(m.tipo),
    tipo: m.audio_nao_transcrito ? "audio_nao_transcrito" : m.tipo,
    audio_nao_transcrito: m.audio_nao_transcrito === true,
  }));
  const entradaAtual = entradas[entradas.length - 1]!;
  const dados = {
    // O jid só serve para enviar; sem ele a UAZAPI aceita o telefone, só com dígitos.
    jid: conversa.wa_jid || (conversa.telefone ?? "").replace(/\D/g, ""),
    lid: conversa.lid ?? "",
    telefone: conversa.telefone ?? "",
    nome_whatsapp: conversa.nome_whatsapp ?? "",
    nome_contato_salvo: conversa.nome_contato_salvo ?? "",
    texto: ultima.texto,
    tipo: entradaAtual.tipo,
    message_id: ultima.wa_message_id ?? ultima.id,
  };
  let estado: Estado = iniciarEstado(dados, {
    resultado: {
      ok: true,
      conversa_id: conversaId,
      primeira_mensagem: false,
      classificacao: conversa.classificacao,
      numero_equipe: conversa.numero_equipe,
      numero_plantao: conversa.numero_plantao,
      agrupamento_segundos: reivindicacao.agrupamento_segundos ?? config.agrupamentoSegundos,
    },
  });
  // O agrupamento é o mesmo código do n8n; o buffer vem do banco, não do Redis.
  const decisao = agrupamento({
    buffer: entradas,
    idExecucaoAtual: mensagemId,
    textoAtual: ultima.texto,
    falhaRedis: false,
    entradaAtual,
  });
  estado = fecharAgrupamento({
    ...estado,
    texto_agrupado: decisao.texto,
    midia: decisao.midia,
    tipos_midia: decisao.tiposMidia,
    audio_nao_transcrito: decisao.audioNaoTranscrito,
    agrupado: decisao.agrupado,
    quantidade_agrupada: decisao.quantidade,
  });

  // --- Nós 15 e 16: pode responder? Só desligado e equipe/plantão param aqui ---
  estado = lerPodeResponder(
    estado,
    await chamarNo(dep.banco, "pode_responder", [conversaId]),
  );
  if (estado.parar === true) {
    dep.log("parou_antes_do_filtro", { motivo: estado.razao_parada });
    return;
  }

  // --- Nós 17 a 20: FILTRO DE SAÚDE, antes de modo, mídia e agenda ---
  estado = lerTermos(
    estado,
    await chamarNo(dep.banco, "checar_termos_alerta", [estado.texto_agrupado]),
  );
  estado = prepararClassificacaoMensagem(
    estado,
    await chamarNo(dep.banco, "contexto_conversa", [
      conversaId,
      config.modelo.historicoClassificador + 8,
    ]),
    { limite: config.modelo.historicoClassificador },
  );
  const promptMensagem = preencherPrompt(dep.prompt("classificar-mensagem.md"), {
    historico: estado.historico_texto,
    mensagem: estado.mensagem_texto,
    modo: estado.modo_classificador,
  });
  const classificado = await dep.ia.estruturado({
    prompt: promptMensagem,
    esquema: ESQUEMA_CLASSIFICAR_MENSAGEM,
    esforco: config.modelo.esforcoClassificador,
    maxTokens: config.modelo.maxTokensClassificador,
  });
  // Falha ou recusa nunca rebaixa o que o filtro de termos já decidiu: a leitura
  // trata a saída ausente como `classificador_falhou`.
  estado = aplicarClassificacaoMensagem(
    estado,
    classificado.ok
      ? respostaDeModelo(classificado.texto)
      : respostaDeModelo(null, classificado.erro ?? classificado.motivo),
  );

  if (estado.tem_alerta === true) {
    // Caminho de Alerta: depois dele a execução termina, em todos os modos.
    estado = prepararAlerta(estado);
    const retorno = await transferir(dep, estado, conversaId);
    dep.log("alerta", { conversa_id: conversaId, origem: estado.origem_alerta, ok: retorno.ok });
    return;
  }
  if (!classificado.ok && classificado.motivo === "recusa") {
    // O classificador se recusou a ler uma mensagem sem alerta de termos: pode ser
    // justamente a mensagem que importa. A equipe é avisada; o modelo de conversa
    // não responde por cima disso.
    await iaForaDoAr(dep, estado, conversaId, "classificador_recusou");
    return;
  }

  // --- Nó 21, antes do switch: áudio que não foi transcrito ---
  if (estado.audio_nao_transcrito === true) {
    estado = prepararAudioNaoTranscrito(estado);
    const retorno = await transferir(dep, estado, conversaId);
    estado = lerRetornoFluxo2(estado, retorno);
    if (estado.enviar_texto_audio === true) {
      estado = lerTextoDoSistema(
        estado,
        await chamarNo(dep.banco, "mensagem_sistema", [conversaId, "audio_nao_transcrito"]),
      );
      await enviarTextoDoSistema(dep, estado, conversaId);
    }
    return;
  }

  // --- Nó 21: Decidir Modo ---
  if (estado.rota_modo === "parar") {
    dep.log("parou_no_modo", { modo: estado.modo });
    return;
  }
  if (estado.rota_modo === "humano_nominal") {
    estado = prepararEstadoSensivel(estado);
    await transferir(dep, estado, conversaId);
    return;
  }
  if (estado.rota_modo === "humano_comercial") {
    estado = prepararAcrescimo(estado);
    await transferir(dep, estado, conversaId);
    return;
  }

  // --- Nós 22 e 23: não lead no início da conversa ---
  if (estado.nao_lead_no_inicio === true) {
    if (estado.eh_parceiro_medico === true) {
      estado = prepararParceiroMedico(estado);
      await transferir(dep, estado, conversaId);
      return;
    }
    const marcado = await chamarNo(dep.banco, "marcar_nao_lead", [conversaId, estado.tipo_contato]);
    estado = lerNaoLead(estado, marcado);
    await enviarTextoDoSistema(dep, estado, conversaId);
    return;
  }

  // --- Nó 24: mídia (sem legenda, a equipe é avisada e o texto sai; com legenda, segue) ---
  if (estado.midia === true) {
    estado = prepararMidia(estado);
    const retorno = await transferir(dep, estado, conversaId);
    estado = lerTransferenciaMidia(estado, retorno);
    if (estado.sem_legenda === true) {
      estado = lerTextoDoSistema(
        estado,
        await chamarNo(dep.banco, "mensagem_sistema", [conversaId, estado.chave_texto_sistema]),
      );
      await enviarTextoDoSistema(dep, estado, conversaId);
      return;
    }
  }

  // --- Nó 25: ficha ---
  estado = prepararEntradaAgente(
    estado,
    await chamarNo(dep.banco, "ficha_para_agente", [conversaId]),
    {
      linhaMidia: config.textos.linhaMidia,
      nomesMidia: config.textos.nomesMidia,
      urlPublicaMarketing: process.env.AGENTE_URL_PUBLICA_MARKETING ?? "",
    },
  );
  if (estado.ficha_ok !== true) {
    await iaForaDoAr(dep, estado, conversaId, "ficha_do_agente");
    return;
  }

  // --- Nó 26: o modelo de conversa, com as ferramentas ---
  let sistema: string;
  let base: ItemDaBase[];
  try {
    sistema = promptDeSistemaDaIsadora(config.textos.contextoRemissao);
    const bruto = await dep.banco.chamar<{ ok?: boolean; itens?: ItemDaBase[] }>(
      "base_conhecimento_completa",
      [],
    );
    if (bruto?.ok !== true || !Array.isArray(bruto.itens)) throw new Error("base_conhecimento_completa");
    base = bruto.itens;
  } catch {
    await iaForaDoAr(dep, estado, conversaId, "prompt_ou_base");
    return;
  }
  const historicoBruto = await chamarNo(dep.banco, "contexto_conversa", [
    conversaId,
    config.modelo.historicoMensagens,
  ]);
  const historico = turnosDoHistorico(
    "resultado" in historicoBruto && historicoBruto.resultado
      ? (historicoBruto.resultado as { mensagens?: unknown }).mensagens
      : [],
    config.textos.prefixoEquipe,
  );
  const { ferramentas, registro } = criarFerramentas({
    conversaId,
    banco: dep.banco,
    agenda: dep.agenda,
    handoff: (entrada) => acionarHandoff(dep, entrada),
    instrucaoAposSaude: config.textos.instrucaoAposSaude,
    jid: estado.jid,
    telefone: estado.telefone ?? "",
    nome: estado.nome_whatsapp ?? "",
    textoFamilia: estado.texto_agrupado,
    modo: estado.modo_banco ?? estado.modo ?? "",
    ativacao: {
      alerta_internacao_ativo: estado.ativacao?.alerta_internacao_ativo === true,
      alerta_emocional_ativo: estado.ativacao?.alerta_emocional_ativo === true,
    },
  });
  const conversado = await dep.ia.conversar({
    sistema,
    base: baseDeConhecimentoEmTexto(base),
    contexto: contextoDaConversa(estado.prompt, config.textos.contextoTitulo),
    tituloMensagensAnteriores: config.textos.historicoAnteriorTitulo,
    historico,
    entrada: estado.entrada_agente,
    ferramentas,
    maxIteracoes: config.modelo.maxIteracoes,
    maxTokens: config.modelo.maxTokens,
    esforco: config.modelo.esforco,
  });

  // --- Nó 27: IA decidiu responder? (a leitura é a do n8n, com os passos das ferramentas) ---
  estado = lerSaidaAgente(
    estado,
    conversado.falhou
      ? { error: { message: conversado.motivo ?? "modelo" } }
      : { output: conversado.texto, intermediateSteps: registro.passos },
    { saudeExecutada: registro.saudeAcionada },
  );
  if (estado.responder !== true) {
    if (estado.modelo_falhou === true) {
      await iaForaDoAr(dep, estado, conversaId, estado.falha_agente ?? "modelo_de_conversa");
    } else {
      // [SILENCIO] ou saúde acionada: nada sai e a fala do modelo não fica na memória.
      await chamarNo(dep.banco, "sincronizar_memoria", [conversaId, "descartado", null]);
    }
    return;
  }

  // --- Nós 28 e 29: validar e, se preciso, reescrever (uma tentativa) ---
  estado = validarRespostaDoAgente(estado);
  if (estado.resposta_aprovada !== true) {
    const promptReescrita = preencherPrompt(dep.prompt("reescrever-resposta.md"), {
      resposta: estado.texto_para_reescrita,
      violacoes: estado.violacoes_texto,
      ultima_mensagem: estado.texto_agrupado,
    });
    const reescrito = await dep.ia.estruturado({
      prompt: promptReescrita,
      esquema: ESQUEMA_REESCRITA,
      esforco: config.modelo.esforcoClassificador,
      maxTokens: config.modelo.maxTokens,
    });
    estado = lerReescrita(
      estado,
      reescrito.ok
        ? respostaDeModelo(reescrito.texto)
        : respostaDeModelo(null, reescrito.erro ?? reescrito.motivo),
    );
    if (estado.reescrita_aprovada === true) {
      if (estado.reescrita_anotar === true) {
        // O pedido de desconto, parcelamento ou contrato vira anotação para o Leonardo.
        estado = lerAnotacaoDaReescrita(
          estado,
          await chamarNo(dep.banco, "registrar_marco", [
            conversaId,
            "anotacao_comercial",
            estado.texto_agrupado,
          ]),
        );
      }
      if (estado.tem_transferencia_reescrita === true) {
        // A transferência abre antes do envio, para "o Leonardo fala com você" ser verdade.
        estado = prepararTransferenciaReescrita(estado);
        const retorno = await transferir(dep, estado, conversaId);
        estado = lerRetornoFluxo2(estado, retorno);
      }
    } else {
      estado = lerFallback(
        estado,
        await chamarNo(dep.banco, "mensagem_sistema", [conversaId, "fallback_confirmar"]),
      );
      if (estado.violacao_de_agenda === true) {
        // Horário ou confirmação sem consulta: abre a consulta à equipe, sem transferir.
        let resposta: unknown = null;
        try {
          resposta = await dep.agenda({
            operacao: "abrir_consulta_horario",
            conversa_id: conversaId,
            pergunta: estado.texto_agrupado,
          });
        } catch {
          resposta = null;
        }
        estado = lerConsultaDeHorario(estado, resposta);
      } else {
        estado = prepararTransferenciaValidacao(estado);
        const retorno = await transferir(dep, estado, conversaId);
        estado = lerRetornoFluxo2(estado, retorno);
      }
    }
  }

  // --- Nós 30 a 35: em mensagens curtas, com pode_enviar antes de cada uma ---
  const plano = planejarEnvio(
    estado.texto_resposta ?? "",
    estado.pdf ?? {},
    config,
    dep.agora(),
  );
  if (!plano.temEnvio) {
    if (plano.faltouApresentacao) {
      await iaForaDoAr(dep, estado, conversaId, "apresentacao_indisponivel");
    } else {
      await chamarNo(dep.banco, "sincronizar_memoria", [conversaId, "descartado", null]);
    }
    return;
  }
  const resumo = await executarPlano(dep, plano, {
    conversaId,
    jid: estado.jid,
    numero: estado.jid,
    telefone: estado.telefone ?? "",
    tipo: "resposta",
    handoffId: estado.handoff_id_execucao ?? null,
  });
  dep.log("resposta_enviada", {
    conversa_id: conversaId,
    mensagens: resumo.textosEnviados.length,
    pdf: resumo.pdfSaiu,
    interrompido: resumo.interrompido,
    motivo: resumo.motivo,
  });
  if (resumo.motivo === "falhou") {
    if (resumo.textosEnviados.length === 0 && !resumo.pdfSaiu) {
      throw new EnvioNaoSaiu(resumo.resultados[resumo.resultados.length - 1]?.erro ?? "envio");
    }
    // Saiu parte: reenviar duplicaria o que a família já leu. A equipe termina a conversa.
    await iaForaDoAr(dep, estado, conversaId, "envio_incompleto");
  }
}

/**
 * Processa a conversa a partir de uma mensagem de entrada já gravada. Quem chama
 * (o webhook depois da resposta, ou a varredura) só precisa de `conversa_id` e
 * `mensagem_id`: todo o resto vem do banco.
 */
export async function processarConversa(
  dep: DepMotor,
  entrada: EntradaDoProcessamento,
): Promise<ResultadoDoProcessamento> {
  const { conversaId } = entrada;
  let mensagemId = entrada.mensagemId;
  let audioFalhou = entrada.audioFalhou === true;
  let rodadas = 0;
  let reivindicou = false;
  let ok = true;

  for (let volta = 0; volta <= dep.config.varredura.tentativasMax; volta += 1) {
    if (volta > 0 || entrada.esperarAgrupamento) {
      await dep.esperar(dep.config.agrupamentoSegundos * 1000);
    }

    let reivindicacao: ReivindicacaoDoBanco;
    try {
      reivindicacao = await dep.banco.chamar<ReivindicacaoDoBanco>("reivindicar_execucao", [
        conversaId,
        mensagemId,
        audioFalhou,
      ]);
    } catch {
      dep.log("reivindicar_falhou", { conversa_id: conversaId });
      return { reivindicada: reivindicou, rodadas, motivo: "banco", ok: false };
    }
    audioFalhou = false;
    if (reivindicacao?.ok !== true) {
      return { reivindicada: reivindicou, rodadas, motivo: "erro_do_banco", ok: false };
    }
    if (reivindicacao.reivindicada !== true) {
      // Outra execução cuida (ou já cuidou) desta mensagem.
      return { reivindicada: reivindicou, rodadas, motivo: reivindicacao.motivo, ok: true };
    }
    reivindicou = true;
    rodadas += 1;

    ok = true;
    try {
      await executarReivindicada(dep, conversaId, mensagemId, reivindicacao);
    } catch (erro) {
      ok = false;
      dep.log("execucao_falhou", {
        conversa_id: conversaId,
        erro: erro instanceof Error ? erro.name : "erro",
      });
      // Envio que não saiu: tenta de novo (varredura) e só avisa a equipe na última
      // tentativa, porque a transferência pausa a Isadora e travaria a nova tentativa.
      // Qualquer outra falha inesperada avisa a equipe na hora (nunca silêncio).
      const envioNaoSaiu = erro instanceof EnvioNaoSaiu;
      if (!envioNaoSaiu || (reivindicacao.tentativa ?? 1) >= dep.config.varredura.tentativasMax) {
        try {
          await iaForaDoAr(
            dep,
            { jid: reivindicacao.conversa?.wa_jid ?? "", telefone: reivindicacao.conversa?.telefone ?? "" },
            conversaId,
            envioNaoSaiu ? "envio_nao_saiu" : "execucao_falhou",
          );
        } catch {
          // sem mais nada a fazer: o log já registrou
        }
      }
    }

    let liberacao: { ok?: boolean; pendente?: boolean; mensagem_id?: string | null } | null = null;
    try {
      liberacao = await dep.banco.chamar("liberar_execucao", [conversaId, mensagemId, ok]);
    } catch {
      dep.log("liberar_falhou", { conversa_id: conversaId });
    }
    if (ok && liberacao?.pendente === true && liberacao.mensagem_id) {
      mensagemId = liberacao.mensagem_id;
      continue;
    }
    break;
  }
  return { reivindicada: reivindicou, rodadas, ok };
}
