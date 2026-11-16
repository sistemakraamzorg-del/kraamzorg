import type { Papel } from "@/lib/auth/papeis";
import type { Json } from "@/lib/db/types";
import { condicaoDaForma } from "@/modules/crm/pedido/calculo";
import { garantirDemonstracaoPermitida } from "../modo";
import { clausulasDoPedidoDoBanco } from "../mapeamento-contrato";
import type { PedidoRepositorio } from "../repositorios";
import type {
  CobrancaPedido,
  EstadoCivil,
  PedidoVenda,
} from "../tipos-contrato";
import { ROTULO_ESTADO_CIVIL } from "../tipos-contrato";
import type { AberturaFicha, DadosFicha } from "../tipos-venda";
import { PARAMETROS_CONTRATO } from "./contrato-fixtures";
import {
  cobrancaDemoPorContrato,
  criarCobranca,
  descricaoCobranca,
  etapaDe,
  gravarLink,
} from "./contrato";
import { obterLoja, type LojaDemonstracao } from "./loja";
import {
  contaDe,
  criarVendaDemonstracao,
  diaBrasilia,
  evento,
  freioPermite,
  gestante,
  obterLojaVenda,
  oportunidadeAberta,
  recusar,
  semPermissao,
  textoParametro,
  transicionar,
  vigenteHoje,
  type ContextoVendaDemonstracao,
  type ContratoDemo,
  type LojaVenda,
} from "./venda";
import { TAXAS_CIDADE } from "./venda-fixtures";

/**
 * Pedido de venda no modo demonstração (ficha, 0051): as mesmas regras de
 * api.gerar_link_ficha_pedido, api.pedido_venda, api.revisar_pedido_venda,
 * api.aprovar_pedido_venda, api.pedido_cobranca e api.pedido_registrar_link
 * sobre a loja em memória. A prova de regra continua sendo o pgTAP (051).
 */

const ESTADOS_CIVIS = Object.keys(ROTULO_ESTADO_CIVIL);
const ESTAGIOS_P1 = [
  "novo",
  "em_conversa_ia",
  "qualificado",
  "sessao_venda_agendada",
  "sessao_venda_realizada",
  "nutricao",
];
const DIA = 24 * 60 * 60 * 1000;

function pixDescontoPct(): number {
  const valor = PARAMETROS_CONTRATO.ficha_pedido as Record<string, Json>;
  return typeof valor?.pix_desconto_pct === "number"
    ? valor.pix_desconto_pct
    : 0;
}

function maxCaracteresClausula(): number {
  const valor = PARAMETROS_CONTRATO.contrato_clausulas as Record<string, Json>;
  return typeof valor?.max_caracteres === "number" ? valor.max_caracteres : 0;
}

function taxaDaFamilia(l: LojaDemonstracao, familiaId: string): number {
  const familia = l.familias.find((f) => f.id === familiaId);
  return familia ? (TAXAS_CIDADE[familia.cidade.id]?.taxaCentavos ?? 0) : 0;
}

function pacotesDaFicha(l: LojaDemonstracao, familiaId: string) {
  const taxa = taxaDaFamilia(l, familiaId);
  return vigenteHoje().map((p) => ({
    pacoteVersaoId: p.pacoteVersaoId,
    nome: p.nome,
    linha: p.linha,
    dias: p.dias,
    gemelar: p.gemelar,
    horasPorVisita: p.horasPorVisita,
    valorCentavos: p.valorCentavos,
    parcelasMaxSemJuros: p.parcelasMaxSemJuros,
    destaque: null,
    taxaCentavos: taxa,
  }));
}

/** O que public.formulario_contrato_abrir acrescenta quando o contrato nasceu da ficha. */
export function fichaDaAbertura(k: ContratoDemo): AberturaFicha | null {
  if (!k.ficha) return null;
  const l = obterLoja();
  const familia = l.familias.find((f) => f.id === k.familiaId);
  return {
    pacotes: pacotesDaFicha(l, k.familiaId),
    pixDescontoPct: pixDescontoPct(),
    pacoteVersaoId: k.pacoteVersaoId,
    formaPagamento: k.formaPagamento ?? null,
    gemelar: familia?.gemelar ?? false,
    dpp: familia?.dpp ?? null,
  };
}

/** A validação da ficha de public.formulario_contrato_enviar (códigos do banco). */
export function errosDaFicha(
  ficha: DadosFicha | null | undefined,
): Record<string, string> {
  const erros: Record<string, string> = {};
  if (!ficha) return { ficha: "obrigatorio" };
  if (!ESTADOS_CIVIS.includes(ficha.estadoCivil))
    erros["ficha.estado_civil"] = "invalido";
  const profissao = ficha.profissao?.trim() ?? "";
  if (profissao.length < 2 || profissao.length > 120)
    erros["ficha.profissao"] = "invalido";
  const hoje = Date.parse(diaBrasilia(new Date()));
  const dpp = Date.parse(ficha.dpp ?? "");
  if (Number.isNaN(dpp) || dpp < hoje - 60 * DIA || dpp > hoje + 300 * DIA)
    erros["ficha.dpp"] = "invalido";
  if (!vigenteHoje().some((p) => p.pacoteVersaoId === ficha.pacoteVersaoId))
    erros["ficha.pacote_versao_id"] = "invalido";
  if (ficha.formaPagamento !== "pix" && ficha.formaPagamento !== "cartao")
    erros["ficha.forma_pagamento"] = "invalido";
  return erros;
}

/** privado.ficha_aplicar: pacote, valor, taxa, desconto, parcelas, modelo e forma. */
function aplicarEscolha(
  l: LojaDemonstracao,
  k: ContratoDemo,
  pacoteVersaoId: string,
  forma: "pix" | "cartao",
) {
  const p = vigenteHoje().find((x) => x.pacoteVersaoId === pacoteVersaoId);
  if (!p) recusar("pacote_fora_de_vigencia");
  const c = condicaoDaForma(
    p.valorCentavos,
    forma,
    pixDescontoPct(),
    p.parcelasMaxSemJuros,
  );
  Object.assign(k, {
    pacoteVersaoId: p.pacoteVersaoId,
    valorCentavos: p.valorCentavos,
    taxaCentavos: taxaDaFamilia(l, k.familiaId),
    descontoCentavos: c.descontoCentavos,
    parcelas: c.parcelas,
    formaPagamento: forma,
    modelo:
      k.modelo === "extensao" ? "extensao" : p.gemelar ? "gemelar" : "padrao",
    aprovadoEm: null,
    aprovadoPor: null,
  });
}

/** O que o invólucro grava depois de a base receber o formulário. */
export function aplicarFicha(k: ContratoDemo, ficha: DadosFicha) {
  const l = obterLoja();
  const lv = obterLojaVenda();
  if (k.contratantePessoaId) {
    const d = lv.dadosContrato[k.contratantePessoaId];
    if (d) {
      d.estadoCivil = ficha.estadoCivil;
      d.profissao = ficha.profissao.trim();
    }
  }
  const familia = l.familias.find((f) => f.id === k.familiaId);
  if (familia) familia.dpp = ficha.dpp;
  aplicarEscolha(l, k, ficha.pacoteVersaoId, ficha.formaPagamento);
  for (const n of lv.notificacoes) {
    if (n.link === `/familias/${k.familiaId}/proposta`)
      n.link = `/familias/${k.familiaId}/pedido`;
  }
}

function contratoVivo(lv: LojaVenda, familiaId: string) {
  return (
    [...lv.contratos]
      .filter(
        (k) =>
          k.familiaId === familiaId &&
          k.status !== "cancelado" &&
          k.status !== "distrato",
      )
      .sort((a, b) => b.criadoEm.localeCompare(a.criadoEm))[0] ?? null
  );
}

function recebido(k: ContratoDemo) {
  return k.tokenHash === null && k.expiraEm !== null;
}

function mascararCpf(cpf: string | undefined): string | null {
  return cpf && cpf.length === 11
    ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**`
    : null;
}

function mascararEmail(email: string | null | undefined): string | null {
  if (!email) return null;
  return email.replace(/^(.).*(@.*)$/, "$1***$2");
}

export function criarPedidoDemonstracao(
  contexto: ContextoVendaDemonstracao,
): PedidoRepositorio {
  garantirDemonstracaoPermitida();
  const tem = (...papeis: Papel[]) =>
    papeis.some((p) => contexto.papeis.includes(p));

  function autorizar(): string {
    if (!contexto.usuarioId) semPermissao("sem sessão");
    if (!tem("comercial", "diretoria"))
      semPermissao("papel sem permissão (PRD 13)");
    if (contexto.aal !== "aal2") semPermissao("esta operação exige MFA (AAL2)");
    return contexto.usuarioId;
  }

  function contratoPorId(lv: LojaVenda, id: string): ContratoDemo {
    const k = lv.contratos.find((x) => x.id === id);
    if (!k) recusar("contrato_inexistente");
    return k;
  }

  function semFreio(l: LojaDemonstracao, familiaId: string) {
    const f = l.familias.find((x) => x.id === familiaId);
    if (!f || f.naoContatar || !freioPermite("operacional", f.estadoSensivel))
      recusar("familia_em_estado_sensivel");
  }

  return {
    async obter(familiaId) {
      autorizar();
      const l = obterLoja();
      const lv = obterLojaVenda();
      const f = l.familias.find((x) => x.id === familiaId);
      if (!f) recusar("familia_inexistente");
      const o = oportunidadeAberta(l, familiaId);
      const k = contratoVivo(lv, familiaId);
      const mae = k
        ? l.pessoas.find((p) => p.id === k.contratantePessoaId)
        : null;
      const pagador = k?.pagadorPessoaId
        ? l.pessoas.find((p) => p.id === k.pagadorPessoaId)
        : null;
      const d = mae ? lv.dadosContrato[mae.id] : undefined;
      const c = k ? cobrancaDemoPorContrato(k.id) : null;
      const taxa = TAXAS_CIDADE[f.cidade.id];
      const pedido: PedidoVenda = {
        familia: {
          id: f.id,
          nome: f.nome,
          dpp: f.dpp,
          gemelar: f.gemelar,
          estadoSensivel: f.estadoSensivel,
          naoContatar: f.naoContatar,
          cidade: {
            nome: f.cidade.nome,
            uf: f.cidade.uf,
            taxaCentavos: taxa?.taxaCentavos ?? 0,
          },
        },
        oportunidade: o
          ? {
              id: o.id,
              estagioP1: o.estagioP1,
              estagioP2: o.estagioP2,
              paraQuem: lv.propostas[o.id]?.paraQuem ?? null,
            }
          : null,
        pessoas: l.pessoas
          .filter((p) => p.familiaId === familiaId)
          .sort(
            (a, b) => Number(b.contatoPrincipal) - Number(a.contatoPrincipal),
          )
          .map((p) => ({ id: p.id, nome: p.nome, papel: p.papel })),
        contrato: k
          ? {
              id: k.id,
              status: k.status,
              etapa: etapaDe(k),
              ficha: k.ficha === true,
              modelo: k.modelo ?? null,
              formaPagamento: k.formaPagamento ?? null,
              condicoesEspeciais: k.condicoesEspeciais ?? null,
              pacoteVersaoId: k.pacoteVersaoId,
              conta: contaDe(k),
              aprovadoEm: k.aprovadoEm ?? null,
              aprovadoPorNome: k.aprovadoPor
                ? (l.usuarios.find((u) => u.id === k.aprovadoPor)?.nome ?? null)
                : null,
              formulario: {
                situacao: !k.tokenHash
                  ? k.expiraEm
                    ? "recebido"
                    : "nao_enviado"
                  : k.expiraEm && Date.parse(k.expiraEm) > Date.now()
                    ? "aguardando"
                    : "vencido",
                expiraEm: k.tokenHash ? k.expiraEm : null,
              },
              pdfGerado: Boolean(k.pdfPath),
              enviadoEm: k.enviadoEm ?? null,
              assinadoEm: k.assinadoEm ?? null,
            }
          : null,
        ficha:
          k && recebido(k) && mae
            ? {
                recebidaEm: k.expiraEm,
                contratante: {
                  nome: mae.nome,
                  email: mascararEmail(mae.email),
                  cpf: mascararCpf(d?.cpf),
                  estadoCivil: (d?.estadoCivil as EstadoCivil) ?? null,
                  profissao: d?.profissao ?? null,
                  cidade: d?.endereco.cidade ?? null,
                  uf: d?.endereco.uf ?? null,
                },
                pagador: pagador
                  ? { nome: pagador.nome, email: mascararEmail(pagador.email) }
                  : null,
              }
            : null,
        cobranca: c
          ? {
              id: c.id,
              status: c.status,
              valorCentavos: c.valorCentavos,
              temLink: c.linkPagamento !== null,
              pagoEm: c.pagoEm,
              metodo: c.metodo,
            }
          : null,
        pacotes: pacotesDaFicha(l, familiaId),
        pixDescontoPct: pixDescontoPct(),
        sensivel:
          f.naoContatar ||
          f.estadoSensivel === "bloqueio_total" ||
          f.estadoSensivel === "encerrado_sensivel",
      };
      return pedido;
    },

    async gerarLinkFicha(p) {
      const uid = autorizar();
      const l = obterLoja();
      const lv = obterLojaVenda();
      const o = l.oportunidades.find((x) => x.id === p.oportunidadeId);
      if (!o) recusar("oportunidade_inexistente");
      const aberto =
        o.estagioP2 === null
          ? ESTAGIOS_P1.includes(o.estagioP1 ?? "")
          : ["proposta_enviada", "em_negociacao", "ganho"].includes(
              o.estagioP2,
            );
      if (!aberto)
        recusar(
          "estagio_nao_permite_pedido",
          String(o.estagioP2 ?? o.estagioP1),
        );
      semFreio(l, o.familiaId);

      let mae = gestante(l, o.familiaId);
      if (!mae) {
        const nome = p.gestanteNome?.trim();
        if (!nome) recusar("sem_gestante");
        mae = {
          id: crypto.randomUUID(),
          familiaId: o.familiaId,
          papel: "mae",
          nome,
          telefoneE164: "",
          email: null,
          contatoPrincipal: !l.pessoas.some(
            (x) => x.familiaId === o.familiaId && x.contatoPrincipal,
          ),
        };
        l.pessoas.push(mae);
      }
      let pagador: string | null = null;
      if (p.paraQuem === "presente") {
        if (p.pagadorPessoaId) {
          if (p.pagadorPessoaId === mae.id) recusar("pagador_igual_gestante");
          pagador = p.pagadorPessoaId;
        } else if (p.pagadorNome?.trim()) {
          pagador = crypto.randomUUID();
          l.pessoas.push({
            id: pagador,
            familiaId: o.familiaId,
            papel: "presenteador",
            nome: p.pagadorNome.trim(),
            telefoneE164: "",
            email: null,
            contatoPrincipal: false,
          });
        } else recusar("presente_sem_pagador");
      }
      if (
        lv.contratos.some(
          (k) =>
            k.familiaId === o.familiaId &&
            !["rascunho", "aguardando_dados", "cancelado", "distrato"].includes(
              k.status,
            ),
        )
      )
        recusar("pedido_ja_em_andamento");

      const interesse = lv.propostas[o.id]?.planoInteressePacoteId ?? null;
      lv.propostas[o.id] = {
        condicaoId: null,
        descontoPct: 0,
        descontoMotivo: null,
        descontoAprovadoPor: null,
        paraQuem: p.paraQuem,
        pagadorPessoaId: pagador,
        planoInteressePacoteId: interesse,
      };

      const familia = l.familias.find((f) => f.id === o.familiaId)!;
      let k = [...lv.contratos]
        .reverse()
        .find(
          (x) =>
            x.familiaId === o.familiaId &&
            (x.status === "rascunho" || x.status === "aguardando_dados"),
        );
      if (!k) {
        const vigentes = vigenteHoje();
        const pacote =
          vigentes.find((x) => x.pacoteId === interesse) ??
          vigentes.find((x) => x.gemelar === familia.gemelar);
        if (!pacote) recusar("sem_pacote_vigente");
        const template = textoParametro("contrato_template_versao");
        if (!template) recusar("template_sem_versao");
        k = {
          id: crypto.randomUUID(),
          familiaId: o.familiaId,
          pacoteVersaoId: pacote.pacoteVersaoId,
          contratantePessoaId: mae.id,
          pagadorPessoaId: pagador,
          testemunhaPessoaId:
            l.pessoas.find(
              (x) => x.familiaId === o.familiaId && x.papel === "parceiro",
            )?.id ?? null,
          valorCentavos: pacote.valorCentavos,
          taxaCentavos: taxaDaFamilia(l, o.familiaId),
          descontoCentavos: 0,
          parcelas: 1,
          templateVersao: template,
          tokenHash: null,
          expiraEm: null,
          status: "rascunho",
          criadoEm: new Date().toISOString(),
          ficha: true,
          modelo: pacote.gemelar ? "gemelar" : "padrao",
        };
        lv.contratos.push(k);
      } else {
        Object.assign(k, {
          ficha: true,
          contratantePessoaId: mae.id,
          pagadorPessoaId: pagador,
          aprovadoEm: null,
          aprovadoPor: null,
        });
      }
      if (o.estagioP2 === null) transicionar(l, o.id, "p2", "ganho");
      void uid;
      const link = await criarVendaDemonstracao(contexto).gerarLinkFormulario(
        o.id,
      );
      evento(l, o.familiaId, "pedido", "Link da ficha de pedido gerado", {
        contrato_id: k.id,
      });
      return link;
    },

    async revisar(v) {
      autorizar();
      const l = obterLoja();
      const lv = obterLojaVenda();
      const k = contratoPorId(lv, v.contratoId);
      if (k.status !== "aguardando_dados" || !recebido(k))
        recusar("pedido_fora_de_revisao", k.status);
      if (cobrancaDemoPorContrato(k.id)) recusar("cobranca_ja_gerada");
      semFreio(l, k.familiaId);
      const p = vigenteHoje().find(
        (x) => x.pacoteVersaoId === v.pacoteVersaoId,
      );
      if (!p) recusar("pacote_fora_de_vigencia");
      if (v.taxaCentavos < 0) recusar("taxa_invalida");
      if (
        v.descontoCentavos !== null &&
        (v.descontoCentavos < 0 || v.descontoCentavos > p.valorCentavos)
      )
        recusar("desconto_invalido");
      const condicoes = v.condicoesEspeciais?.trim() || null;
      if (condicoes && condicoes.length > 2000) recusar("condicoes_longas");
      if (condicoes && /[—–]/.test(condicoes))
        recusar("condicoes_com_travessao");
      if (!v.motivo.trim()) recusar("revisao_sem_motivo");
      const c = condicaoDaForma(
        p.valorCentavos,
        v.formaPagamento,
        pixDescontoPct(),
        p.parcelasMaxSemJuros,
      );
      Object.assign(k, {
        pacoteVersaoId: p.pacoteVersaoId,
        valorCentavos: p.valorCentavos,
        formaPagamento: v.formaPagamento,
        parcelas: c.parcelas,
        modelo: v.modelo,
        taxaCentavos: v.taxaCentavos,
        descontoCentavos: v.descontoCentavos ?? c.descontoCentavos,
        condicoesEspeciais: condicoes,
        aprovadoEm: null,
        aprovadoPor: null,
      });
      evento(
        l,
        k.familiaId,
        "pedido",
        "Pedido de venda revisado pelo comercial",
        {
          contrato_id: k.id,
        },
      );
      return contaDe(k);
    },

    async aprovar(contratoId) {
      const uid = autorizar();
      const l = obterLoja();
      const lv = obterLojaVenda();
      const k = contratoPorId(lv, contratoId);
      if (k.aprovadoEm) return { jaAprovado: true };
      if (k.status !== "aguardando_dados" || !recebido(k))
        recusar("pedido_fora_de_revisao", k.status);
      if (!k.formaPagamento) recusar("pedido_sem_forma");
      semFreio(l, k.familiaId);
      // Espelho da 0056: fora da regra (desconto acima do da forma ou taxa
      // abaixo da tabela) só a diretoria aprova.
      const p = vigenteHoje().find(
        (x) => x.pacoteVersaoId === k.pacoteVersaoId,
      );
      const regra = condicaoDaForma(
        k.valorCentavos,
        k.formaPagamento,
        pixDescontoPct(),
        p?.parcelasMaxSemJuros ?? 1,
      );
      // [0065] Cláusula trocada caso a caso também.
      const fora =
        (k.descontoCentavos ?? 0) > regra.descontoCentavos ||
        (k.taxaCentavos ?? 0) < taxaDaFamilia(l, k.familiaId) ||
        Object.keys(k.clausulasAlteradas ?? {}).length > 0;
      if (fora && !tem("diretoria")) recusar("pedido_precisa_diretoria");
      k.aprovadoEm = new Date().toISOString();
      k.aprovadoPor = uid;
      evento(l, k.familiaId, "pedido", "Pedido de venda aprovado", {
        contrato_id: k.id,
      });
      return { jaAprovado: false };
    },

    async clausulas(contratoId) {
      autorizar();
      const l = obterLoja();
      const lv = obterLojaVenda();
      const k = contratoPorId(lv, contratoId);
      const o = oportunidadeAberta(l, k.familiaId);
      const pacote = vigenteHoje().find(
        (x) => x.pacoteVersaoId === k.pacoteVersaoId,
      );
      const modelo = PARAMETROS_CONTRATO.contrato_modelo as Record<
        string,
        Json
      >;
      // O mesmo jsonb de api.clausulas_do_pedido, lido pelo mesmo mapeamento.
      return clausulasDoPedidoDoBanco({
        contrato_id: k.id,
        modelo: k.modelo ?? (pacote?.gemelar ? "gemelar" : "padrao"),
        variante:
          o && lv.propostas[o.id]?.paraQuem === "presente"
            ? "presente"
            : "completa",
        condicoes_especiais: Boolean(k.condicoesEspeciais),
        versao: modelo.versao ?? null,
        clausulas: modelo.clausulas ?? [],
        alteradas: k.clausulasAlteradas ?? {},
        editavel:
          k.status === "aguardando_dados" &&
          recebido(k) &&
          !cobrancaDemoPorContrato(k.id),
        pode_alterar: tem("diretoria"),
        max_caracteres: maxCaracteresClausula(),
      });
    },

    async alterarClausula(a) {
      autorizar();
      if (!tem("diretoria")) semPermissao("papel sem permissão (PRD 13)");
      const l = obterLoja();
      const lv = obterLojaVenda();
      const k = contratoPorId(lv, a.contratoId);
      if (k.status !== "aguardando_dados" || !recebido(k))
        recusar("pedido_fora_de_revisao", k.status);
      if (cobrancaDemoPorContrato(k.id)) recusar("cobranca_ja_gerada");
      semFreio(l, k.familiaId);
      const titulo = a.titulo.trim();
      const modelo = PARAMETROS_CONTRATO.contrato_modelo as {
        clausulas?: { titulo?: string }[];
      };
      if (!(modelo.clausulas ?? []).some((c) => c.titulo === titulo))
        recusar("clausula_inexistente");
      const texto = a.texto?.trim() || null;
      if (texto && texto.length > maxCaracteresClausula())
        recusar("clausula_longa");
      if (texto && /[—–]/.test(texto)) recusar("clausula_com_travessao");
      if (!a.motivo.trim()) recusar("revisao_sem_motivo");
      const alteradas = { ...(k.clausulasAlteradas ?? {}) };
      if (texto) alteradas[titulo] = texto;
      else delete alteradas[titulo];
      Object.assign(k, {
        clausulasAlteradas: alteradas,
        aprovadoEm: null,
        aprovadoPor: null,
      });
      evento(
        l,
        k.familiaId,
        "pedido",
        texto
          ? "Cláusula do contrato alterada pela diretoria"
          : "Cláusula do contrato voltou ao texto do modelo",
        { contrato_id: k.id, clausula: titulo },
      );
    },

    async cobranca(contratoId): Promise<CobrancaPedido> {
      autorizar();
      const l = obterLoja();
      const lv = obterLojaVenda();
      const k = contratoPorId(lv, contratoId);
      if (!k.aprovadoEm) recusar("pedido_sem_aprovacao");
      const c = criarCobranca(l, lv, k);
      const pagador = l.pessoas.find(
        (p) => p.id === (k.pagadorPessoaId ?? k.contratantePessoaId),
      );
      const max =
        vigenteHoje().find((x) => x.pacoteVersaoId === k.pacoteVersaoId)
          ?.parcelasMaxSemJuros ?? k.parcelas;
      return {
        cobrancaId: c.id,
        contratoId: k.id,
        familiaId: k.familiaId,
        valorCentavos: c.valorCentavos,
        parcelas: k.parcelas,
        parcelasMax: max,
        acimaDoLimite: k.parcelas > max,
        descricao: descricaoCobranca(),
        cliente: {
          nome: pagador?.nome ?? "",
          email: pagador?.email ?? null,
          telefone: pagador?.telefoneE164 || null,
        },
        status: c.status,
        temLink: c.linkPagamento !== null,
      };
    },

    async registrarLink(cobrancaId, url, slug) {
      autorizar();
      const l = obterLoja();
      const lv = obterLojaVenda();
      const c = lv.cobrancas.find((x) => x.id === cobrancaId);
      const k = c ? lv.contratos.find((x) => x.id === c.contratoId) : null;
      if (!c || !k?.aprovadoEm) recusar("pedido_sem_aprovacao");
      gravarLink(l, lv, c, url, slug);
    },
  };
}
