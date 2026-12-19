"use server";

import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import { obterCobrador } from "@/lib/integracoes/fabrica";
import { aplicarTexto, primeiroNome } from "@/lib/messaging/aplicar-texto";
import {
  enviarContratoParaAssinatura,
  gerarContrato,
} from "@/modules/crm/contrato/servico";
import { obterTarefaAberta } from "@/modules/mensageria/tarefas/dados";
import { prepararEnvioTarefa } from "@/modules/mensageria/tarefas/enviar-tarefa";
import { enviarTarefaAutomatica } from "@/modules/mensageria/envio-automatico";
import type { EstadoAcaoPedido, ResultadoLinkFicha } from "./estado-acoes";
import { fraseErroPedido } from "./mensagens";
import { centavosDoCampo } from "./valor";

// Só funções assíncronas saem daqui ("use server"); estado e tipos em
// estado-acoes.ts.

function revalidarPedido(familiaId: string) {
  revalidatePath(`/familias/${familiaId}/pedido`);
  revalidatePath(`/familias/${familiaId}/contrato`);
  revalidatePath(`/familias/${familiaId}/proposta`);
  revalidatePath(`/familias/${familiaId}`);
  revalidatePath("/pipeline");
  revalidatePath("/tarefas");
  revalidatePath("/cobrancas");
}

async function origemDoApp(): Promise<string> {
  const cabecalhos = await headers();
  const host = cabecalhos.get("x-forwarded-host") ?? cabecalhos.get("host");
  const protocolo =
    cabecalhos.get("x-forwarded-proto") ??
    (host?.startsWith("127.0.0.1") || host?.startsWith("localhost")
      ? "http"
      : "https");
  return `${protocolo}://${host ?? "localhost"}`;
}

function texto(formulario: FormData, campo: string): string {
  const valor = formulario.get(campo);
  return typeof valor === "string" ? valor.trim() : "";
}

const esquemaLink = z.object({
  familiaId: z.uuid(),
  oportunidadeId: z.uuid(),
  paraQuem: z.enum(["propria", "presente"]),
  pagadorPessoaId: z.uuid().nullable(),
  pagadorNome: z.string().max(160).nullable(),
  gestanteNome: z.string().max(160).nullable(),
});

/**
 * Link da ficha de pedido (0051). O banco leva o P1 direto ao pedido de
 * venda, cria o contrato da ficha e o token de uso único; o texto sai de
 * mensagem_modelo formulario_contrato e o wa.me passa pelo adaptador de
 * mensageria, que confere o freio. O "Enviei" é o mesmo da proposta
 * (acaoRegistrarEnvioFormulario).
 */
export async function acaoGerarLinkFicha(
  formulario: FormData,
): Promise<ResultadoLinkFicha> {
  await exigirSessao("/familias");
  const dados = esquemaLink.safeParse({
    familiaId: texto(formulario, "familiaId"),
    oportunidadeId: texto(formulario, "oportunidadeId"),
    paraQuem: texto(formulario, "paraQuem") || "propria",
    pagadorPessoaId: texto(formulario, "pagadorPessoaId") || null,
    pagadorNome: texto(formulario, "pagadorNome") || null,
    gestanteNome: texto(formulario, "gestanteNome") || null,
  });
  if (!dados.success)
    return { ok: false, erro: "Confira os campos e tente de novo." };
  const { familiaId, ...pedidoLink } = dados.data;

  try {
    const { pedido, configuracoes } = await obterRepositorios();
    const link = await pedido.gerarLinkFicha(pedidoLink);
    const [tela, modelo, tarefa] = await Promise.all([
      pedido.obter(familiaId),
      configuracoes.obterMensagemModelo("formulario_contrato"),
      link.tarefaId ? obterTarefaAberta(link.tarefaId) : Promise.resolve(null),
    ]);
    revalidarPedido(familiaId);

    const url = `${await origemDoApp()}/formulario/${link.token}`;
    const nome = primeiroNome(tela.pessoas[0]?.nome);
    const mensagem = modelo
      ? aplicarTexto(modelo.texto, nome, { link: url })
      : url;

    // [R8, D-35] Primeiro tenta enviar sozinho pelo número oficial; sem envio
    // (texto em rascunho, freio, conversa não iniciada), fica o wa.me.
    if (
      link.tarefaId &&
      (await enviarTarefaAutomatica(link.tarefaId, { link: url })).enviado
    ) {
      return {
        ok: true,
        tarefaId: null,
        expiraEm: link.expiraEm,
        texto: mensagem,
        whatsapp: null,
        motivoSemWhatsapp: null,
        enviadoAutomatico: true,
      };
    }

    const telefone = tarefa?.mensagem.telefoneE164 ?? null;
    let whatsapp: string | null = null;
    let motivoSemWhatsapp: string | null = null;
    if (telefone) {
      const envio = await prepararEnvioTarefa({
        familiaId,
        telefoneE164: telefone,
        texto: mensagem,
        categoria: "operacional",
      });
      if (envio.ok) whatsapp = envio.link ?? null;
      else motivoSemWhatsapp = envio.motivo;
    } else {
      motivoSemWhatsapp =
        "A família não tem telefone de WhatsApp no cadastro. Copie o texto e envie pelo canal que ela usa.";
    }
    return {
      ok: true,
      tarefaId: link.tarefaId,
      expiraEm: link.expiraEm,
      texto: mensagem,
      whatsapp,
      motivoSemWhatsapp,
      enviadoAutomatico: false,
    };
  } catch (erro) {
    return { ok: false, erro: fraseErroPedido(erro, "gerar o link da ficha") };
  }
}

const esquemaRevisao = z.object({
  familiaId: z.uuid(),
  contratoId: z.uuid(),
  pacoteVersaoId: z.uuid(),
  formaPagamento: z.enum(["pix", "cartao"]),
  modelo: z.enum(["padrao", "gemelar", "extensao"]),
  condicoesEspeciais: z.string().max(2000),
  motivo: z.string().min(1).max(200),
});

/** Revisão do pedido pelo comercial (api.revisar_pedido_venda). Apaga a aprovação. */
export async function acaoRevisarPedido(
  _anterior: EstadoAcaoPedido,
  formulario: FormData,
): Promise<EstadoAcaoPedido> {
  await exigirSessao("/familias");
  const dados = esquemaRevisao.safeParse({
    familiaId: texto(formulario, "familiaId"),
    contratoId: texto(formulario, "contratoId"),
    pacoteVersaoId: texto(formulario, "pacoteVersaoId"),
    formaPagamento: texto(formulario, "formaPagamento"),
    modelo: texto(formulario, "modelo"),
    condicoesEspeciais: texto(formulario, "condicoesEspeciais"),
    motivo: texto(formulario, "motivo"),
  });
  if (!dados.success) {
    return {
      erro: texto(formulario, "motivo")
        ? "Confira os campos da revisão e tente de novo."
        : "Escreva o motivo da revisão, para ficar registrado.",
    };
  }
  const taxa = centavosDoCampo(texto(formulario, "taxa"));
  const desconto = centavosDoCampo(texto(formulario, "desconto"));
  if (taxa === "invalido" || desconto === "invalido") {
    return {
      erro: "Escreva os valores em reais, como 350 ou 350,00.",
    };
  }
  try {
    const { pedido } = await obterRepositorios();
    await pedido.revisar({
      contratoId: dados.data.contratoId,
      pacoteVersaoId: dados.data.pacoteVersaoId,
      formaPagamento: dados.data.formaPagamento,
      modelo: dados.data.modelo,
      taxaCentavos: taxa ?? 0,
      descontoCentavos: desconto,
      condicoesEspeciais: dados.data.condicoesEspeciais || null,
      motivo: dados.data.motivo,
    });
  } catch (erro) {
    return { erro: fraseErroPedido(erro, "salvar a revisão") };
  }
  revalidarPedido(dados.data.familiaId);
  return {
    sucesso:
      "Revisão salva. Confira o resumo e aprove para o contrato e o link de pagamento saírem.",
  };
}

const esquemaClausula = z.object({
  familiaId: z.uuid(),
  contratoId: z.uuid(),
  titulo: z.string().min(1).max(200),
  texto: z.string().max(20000),
  motivo: z.string().min(1).max(200),
});

/**
 * Troca o texto de uma cláusula só neste contrato (0065, só a diretoria).
 * Texto vazio ("Voltar ao texto do modelo") apaga a troca. Apaga a
 * aprovação: o pedido volta a pedir a diretoria.
 */
export async function acaoAlterarClausula(
  _anterior: EstadoAcaoPedido,
  formulario: FormData,
): Promise<EstadoAcaoPedido> {
  await exigirSessao("/familias");
  const voltar = texto(formulario, "voltar") === "1";
  const dados = esquemaClausula.safeParse({
    familiaId: texto(formulario, "familiaId"),
    contratoId: texto(formulario, "contratoId"),
    titulo: texto(formulario, "titulo"),
    texto: voltar ? "" : texto(formulario, "texto"),
    motivo: texto(formulario, "motivo"),
  });
  if (!dados.success) {
    return {
      erro: texto(formulario, "motivo")
        ? "Confira o texto da cláusula e tente de novo."
        : "Escreva o motivo da mudança, para ficar registrado.",
    };
  }
  try {
    const { pedido } = await obterRepositorios();
    await pedido.alterarClausula({
      contratoId: dados.data.contratoId,
      titulo: dados.data.titulo,
      texto: dados.data.texto || null,
      motivo: dados.data.motivo,
    });
  } catch (erro) {
    return { erro: fraseErroPedido(erro, "salvar a cláusula") };
  }
  revalidarPedido(dados.data.familiaId);
  return {
    sucesso: dados.data.texto
      ? "Cláusula trocada só neste contrato. O modelo continua como estava. Aprove de novo para o contrato sair."
      : "A cláusula voltou ao texto do modelo. Aprove de novo para o contrato sair.",
  };
}

const esquemaIds = z.object({ familiaId: z.uuid(), contratoId: z.uuid() });

/**
 * "Aprovar e enviar": aprova o pedido, gera o contrato, envia à Autentique,
 * gera a cobrança e pede o link à InfinitePay. Cada passo olha o estado
 * antes e é idempotente: depois de uma falha, tocar de novo continua de
 * onde parou, sem duplicar contrato, documento, cobrança ou link.
 */
export async function acaoAprovarEEnviar(
  familiaId: string,
  contratoId: string,
): Promise<EstadoAcaoPedido> {
  await exigirSessao("/familias");
  const ids = esquemaIds.safeParse({ familiaId, contratoId });
  if (!ids.success) return { erro: "Atualize a tela e tente de novo." };
  const { pedido } = await obterRepositorios();
  let passo = "aprovar o pedido";
  try {
    await pedido.aprovar(contratoId);

    let tela = await pedido.obter(familiaId);
    if (tela.contrato?.etapa === "pronto_para_gerar") {
      passo = "gerar o contrato";
      await gerarContrato(contratoId);
      tela = await pedido.obter(familiaId);
    }
    if (tela.contrato?.etapa === "gerado") {
      passo = "enviar o contrato";
      await enviarContratoParaAssinatura(contratoId);
      tela = await pedido.obter(familiaId);
    }
    if (tela.contrato?.etapa === "envio_em_andamento") {
      revalidarPedido(familiaId);
      return {
        erro: fraseErroPedido(
          { name: "ErroServicoContrato", codigo: "autentique_incerto" },
          passo,
        ),
      };
    }

    passo = "gerar a cobrança";
    const cobranca = await pedido.cobranca(contratoId);
    if (!cobranca.temLink && cobranca.status === "aberta") {
      passo = "gerar o link de pagamento";
      const link = await obterCobrador(await origemDoApp()).criarLink(cobranca);
      await pedido.registrarLink(cobranca.cobrancaId, link.url, link.slug);
    }
  } catch (erro) {
    revalidarPedido(familiaId);
    // Log do servidor (sem dado de família): a tela só mostra a frase geral.
    console.error(
      `acaoAprovarEEnviar: falhou em "${passo}": ${erro instanceof Error ? erro.message.slice(0, 400) : String(erro)}`,
    );
    if (erro instanceof Error && erro.name === "ErroIntegracaoNaoConfigurada") {
      return {
        erro: "A conexão com a InfinitePay ainda não foi configurada neste ambiente. O contrato saiu; o link de pagamento, não.",
      };
    }
    return { erro: fraseErroPedido(erro, passo) };
  }
  revalidarPedido(familiaId);
  return {
    sucesso:
      "Pedido aprovado. O contrato foi para a assinatura e o link de pagamento está na tarefa do comercial. A venda se realiza com o contrato assinado e o pagamento confirmado.",
  };
}
