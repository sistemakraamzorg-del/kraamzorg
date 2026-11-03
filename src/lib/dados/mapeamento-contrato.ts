import type { Json } from "@/lib/db/types";
import {
  clausulasDaVariante,
  textoDaClausula,
} from "@/lib/pdf/contrato-conteudo";
import type {
  ClausulasDoPedido,
  DadosKraamzorgContrato,
  ModeloContrato,
  TipoModeloContrato,
  TrechoModelo,
} from "./tipos-contrato";
import type { EnderecoFormulario } from "./tipos-venda";

/**
 * Leitura do jsonb do contrato (parametro.contrato_modelo,
 * parametro.contrato_kraamzorg e endereços) para os tipos da tela. Sem
 * dependência de servidor: a implementação real (supabase/contrato.ts) e a
 * demonstração leem o mesmo formato, o do banco.
 */

type Registro = Record<string, Json | undefined>;

function objeto(valor: unknown): Registro {
  return valor && typeof valor === "object" && !Array.isArray(valor)
    ? (valor as Registro)
    : {};
}
const texto = (v: Json | undefined): string | null =>
  typeof v === "string" ? v : null;
const lista = (v: Json | undefined): Json[] => (Array.isArray(v) ? v : []);

export function enderecoDoBanco(valor: Json | undefined): EnderecoFormulario {
  const e = objeto(valor);
  return {
    cep: texto(e.cep) ?? "",
    logradouro: texto(e.logradouro) ?? "",
    numero: texto(e.numero) ?? "",
    complemento: texto(e.complemento) ?? "",
    bairro: texto(e.bairro) ?? "",
    cidade: texto(e.cidade) ?? "",
    uf: texto(e.uf) ?? "",
  };
}

const MODELOS: TipoModeloContrato[] = ["padrao", "gemelar", "extensao"];

/** Trecho em texto puro ou {texto, modelos, condicoes_especiais}. */
function trechos(v: Json | undefined): TrechoModelo[] {
  return lista(v).flatMap((t) => {
    if (typeof t === "string") {
      return [{ texto: t, modelos: null, condicoesEspeciais: false }];
    }
    const x = objeto(t);
    const textoTrecho = texto(x.texto);
    if (textoTrecho === null) return [];
    const modelos = lista(x.modelos).filter(
      (m): m is TipoModeloContrato =>
        typeof m === "string" && (MODELOS as string[]).includes(m),
    );
    return [
      {
        texto: textoTrecho,
        modelos: modelos.length > 0 ? modelos : null,
        condicoesEspeciais: x.condicoes_especiais === true,
      },
    ];
  });
}

export function modeloDoBanco(valor: Json | undefined): ModeloContrato {
  const m = objeto(valor);
  const partes = objeto(m.partes);
  const v = objeto(m.valores);
  return {
    versao: texto(m.versao) ?? "",
    aprovado: m.aprovado === true,
    titulo: texto(m.titulo) ?? "",
    avisoRascunho: texto(m.aviso_rascunho),
    preambulo: texto(m.preambulo),
    profissional: texto(m.profissional) ?? "",
    partes: {
      contratada: texto(partes.contratada) ?? "",
      contratante: texto(partes.contratante) ?? "",
      pagador: texto(partes.pagador) ?? "",
      testemunha: texto(partes.testemunha) ?? "",
    },
    frentes: lista(m.frentes).filter((i): i is string => typeof i === "string"),
    valores: {
      pacote: texto(v.pacote) ?? "",
      desconto: texto(v.desconto) ?? "",
      taxa: texto(v.taxa) ?? "",
      total: texto(v.total) ?? "",
      forma: texto(v.forma) ?? "",
      formaUmaVez: texto(v.forma_uma_vez) ?? "",
      formaParcelada: texto(v.forma_parcelada) ?? "",
      formaPix: texto(v.forma_pix) ?? "",
      formaCartao: texto(v.forma_cartao) ?? "",
    },
    clausulas: lista(m.clausulas).map((c) => {
      const x = objeto(c);
      return {
        titulo: texto(x.titulo) ?? "",
        texto: texto(x.texto) ?? "",
        paragrafos: trechos(x.paragrafos),
        itens: trechos(x.itens),
        paragrafosFinais: trechos(x.paragrafos_finais),
        grupos: lista(x.grupos).map((g) => {
          const y = objeto(g);
          return {
            titulo: texto(y.titulo) ?? "",
            itens: lista(y.itens).filter(
              (i): i is string => typeof i === "string",
            ),
          };
        }),
        comFrentes: x.com_frentes === true,
        valores: x.valores === true,
        somentePresente: x.somente_presente === true,
      };
    }),
    assinaturas: texto(m.assinaturas) ?? "",
  };
}

export function kraamzorgDoBanco(
  valor: Json | undefined,
): DadosKraamzorgContrato {
  const k = objeto(valor);
  return {
    signatarioNome: texto(k.signatario_nome) ?? "",
    signatarioEmail: texto(k.signatario_email) ?? "",
    razaoSocial: texto(k.razao_social) ?? "",
    documento: texto(k.documento) ?? "",
    endereco: texto(k.endereco) ?? "",
    representanteNome: texto(k.representante_nome) ?? "",
    representanteDocumento: texto(k.representante_documento) ?? "",
  };
}

/** {título: texto} de contrato.clausulas_alteradas (0065); ignora o que não for texto. */
export function clausulasAlteradasDoBanco(
  valor: Json | undefined,
): Record<string, string> {
  return Object.fromEntries(
    Object.entries(objeto(valor)).filter(
      (e): e is [string, string] => typeof e[1] === "string",
    ),
  );
}

/**
 * api.clausulas_do_pedido para a tela: as cláusulas que a variante imprime,
 * com o corpo do modelo em texto corrido e o trocado neste contrato.
 */
export function clausulasDoPedidoDoBanco(valor: Json): ClausulasDoPedido {
  const r = objeto(valor);
  const modelo = modeloDoBanco({ clausulas: r.clausulas ?? [] });
  const tipo: TipoModeloContrato = MODELOS.includes(
    r.modelo as TipoModeloContrato,
  )
    ? (r.modelo as TipoModeloContrato)
    : "padrao";
  const alteradas = clausulasAlteradasDoBanco(r.alteradas);
  return {
    contratoId: String(r.contrato_id ?? ""),
    versaoModelo: texto(r.versao) ?? "",
    editavel: r.editavel === true,
    podeAlterar: r.pode_alterar === true,
    maxCaracteres: typeof r.max_caracteres === "number" ? r.max_caracteres : 0,
    clausulas: clausulasDaVariante(modelo, r.variante === "presente").map(
      (c) => ({
        titulo: c.titulo,
        textoModelo: textoDaClausula(
          c,
          modelo,
          tipo,
          r.condicoes_especiais === true,
        ),
        textoAlterado: alteradas[c.titulo] ?? null,
        comValores: c.valores === true,
      }),
    ),
  };
}
