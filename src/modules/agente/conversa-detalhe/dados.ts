import "server-only";
import { obterSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { traduzirErroBanco } from "@/lib/dados/erros";
import {
  exibirNomesDeClientes,
  obterRepositorios,
} from "@/lib/dados/fabrica";
import { modoDados } from "@/lib/dados/modo";
import { obterLoja } from "@/lib/dados/demonstracao/loja";
import type { Mensagem } from "@/lib/dados/tipos";
import { obterFichaTela } from "@/modules/crm/ficha/dados";
import type { FichaTela } from "@/modules/crm/ficha/tipos";
import {
  obterAtendimentoDaConversa,
  obterAtendimentoGeral,
  obterMinutosIntencaoResposta,
} from "../atendimento";
import {
  colegasParaMencao,
  montarAtendente,
  montarFio,
} from "../atendimento-regras";
import { paraConversaComPausa } from "../formatacao";
import { obterSemRespostaDaConversa } from "../modo-agente";
import { pausaMotivoDemonstracao, pausaMotivosReais } from "../repositorio";
import type {
  ClassificacaoNaoLead,
  ConversaComPausa,
  ItemFio,
  PessoaAtendimento,
  TransferenciaTela,
} from "../tipos";
import { CHAVE_MENSAGEM_NAO_LEAD } from "../tipos";
import { listarFilaTela } from "../transferencias/dados";
import { obterLimiteMidiaBytes } from "./enviar-midia";

export interface ConversaDetalheTela {
  conversa: ConversaComPausa;
  mensagens: Mensagem[];
  /**
   * [v4.8, D-29] O histórico em ordem de tempo: cada mensagem com o nome de
   * quem da equipe escreveu e as passagens entre colegas no meio.
   */
  fio: ItemFio[];
  /** Quem pode ser marcado agora (ativo, lê conversas, não é quem vê nem quem atende). */
  colegas: PessoaAtendimento[];
  /** `parametro.conversa_mencao.nota_max`. */
  notaMax: number | null;
  transferenciaAberta: TransferenciaTela | null;
  ficha: FichaTela | null;
  /** `mensagem_modelo.formulario_contrato`, com o status para a tela avisar rascunho. */
  formularioContrato: { texto: string; aprovado: boolean } | null;
  comercialRespondeNoApp: boolean;
  /**
   * Por quantos minutos vale a intenção de envio do "Abrir no WhatsApp"
   * (`parametro.conversa_resposta_intencao`); null sem validade configurada.
   */
  minutosIntencaoResposta: number | null;
  /** Texto de encaminhamento de não lead (`mensagem_modelo.nao_lead_*`). */
  textoNaoLead: string | null;
  /**
   * [R11, D-41] Limite da mídia que a equipe envia, em bytes; null quando o
   * canal da resposta não leva mídia (só a UAZAPI leva).
   */
  midiaMaxBytes: number | null;
}

/** [v4.8] D-27: lê fora dos repositórios e aplica a mesma regra do nome a exibir. */
async function obterConversaPorId(id: string) {
  return exibirNomesDeClientes(await lerConversaPorId(id));
}

async function lerConversaPorId(id: string) {
  if (modoDados() === "demonstracao") {
    const l = obterLoja();
    const conversa = l.conversas.find((c) => c.id === id);
    if (!conversa) return null;
    return {
      ...conversa,
      nomeFamilia:
        l.familias.find((f) => f.id === conversa.familiaId)?.nome ?? null,
      transferenciaAbertaId:
        l.transferencias.find(
          (t) =>
            t.conversaId === id &&
            (t.status === "aberto" || t.status === "assumido"),
        )?.id ?? null,
    };
  }

  const cliente = await criarClienteServidor();
  const resposta = await cliente
    .from("conversa")
    .select(
      "id, familia_id, nome_whatsapp, nome_contato_salvo, telefone_e164, classificacao, agente_pausado_ate, agente_encerrado_em, agente_encerrado_motivo, ultima_entrada_em, ultima_saida_em, familia:familia_id ( nome_exibicao )",
    )
    .eq("id", id)
    .maybeSingle();
  if (resposta.error) throw traduzirErroBanco(resposta.error, "conversa");
  if (!resposta.data) return null;
  const c = resposta.data;
  return {
    id: c.id,
    familiaId: c.familia_id,
    nomeFamilia: c.familia?.nome_exibicao ?? null,
    nomeContato: c.nome_contato_salvo ?? c.nome_whatsapp,
    telefoneE164: c.telefone_e164,
    classificacao: c.classificacao,
    agentePausadoAte: c.agente_pausado_ate,
    agenteEncerradoEm: c.agente_encerrado_em,
    agenteEncerradoMotivo: c.agente_encerrado_motivo,
    ultimaEntradaEm: c.ultima_entrada_em,
    ultimaSaidaEm: c.ultima_saida_em,
    transferenciaAbertaId: null as string | null,
  };
}

/**
 * Tela da conversa (P27 item 1, protótipo `comercial-conversa.html`, C2):
 * mensagens com quem enviou, painel de resumo da família (reaproveita
 * `FichaRepositorio.obterFicha`, dono P16) e a transferência aberta, se
 * houver.
 */
export async function obterConversaTela(
  conversaId: string,
): Promise<ConversaDetalheTela | null> {
  const { agente, configuracoes } = await obterRepositorios();

  const [
    conversaBase,
    mensagens,
    transferencias,
    mensagemFormulario,
    parametroResposta,
    atendimentoGeral,
    atendimento,
    minutosIntencaoResposta,
    sessao,
    semResposta,
    limiteMidia,
  ] = await Promise.all([
    obterConversaPorId(conversaId),
    agente.mensagensDaConversa(conversaId),
    // A fila traz o que a faixa da transferência mostra (prazo, aviso ao
    // grupo, pausa vencida), igual à antiga tela de transferências.
    listarFilaTela(),
    configuracoes.obterMensagemModelo("formulario_contrato"),
    configuracoes.lerParametro("comercial_resposta_no_app"),
    obterAtendimentoGeral(),
    obterAtendimentoDaConversa(conversaId),
    obterMinutosIntencaoResposta(),
    obterSessao(),
    // [0103, item 9] A regra do banco sobre quem responde (null sem a função).
    obterSemRespostaDaConversa(conversaId),
    obterLimiteMidiaBytes(),
  ]);

  if (!conversaBase) return null;

  const chaveNaoLead =
    conversaBase.classificacao in CHAVE_MENSAGEM_NAO_LEAD
      ? CHAVE_MENSAGEM_NAO_LEAD[
          conversaBase.classificacao as ClassificacaoNaoLead
        ]
      : null;
  const modeloNaoLead = chaveNaoLead
    ? await configuracoes.obterMensagemModelo(chaveNaoLead)
    : null;

  const transferenciaAberta =
    transferencias.find((t) => t.conversaId === conversaId) ?? null;

  const pausaMotivo =
    modoDados() === "demonstracao"
      ? pausaMotivoDemonstracao(conversaId)
      : ((await pausaMotivosReais([conversaId]))[conversaId] ?? null);

  const fichaFamilia = conversaBase.familiaId
    ? await obterFichaTela(conversaBase.familiaId)
    : null;

  const aberta: TransferenciaTela | null = transferenciaAberta;

  const usuarioId = sessao?.usuarioId ?? null;
  const atendente = montarAtendente(
    atendimento.atendentePerfilId,
    atendimentoGeral.pessoas,
    usuarioId,
  );

  return {
    fio: montarFio(mensagens, atendimento, atendimentoGeral.pessoas, usuarioId),
    colegas: colegasParaMencao(
      atendimentoGeral.pessoas,
      usuarioId,
      atendente?.id,
    ),
    notaMax: atendimentoGeral.config.notaMax,
    conversa: {
      ...paraConversaComPausa(
        { ...conversaBase, transferenciaAbertaId: aberta?.id ?? null },
        pausaMotivo,
        null,
        new Date(),
        aberta
          ? {
              motivo: aberta.motivo,
              motivoRotulo: aberta.motivoRotulo,
              prioridade: aberta.prioridade,
              status: aberta.status,
            }
          : null,
        fichaFamilia?.estadoSensivel ?? "normal",
        semResposta,
      ),
      atendente,
    },
    mensagens,
    transferenciaAberta: aberta,
    ficha: fichaFamilia,
    formularioContrato: mensagemFormulario
      ? {
          texto: mensagemFormulario.texto,
          aprovado: mensagemFormulario.status === "aprovado",
        }
      : null,
    // A RLS de `parametro` só deixa a diretoria ler; para o comercial e a
    // coordenação o valor vem por `api.atendimento_conversas` (0076). Sem a
    // função no banco, fica no padrão seguro ("Abrir no WhatsApp").
    // No canal manual nada sai pelo sistema nem ganha autor: a tela mostra
    // só "Abrir no WhatsApp", sem prometer envio pelo número da Kraamzorg.
    comercialRespondeNoApp:
      atendimentoGeral.config.canal !== "manual" &&
      (atendimentoGeral.config.respostaNoApp ||
        parametroResposta?.valor === true),
    minutosIntencaoResposta,
    textoNaoLead: modeloNaoLead?.texto ?? null,
    midiaMaxBytes:
      atendimentoGeral.config.canal === "uazapi" ? limiteMidia : null,
  };
}
