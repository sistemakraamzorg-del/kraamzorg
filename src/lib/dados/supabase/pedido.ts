import "server-only";
import type { Json } from "@/lib/db/types";
import type { PedidoRepositorio } from "../repositorios";
import type { EstagioP2 } from "../tipos";
import type {
  CobrancaPedido,
  EstadoCivil,
  EtapaContrato,
  FormaPagamento,
  PedidoVenda,
  TipoModeloContrato,
} from "../tipos-contrato";
import { ROTULO_ESTADO_CIVIL } from "../tipos-contrato";
import { clausulasDoPedidoDoBanco } from "../mapeamento-contrato";
import { dadosLinkDoBanco } from "./cobranca";
import { exigir, type ContextoSupabase } from "./comum";
import { contaDoBanco } from "./venda";

/**
 * Pedido de venda na real (ficha, 0051): tudo pelas funções do schema api
 * (api.pedido_venda, api.gerar_link_ficha_pedido, api.revisar_pedido_venda,
 * api.aprovar_pedido_venda, api.pedido_cobranca, api.pedido_registrar_link),
 * com a sessão do usuário. Aqui só a tradução do jsonb para a tela.
 */

type Registro = Record<string, Json | undefined>;

function objeto(valor: unknown): Registro {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Registro)
    : {};
}
const texto = (v: Json | undefined): string | null =>
  typeof v === "string" ? v : null;
const numero = (v: Json | undefined): number =>
  typeof v === "number" ? v : Number(v ?? 0) || 0;
const lista = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : []);

const modeloDe = (v: Json | undefined): TipoModeloContrato | null =>
  v === "padrao" || v === "gemelar" || v === "extensao" ? v : null;
const formaDe = (v: Json | undefined): FormaPagamento | null =>
  v === "pix" || v === "cartao" ? v : null;
const estadoCivilDe = (v: Json | undefined): EstadoCivil | null =>
  typeof v === "string" && v in ROTULO_ESTADO_CIVIL ? (v as EstadoCivil) : null;

export function pedidoDoBanco(valor: Json): PedidoVenda {
  const r = objeto(valor);
  const f = objeto(r.familia);
  const cidade = r.familia && objeto(f).cidade ? objeto(f.cidade) : null;
  const o = r.oportunidade ? objeto(r.oportunidade) : null;
  const k = r.contrato ? objeto(r.contrato) : null;
  const fi = r.ficha ? objeto(r.ficha) : null;
  const c = r.cobranca ? objeto(r.cobranca) : null;
  return {
    familia: {
      id: String(f.id),
      nome: String(f.nome ?? ""),
      dpp: texto(f.dpp),
      gemelar: f.gemelar === true,
      estadoSensivel: (texto(f.estado_sensivel) ??
        "normal") as PedidoVenda["familia"]["estadoSensivel"],
      naoContatar: f.nao_contatar === true,
      cidade: cidade
        ? {
            nome: String(cidade.nome ?? ""),
            uf: String(cidade.uf ?? ""),
            taxaCentavos: numero(cidade.taxa_centavos),
          }
        : null,
    },
    oportunidade: o
      ? {
          id: String(o.id),
          estagioP1: texto(o.estagio_p1),
          estagioP2: texto(o.estagio_p2) as EstagioP2 | null,
          paraQuem: texto(o.para_quem),
        }
      : null,
    pessoas: lista(r.pessoas).map((p) => {
      const x = objeto(p);
      return {
        id: String(x.id),
        nome: String(x.nome ?? ""),
        papel: String(x.papel ?? ""),
      };
    }),
    contrato: k
      ? {
          id: String(k.id),
          status: String(k.status),
          etapa: String(k.etapa) as EtapaContrato,
          ficha: k.ficha === true,
          modelo: modeloDe(k.modelo),
          formaPagamento: formaDe(k.forma_pagamento),
          condicoesEspeciais: texto(k.condicoes_especiais),
          pacoteVersaoId: String(k.pacote_versao_id),
          conta: contaDoBanco(k.conta),
          aprovadoEm: texto(k.aprovado_em),
          aprovadoPorNome: texto(k.aprovado_por_nome),
          formulario: {
            situacao: String(objeto(k.formulario).situacao ?? "nao_enviado"),
            expiraEm: texto(objeto(k.formulario).expira_em),
          },
          pdfGerado: k.pdf_gerado === true,
          enviadoEm: texto(k.enviado_em),
          assinadoEm: texto(k.assinado_em),
        }
      : null,
    ficha: fi
      ? {
          recebidaEm: texto(fi.recebida_em),
          contratante: {
            nome: String(objeto(fi.contratante).nome ?? ""),
            email: texto(objeto(fi.contratante).email),
            cpf: texto(objeto(fi.contratante).cpf),
            estadoCivil: estadoCivilDe(objeto(fi.contratante).estado_civil),
            profissao: texto(objeto(fi.contratante).profissao),
            cidade: texto(objeto(fi.contratante).cidade),
            uf: texto(objeto(fi.contratante).uf),
          },
          pagador: fi.pagador
            ? {
                nome: String(objeto(fi.pagador).nome ?? ""),
                email: texto(objeto(fi.pagador).email),
              }
            : null,
        }
      : null,
    cobranca: c
      ? {
          id: String(c.id),
          status: String(c.status),
          valorCentavos: numero(c.valor_centavos),
          temLink: c.tem_link === true,
          pagoEm: texto(c.pago_em),
          metodo: texto(c.metodo),
        }
      : null,
    pacotes: lista(r.pacotes).map((p) => {
      const x = objeto(p);
      return {
        pacoteVersaoId: String(x.pacote_versao_id),
        nome: String(x.nome ?? ""),
        dias: numero(x.dias),
        gemelar: x.gemelar === true,
        horasPorVisita: numero(x.horas_por_visita),
        valorCentavos: numero(x.valor_centavos),
        parcelasMaxSemJuros: numero(x.parcelas_max_sem_juros) || 1,
        taxaCentavos: numero(x.taxa_centavos),
      };
    }),
    pixDescontoPct: numero(r.pix_desconto_pct),
    sensivel: r.sensivel === true,
  };
}

export function cobrancaPedidoDoBanco(valor: Json): CobrancaPedido {
  const x = objeto(valor);
  return {
    ...dadosLinkDoBanco(valor),
    status: String(x.status ?? "aberta"),
    temLink: x.tem_link === true,
  };
}

export function criarPedidoSupabase(
  contexto: ContextoSupabase,
): PedidoRepositorio {
  const api = () => contexto.cliente.schema("api");
  return {
    async obter(familiaId) {
      return pedidoDoBanco(
        exigir(
          await api().rpc("pedido_venda", { familia_id: familiaId }),
          "api.pedido_venda",
        ),
      );
    },
    async gerarLinkFicha(p) {
      const r = objeto(
        exigir(
          await api().rpc("gerar_link_ficha_pedido", {
            oportunidade_id: p.oportunidadeId,
            para_quem: p.paraQuem,
            pagador_pessoa_id: p.pagadorPessoaId ?? undefined,
            pagador_nome: p.pagadorNome ?? undefined,
            gestante_nome: p.gestanteNome ?? undefined,
          }),
          "api.gerar_link_ficha_pedido",
        ),
      );
      return {
        token: String(r.token),
        expiraEm: String(r.expira_em),
        contratoId: String(r.contrato_id),
        tarefaId: texto(r.tarefa_id),
        estagioP2: texto(r.estagio_p2) as EstagioP2 | null,
      };
    },
    async revisar(v) {
      const r = objeto(
        exigir(
          await api().rpc("revisar_pedido_venda", {
            contrato_id: v.contratoId,
            pacote_versao_id: v.pacoteVersaoId,
            forma_pagamento: v.formaPagamento,
            modelo: v.modelo,
            taxa_deslocamento_centavos: v.taxaCentavos,
            desconto_centavos: v.descontoCentavos,
            condicoes_especiais: v.condicoesEspeciais,
            motivo: v.motivo,
          }),
          "api.revisar_pedido_venda",
        ),
      );
      return contaDoBanco(r.conta);
    },
    async aprovar(contratoId) {
      const r = objeto(
        exigir(
          await api().rpc("aprovar_pedido_venda", { contrato_id: contratoId }),
          "api.aprovar_pedido_venda",
        ),
      );
      return { jaAprovado: r.ja_aprovado === true };
    },
    async clausulas(contratoId) {
      return clausulasDoPedidoDoBanco(
        exigir(
          await api().rpc("clausulas_do_pedido", { contrato_id: contratoId }),
          "api.clausulas_do_pedido",
        ),
      );
    },
    async alterarClausula(a) {
      exigir(
        await api().rpc("alterar_clausula_pedido", {
          contrato_id: a.contratoId,
          clausula: a.titulo,
          texto: a.texto ?? "",
          motivo: a.motivo,
        }),
        "api.alterar_clausula_pedido",
      );
    },
    async cobranca(contratoId) {
      return cobrancaPedidoDoBanco(
        exigir(
          await api().rpc("pedido_cobranca", { contrato_id: contratoId }),
          "api.pedido_cobranca",
        ),
      );
    },
    async registrarLink(cobrancaId, url, slug) {
      exigir(
        await api().rpc("pedido_registrar_link", {
          cobranca_id: cobrancaId,
          url,
          slug: slug ?? undefined,
        }),
        "api.pedido_registrar_link",
      );
    },
  };
}
