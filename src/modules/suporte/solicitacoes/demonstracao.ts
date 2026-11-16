import "server-only";
import type { Papel } from "@/lib/auth/papeis";
import { obterLoja } from "@/lib/dados/demonstracao/loja";
import { registrarNotificacaoDemo } from "@/modules/mensageria/notificacoes/central";
import type { CanalNotificacao } from "@/modules/mensageria/notificacoes/tipos";
import {
  decidirMudanca,
  destinoDoAviso,
  podeVer,
  validarTela,
  validarTexto,
  veTodas,
  ehQuemAtende,
} from "./regras";
import {
  ErroSolicitacao,
  ESTADOS_SOLICITACAO,
  PRIORIDADES_SOLICITACAO,
  type DetalheSolicitacao,
  type EntradaNovaSolicitacao,
  type EstadoSolicitacao,
  type LimitesSolicitacao,
  type ListaSolicitacoes,
  type PrioridadeSolicitacao,
  type ResumoSolicitacao,
} from "./tipos";

/**
 * Caixa de solicitações em memória, para o modo demonstração (mesma regra da
 * migration 0089, que `regras.ts` espelha). Limites e textos dos avisos vêm do
 * parâmetro `solicitacoes_suporte` da loja de demonstração, como no banco.
 * Os exemplos são fictícios e nascem na primeira leitura; o que a tela grava
 * muda só esta cópia.
 */

export interface ContextoDemo {
  usuarioId: string;
  papeis: readonly Papel[];
}

interface Registro {
  id: string;
  titulo: string;
  descricao: string;
  telaOrigem: string | null;
  prioridade: PrioridadeSolicitacao;
  estado: EstadoSolicitacao;
  abertaPor: string;
  respondidaPor: string | null;
  criadoEm: string;
  atualizadoEm: string;
  resolvidaEm: string | null;
}

interface Linha {
  id: string;
  solicitacaoId: string;
  autorId: string;
  texto: string | null;
  estadoPara: EstadoSolicitacao | null;
  criadoEm: string;
}

interface Loja {
  solicitacoes: Registro[];
  historico: Linha[];
}

const CHAVE = "__kraamzorgSolicitacoesSuporte";
type Global = Record<string, Loja | undefined>;

const PARAMETRO = "solicitacoes_suporte";

function config(): Record<string, unknown> {
  const valor = obterLoja().parametros.find(
    (p) => p.chave === PARAMETRO,
  )?.valor;
  if (!valor || typeof valor !== "object" || Array.isArray(valor)) {
    throw new ErroSolicitacao("parametro_ausente");
  }
  return valor as Record<string, unknown>;
}

function inteiro(cfg: Record<string, unknown>, chave: string): number {
  const v = cfg[chave];
  if (typeof v !== "number" || !Number.isInteger(v) || v < 1) {
    throw new ErroSolicitacao("parametro_incompleto");
  }
  return v;
}

export function limitesDemo(): LimitesSolicitacao {
  const cfg = config();
  return {
    tituloMax: inteiro(cfg, "titulo_max"),
    descricaoMax: inteiro(cfg, "descricao_max"),
    comentarioMax: inteiro(cfg, "comentario_max"),
    telaMax: inteiro(cfg, "tela_max"),
  };
}

function nomeDe(id: string | null): string | null {
  if (!id) return null;
  return obterLoja().usuarios.find((u) => u.id === id)?.nome ?? null;
}

function agora(): string {
  return new Date().toISOString();
}

function semear(): Loja {
  const l = obterLoja();
  const por = (papel: Papel) =>
    l.usuarios.find((u) => u.papeis.includes(papel))?.id;
  const comercial = por("comercial");
  const financeiro = por("financeiro");
  const coordenacao = por("coordenacao");
  const diretoria = por("diretoria");
  const dia = 86_400_000;
  const antes = (dias: number) =>
    new Date(Date.now() - dias * dia).toISOString();
  const loja: Loja = { solicitacoes: [], historico: [] };
  if (!comercial || !financeiro || !coordenacao || !diretoria) return loja;

  const nova = (
    r: Omit<Registro, "id" | "resolvidaEm"> & { resolvidaEm?: string | null },
  ): Registro => {
    const registro: Registro = {
      id: crypto.randomUUID(),
      resolvidaEm: null,
      ...r,
    };
    loja.solicitacoes.push(registro);
    return registro;
  };
  const linha = (
    s: Registro,
    autorId: string,
    quando: string,
    texto: string | null,
    estadoPara: EstadoSolicitacao | null = null,
  ) =>
    loja.historico.push({
      id: crypto.randomUUID(),
      solicitacaoId: s.id,
      autorId,
      texto,
      estadoPara,
      criadoEm: quando,
    });

  const a = nova({
    titulo: "Não consigo anexar o contrato na proposta",
    descricao:
      "Na tela de Vendas, ao tocar em anexar, a janela abre e fecha sozinha. Aconteceu três vezes de manhã.",
    telaOrigem: "/pipeline",
    prioridade: "alta",
    estado: "aguardando",
    abertaPor: comercial,
    respondidaPor: diretoria,
    criadoEm: antes(3),
    atualizadoEm: antes(1),
  });
  linha(a, diretoria, antes(2), "Você consegue dizer em qual aparelho foi?");
  linha(a, diretoria, antes(2), null, "aguardando");

  const b = nova({
    titulo: "Dúvida sobre o filtro de conversas",
    descricao:
      "Queria ver só as conversas que estão esperando alguém. Não achei onde fica esse filtro.",
    telaOrigem: "/conversas",
    prioridade: "normal",
    estado: "aberta",
    abertaPor: coordenacao,
    respondidaPor: null,
    criadoEm: antes(1),
    atualizadoEm: antes(1),
  });
  void b;

  const c = nova({
    titulo: "Cor do botão na tela de cobranças",
    descricao:
      "O botão de gerar link fica difícil de ler no celular, com o sol forte.",
    telaOrigem: "/cobrancas",
    prioridade: "baixa",
    estado: "resolvida",
    abertaPor: financeiro,
    respondidaPor: diretoria,
    criadoEm: antes(9),
    atualizadoEm: antes(6),
    resolvidaEm: antes(6),
  });
  linha(
    c,
    diretoria,
    antes(7),
    "Vamos ajustar o contraste na próxima atualização.",
  );
  linha(c, diretoria, antes(6), "Ajuste feito.", "resolvida");
  return loja;
}

function loja(): Loja {
  const g = globalThis as unknown as Global;
  return (g[CHAVE] ??= semear());
}

/** Só para testes: apaga a caixa de demonstração e deixa os exemplos nascerem de novo. */
export function reiniciarSolicitacoesDemoParaTestes(): void {
  delete (globalThis as unknown as Global)[CHAVE];
}

function resumo(r: Registro, ctx: ContextoDemo): ResumoSolicitacao {
  return {
    id: r.id,
    titulo: r.titulo,
    estado: r.estado,
    prioridade: r.prioridade,
    telaOrigem: r.telaOrigem,
    criadoEm: r.criadoEm,
    atualizadoEm: r.atualizadoEm,
    resolvidaEm: r.resolvidaEm,
    abertaPorNome: nomeDe(r.abertaPor) ?? "",
    respondidaPorNome: nomeDe(r.respondidaPor),
    comentarios: loja().historico.filter(
      (h) => h.solicitacaoId === r.id && h.texto !== null,
    ).length,
    minha: r.abertaPor === ctx.usuarioId,
  };
}

function visivel(r: Registro, ctx: ContextoDemo): boolean {
  return podeVer(ctx.papeis, ctx.usuarioId, r.abertaPor);
}

function buscar(ctx: ContextoDemo, id: string): Registro {
  const r = loja().solicitacoes.find((s) => s.id === id);
  if (!r || !visivel(r, ctx)) throw new ErroSolicitacao("nao_encontrada");
  return r;
}

function avisar(
  tipo: "nova" | "comentario" | "estado",
  r: Registro,
  autor: string,
): void {
  const cfg = config();
  const aviso = (
    cfg.avisos as Record<string, Record<string, unknown>> | undefined
  )?.[tipo];
  if (typeof aviso?.titulo !== "string" || typeof aviso?.corpo !== "string") {
    throw new ErroSolicitacao("parametro_incompleto");
  }
  const canais = (Array.isArray(cfg.canais) ? cfg.canais : ["app"]).filter(
    (c): c is CanalNotificacao =>
      c === "app" || c === "push" || c === "whatsapp_interno" || c === "email",
  );
  const destino = destinoDoAviso({
    autor,
    abertaPor: r.abertaPor,
    respondidaPor: r.respondidaPor,
  });
  registrarNotificacaoDemo({
    usuarioId: "usuarioId" in destino ? destino.usuarioId : null,
    papel: "papel" in destino ? destino.papel : null,
    prioridade: r.prioridade === "alta" ? "alta" : "normal",
    titulo: aviso.titulo,
    corpo: aviso.corpo,
    link: `/mais/solicitacoes/${r.id}`,
    canais: canais.length > 0 ? canais : ["app"],
    area: null,
  });
}

/**
 * Só a diretoria (o suporte) que não abriu passa a constar como quem
 * respondeu: o comentário da coordenação não troca o destino dos avisos.
 */
function marcarResposta(r: Registro, ctx: ContextoDemo): void {
  if (ctx.usuarioId !== r.abertaPor && ehQuemAtende(ctx.papeis)) {
    r.respondidaPor = ctx.usuarioId;
  }
  r.atualizadoEm = agora();
}

export function listarDemo(
  ctx: ContextoDemo,
  estado?: EstadoSolicitacao | null,
): ListaSolicitacoes {
  const limites = limitesDemo();
  const meus = loja().solicitacoes.filter((r) => visivel(r, ctx));
  const contagem = Object.fromEntries(
    ESTADOS_SOLICITACAO.map((e) => [
      e,
      meus.filter((r) => r.estado === e).length,
    ]),
  ) as Record<EstadoSolicitacao, number>;
  const ordem = (r: Registro) => (r.estado === "resolvida" ? 1 : 0);
  const doFiltro = meus.filter((r) => !estado || r.estado === estado);
  const listaMax = inteiro(config(), "lista_max");
  const itens = doFiltro
    .sort(
      (x, y) =>
        ordem(x) - ordem(y) ||
        PRIORIDADES_SOLICITACAO.indexOf(y.prioridade) -
          PRIORIDADES_SOLICITACAO.indexOf(x.prioridade) ||
        y.atualizadoEm.localeCompare(x.atualizadoEm),
    )
    .slice(0, listaMax)
    .map((r) => resumo(r, ctx));
  return {
    veTodas: veTodas(ctx.papeis),
    podeMudarEstado: ehQuemAtende(ctx.papeis),
    contagem,
    itens,
    truncada: doFiltro.length > listaMax,
    limites,
  };
}

export function detalheDemo(ctx: ContextoDemo, id: string): DetalheSolicitacao {
  const r = buscar(ctx, id);
  const limites = limitesDemo();
  return {
    solicitacao: { ...resumo(r, ctx), descricao: r.descricao },
    comentarios: loja()
      .historico.filter((h) => h.solicitacaoId === r.id)
      .sort((x, y) => x.criadoEm.localeCompare(y.criadoEm))
      .map((h) => ({
        id: h.id,
        autorNome: nomeDe(h.autorId) ?? "",
        texto: h.texto,
        estadoPara: h.estadoPara,
        criadoEm: h.criadoEm,
        meu: h.autorId === ctx.usuarioId,
      })),
    podeComentar: r.estado !== "resolvida",
    podeMudarEstado: ehQuemAtende(ctx.papeis),
    podeReabrir:
      r.estado === "resolvida" &&
      !ehQuemAtende(ctx.papeis) &&
      r.abertaPor === ctx.usuarioId,
    limites: { comentarioMax: limites.comentarioMax },
  };
}

export function abrirDemo(
  ctx: ContextoDemo,
  entrada: EntradaNovaSolicitacao,
): { id: string } {
  const limites = limitesDemo();
  const titulo = validarTexto(entrada.titulo, limites.tituloMax, "titulo");
  const descricao = validarTexto(
    entrada.descricao,
    limites.descricaoMax,
    "descricao",
  );
  if (!PRIORIDADES_SOLICITACAO.includes(entrada.prioridade)) {
    throw new ErroSolicitacao("prioridade_invalida");
  }
  const telaOrigem = validarTela(entrada.telaOrigem, limites);
  const quando = agora();
  const r: Registro = {
    id: crypto.randomUUID(),
    titulo,
    descricao,
    telaOrigem,
    prioridade: entrada.prioridade,
    estado: "aberta",
    abertaPor: ctx.usuarioId,
    respondidaPor: null,
    criadoEm: quando,
    atualizadoEm: quando,
    resolvidaEm: null,
  };
  avisar("nova", r, ctx.usuarioId);
  loja().solicitacoes.push(r);
  return { id: r.id };
}

export function comentarDemo(
  ctx: ContextoDemo,
  id: string,
  texto: string,
): void {
  const r = buscar(ctx, id);
  const limpo = validarTexto(texto, limitesDemo().comentarioMax, "comentario");
  if (r.estado === "resolvida") throw new ErroSolicitacao("resolvida");
  loja().historico.push({
    id: crypto.randomUUID(),
    solicitacaoId: r.id,
    autorId: ctx.usuarioId,
    texto: limpo,
    estadoPara: null,
    criadoEm: agora(),
  });
  marcarResposta(r, ctx);
  avisar("comentario", r, ctx.usuarioId);
}

export function mudarEstadoDemo(
  ctx: ContextoDemo,
  id: string,
  estado: EstadoSolicitacao,
  texto?: string | null,
): { alterado: boolean } {
  const r = buscar(ctx, id);
  if (!ESTADOS_SOLICITACAO.includes(estado)) {
    throw new ErroSolicitacao("estado_invalido");
  }
  const decisao = decidirMudanca({
    papeis: ctx.papeis,
    usuarioId: ctx.usuarioId,
    abertaPor: r.abertaPor,
    de: r.estado,
    para: estado,
  });
  if (decisao === "igual") return { alterado: false };
  const livre = texto?.trim();
  const limpo = livre
    ? validarTexto(livre, limitesDemo().comentarioMax, "comentario")
    : null;
  r.estado = estado;
  r.resolvidaEm = estado === "resolvida" ? agora() : null;
  marcarResposta(r, ctx);
  loja().historico.push({
    id: crypto.randomUUID(),
    solicitacaoId: r.id,
    autorId: ctx.usuarioId,
    texto: limpo,
    estadoPara: estado,
    criadoEm: agora(),
  });
  avisar("estado", r, ctx.usuarioId);
  return { alterado: true };
}
