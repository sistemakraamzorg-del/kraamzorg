import "server-only";
import type { Papel } from "@/lib/auth/papeis";
import { obterSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { ErroRepositorio, traduzirErroBanco } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { modoDados } from "@/lib/dados/modo";
import type {
  CartaoOportunidade,
  EstagioP2,
  MotivoPerda,
  NumeroPipeline,
} from "@/lib/dados/tipos";
import { normalizarTelefoneBr } from "../deduplicacao/normalizar";
import {
  hojeBrasilia,
  haQuantoTempo,
  textoIdadeGestacional,
} from "./idade-gestacional";
import {
  aparaNomes,
  CHAVE_PIPELINE_COLUNAS_ROTULO_MAX,
  normalizarColunas,
  temPendenciaDeVenda,
  universoDoPipeline,
  validarColunas,
} from "./colunas";
import type { ColunaConfig, PendenciasVenda } from "./colunas";
import { ROTULO_CATEGORIA_EQUIPE } from "./equipe";
import type { CartaoEquipe, CategoriaEquipe } from "./equipe";
import { ORDEM_P2, ROTULO_MOTIVO_PERDA } from "./estagios";
import { estagioAntesDaPausa } from "./componentes/soltar";
import { cartaoDeAcompanhamento, cartaoDePosVenda } from "./somente-leitura";
import type { CartaoSomenteLeitura } from "./somente-leitura";
import type { ResumoPosVenda } from "@/lib/dados/tipos-ocorrencia";
import { anexarSituacaoSessao } from "./sessao-nao-realizada";
import type {
  CartaoPipelineTela,
  FiltroPipelineTela,
  PedidoLeadManual,
  PedidoPerda,
} from "./tipos";

/**
 * Dados do pipeline (P15) e o que P17 precisa gravar (motivo e detalhe da
 * perda). Usa os repositórios da fundação (`src/lib/dados`) para tudo que
 * já existe lá (listar, contar, transicionar) e acrescenta aqui, dentro da
 * pasta do módulo, o que falta: motivo/detalhe da perda e o cadastro manual
 * de lead, sem função `api.*` própria ainda (0012 a 0014 são de outra
 * trilha). No Supabase isto é insert direto em `familia`, `pessoa` e
 * `oportunidade`, que o grant e a RLS do comercial e da diretoria já
 * permitem (0007_permissoes.sql); no modo demonstração é a mesma escrita
 * na loja em memória que `criarRepositoriosDemonstracao` usa.
 */

/** Só para o texto de confirmação da perda no modo demonstração: a loja não
 * tem coluna própria para o detalhe (o tipo é da fundação). Perdido no
 * reinício do processo, como o resto da loja de demonstração. */
const detalhesPerdaDemo = new Map<string, string>();

export function detalhePerdaDemo(oportunidadeId: string): string | undefined {
  return detalhesPerdaDemo.get(oportunidadeId);
}

/** Só para testes: volta este mapa auxiliar ao estado vazio, junto de
 * `reiniciarLoja` (src/lib/dados/demonstracao/loja.ts). */
export function reiniciarDetalhesPerdaDemoParaTestes(): void {
  detalhesPerdaDemo.clear();
}

/** Quem lê o quadro (RLS de `oportunidade`) lê as colunas dele (`api.pipeline_colunas`, 0071b). */
const PAPEIS_VEEM_COLUNAS: readonly Papel[] = [
  "comercial",
  "coordenacao",
  "financeiro",
  "diretoria",
];

/**
 * Quem recebe o estado de assinatura e pagamento (`api.pipeline_pendencias`,
 * 0084), só com MFA. Comercial, financeiro e diretoria leem contrato e
 * cobrança (PRD 13). A coordenação não os lê, mas recebe aqui só o estado, dois
 * sim ou não por família (PRD 13 [v4.8, R6c], O-24).
 */
const PAPEIS_VEEM_PENDENCIAS: readonly Papel[] = [
  "comercial",
  "coordenacao",
  "financeiro",
  "diretoria",
];

/**
 * Colunas de um quadro de vendas (PRD 7.1 e 7.2 [v4.8, R6c]), já consertadas
 * por `normalizarColunas`. A tabela `parametro` é só da diretoria, então a
 * leitura vai por `api.pipeline_colunas` (quadro 2) e `api.pipeline_colunas_p1`
 * (quadro 1). Qualquer falha devolve o padrão: o quadro nunca deixa de abrir
 * por causa da configuração.
 */
export async function lerColunasPipeline(
  pipeline: NumeroPipeline = 2,
): Promise<ColunaConfig[]> {
  const universo = universoDoPipeline(pipeline);
  try {
    if (modoDados() === "demonstracao") {
      const sessao = await obterSessao();
      if (!sessao?.papeis.some((p) => PAPEIS_VEEM_COLUNAS.includes(p)))
        return normalizarColunas(null, universo);
      const { obterLoja } = await import("@/lib/dados/demonstracao/loja");
      return normalizarColunas(
        obterLoja().parametros.find((p) => p.chave === universo.chave)?.valor,
        universo,
      );
    }
    const cliente = await criarClienteServidor();
    const { data, error } = await cliente
      .schema("api")
      .rpc(pipeline === 1 ? "pipeline_colunas_p1" : "pipeline_colunas");
    return normalizarColunas(error ? null : data, universo);
  } catch {
    return normalizarColunas(null, universo);
  }
}

/**
 * Tamanho máximo do nome de uma coluna (`parametro.pipeline_colunas_rotulo_max`,
 * só a diretoria lê). Nulo quando não dá para ler: a tela não corta nada e o
 * banco confere de qualquer jeito.
 */
export async function lerRotuloMaxColunas(): Promise<number | null> {
  try {
    const { configuracoes } = await obterRepositorios();
    const valor = (await configuracoes.listarParametros()).find(
      (p) => p.chave === CHAVE_PIPELINE_COLUNAS_ROTULO_MAX,
    )?.valor;
    return typeof valor === "number" && Number.isFinite(valor) ? valor : null;
  } catch {
    return null;
  }
}

/**
 * Grava as colunas de um quadro (só a diretoria; a action confere o papel).
 * A tela confere o valor com `validarColunas` e o banco confere de novo em
 * `api.salvar_pipeline_colunas` (0085), que também confere o papel e o MFA. Na
 * demonstração a escrita é a do parâmetro, com o histórico dele. Devolve o
 * texto do problema, ou nulo se gravou.
 */
export async function gravarColunasPipeline(
  pipeline: NumeroPipeline,
  colunas: unknown,
): Promise<string | null> {
  const universo = universoDoPipeline(pipeline);
  if (Array.isArray(colunas)) colunas = aparaNomes(colunas);
  const problema = validarColunas(
    colunas,
    universo,
    await lerRotuloMaxColunas(),
  );
  if (problema) return problema;
  if (modoDados() === "demonstracao") {
    const { obterRepositorioModulo } =
      await import("@/modules/configuracoes/dados");
    const repositorio = await obterRepositorioModulo();
    const { configuracoes } = await obterRepositorios();
    const existe = (await configuracoes.listarParametros()).some(
      (p) => p.chave === universo.chave,
    );
    if (existe) {
      await repositorio.atualizarParametro(universo.chave, colunas as never);
    } else {
      await repositorio.criarParametro(
        universo.chave,
        colunas as never,
        "Colunas do quadro de entrada (pipeline 1), na ordem em que aparecem (PRD 7.1). A diretoria edita em Configurações, Colunas de vendas.",
      );
    }
    return null;
  }
  const cliente = await criarClienteServidor();
  const { error } = await cliente.schema("api").rpc("salvar_pipeline_colunas", {
    p_pipeline: pipeline,
    p_colunas: colunas as never,
  });
  if (error) throw traduzirErroBanco(error, "gravar as colunas do quadro");
  return null;
}

/**
 * Assinatura e pagamento por família (`api.pipeline_pendencias`, 0071b), só
 * os dois booleanos. Devolve nulo quando o papel não recebe o estado (ou está
 * sem MFA) ou a função não respondeu: o cartão fica sem etiqueta, nunca com uma
 * etiqueta chutada pelo estágio.
 */
async function pendenciasDasFamilias(
  familiaIds: string[],
): Promise<Map<string, PendenciasVenda> | null> {
  if (familiaIds.length === 0) return new Map();
  try {
    // Mesma regra de api.pipeline_pendencias, conferida antes de chamar:
    // quem não recebe o estado nem vai ao banco para ser recusado.
    const sessao = await obterSessao();
    if (
      !sessao ||
      sessao.aal !== "aal2" ||
      !sessao.papeis.some((p) => PAPEIS_VEEM_PENDENCIAS.includes(p))
    )
      return null;
    const mapa = new Map<string, PendenciasVenda>();
    if (modoDados() === "demonstracao") {
      const { obterLojaVenda } = await import("@/lib/dados/demonstracao/venda");
      const lv = obterLojaVenda();
      for (const familiaId of familiaIds) {
        // o contrato mais recente que não foi cancelado, como no banco
        const contrato = lv.contratos
          .filter((k) => k.familiaId === familiaId && k.status !== "cancelado")
          .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))[0];
        if (!contrato) continue;
        mapa.set(familiaId, {
          contratoAssinado: contrato.status === "assinado",
          pagamentoConfirmado: lv.cobrancas.some(
            (c) => c.contratoId === contrato.id && c.status === "paga",
          ),
        });
      }
      return mapa;
    }
    const cliente = await criarClienteServidor();
    const { data, error } = await cliente
      .schema("api")
      .rpc("pipeline_pendencias", { familias: familiaIds });
    if (error || !data) return null;
    for (const l of data)
      mapa.set(l.familia_id, {
        contratoAssinado: l.contrato_assinado,
        pagamentoConfirmado: l.pagamento_confirmado,
      });
    return mapa;
  } catch {
    return null;
  }
}

/**
 * Estágio anterior de quem está em intercorrência no pipeline 2, pela linha
 * do tempo (mesma leitura nas duas camadas de dados). É o que o banco aceita
 * como volta (0006). Falha de leitura deixa sem resposta: a tela não chuta.
 */
async function estagiosAntesDaPausa(
  cartoes: readonly CartaoOportunidade[],
): Promise<Map<string, EstagioP2>> {
  const mapa = new Map<string, EstagioP2>();
  const emPausa = cartoes.filter((c) => c.estagioP2 === "intercorrencia");
  if (emPausa.length === 0) return mapa;
  const { ficha } = await obterRepositorios();
  await Promise.all(
    emPausa.map(async (c) => {
      try {
        const anterior = estagioAntesDaPausa(
          await ficha.linhaDoTempo(c.familiaId),
          "p2",
          c.oportunidadeId,
        );
        if (anterior && (ORDEM_P2 as readonly string[]).includes(anterior))
          mapa.set(c.oportunidadeId, anterior as EstagioP2);
      } catch {
        // sem linha do tempo, sem palpite
      }
    }),
  );
  return mapa;
}

/** Quem lê a agenda de sessões de venda (`api.sessoes_venda`, 0028). */
const PAPEIS_VEEM_SESSOES: readonly Papel[] = [
  "comercial",
  "coordenacao",
  "diretoria",
];

export async function listarPipelineTela(
  filtro: FiltroPipelineTela,
): Promise<CartaoPipelineTela[]> {
  const [{ familias, venda }, sessao] = await Promise.all([
    obterRepositorios(),
    obterSessao(),
  ]);
  const hoje = hojeBrasilia();
  // Sem papel de venda a agenda não existe para a sessão (a função recusa):
  // a coluna simplesmente não recebe ninguém, sem erro para a tela.
  const podeVerSessoes =
    filtro.pipeline === 1 &&
    (sessao?.papeis.some((p) => PAPEIS_VEEM_SESSOES.includes(p)) ?? false);
  // [v4.8, R6c] A agenda não depende dos cartões: sai junto com eles. Falha da
  // agenda deixa a coluna vazia; o pipeline continua de pé.
  const [cartoes, sessoes] = await Promise.all([
    familias.listarPipeline({
      pipeline: filtro.pipeline,
      estagio: filtro.estagio,
      regiaoId: filtro.regiaoId,
      classificacao: filtro.classificacao,
      busca: filtro.busca,
    }),
    podeVerSessoes
      ? venda.listarSessoes().catch(() => [])
      : Promise.resolve([]),
  ]);
  const comSituacao = anexarSituacaoSessao(cartoes, sessoes);
  // Etiquetas só para quem está entre o contrato gerado e a venda realizada, e
  // o estágio de antes da pausa de quem está em intercorrência: as duas
  // leituras só dependem dos cartões e saem juntas (R6c).
  const [pendencias, anteriores] =
    filtro.pipeline === 2
      ? await Promise.all([
          pendenciasDasFamilias(
            cartoes
              .filter((c) => temPendenciaDeVenda(c.estagioP2))
              .map((c) => c.familiaId),
          ),
          estagiosAntesDaPausa(cartoes),
        ])
      : [null, null];

  return comSituacao
    .filter(
      (c) =>
        !filtro.situacaoSessao || c.situacaoSessao === filtro.situacaoSessao,
    )
    .filter((c) => !filtro.minhas || c.responsavelId === sessao?.usuarioId)
    .filter((c) => {
      if (filtro.semanasMin === undefined && filtro.semanasMax === undefined)
        return true;
      const ig = textoIdadeGestacional(c.dpp, hoje, c.dataNascimento);
      const semanas = ig ? Number(ig.split("s")[0]) : NaN;
      if (!Number.isFinite(semanas)) return false;
      if (filtro.semanasMin !== undefined && semanas < filtro.semanasMin)
        return false;
      if (filtro.semanasMax !== undefined && semanas > filtro.semanasMax)
        return false;
      return true;
    })
    .map((c) => ({
      ...paraCartaoTela(c, hoje),
      pendencias:
        pendencias && temPendenciaDeVenda(c.estagioP2)
          ? (pendencias.get(c.familiaId) ?? {
              contratoAssinado: false,
              pagamentoConfirmado: false,
            })
          : null,
      estagioAnterior: anteriores?.get(c.oportunidadeId) ?? null,
    }));
}

function paraCartaoTela(
  cartao: CartaoOportunidade & {
    situacaoSessao: CartaoPipelineTela["situacaoSessao"];
  },
  hoje: string,
): Omit<CartaoPipelineTela, "pendencias" | "estagioAnterior"> {
  return {
    ...cartao,
    idadeGestacional: textoIdadeGestacional(
      cartao.dpp,
      hoje,
      cartao.dataNascimento,
    ),
    tempoNoEstagio: haQuantoTempo(cartao.atualizadoEm),
  };
}

/** Quem lê a conversa (RLS de `conversa`) lê e mexe na coluna da equipe (0114). */
const PAPEIS_DA_EQUIPE: readonly Papel[] = [
  "comercial",
  "coordenacao",
  "diretoria",
];

/**
 * Cartões da coluna "Equipe e parceiros" (`api.pipeline_equipe`, D-40). Quem não
 * lê conversa recebe a lista vazia, e falha de leitura também: o quadro de
 * leads nunca deixa de abrir por causa desta coluna.
 */
export async function listarEquipeTela(): Promise<CartaoEquipe[]> {
  try {
    const sessao = await obterSessao();
    if (!sessao?.papeis.some((p) => PAPEIS_DA_EQUIPE.includes(p))) return [];
    if (modoDados() === "demonstracao") {
      const { obterLoja } = await import("@/lib/dados/demonstracao/loja");
      return obterLoja()
        .conversas.filter((c) => c.classificacao in ROTULO_CATEGORIA_EQUIPE)
        .map((c) => ({
          conversaId: c.id,
          nome: c.nomeContato ?? c.telefoneE164,
          categoria: c.classificacao,
          familiaId: c.familiaId,
          ultimaAtividadeEm:
            c.ultimaEntradaEm ?? c.ultimaSaidaEm ?? new Date().toISOString(),
          automatico: false,
        }));
    }
    const cliente = await criarClienteServidor();
    const { data, error } = await cliente.schema("api").rpc("pipeline_equipe");
    if (error || !data) return [];
    return data.map((l) => ({
      conversaId: l.conversa_id,
      nome: l.nome,
      categoria: l.categoria as CartaoEquipe["categoria"],
      familiaId: l.familia_id,
      ultimaAtividadeEm: l.ultima_atividade_em,
      automatico: l.automatico,
    }));
  } catch {
    return [];
  }
}

/** "É da equipe ou parceiro": pela conversa ou pela família do cartão (`api.marcar_equipe`). */
export async function marcarEquipe(pedido: {
  categoria: CategoriaEquipe;
  conversaId?: string;
  familiaId?: string;
}): Promise<void> {
  if (modoDados() === "demonstracao") {
    const { obterLoja } = await import("@/lib/dados/demonstracao/loja");
    const conversas = obterLoja().conversas.filter((c) =>
      pedido.conversaId
        ? c.id === pedido.conversaId
        : c.familiaId === pedido.familiaId,
    );
    if (conversas.length === 0)
      throw new ErroRepositorio("nao_encontrado", "equipe:sem_conversa");
    for (const c of conversas) c.classificacao = pedido.categoria;
    return;
  }
  const cliente = await criarClienteServidor();
  const { error } = await cliente.schema("api").rpc("marcar_equipe", {
    categoria: pedido.categoria,
    ...(pedido.conversaId
      ? { conversa_id: pedido.conversaId }
      : { familia_id: pedido.familiaId }),
  });
  if (error) throw traduzirErroBanco(error, "marcar equipe");
}

/** "Voltar para leads" (`api.voltar_para_leads`). */
export async function voltarParaLeads(conversaId: string): Promise<void> {
  if (modoDados() === "demonstracao") {
    const { obterLoja } = await import("@/lib/dados/demonstracao/loja");
    const conversa = obterLoja().conversas.find((c) => c.id === conversaId);
    if (!conversa)
      throw new ErroRepositorio("nao_encontrado", "demonstração: conversa");
    conversa.classificacao = conversa.familiaId ? "lead" : "nao_classificado";
    return;
  }
  const cliente = await criarClienteServidor();
  const { error } = await cliente
    .schema("api")
    .rpc("voltar_para_leads", { conversa_id: conversaId });
  if (error) throw traduzirErroBanco(error, "voltar para leads");
}

/** Aba 3 (atendimento): acompanhamentos por estado, só leitura. */
export async function listarAtendimentoTela(filtro: {
  regiaoId?: string;
  busca?: string;
}): Promise<CartaoSomenteLeitura[]> {
  const { familias } = await obterRepositorios();
  const hoje = hojeBrasilia();
  return (await familias.listarAcompanhamentos(filtro)).map((c) =>
    cartaoDeAcompanhamento(c, hoje),
  );
}

/**
 * Aba 4 (pós-venda): `api.pos_vendas`, que só coordenação e diretoria
 * leem (AAL2). Outro papel recebe `restrito`, para a tela explicar em vez
 * de mostrar um quadro vazio como se não houvesse famílias.
 */
export async function listarPosVendaTela(busca?: string): Promise<{
  cartoes: CartaoSomenteLeitura[];
  resumo: ResumoPosVenda | null;
  restrito: boolean;
}> {
  const { posVenda } = await obterRepositorios();
  try {
    const lista = await posVenda.listar("abertos");
    const termo = busca?.trim().toLowerCase();
    const itens = termo
      ? lista.itens.filter((i) => i.familiaNome.toLowerCase().includes(termo))
      : lista.itens;
    return {
      cartoes: itens.map(cartaoDePosVenda),
      resumo: lista.resumo,
      restrito: false,
    };
  } catch (erro) {
    if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao")
      return { cartoes: [], resumo: null, restrito: true };
    throw erro;
  }
}

export async function contarPorEstagioTela(pipeline: NumeroPipeline) {
  const { familias } = await obterRepositorios();
  return familias.contarPorEstagio(pipeline);
}

export async function transicionarEstagio(pedido: {
  oportunidadeId: string;
  pipeline: NumeroPipeline;
  para: string;
  motivo?: string;
}): Promise<void> {
  const { familias } = await obterRepositorios();
  await familias.transicionar({
    maquina: pedido.pipeline === 1 ? "p1" : "p2",
    entidadeId: pedido.oportunidadeId,
    para: pedido.para,
    motivo: pedido.motivo,
  });
}

/**
 * Grava `motivo_perda` e `motivo_perda_detalhe` (colunas soltas, fora da
 * máquina de estado) e só depois chama `privado.transicionar` para
 * `perdido` (P15 item 2). A ordem importa: se a transição corresse antes,
 * uma leitura no meio do caminho veria "perdido" sem motivo nenhum.
 */
export async function marcarPerdido(pedido: PedidoPerda): Promise<void> {
  const sessao = await obterSessao();
  if (!sessao) throw new ErroRepositorio("sem_permissao", "sem sessão");
  const detalhe = pedido.detalhe?.trim() || undefined;

  if (modoDados() === "demonstracao") {
    const { obterLoja } = await import("@/lib/dados/demonstracao/loja");
    const loja = obterLoja();
    const oportunidade = loja.oportunidades.find(
      (o) => o.id === pedido.oportunidadeId,
    );
    if (!oportunidade) {
      throw new ErroRepositorio(
        "nao_encontrado",
        "demonstração: oportunidade inexistente",
      );
    }
    oportunidade.motivoPerda = pedido.motivo;
    if (detalhe) detalhesPerdaDemo.set(pedido.oportunidadeId, detalhe);
    else detalhesPerdaDemo.delete(pedido.oportunidadeId);
  } else {
    const cliente = await criarClienteServidor();
    const resposta = await cliente
      .from("oportunidade")
      .update({
        motivo_perda: pedido.motivo,
        motivo_perda_detalhe: detalhe ?? null,
      })
      .eq("id", pedido.oportunidadeId);
    if (resposta.error) {
      throw traduzirErroBanco(resposta.error, "gravar motivo da perda");
    }
  }

  await transicionarEstagio({
    oportunidadeId: pedido.oportunidadeId,
    pipeline: pedido.pipeline,
    para: "perdido",
    motivo: motivoLivreDaPerda(pedido),
  });
}

/** Texto livre gravado no evento e na auditoria da transição (PRD 7: a
 * função `transicionar` grava `motivo` como texto, à parte de
 * `motivo_perda`/`motivo_perda_detalhe`, que já foram gravados acima). */
function motivoLivreDaPerda(pedido: PedidoPerda): string {
  const rotulo = ROTULO_MOTIVO_PERDA[pedido.motivo as MotivoPerda];
  return pedido.detalhe?.trim()
    ? `${rotulo}: ${pedido.detalhe.trim()}`
    : rotulo;
}

export async function criarLeadManual(
  pedido: PedidoLeadManual,
): Promise<{ familiaId: string; oportunidadeId: string }> {
  const sessao = await obterSessao();
  if (!sessao) throw new ErroRepositorio("sem_permissao", "sem sessão");
  if (
    !sessao.papeis.includes("comercial") &&
    !sessao.papeis.includes("diretoria")
  ) {
    throw new ErroRepositorio(
      "sem_permissao",
      "cadastro manual de lead exige comercial ou diretoria",
    );
  }
  const telefone = normalizarTelefoneBr(pedido.telefoneE164);
  if (!telefone) {
    throw new ErroRepositorio("recusado", "telefone fora do formato esperado");
  }

  if (modoDados() === "demonstracao") {
    return criarLeadManualDemonstracao(pedido, telefone, sessao.usuarioId);
  }
  return criarLeadManualSupabase(pedido, telefone, sessao.usuarioId);
}

async function criarLeadManualDemonstracao(
  pedido: PedidoLeadManual,
  telefone: string,
  usuarioId: string,
): Promise<{ familiaId: string; oportunidadeId: string }> {
  const { obterLoja } = await import("@/lib/dados/demonstracao/loja");
  const { CIDADES, REGIOES } =
    await import("@/lib/dados/demonstracao/fixtures");
  const loja = obterLoja();
  const regiao = REGIOES[0];
  if (!regiao) {
    throw new ErroRepositorio(
      "indisponivel",
      "demonstração: sem região cadastrada",
    );
  }
  // A loja de demonstração exige uma `cidade` já resolvida (fixtures da
  // fundação); no cadastro manual, como no banco de verdade, a cidade só
  // fica em texto livre (`cidade_informada`) até alguém resolver o
  // cadastro. Usa a primeira cidade da região como o mais próximo possível
  // dessa realidade, sem inventar um valor fora do enum de cidades.
  const cidade =
    Object.values(CIDADES).find((c) => c.regiaoId === regiao.id) ??
    Object.values(CIDADES)[0]!;

  const familiaId = crypto.randomUUID();
  loja.familias.push({
    id: familiaId,
    nome: pedido.nomeFamilia.trim(),
    bairro: pedido.bairro?.trim() || pedido.cidadeInformada?.trim() || "",
    cidade,
    dpp: pedido.dpp || null,
    dataNascimento: null,
    dataAlta: null,
    dataInicioEfetivo: null,
    gemelar: false,
    primeiraGestacao: null,
    estadoSensivel: "normal",
    estadoSensivelEm: null,
    naoContatar: false,
  });

  // A origem do lead, como no banco (familia.origem e origem_outro): na
  // demonstração ela mora na loja do marketing, com o id da família.
  const { obterLojaRelacao, hojeDemonstracao } =
    await import("@/lib/dados/demonstracao/relacao-loja");
  obterLojaRelacao().leads.push({
    id: familiaId,
    nome: pedido.nomeFamilia.trim(),
    origem: pedido.origem,
    origemOutro: pedido.origemOutro ?? null,
    codigoOrigem: null,
    utm: null,
    criadoEm: hojeDemonstracao(),
    qualificado: false,
    ganho: false,
    perdido: false,
    sessaoRealizada: false,
    elegivel: true,
    dpp: pedido.dpp || null,
    gemelar: false,
    primeiraGestacao: null,
    pagamentos: [],
  });

  loja.pessoas.push({
    id: crypto.randomUUID(),
    familiaId,
    papel: pedido.papelContato,
    nome: pedido.nomeContato.trim(),
    telefoneE164: telefone,
    email: null,
    contatoPrincipal: true,
  });

  const oportunidadeId = crypto.randomUUID();
  loja.oportunidades.push({
    id: oportunidadeId,
    familiaId,
    pipeline: 1,
    estagioP1: "novo",
    estagioP2: null,
    score: 0,
    classificacao: "frio",
    pdfEnviadoEm: null,
    cadenciaEtapa: 0,
    motivoPerda: null,
    responsavelId: usuarioId,
    proximoContatoEm: null,
  });

  loja.eventos.push({
    id: loja.proximoEvento++,
    familiaId,
    tipo: "entrada",
    titulo: "Cadastro manual do comercial",
    restrito: false,
    criadoEm: new Date().toISOString(),
    dados: {},
  });

  const conversa = loja.conversas.find(
    (c) => c.id === pedido.conversaId && !c.familiaId,
  );
  if (conversa) conversa.familiaId = familiaId;

  return { familiaId, oportunidadeId };
}

async function criarLeadManualSupabase(
  pedido: PedidoLeadManual,
  telefone: string,
  usuarioId: string,
): Promise<{ familiaId: string; oportunidadeId: string }> {
  const cliente = await criarClienteServidor();

  const familia = await cliente
    .from("familia")
    .insert({
      criado_por: usuarioId,
      nome_exibicao: pedido.nomeFamilia.trim(),
      bairro: pedido.bairro?.trim() || null,
      cidade_informada: pedido.cidadeInformada?.trim() || null,
      dpp: pedido.dpp || null,
      origem: pedido.origem,
      // Só vai quando há texto: a coluna nasce na 0072b, e um cadastro sem
      // "Outro" não depende dela.
      ...(pedido.origemOutro ? { origem_outro: pedido.origemOutro } : {}),
    })
    .select("id")
    .single();
  if (familia.error) throw traduzirErroBanco(familia.error, "criar família");
  const familiaId = familia.data.id;

  const pessoa = await cliente
    .from("pessoa")
    .insert({
      criado_por: usuarioId,
      familia_id: familiaId,
      papel: pedido.papelContato,
      nome: pedido.nomeContato.trim(),
      telefone_e164: telefone,
      contato_principal: true,
    })
    .select("id")
    .single();
  if (pessoa.error) throw traduzirErroBanco(pessoa.error, "criar pessoa");

  const oportunidade = await cliente
    .from("oportunidade")
    .insert({
      criado_por: usuarioId,
      familia_id: familiaId,
      pipeline: 1,
      estagio_p1: "novo",
      responsavel_id: usuarioId,
    })
    .select("id")
    .single();
  if (oportunidade.error) {
    throw traduzirErroBanco(oportunidade.error, "criar oportunidade");
  }

  // Conversa sem família que virou lead: liga à família nova (o grant de
  // update em conversa.familia_id e pessoa_id é do comercial, 0007). Só
  // quando ainda não tem família, para nunca trocar um vínculo existente.
  if (pedido.conversaId) {
    const ligacao = await cliente
      .from("conversa")
      .update({ familia_id: familiaId, pessoa_id: pessoa.data.id })
      .eq("id", pedido.conversaId)
      .is("familia_id", null);
    if (ligacao.error) throw traduzirErroBanco(ligacao.error, "ligar conversa");
  }

  return { familiaId, oportunidadeId: oportunidade.data.id };
}
