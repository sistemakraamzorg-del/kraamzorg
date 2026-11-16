"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { ErroRepositorio } from "@/lib/dados/erros";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type {
  DecisaoSugestao,
  OrigemExtracao,
} from "@/lib/dados/tipos-transcricao";
import type {
  EstadoAcaoSessao,
  ResultadoBuscarDados,
  ResultadoConfirmar,
  ResultadoDecidir,
} from "./estado-acoes";
import { configuracaoExtracaoIa, extrairDadosIa } from "./ia";
import { fraseErroSessao } from "./mensagens";

// Só funções assíncronas saem daqui ("use server"); estado e tipos em
// estado-acoes.ts.

/**
 * Transcrição das reuniões e extração de dados (R6, ações 15 a 17; PRD 6.3,
 * D-30). Nada aqui escreve na ficha: a IA só deixa sugestões pendentes, e o
 * valor confirmado entra pela entrevista pré-natal, no caminho de quem
 * digita o campo.
 */

const esquemaOrigem = z.union([
  z.object({ sessaoVendaId: z.uuid() }).strict(),
  z.object({ consultaPrenatalId: z.uuid(), familiaId: z.uuid() }).strict(),
]);

type OrigemTela = z.infer<typeof esquemaOrigem>;

function revalidar(origem: OrigemTela) {
  if ("sessaoVendaId" in origem) {
    revalidatePath(`/sessoes-venda/${origem.sessaoVendaId}`);
  } else {
    revalidatePath(`/prenatal/${origem.familiaId}`);
  }
}

const paraRepositorio = (origem: OrigemTela): OrigemExtracao =>
  "sessaoVendaId" in origem
    ? { sessaoVendaId: origem.sessaoVendaId }
    : { consultaPrenatalId: origem.consultaPrenatalId };

/**
 * Busca, na transcrição guardada, os dados dos campos permitidos. A ordem é
 * de propósito: primeiro o banco diz se a extração está ligada
 * (parametro.transcricao_extracao_ativa, L-06) e confere quem pede; só
 * depois a transcrição é lida e enviada à IA. Desligada, nada sai daqui.
 */
export async function acaoBuscarDadosNaTranscricao(
  pedido: OrigemTela,
): Promise<ResultadoBuscarDados> {
  await exigirSessao("/sessoes-venda");
  const origem = esquemaOrigem.safeParse(pedido);
  if (!origem.success) {
    return {
      ok: false,
      erro: "Não deu para saber de qual reunião é a transcrição. Atualize a tela.",
    };
  }
  const alvo = paraRepositorio(origem.data);

  let transcricao: string | null;
  let campos;
  try {
    const repos = await obterRepositorios();
    const quadro = await repos.transcricao.sugestoes(alvo);
    if (!quadro.ativa) {
      return { ok: false, erro: fraseErroSessao(erroDesligada(), "buscar") };
    }
    if (!configuracaoExtracaoIa()) {
      return {
        ok: false,
        erro: "Falta configurar a IA neste ambiente. Avise a equipe técnica. A transcrição continua guardada e você pode preencher os campos à mão.",
      };
    }
    campos = quadro.campos;
    transcricao =
      "sessaoVendaId" in alvo
        ? ((await repos.venda.obterGravacao(alvo.sessaoVendaId))?.transcricao ??
          null)
        : ((
            await repos.transcricao.obterTranscricaoPrenatal(
              alvo.consultaPrenatalId,
            )
          )?.transcricao ?? null);
  } catch (erro) {
    return { ok: false, erro: fraseErroSessao(erro, "ler a transcrição") };
  }
  if (!transcricao) {
    return {
      ok: false,
      erro: "Guarde a transcrição antes de buscar os dados.",
    };
  }
  if (campos.length === 0) {
    return {
      ok: false,
      erro: "Nenhum campo está liberado para a busca. A diretoria escolhe os campos em Configurações.",
    };
  }

  const resultado = await extrairDadosIa(transcricao, campos);
  if (!resultado.ok) {
    return {
      ok: false,
      erro: "A busca não respondeu agora. A transcrição continua guardada; tente de novo em instantes ou preencha os campos à mão.",
    };
  }

  try {
    const { transcricao: repositorio } = await obterRepositorios();
    const quantidade = await repositorio.registrarSugestoes(
      alvo,
      resultado.sugestoes,
      resultado.modelo,
    );
    revalidar(origem.data);
    return { ok: true, quantidade, descartadas: resultado.descartadas };
  } catch (erro) {
    return { ok: false, erro: fraseErroSessao(erro, "guardar as sugestões") };
  }
}

function erroDesligada() {
  return new ErroRepositorio("recusado", "venda:extracao_desligada");
}

const esquemaDecisao = z.object({
  sugestaoId: z.uuid(),
  decisao: z.enum(["confirmada", "corrigida", "descartada"]),
  caminho: z
    .string()
    .regex(/^\/(sessoes-venda|prenatal)\/[0-9a-f-]{36}$/)
    .optional(),
});

/**
 * A pessoa confirma, corrige ou descarta uma sugestão. Só muda o status e
 * deixa a decisão no log. Na entrevista, a tela chama esta ação antes de
 * preencher o campo: sem a confirmação registrada, nada é preenchido.
 */
export async function acaoDecidirSugestao(pedido: {
  sugestaoId: string;
  decisao: DecisaoSugestao;
  caminho?: string;
}): Promise<ResultadoDecidir> {
  await exigirSessao("/sessoes-venda");
  const dados = esquemaDecisao.safeParse(pedido);
  if (!dados.success) {
    return { ok: false, erro: "Não achei essa sugestão. Atualize a tela." };
  }
  try {
    const { transcricao } = await obterRepositorios();
    await transcricao.decidirSugestao(
      dados.data.sugestaoId,
      dados.data.decisao,
    );
  } catch (erro) {
    return { ok: false, erro: fraseErroSessao(erro, "registrar a decisão") };
  }
  if (dados.data.caminho) revalidatePath(dados.data.caminho);
  return { ok: true };
}

const esquemaConfirmarSessao = z.object({
  sugestaoId: z.uuid(),
  atualizarDpp: z.boolean(),
  caminho: z.string().regex(/^\/sessoes-venda\/[0-9a-f-]{36}$/),
});

/**
 * Tela da conversa de orientação (R6c, PRD 6.3): quem conduziu, a coordenação
 * e a diretoria confirmam a sugestão. Com `atualizarDpp`, a DPP também grava
 * em familia.dpp. O resto fica confirmado e espera o DOC 1. Endereço e origem
 * nunca gravam na família (O-24).
 */
export async function acaoConfirmarSugestaoSessao(pedido: {
  sugestaoId: string;
  atualizarDpp: boolean;
  caminho: string;
}): Promise<ResultadoConfirmar> {
  await exigirSessao("/sessoes-venda");
  const dados = esquemaConfirmarSessao.safeParse(pedido);
  if (!dados.success) {
    return { ok: false, erro: "Não achei essa sugestão. Atualize a tela." };
  }
  let mudou: boolean;
  try {
    const { transcricao } = await obterRepositorios();
    ({ mudou } = await transcricao.confirmarNaSessao(
      dados.data.sugestaoId,
      dados.data.atualizarDpp,
    ));
  } catch (erro) {
    return { ok: false, erro: fraseErroSessao(erro, "confirmar a sugestão") };
  }
  revalidatePath(dados.data.caminho);
  return { ok: true, mudou };
}

const esquemaAtualizarDpp = z.object({
  sugestaoId: z.uuid(),
  familiaId: z.uuid(),
});

/**
 * Entrevista pré-natal (R6c): depois de confirmar a DPP sugerida, a coordenação
 * escolheu também atualizar a DPP da família. Sem esta chamada, a DPP da
 * família não muda.
 */
export async function acaoAtualizarDppDaFamilia(pedido: {
  sugestaoId: string;
  familiaId: string;
}): Promise<ResultadoConfirmar> {
  await exigirSessao("/prenatal");
  const dados = esquemaAtualizarDpp.safeParse(pedido);
  if (!dados.success) {
    return { ok: false, erro: "Não achei essa sugestão. Atualize a tela." };
  }
  let mudou: boolean;
  try {
    const { transcricao } = await obterRepositorios();
    ({ mudou } = await transcricao.atualizarDppDaFamilia(
      dados.data.sugestaoId,
    ));
  } catch (erro) {
    return { ok: false, erro: fraseErroSessao(erro, "atualizar a DPP") };
  }
  revalidatePath(`/prenatal/${dados.data.familiaId}`);
  return { ok: true, mudou };
}

const esquemaAplicadas = z.object({
  familiaId: z.uuid(),
  sugestaoIds: z.array(z.uuid()).min(1).max(50),
});

/** A entrevista avisa que as confirmadas já entraram no DOC 1 (ou que o campo já tinha resposta). */
export async function acaoMarcarSugestoesAplicadas(pedido: {
  familiaId: string;
  sugestaoIds: string[];
}): Promise<ResultadoDecidir> {
  await exigirSessao("/prenatal");
  const dados = esquemaAplicadas.safeParse(pedido);
  if (!dados.success) {
    return { ok: false, erro: "Não achei essas sugestões. Atualize a tela." };
  }
  try {
    const { transcricao } = await obterRepositorios();
    await transcricao.marcarAplicadas(
      dados.data.familiaId,
      dados.data.sugestaoIds,
    );
  } catch (erro) {
    return { ok: false, erro: fraseErroSessao(erro, "marcar as sugestões") };
  }
  return { ok: true };
}

const esquemaTranscricaoPrenatal = z.object({
  consultaId: z.uuid(),
  familiaId: z.uuid(),
  transcricao: z.string(),
  origem: z.enum(["colada", "arquivo"]),
});

/** Guarda (ou apaga, com o campo vazio) a transcrição da consulta pré-natal. */
export async function acaoGuardarTranscricaoPrenatal(
  _anterior: EstadoAcaoSessao,
  formulario: FormData,
): Promise<EstadoAcaoSessao> {
  await exigirSessao("/prenatal");
  const texto = (campo: string) => {
    const valor = formulario.get(campo);
    return typeof valor === "string" ? valor.trim() : "";
  };
  const dados = esquemaTranscricaoPrenatal.safeParse({
    consultaId: texto("consultaId"),
    familiaId: texto("familiaId"),
    transcricao: texto("transcricao"),
    origem: texto("origem") || "colada",
  });
  if (!dados.success) {
    return { erro: "Não achei essa consulta. Atualize a tela." };
  }
  try {
    const { transcricao } = await obterRepositorios();
    await transcricao.registrarTranscricaoPrenatal(
      dados.data.consultaId,
      dados.data.transcricao || null,
      dados.data.origem,
    );
  } catch (erro) {
    return { erro: fraseErroSessao(erro, "guardar a transcrição") };
  }
  revalidatePath(`/prenatal/${dados.data.familiaId}`);
  return {
    sucesso: dados.data.transcricao
      ? "Transcrição guardada. Só a coordenação e a diretoria conseguem abrir."
      : "Transcrição apagada, junto com as sugestões que vieram dela.",
  };
}
