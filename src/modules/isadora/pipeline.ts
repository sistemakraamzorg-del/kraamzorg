import { agenda as agenda1712 } from "./ata1712";
/* eslint-disable @typescript-eslint/no-explicit-any --
   O estado de uma execução é o mesmo objeto que as funções puras do n8n
   (`regras.ts`) passam de um passo ao outro: campos soltos, de forma livre. */
import "server-only";
import {
  ESQUEMA_CLASSIFICAR_MENSAGEM,
  ESQUEMA_REESCRITA,
} from "./esquemas";
import { acionarHandoff, avisarGrupoDeReserva, type RetornoHandoff } from "./handoff";
import {
  criarFerramentas,
  type PassoDeFerramenta,
  type RegistroDeFerramentas,
} from "./ferramentas";
import { executarPlano, planejarEnvio, podeEnviarIndisponivel } from "./envio";
import { chamarNo, registrarConfirmado, respostaDeModelo } from "./no";
import {
  baseDeConhecimentoEmTexto,
  contextoDaConversa,
  linhasDeTempo,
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
  temSilencio,
  lerTransferenciaMidia,
  linhaDeMidia,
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
import { avisarParada } from "./paradas";
import type {
  DepMotor,
  ImagemAceita,
  ResultadoConversa,
  ResultadoEstruturado,
  TurnoDoHistorico,
} from "./tipos";

// Instrução do sistema na segunda chance (não é texto para a família).
const AVISO_SILENCIO =
  "[Aviso do sistema: a família está esperando resposta a esta mensagem. Responda a ela. [SILENCIO] só vale depois de acionar_equipe_saude.]";

/**
 * [revisão 2, achado 36] Prazo de uma execução, contado do início da entrada. A rota
 * (`after()` do webhook e a varredura) tem `maxDuration` de 300 s; 240 s deixam folga
 * para o aviso de IA fora do ar (banco e UAZAPI, até 15 s cada). Constante de
 * infraestrutura da rota, não regra de negócio.
 */
export const PRAZO_EXECUCAO_MS = 240_000;
/** Folga mínima antes de uma chamada ao modelo (o cliente da Anthropic espera até 90 s). */
const MARGEM_MODELO_MS = 90_000;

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
 *   -> mídia (D-39: só fotos baixadas seguem como contexto, sem transferência; o resto
 *      avisa a equipe, e sem legenda sai o texto do sistema e FIM)
 *   -> ficha_para_agente -> modelo (ferramentas) -> validar -> reescrever
 *   -> enviar em mensagens curtas -> liberar a execução.
 *
 * Todo aviso à equipe passa por `acionarHandoff` (a porta do fluxo 2). A chave de
 * toda chamada ao banco é o `conversa_id` que o banco devolveu; o jid só serve para
 * enviar. Nada aqui lança para o chamador: falha vira "IA fora do ar" (transferência
 * para a equipe), nunca silêncio.
 *
 * [revisão de segurança] Alerta de saúde nunca termina "bem" sem aviso à equipe:
 * - antes do texto à família e do registro, `agente.marcar_alerta_pendente` liga a
 *   marca da conversa (precisa ser antes: se o banco cair no registro, não há como
 *   gravar depois);
 * - se o registro da transferência falhar e o grupo de reserva não receber o aviso,
 *   a execução lança `AlertaSemAviso`: a trava solta com `ok=false`, a marca fica e a
 *   varredura retoma a conversa mesmo com o texto de alerta já enviado;
 * - a nova tentativa sabe pelo banco (`reivindicar_execucao`): `alerta_pendente`
 *   refaz o aviso antes de qualquer outra coisa, mesmo que o filtro não acuse de novo
 *   (o alerta pode ter vindo da ferramenta `acionar_equipe_saude`), e
 *   `texto_alerta_saiu` (mensagem do sistema já registrada depois da entrada) impede
 *   reenviar o texto de alerta. Se o texto saiu e o registro da mensagem também
 *   falhou, ele pode sair de novo: texto de alerta repetido é preferível a nenhum;
 * - a marca só desliga quando a execução termina bem (`liberar_execucao` com ok).
 *
 * [revisão de segurança] Teto de custo (`parametro.agente_teto_execucoes`): acima do
 * teto (`acima_do_teto` na reivindicação) nenhum modelo é chamado. O filtro de termos
 * de alerta (banco) continua rodando e o caminho de alerta segue inteiro (texto fixo
 * e aviso à equipe não dependem de modelo); o classificador de mensagem não roda,
 * então alerta sem termo da lista não é pego ali, e é por isso que a equipe recebe
 * uma transferência única (`avisar_teto`) para ler a conversa. Depois, silêncio até a
 * janela passar.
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
  /** A conversa passou de `parametro.agente_teto_execucoes`: nenhum modelo é chamado. */
  acima_do_teto?: boolean;
  /** Primeira execução acima do teto nesta janela: a transferência única à equipe. */
  avisar_teto?: boolean;
  /** Execução anterior decidiu por alerta e o aviso à equipe não foi confirmado. */
  alerta_pendente?: boolean;
  /** O texto de alerta já foi registrado depois da entrada: não reenviar. */
  texto_alerta_saiu?: boolean;
  /** Erro do banco na reivindicação (`ok` falso), para o log. */
  erro?: string | null;
}

export interface EntradaDoProcessamento {
  conversaId: string;
  mensagemId: string;
  /** A transcrição desta mensagem de áudio falhou: grava a marca no banco. */
  audioFalhou?: boolean;
  /** Espera `agente_debounce_segundos` antes de reivindicar (o agrupamento). */
  esperarAgrupamento: boolean;
  /**
   * Tempo que ainda sobra para esta entrada, em ms, medido por quem chama no relógio
   * dele (a varredura desconta o que já passou na rodada). Padrão: `PRAZO_EXECUCAO_MS`.
   */
  orcamentoRestanteMs?: number;
}

export interface ResultadoDoProcessamento {
  reivindicada: boolean;
  /** Voltas dadas (entrada pendente que chegou durante a execução). */
  rodadas: number;
  motivo?: string;
  ok: boolean;
}

const MIDIAS = ["imagem", "video", "documento"];
const IMAGENS_ACEITAS: readonly ImagemAceita[] = ["image/jpeg", "image/png", "image/gif", "image/webp"];

/**
 * [R9, D-36] Fotos desta entrada, baixadas da UAZAPI para a Isadora ler como
 * contexto. Só na memória do servidor: nunca vão ao banco nem ao log. Falha,
 * tipo fora da lista ou tamanho acima do parâmetro: a foto fica de fora e a
 * conversa segue como antes (a equipe já foi avisada pelo `midia_recebida`).
 */
async function baixarImagens(
  dep: DepMotor,
  mensagens: NonNullable<ReivindicacaoDoBanco["mensagens"]>,
): Promise<{ base64: string; mimetype: ImagemAceita }[]> {
  const { imagensMax, imagemMaxBytes } = dep.config.modelo;
  if (imagensMax <= 0 || imagemMaxBytes <= 0) return [];
  const ids = mensagens
    .filter((m) => m.tipo === "imagem" && m.wa_message_id)
    .slice(-imagensMax)
    .map((m) => m.wa_message_id!);
  const imagens: { base64: string; mimetype: ImagemAceita }[] = [];
  for (const id of ids) {
    const midia = await dep.whatsapp.baixarMidia(id).catch(() => null);
    if (!midia || !IMAGENS_ACEITAS.includes(midia.mimetype as ImagemAceita)) continue;
    if (Math.floor((midia.base64.length * 3) / 4) > imagemMaxBytes) continue;
    imagens.push({ base64: midia.base64, mimetype: midia.mimetype as ImagemAceita });
  }
  return imagens;
}

/**
 * [D-39, item 1.1 do v5] A leva só tem fotos e todas baixaram dentro dos limites
 * (`imagens_max`, `imagem_max_bytes`): elas vão à Isadora só como contexto, com
 * ou sem legenda, sem `midia_recebida` (que pausaria a conversa) e sem o texto
 * do sistema. O que for clínico ela leva à equipe pelas ferramentas de saúde e
 * de transferência (prompt, "Foto e áudio"). Vídeo, documento (PDF incluído),
 * foto que não baixou, acima do tamanho ou além de `imagens_max`, e parâmetro
 * em 0: o caminho de antes, com a equipe avisada.
 */
function fotosComoContexto(
  mensagens: NonNullable<ReivindicacaoDoBanco["mensagens"]>,
  baixadas: number,
): boolean {
  const midias = mensagens.filter((m) => MIDIAS.includes(m.tipo));
  return midias.length > 0 && midias.every((m) => m.tipo === "imagem") && baixadas === midias.length;
}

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

/**
 * Alerta de saúde ou de perda cujo aviso à equipe não saiu (registro falhou e o grupo
 * de reserva não recebeu). A execução termina com `ok=false`; a marca de alerta
 * pendente fica no banco e a varredura repete.
 */
class AlertaSemAviso extends Error {
  constructor() {
    super("alerta_sem_aviso");
    this.name = "AlertaSemAviso";
  }
}

/**
 * O histórico de `contexto_conversa` não se leu (erro do banco). Não é "primeiro
 * contato": a execução repete na varredura, sem aviso à equipe nem modelo.
 */
class HistoricoNaoLido extends Error {
  constructor() {
    super("historico_nao_lido");
    this.name = "HistoricoNaoLido";
  }
}

/** A transferência única do teto de execuções não foi registrada: a próxima execução pede de novo. */
class TetoSemAviso extends Error {
  constructor() {
    super("teto_sem_aviso");
    this.name = "TetoSemAviso";
  }
}

/**
 * [revisão 2, achado 36] Não há tempo para mais uma chamada ao modelo (ou para o próximo
 * bloco de envio). Nada foi enviado por esta etapa: a execução repete na varredura.
 */
class PrazoEsgotado extends Error {
  constructor() {
    super("prazo_esgotado");
    this.name = "PrazoEsgotado";
  }
}

/**
 * [revisão 2, achado 40] Transferência que precisa estar registrada antes do próximo
 * passo (áudio, mídia, humano, reescrita, validação) e não foi. Nada vai à família: a
 * execução repete na varredura.
 */
class TransferenciaSemRegistro extends Error {
  constructor() {
    super("transferencia_sem_registro");
    this.name = "TransferenciaSemRegistro";
  }
}

/**
 * [revisão 2, achado 38] `agente.pode_responder` falhou (banco fora ou conversa não lida).
 * Não é pausa: a entrada não sai como processada e a varredura repete.
 */
class PodeResponderFalhou extends Error {
  constructor() {
    super("pode_responder_falhou");
    this.name = "PodeResponderFalhou";
  }
}

/** Falhas que a varredura repete antes de a equipe ser avisada (só na última tentativa). */
function repetivel(erro: unknown): boolean {
  return (
    erro instanceof EnvioNaoSaiu ||
    erro instanceof HistoricoNaoLido ||
    erro instanceof PrazoEsgotado ||
    erro instanceof TransferenciaSemRegistro ||
    erro instanceof PodeResponderFalhou
  );
}

/** Sobra tempo para uma chamada ao modelo antes do prazo da entrada. */
function temFolga(dep: DepMotor, prazoAte: number): boolean {
  return prazoAte - dep.agora().getTime() >= MARGEM_MODELO_MS;
}

/** [revisão 2, achado 8] Sinal que corta a chamada ao modelo no prazo da execução. */
function sinalAte(dep: DepMotor, prazoAte: number): AbortSignal {
  return AbortSignal.timeout(Math.max(1, prazoAte - dep.agora().getTime()));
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
      reserva_avisada: false,
      rodou: false,
    };
  }
}

/**
 * [revisão 2, achado 40] Transferência do caminho normal: se o registro não foi feito
 * (e o grupo de reserva não recebeu), lança `TransferenciaSemRegistro` antes de qualquer
 * texto à família. A execução termina com `ok=false` e a varredura repete.
 */
async function transferirOuFalhar(
  dep: DepMotor,
  estado: Estado,
  conversaId: string,
): Promise<RetornoHandoff> {
  const retorno = await transferir(dep, estado, conversaId);
  if (!(retorno.rodou || retorno.reserva_avisada)) {
    dep.log("transferencia_sem_registro", { nivel: "erro", conversa_id: conversaId });
    throw new TransferenciaSemRegistro();
  }
  return retorno;
}

/**
 * [revisão 2, achado 45] Liga a marca de alerta pendente da conversa, antes de qualquer
 * texto à família. Tenta duas vezes e devolve se gravou (log nível erro quando não grava).
 * Sem a marca, a varredura não tem como retomar um aviso que falhe depois do texto; o texto
 * de saúde sai mesmo assim, porque calar ou atrasar alerta de saúde é pior.
 */
async function marcarAlertaPendente(dep: DepMotor, conversaId: string): Promise<boolean> {
  for (let tentativa = 0; tentativa < 2; tentativa += 1) {
    const marcou = await chamarNo(dep.banco, "marcar_alerta_pendente", [conversaId]);
    if ("resultado" in marcou && (marcou.resultado as { ok?: unknown } | null)?.ok === true) return true;
  }
  dep.log("alerta_marca_falhou", { nivel: "erro", conversa_id: conversaId });
  return false;
}

/**
 * Caminho de alerta (nó 20), com a garantia de aviso: registro da transferência ou,
 * na falta dele, o grupo de reserva. Sem nenhum dos dois, lança `AlertaSemAviso`.
 * `enviarTexto` falso: o texto de alerta já foi à família numa tentativa anterior.
 */
async function avisarAlerta(
  dep: DepMotor,
  estado: Estado,
  conversaId: string,
  enviarTexto: boolean,
): Promise<void> {
  // Antes de tudo: se o aviso não sair, a varredura precisa saber que há alerta aqui.
  // Sem a marca, o texto à família sai mesmo assim: alerta de saúde não se cala nem se atrasa
  // por falha do banco. Só a retomada pela varredura fica sem o rastro (decisão do dono).
  await marcarAlertaPendente(dep, conversaId);
  let preparado = prepararAlerta(estado) as Estado;
  if (!enviarTexto) {
    preparado = { ...preparado, fluxo2: { ...preparado.fluxo2, enviar_texto: false } };
  }
  const retorno = await transferir(dep, preparado, conversaId);
  let avisada = retorno.rodou || retorno.reserva_avisada;
  // O handoff lançou antes de chegar à reserva: o aviso de reserva sai daqui.
  if (!avisada && !retorno.usar_grupo_reserva) avisada = await avisarGrupoDeReserva(dep, preparado);
  dep.log("alerta", {
    conversa_id: conversaId,
    origem: estado.origem_alerta ?? "alerta_pendente",
    ok: retorno.ok,
    avisada,
  });
  if (!avisada) throw new AlertaSemAviso();
}

/** Texto aprovado do sistema (mídia sem legenda, não lead, áudio): `pode_enviar` e envio. */
async function enviarTextoDoSistema(
  dep: DepMotor,
  estado: Estado,
  conversaId: string,
): Promise<void> {
  if (estado.tem_texto_sistema !== true || !estado.texto_sistema) return;
  const respostaPode = await chamarNo(dep.banco, "pode_enviar", [
    conversaId,
    "resposta",
    estado.handoff_id_execucao || null,
  ]);
  // [revisão 2, achado 39] Falha técnica não é negação: o texto não sai agora e a varredura repete.
  if (podeEnviarIndisponivel(respostaPode)) {
    dep.log("pode_enviar_indisponivel", { nivel: "erro", conversa_id: conversaId });
    throw new EnvioNaoSaiu("pode_enviar_indisponivel");
  }
  const liberado = lerPodeEnviar(estado, respostaPode);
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
  await registrarConfirmado(
    dep.banco,
    "registrar_mensagem",
    [estado.jid, "saida", "sistema", estado.texto_sistema, "texto", r.messageId ?? null, null, estado.telefone || null, null, null],
    dep.log,
    true,
  );
}

/** "IA fora do ar": transferência de prioridade alta, nada vai à família (PRD 19.4 nó 26). */
async function iaForaDoAr(
  dep: DepMotor,
  estado: Estado,
  conversaId: string,
  falha: string,
  resumo: string = dep.config.textos.resumoIaForaDoAr,
): Promise<boolean> {
  dep.log("ia_fora_do_ar", { conversa_id: conversaId, falha });
  const preparado = prepararIaForaDoAr(
    { ...estado, falha_agente: falha },
    { resumo },
  );
  const retorno = await transferir(dep, preparado, conversaId);
  const lido = lerRetornoFluxo2(preparado, retorno, { reserva: "se_nao_registrou" });
  if (lido.usar_grupo_reserva === true) await avisarGrupoDeReserva(dep, lido);
  // Só para a métrica, depois da transferência: nunca atrasa o aviso à equipe.
  await avisarParada(dep, conversaId, "ia_fora_do_ar", { falha });
  return retorno.ok;
}

/** Carimbo (segundos) da mensagem mais antiga do lote: o começo da entrada desta execução. */
function desdeDoLote(mensagens: NonNullable<ReivindicacaoDoBanco["mensagens"]>): number | null {
  const carimbos = mensagens.map((m) => m.carimbo).filter((c) => Number.isFinite(c));
  return carimbos.length > 0 ? Math.min(...carimbos) : null;
}

/**
 * Tira do histórico as falas da família que já são o lote desta execução (estão na
 * entrada). Compara pelo tempo, em qualquer posição: uma fala do lote nunca fica no
 * histórico. Fala sem `em` legível fica (duplicar é melhor que perder).
 */
function semFalasDoLote(mensagens: unknown[], desde: number | null): unknown[] {
  if (desde === null) return mensagens;
  return mensagens.filter((m) => {
    const dados = m as { de?: unknown; em?: unknown } | null;
    if (dados?.de !== "familia" || typeof dados.em !== "string") return true;
    const segundos = Math.floor(Date.parse(dados.em) / 1000);
    return !(Number.isFinite(segundos) && segundos >= desde);
  });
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
  // As falas da família sem resposta no fim ficam: o modelo as lê junto da entrada.
  return turnos;
}

/** Houve saúde nesta execução (ferramenta de saúde, ou transferência que o classificador subiu para saúde). */
function saudeNaExecucao(registro: RegistroDeFerramentas): boolean {
  if (registro.saudeAcionada || registro.saudeSemAviso) return true;
  return lerSaidaAgente({}, { output: "", intermediateSteps: registro.passos }).saida_descartada_saude === true;
}

/**
 * [teste de 12/12] Ferramentas que podem rodar de novo sem efeito fora da conversa: só
 * leitura, ou gravação que se repete igual (ficha, nota ao Leonardo). Com qualquer outra
 * (agenda, equipe, transferência, saúde, retorno), a resposta sai inteira.
 */
const FERRAMENTAS_REPETIVEIS = new Set([
  "verificar_cobertura",
  "verificar_disponibilidade",
  "consultar_planos",
  "atualizar_ficha",
  "anotar_para_leonardo",
]);

/** Houve transferência de fato: o registro foi feito, ou o grupo de reserva recebeu o aviso. */
function transferiuDeFato(passos: PassoDeFerramenta[]): boolean {
  return passos.some((p) => {
    if (p.action?.tool !== "transferir_para_equipe") return false;
    const obs = p.observation as
      | { ok?: unknown; rodou?: unknown; handoff_id?: unknown; reserva_avisada?: unknown }
      | null;
    if (obs?.reserva_avisada === true) return true;
    return (
      obs?.rodou === true &&
      obs.ok === true &&
      typeof obs.handoff_id === "string" &&
      obs.handoff_id.length > 0
    );
  });
}

async function executarReivindicada(
  dep: DepMotor,
  conversaId: string,
  mensagemId: string,
  reivindicacao: ReivindicacaoDoBanco,
  prazoAte: number,
  /** Há volta seguinte no laço de `processarConversa` para responder uma entrada nova. */
  podeAdiar: boolean,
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
    await avisarParada(dep, conversaId, "antes_do_filtro", { razao: estado.razao_parada ?? null });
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
  // Acima do teto de execuções nenhum modelo é chamado: vale só o filtro de termos
  // (a leitura trata o classificador ausente como falha e nunca rebaixa os termos).
  const acimaDoTeto = reivindicacao.acima_do_teto === true;
  const classificado: ResultadoEstruturado = acimaDoTeto
    ? { ok: false, motivo: "falha", erro: "teto_execucoes" }
    : await dep.ia.estruturado({
        prompt: promptMensagem,
        esquema: ESQUEMA_CLASSIFICAR_MENSAGEM,
        esforco: config.modelo.esforcoClassificador,
        maxTokens: config.modelo.maxTokensClassificador,
        sinal: sinalAte(dep, prazoAte),
      });
  // Falha ou recusa nunca rebaixa o que o filtro de termos já decidiu: a leitura
  // trata a saída ausente como `classificador_falhou`.
  estado = aplicarClassificacaoMensagem(
    estado,
    classificado.ok
      ? respostaDeModelo(classificado.texto)
      : respostaDeModelo(null, classificado.erro ?? classificado.motivo),
  );

  if (estado.tem_alerta === true || reivindicacao.alerta_pendente === true) {
    // Caminho de Alerta: depois dele a execução termina, em todos os modos. Alerta
    // pendente de uma tentativa anterior entra aqui mesmo sem o filtro acusar de novo
    // (veio da ferramenta de saúde): só o aviso à equipe, sem texto novo à família.
    await avisarAlerta(
      dep,
      estado,
      conversaId,
      estado.tem_alerta === true && reivindicacao.texto_alerta_saiu !== true,
    );
    // Depois do aviso de saúde, nunca antes: só registra e explica ao grupo o que disparou.
    await avisarParada(dep, conversaId, "alerta", {
      origem: estado.origem_alerta ?? "alerta_pendente",
      termo: (estado.termo as { termo?: string } | undefined)?.termo ?? null,
      alerta: estado.alerta ?? null,
    });
    return;
  }
  if (acimaDoTeto) {
    // Teto de custo: uma única transferência por janela e silêncio.
    dep.log("teto_execucoes", { nivel: "erro", conversa_id: conversaId, avisar: reivindicacao.avisar_teto === true });
    if (reivindicacao.avisar_teto === true) {
      const registrou = await iaForaDoAr(
        dep,
        estado,
        conversaId,
        "teto_execucoes",
        config.textos.resumoTetoExecucoes,
      );
      if (!registrou) throw new TetoSemAviso();
    }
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
    const retorno = await transferirOuFalhar(dep, estado, conversaId);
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
    // [revisão 2, achado 38] Banco fora ou conversa não lida não é pausa: a entrada não
    // sai como processada, e a varredura repete. Pausa legítima segue o caminho abaixo.
    if (estado.banco_fora === true || estado.conversa_nao_encontrada === true) {
      dep.log("pode_responder_falhou", { nivel: "erro", conversa_id: conversaId });
      throw new PodeResponderFalhou();
    }
    dep.log("parou_no_modo", { modo: estado.modo });
    await avisarParada(dep, conversaId, "modo", { modo: estado.modo ?? null });
    return;
  }
  if (estado.rota_modo === "humano_nominal") {
    estado = prepararEstadoSensivel(estado);
    await transferirOuFalhar(dep, estado, conversaId);
    return;
  }
  if (estado.rota_modo === "humano_comercial") {
    estado = prepararAcrescimo(estado);
    await transferirOuFalhar(dep, estado, conversaId);
    return;
  }

  // --- Nós 22 e 23: não lead no início da conversa ---
  if (estado.nao_lead_no_inicio === true) {
    if (estado.eh_parceiro_medico === true) {
      estado = prepararParceiroMedico(estado);
      await transferirOuFalhar(dep, estado, conversaId);
      return;
    }
    const marcado = await chamarNo(dep.banco, "marcar_nao_lead", [conversaId, estado.tipo_contato]);
    estado = lerNaoLead(estado, marcado);
    await enviarTextoDoSistema(dep, estado, conversaId);
    return;
  }

  // --- Nó 24: mídia. [D-39] Só fotos, todas baixadas: seguem ao modelo como contexto.
  // O resto, como antes: a equipe é avisada; sem legenda o texto do sistema sai e para. ---
  let imagens: { base64: string; mimetype: ImagemAceita }[] = [];
  let linhaDaFoto: string | null = null;
  if (estado.midia === true) {
    imagens = await baixarImagens(dep, mensagens);
    const comLegenda = String(estado.texto_agrupado ?? "").trim().length > 0;
    const modeloDaLinha = comLegenda ? config.textos.linhaFoto : config.textos.linhaFotoSemLegenda;
    if (modeloDaLinha && fotosComoContexto(mensagens, imagens.length)) {
      linhaDaFoto = linhaDeMidia(estado, { modelo: modeloDaLinha, nomes: config.textos.nomesMidia });
    }
  }
  if (estado.midia === true && linhaDaFoto === null) {
    estado = prepararMidia(estado);
    const retorno = await transferirOuFalhar(dep, estado, conversaId);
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
  const respostaFicha = await chamarNo(dep.banco, "ficha_para_agente", [conversaId]);
  const fichaAtual = "resultado" in respostaFicha
    ? (respostaFicha.resultado as { semanas?: unknown; ficha?: string } | null)
    : null;
  const ig = typeof fichaAtual?.semanas === "string" ? /^(\d{1,2})s[0-6]d$/.exec(fichaAtual.semanas) : null;
  const reserva = agenda1712(ig ? Number(ig[1]) : null);
  const nasceu = /^Semanas hoje: bebê já nasceu$/m.test(fichaAtual?.ficha ?? "");
  const regraReserva = nasceu ? "PÓS-PARTO. Preserve o fluxo de alta."
    : !reserva ? "CONFIRMAR semanas ou DPP antes de avançar. Sem venda nem pré-reserva."
    : reserva.bloquearVenda ? "BLOQUEADA a venda e a pré-reserva até completar 20 semanas."
    : reserva.ideal ? "IDEAL para pré-reserva, sujeita à disponibilidade."
    : "PRÉ-RESERVA sujeita à disponibilidade.";
  estado = prepararEntradaAgente(
    estado,
    respostaFicha,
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
  if (linhaDaFoto !== null) estado = { ...estado, entrada_agente: linhaDaFoto };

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
  // Histórico que não se lê não vira "primeiro contato": a execução repete na varredura.
  const resultadoHistorico =
    "resultado" in historicoBruto
      ? (historicoBruto.resultado as { ok?: unknown; mensagens?: unknown } | undefined)
      : undefined;
  if (resultadoHistorico?.ok !== true) throw new HistoricoNaoLido();
  const anteriores = semFalasDoLote(
    Array.isArray(resultadoHistorico.mensagens) ? resultadoHistorico.mensagens : [],
    desdeDoLote(mensagens),
  );
  const historico = turnosDoHistorico(anteriores, config.textos.prefixoEquipe);
  const contexto = "Reserva na gestação: " + regraReserva + "\n" + contextoDaConversa(
    estado.prompt,
    config.textos.contextoTitulo,
    linhasDeTempo(anteriores, dep.agora()),
  );
  const { ferramentas, registro } = criarFerramentas({
    bloquearContratacao: !nasceu && !reserva?.preReserva,
    conversaId,
    banco: dep.banco,
    agenda: dep.agenda,
    handoff: (entrada) => acionarHandoff(dep, { ...entrada, sinal: sinalAte(dep, prazoAte) }),
    instrucaoAposSaude: config.textos.instrucaoAposSaude,
    jid: estado.jid,
    telefone: estado.telefone ?? "",
    nome: estado.nome_whatsapp ?? "",
    // [D-39] Foto sem legenda: a linha da foto é o que a equipe lê como fala da família.
    textoFamilia: String(estado.texto_agrupado ?? "").trim() || linhaDaFoto || "",
    modo: estado.modo_banco ?? estado.modo ?? "",
    textoAlertaJaSaiu: reivindicacao.texto_alerta_saiu === true,
    ativacao: {
      alerta_internacao_ativo: estado.ativacao?.alerta_internacao_ativo === true,
      alerta_emocional_ativo: estado.ativacao?.alerta_emocional_ativo === true,
    },
  });
  const conversar = (entrada: string, aviso?: string) =>
    dep.ia.conversar({
      imagens,
      sistema,
      base: baseDeConhecimentoEmTexto(base),
      contexto,
      tituloMensagensAnteriores: config.textos.historicoAnteriorTitulo,
      historico,
      entrada,
      avisoDoSistema: aviso,
      ferramentas,
      maxIteracoes: config.modelo.maxIteracoes,
      maxTokens: config.modelo.maxTokens,
      esforco: config.modelo.esforco,
      sinal: sinalAte(dep, prazoAte),
    });
  const registrarVoltas = (tentativa: number, resultado: ResultadoConversa) =>
    dep.log("conversa_voltas", { conversa_id: conversaId, tentativa, voltas: resultado.voltas ?? [] });
  // Sem resposta da IA: silêncio ou texto vazio (nunca uma falha da chamada).
  const semResposta = (resultado: ResultadoConversa) =>
    !resultado.falhou && (temSilencio(resultado.texto) || resultado.texto.trim() === "");

  // [revisão 2, achado 36] Sem folga para o modelo, nada é chamado: a execução repete.
  if (!temFolga(dep, prazoAte)) throw new PrazoEsgotado();
  let conversado = await conversar(estado.entrada_agente);
  registrarVoltas(1, conversado);
  // [SILENCIO] ou resposta vazia sem saúde nem transferência (Edilaine, 01 e 02/12): uma
  // segunda chance, com o aviso em bloco próprio e sem repetir o que já deu certo.
  if (semResposta(conversado) && !saudeNaExecucao(registro) && !transferiuDeFato(registro.passos)) {
    // Sem tempo para a segunda chance: a equipe assume (nada responde por cima).
    if (!temFolga(dep, prazoAte)) {
      // [revisão 2, achado 36 e 40] Sem transferência registrada, a execução repete em vez de sair como ok.
      if (!(await iaForaDoAr(dep, estado, conversaId, "prazo_esgotado"))) throw new TransferenciaSemRegistro();
      return;
    }
    dep.log("silencio_nova_tentativa", { conversa_id: conversaId });
    registro.reaproveitar = true;
    conversado = await conversar(estado.entrada_agente, AVISO_SILENCIO);
    registrarVoltas(2, conversado);
    // [revisão 2, achado do validador] Sem o texto de antes da ferramenta: um fragmento
    // como "Vou anotar." não vira resposta à família. Calada de novo: a equipe assume.
  }

  // A ferramenta de saúde foi chamada e a equipe não foi avisada: mesma regra do filtro.
  if (registro.saudeSemAviso) throw new AlertaSemAviso();

  // --- Nó 27: IA decidiu responder? (a leitura é a do n8n, com os passos das ferramentas) ---
  estado = lerSaidaAgente(
    estado,
    conversado.falhou
      ? { error: { message: conversado.motivo ?? "modelo" } }
      : { output: conversado.texto, intermediateSteps: registro.passos },
    { saudeExecutada: registro.saudeAcionada },
  );
  if (estado.responder !== true) {
    const transferiu = transferiuDeFato(registro.passos);
    if (estado.modelo_falhou === true) {
      // [revisão 2, achado do pipeline] Se uma ferramenta já avisou a equipe (transferência
      // registrada ou saúde), não repete o aviso da falha: a equipe já tem o caso.
      if (transferiu || saudeNaExecucao(registro)) {
        dep.log("modelo_falhou_equipe_ja_avisada", { conversa_id: conversaId });
      } else {
        await iaForaDoAr(dep, estado, conversaId, estado.falha_agente ?? "modelo_de_conversa");
      }
    } else if (estado.saida_descartada_saude !== true && !transferiu) {
      // [SILENCIO] sem saúde nem transferência: a família ficaria sem resposta e
      // ninguém saberia (caso de 26/11). A equipe assume, como na IA fora do ar.
      await chamarNo(dep.banco, "sincronizar_memoria", [conversaId, "descartado", null]);
      await iaForaDoAr(dep, estado, conversaId, "silencio_sem_motivo");
    } else {
      dep.log("silencio", { conversa_id: conversaId, motivo: transferiu ? "transferencia" : "saude" });
      await avisarParada(dep, conversaId, transferiu ? "transferencia" : "silencio", {
        motivo: transferiu ? "transferencia" : "saude",
      });
      // [SILENCIO] ou saúde acionada: nada sai e a fala do modelo não fica na memória.
      await chamarNo(dep.banco, "sincronizar_memoria", [conversaId, "descartado", null]);
    }
    return;
  }

  // --- Nós 28 e 29: validar e, se preciso, reescrever (uma tentativa) ---
  estado = validarRespostaDoAgente(estado);
  if (estado.resposta_aprovada !== true) {
    // [revisão 2, achado 36] Sem folga para reescrever, a equipe assume; nada sai à família.
    if (!temFolga(dep, prazoAte)) {
      // [revisão 2, achado 36 e 40] Sem transferência registrada, a execução repete em vez de sair como ok.
      if (!(await iaForaDoAr(dep, estado, conversaId, "prazo_esgotado"))) throw new TransferenciaSemRegistro();
      return;
    }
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
      sinal: sinalAte(dep, prazoAte),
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
        const retorno = await transferirOuFalhar(dep, estado, conversaId);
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
        const retorno = await transferirOuFalhar(dep, estado, conversaId);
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
      // Nada a enviar depois da validação: mesma regra do silêncio sem motivo.
      await chamarNo(dep.banco, "sincronizar_memoria", [conversaId, "descartado", null]);
      await iaForaDoAr(dep, estado, conversaId, "resposta_sem_envio");
    }
    return;
  }
  // [teste de 12/12] A família escreveu durante a resposta: antes de cada bolha, a mesma
  // reivindicação diz se há entrada mais nova pronta ("nao_ultima"). Aí o resto não sai e a
  // volta seguinte responde tudo junto, sem empilhar duas perguntas. Só sem ferramenta de
  // efeito fora da conversa e com volta e prazo para a próxima resposta; na dúvida, sai inteira.
  const podeParar =
    podeAdiar &&
    !saudeNaExecucao(registro) &&
    registro.passos.every((p) => FERRAMENTAS_REPETIVEIS.has(p.action?.tool));
  const mensagemNova = async () => {
    if (dep.agora().getTime() + config.agrupamentoSegundos * 1000 + MARGEM_MODELO_MS > prazoAte) return false;
    const sonda = await chamarNo(dep.banco, "reivindicar_execucao", [conversaId, mensagemId, false]);
    return "resultado" in sonda && (sonda.resultado as { motivo?: unknown } | null)?.motivo === "nao_ultima";
  };
  const resumo = await executarPlano(dep, plano, {
    conversaId,
    jid: estado.jid,
    numero: estado.jid,
    telefone: estado.telefone ?? "",
    tipo: "resposta",
    handoffId: estado.handoff_id_execucao ?? null,
    prazoMs: prazoAte,
    ...(podeParar ? { mensagemNova } : {}),
  });
  dep.log("resposta_enviada", {
    conversa_id: conversaId,
    mensagens: resumo.textosEnviados.length,
    pdf: resumo.pdfSaiu,
    interrompido: resumo.interrompido,
    motivo: resumo.motivo,
  });
  if (resumo.motivo === "negado") {
    await avisarParada(dep, conversaId, "envio_negado");
  }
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
  // [revisão 2, achado 36] Prazo absoluto da entrada, pelo relógio do motor (só a
  // diferença vem de quem chama, então o relógio da varredura não se mistura).
  const prazoAte = dep.agora().getTime() + (entrada.orcamentoRestanteMs ?? PRAZO_EXECUCAO_MS);

  for (let volta = 0; volta <= dep.config.varredura.tentativasMax; volta += 1) {
    if (volta > 0 || entrada.esperarAgrupamento) {
      await dep.esperar(dep.config.agrupamentoSegundos * 1000);
    }
    // Sem folga para uma execução inteira, a entrada fica sem reivindicar: a varredura
    // pega na próxima rodada e nenhuma tentativa é gasta.
    if (!temFolga(dep, prazoAte)) {
      dep.log("sem_prazo_para_reivindicar", { conversa_id: conversaId });
      return { reivindicada: reivindicou, rodadas, motivo: "sem_prazo", ok: false };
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
      // [revisão 2, achado 42] Erro do banco na reivindicação: sem este log a varredura repete em silêncio.
      dep.log("reivindicar_erro", {
        nivel: "erro",
        conversa_id: conversaId,
        erro: reivindicacao?.erro ?? null,
      });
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
      await executarReivindicada(
        dep,
        conversaId,
        mensagemId,
        reivindicacao,
        prazoAte,
        volta < dep.config.varredura.tentativasMax,
      );
    } catch (erro) {
      ok = false;
      const ultimaTentativa = (reivindicacao.tentativa ?? 1) >= dep.config.varredura.tentativasMax;
      dep.log("execucao_falhou", {
        // alerta de saúde sem aviso à equipe, e falha na última tentativa, são o que o monitoramento precisa ver
        ...(erro instanceof AlertaSemAviso || ultimaTentativa ? { nivel: "erro" } : {}),
        conversa_id: conversaId,
        erro: erro instanceof Error ? erro.name : "erro",
        tentativa: reivindicacao.tentativa ?? 1,
      });
      // Envio que não saiu: tenta de novo (varredura) e só avisa a equipe na última
      // tentativa, porque a transferência pausa a Isadora e travaria a nova tentativa.
      // Qualquer outra falha inesperada avisa a equipe na hora (nunca silêncio).
      const envioNaoSaiu = erro instanceof EnvioNaoSaiu;
      // Falhas repetíveis (histórico, prazo, transferência, pode_responder): sem aviso à equipe antes da última tentativa.
      const repetir = repetivel(erro);
      if (!repetir || ultimaTentativa) {
        try {
          const registrou = await iaForaDoAr(
            dep,
            { jid: reivindicacao.conversa?.wa_jid ?? "", telefone: reivindicacao.conversa?.telefone ?? "" },
            conversaId,
            envioNaoSaiu ? "envio_nao_saiu" : "execucao_falhou",
          );
          if (!registrou) dep.log("transferencia_sem_registro_final", { nivel: "erro", conversa_id: conversaId });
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

/** Item da varredura que esgotou as tentativas (contrato: `agente.conversas_sem_resposta`, campo `esgotada`). */
export interface ItemEsgotado {
  conversa_id: string;
  mensagem_id: string;
  wa_jid?: string | null;
  telefone?: string | null;
  alerta_pendente?: boolean;
}

/**
 * [revisão 2, achado 37] Mensagem que esgotou as tentativas da varredura. Nenhum modelo é
 * chamado: a equipe recebe uma transferência e a entrada só sai da fila quando essa
 * transferência foi registrada (ou o alerta pendente foi avisado). Se não foi, a entrada
 * fica na fila e a varredura tenta de novo, com log de nível erro.
 */
export async function avisarEsgotada(dep: DepMotor, item: ItemEsgotado): Promise<boolean> {
  const conversaId = item.conversa_id;
  const telefone = item.telefone ?? "";
  const jid = item.wa_jid || telefone.replace(/\D/g, "");
  let avisada: boolean;
  if (item.alerta_pendente === true) {
    // Alerta de saúde pendente: o aviso segue o caminho de alerta, sem texto novo à família.
    try {
      await avisarAlerta(dep, { jid, telefone, origem_alerta: "alerta_pendente" }, conversaId, false);
      avisada = true;
    } catch {
      avisada = false;
    }
  } else {
    avisada = await iaForaDoAr(dep, { jid, telefone }, conversaId, "tentativas_esgotadas");
  }
  if (!avisada) {
    dep.log("esgotada_sem_aviso", { nivel: "erro", conversa_id: conversaId });
    return false;
  }
  // [revisão 2, achado 37] liberar_execucao não serve aqui (a trava não é desta mensagem): a
  // entrada é encerrada pela função própria, depois do aviso confirmado.
  const encerrada = await chamarNo(dep.banco, "encerrar_esgotada", [conversaId, item.mensagem_id]);
  if (!("resultado" in encerrada) || (encerrada.resultado as { ok?: unknown } | null)?.ok !== true) {
    dep.log("esgotada_nao_encerrou", { nivel: "erro", conversa_id: conversaId });
  }
  return true;
}
