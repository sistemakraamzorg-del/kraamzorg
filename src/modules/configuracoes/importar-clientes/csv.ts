import { ROTULO_ESTAGIO_P2 } from "@/modules/crm/pipeline/estagios";
import type { EstagioP2 } from "@/lib/dados/tipos";
import { formatarMoeda } from "@/lib/formatacao/moeda";
import { reaisParaCentavos } from "@/modules/financeiro/cobrancas/valor";
import doc1 from "../../../../supabase/dados/instrumentos/doc1.json";

/**
 * Planilha das clientes que já assinaram fora do sistema (0161, 0164, 0168):
 * colunas nome, telefone, dpp, etapa e, opcionais, data_nascimento,
 * data_alta, enfermeira e, juntas, primeira_visita, dias_atendimento e
 * periodo_visitas (visitas de quem já teve alta, 0168) e, da venda (0169),
 * valor, data_venda, pacote e forma_pagamento e, da entrevista pré-natal já
 * feita (0170), data_entrevista, dpp_ficha, maternidade e tipo_de_parto. Separador vírgula ou ponto e vírgula. O banco
 * (api.importar_cliente_legado) valida de novo (e é ele que acha a
 * enfermeira pelo nome ou e-mail); aqui é para a prévia dizer o problema de
 * cada linha antes de confirmar.
 */

/** Mesma lista da 0164: depois da assinatura, até o atendimento liberado. */
export const ETAPAS_IMPORTACAO = [
  "assinado",
  "pagamento_confirmado",
  "nota_fiscal_emitida",
  "aguardando_consulta_prenatal",
  "consulta_prenatal_agendada",
  "consulta_realizada",
  "enfermeira_designada",
  "aguardando_nascimento",
  "bebe_nasceu",
  "aguardando_alta",
  "atendimento_liberado",
] as const satisfies readonly EstagioP2[];

/** Etapas que pedem a data do nascimento (0164). */
const PEDEM_NASCIMENTO: readonly EstagioP2[] = [
  "bebe_nasceu",
  "aguardando_alta",
  "atendimento_liberado",
];
/** Etapas em que a data do nascimento cabe (enfermeira designada: antes ou depois do parto). */
const ACEITAM_NASCIMENTO: readonly EstagioP2[] = [
  "enfermeira_designada",
  ...PEDEM_NASCIMENTO,
];

export interface LinhaCliente {
  linha: number;
  nome: string;
  telefoneE164: string;
  dpp: string;
  etapa: EstagioP2;
  dataNascimento: string | null;
  dataAlta: string | null;
  enfermeira: string | null;
  /** 0168: só em Atendimento liberado; as três juntas ou nenhuma */
  primeiraVisita: string | null;
  diasAtendimento: number | null;
  periodoVisitas: "manha" | "tarde" | null;
  /** 0169: venda. Valor e data juntos; sem eles o contrato entra com 0 e hoje */
  valorCentavos: number | null;
  dataVenda: string | null;
  /** nome exato do pacote; obrigatório quando a planilha tem a coluna */
  pacote: string | null;
  formaPagamento: "pix" | "cartao" | null;
  parcelas: number;
  /** 0170: entrevista pré-natal já feita (DOC 1, bloco B); as quatro juntas ou nenhuma */
  dataEntrevista: string | null;
  dppFicha: string | null;
  maternidade: string | null;
  /** valor da opção do DOC 1 (vaginal ou cesarea) */
  tipoDeParto: string | null;
  /** a linha entra, mas a prévia avisa (ex.: visitas que não serão criadas) */
  aviso: string | null;
}

export interface LeituraCsv {
  linhas: LinhaCliente[];
  erros: { linha: number; motivo: string }[];
}

const simples = (t: string) =>
  t
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();

const ETAPA_POR_NOME = new Map<string, EstagioP2>(
  ETAPAS_IMPORTACAO.flatMap((e) => [
    [simples(e), e],
    [simples(e.replaceAll("_", " ")), e],
    [simples(ROTULO_ESTAGIO_P2[e]), e],
  ]),
);

const NOMES_ETAPAS = ETAPAS_IMPORTACAO.map((e) => ROTULO_ESTAGIO_P2[e]).join(
  ", ",
);

function telefone(bruto: string): string | null {
  const digitos = bruto.replace(/\D/g, "");
  const e164 = bruto.trim().startsWith("+")
    ? `+${digitos}`
    : digitos.length === 10 || digitos.length === 11
      ? `+55${digitos}`
      : `+${digitos}`;
  return /^\+[1-9]\d{9,14}$/.test(e164) &&
    (!e164.startsWith("+55") || e164.length >= 13)
    ? e164
    : null;
}

/** Meia-noite UTC do dia de hoje em Brasília (o banco usa privado.op_hoje). */
const FMT_SP = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
});
const hojeSp = (agora: Date) => Date.parse(FMT_SP.format(agora));
const diasDesde = (iso: string, hoje: number) =>
  (Date.parse(iso) - hoje) / 86_400_000;

function data(
  bruto: string,
  hoje: number,
  [min, max]: [number, number] = [-60, 300],
): string | null {
  const t = bruto.trim();
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t);
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t);
  const [a, m, d] = br
    ? [Number(br[3]), Number(br[2]), Number(br[1])]
    : iso
      ? [Number(iso[1]), Number(iso[2]), Number(iso[3])]
      : [0, 0, 0];
  const dt = new Date(Date.UTC(a, m - 1, d));
  if (!a || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return null;
  const iso10 = dt.toISOString().slice(0, 10);
  const dias = diasDesde(iso10, hoje);
  if (dias < min || dias > max) return null;
  return iso10;
}

/** Divide uma linha em ; ou , respeitando "campo, com vírgula" e "" como aspa. */
function colunas(linha: string): string[] {
  const r: string[] = [];
  let atual = "";
  let dentro = false;
  for (let i = 0; i < linha.length; i++) {
    const c = linha[i]!;
    if (c === '"') {
      if (dentro && linha[i + 1] === '"') {
        atual += '"';
        i++;
      } else dentro = !dentro;
    } else if (!dentro && (c === ";" || c === ",")) {
      r.push(atual.trim());
      atual = "";
    } else atual += c;
  }
  r.push(atual.trim());
  return r;
}

/** Teto do integer do banco (contrato.valor_centavos). */
const MAX_CENTAVOS = 2_147_483_647;
/** Teto de parcelas aceito pelo banco (0169). */
export const MAX_PARCELAS = 12;

/** forma_pagamento: pix = pix e 1; Nx = cartão e N (1 a 12); vazio = null e 1. */
export function lerFormaPagamento(
  bruto: string,
): { forma: "pix" | "cartao" | null; parcelas: number } | null {
  const t = simples(bruto).replace(/\s+/g, "");
  if (!t) return { forma: null, parcelas: 1 };
  if (t === "pix") return { forma: "pix", parcelas: 1 };
  const m = /^(\d{1,2})x$/.exec(t);
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= MAX_PARCELAS ? { forma: "cartao", parcelas: n } : null;
}

/** Valor em reais (4.200,00, 4200, R$ 3.990) para centavos, por dígitos. Zero, fração de centavo e estouro: null. */
export function lerValor(bruto: string): number | null {
  const c = reaisParaCentavos(bruto);
  return c !== null && c <= MAX_CENTAVOS ? c : null;
}

/** Opções de tipo_de_parto_esperado lidas do DOC 1 aprovado (bloco B), nunca escritas aqui. */
export const OPCOES_PARTO: readonly { valor: string; rotulo: string }[] =
  (
    doc1.blocos
      .find((b) => b.id === "B")
      ?.campos.find((c) => c.id === "tipo_de_parto_esperado") as
      { opcoes?: { valor: string; rotulo: string }[] } | undefined
  )?.opcoes ?? [];

/** "Cesárea", "cesarea", "Vaginal": o valor da opção do DOC 1, ou null. */
export function lerTipoDeParto(bruto: string): string | null {
  const t = simples(bruto);
  return (
    OPCOES_PARTO.find((o) => simples(o.valor) === t || simples(o.rotulo) === t)
      ?.valor ?? null
  );
}

/** Etapas em que a consulta pré-natal já aconteceu (0170). */
const ACEITAM_CONSULTA: readonly EstagioP2[] = [
  "consulta_realizada",
  "enfermeira_designada",
  "aguardando_nascimento",
  ...PEDEM_NASCIMENTO,
];

/** A ficha que a importação grava (0170): o formato {bloco: {campo}} que o app lê. */
export function fichaImportada(l: LinhaCliente) {
  return l.dataEntrevista
    ? {
        B: {
          data_da_entrevista: l.dataEntrevista,
          data_provavel_do_parto: l.dppFicha,
          local_maternidade: l.maternidade,
          tipo_de_parto_esperado: l.tipoDeParto,
        },
      }
    : null;
}

const PERIODOS = new Map<string, "manha" | "tarde">([
  ["manha", "manha"],
  ["tarde", "tarde"],
]);

/** Avisos da prévia (0168): a linha entra, sem as visitas ou sem as colunas. */
export const AVISO_SEM_VISITAS =
  "Entra sem visitas: sem primeira_visita, dias_atendimento e periodo_visitas, as visitas da enfermeira NÃO serão criadas. Ela só registra chegada em visita marcada.";
export const AVISO_VISITAS_IGNORADAS =
  "Sem alta: primeira_visita, dias_atendimento e periodo_visitas são ignorados. As visitas nascem quando a alta for registrada pela tela.";

/**
 * @param diasPacotes dias dos pacotes ativos com preço vigente (a tela passa;
 * sem a lista, quem confere é o banco).
 */
export function lerCsvClientes(
  texto: string,
  hoje: Date = new Date(),
  diasPacotes?: readonly number[],
): LeituraCsv {
  const linhasBrutas = texto.replace(/^\uFEFF/, "").split(/\r?\n/);
  const cabecalho = colunas(linhasBrutas[0] ?? "").map(simples);
  const ordem = ["nome", "telefone", "dpp", "etapa"].map((c) =>
    cabecalho.indexOf(c),
  );
  if (ordem.some((i) => i < 0)) {
    return {
      linhas: [],
      erros: [
        {
          linha: 1,
          motivo:
            "A primeira linha precisa ter as colunas nome, telefone, dpp, etapa.",
        },
      ],
    };
  }
  const [iNome, iTel, iDpp, iEtapa] = ordem as [number, number, number, number];
  const [
    iNasc,
    iAlta,
    iEnf,
    iPrim,
    iDias,
    iPer,
    iValor,
    iVenda,
    iPac,
    iForma,
    iEnt,
    iDppF,
    iMat,
    iTipo,
  ] = [
    "data_nascimento",
    "data_alta",
    "enfermeira",
    "primeira_visita",
    "dias_atendimento",
    "periodo_visitas",
    "valor",
    "data_venda",
    "pacote",
    "forma_pagamento",
    "data_entrevista",
    "dpp_ficha",
    "maternidade",
    "tipo_de_parto",
  ].map((c) => cabecalho.indexOf(c)) as number[] as [
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
    number,
  ];
  // 0169: planilha com a coluna pacote exige o pacote em toda linha (nunca o mais barato)
  const exigePacote = iPac >= 0;
  const listaDias = diasPacotes?.length
    ? [...new Set(diasPacotes)].sort((a, b) => a - b).join(" ou ")
    : null;
  const dia = hojeSp(hoje);
  const vistos = new Set<string>();
  const r: LeituraCsv = { linhas: [], erros: [] };

  linhasBrutas.slice(1).forEach((bruta, i) => {
    const linha = i + 2;
    if (!bruta.trim()) return;
    const col = colunas(bruta);
    const nome = col[iNome] ?? "";
    const tel = telefone(col[iTel] ?? "");
    const etapa = ETAPA_POR_NOME.get(simples(col[iEtapa] ?? ""));
    const brutoNasc = (col[iNasc] ?? "").trim();
    const brutoAlta = (col[iAlta] ?? "").trim();
    const enfermeira = (col[iEnf] ?? "").trim() || null;
    const brutoPrim = (col[iPrim] ?? "").trim();
    const brutoDias = (col[iDias] ?? "").trim();
    const brutoPer = (col[iPer] ?? "").trim();
    const brutoValor = (col[iValor] ?? "").trim();
    const brutoVenda = (col[iVenda] ?? "").trim();
    const pacote = (col[iPac] ?? "").trim() || null;
    const valor = brutoValor ? lerValor(brutoValor) : null;
    const venda = brutoVenda ? data(brutoVenda, dia, [-Infinity, 0]) : null;
    const pagamento = lerFormaPagamento(col[iForma] ?? "");
    const brutoEnt = (col[iEnt] ?? "").trim();
    const brutoDppF = (col[iDppF] ?? "").trim();
    const maternidade = (col[iMat] ?? "").trim() || null;
    const brutoTipo = (col[iTipo] ?? "").trim();
    const entrevista = brutoEnt ? data(brutoEnt, dia, [-Infinity, 0]) : null;
    const dppFicha = brutoDppF
      ? data(brutoDppF, dia, [-Infinity, Infinity])
      : null;
    const tipoDeParto = brutoTipo ? lerTipoDeParto(brutoTipo) : null;
    const temVisitas = !!(brutoPrim || brutoDias || brutoPer);
    const visitasCompletas = !!(brutoPrim && brutoDias && brutoPer);
    const dias = /^\d{1,2}$/.test(brutoDias) ? Number(brutoDias) : null;
    const periodo = PERIODOS.get(simples(brutoPer)) ?? null;
    // mesmas regras do banco: nascimento e alta não ficam no futuro
    const nasc = brutoNasc ? data(brutoNasc, dia, [-90, 0]) : null;
    const alta = brutoAlta ? data(brutoAlta, dia, [-90, 0]) : null;
    // DPP: 60 dias atrás a 300 à frente; com nascimento, até 60 dias antes dele
    const dpp = data(col[iDpp] ?? "", dia, [
      Math.min(-60, nasc ? diasDesde(nasc, dia) - 60 : -60),
      300,
    ]);
    // 0168: visitas de quem já teve alta. Fora de Atendimento liberado, ignoradas (com aviso)
    const comAlta = etapa === "atendimento_liberado";
    const prim = comAlta && brutoPrim ? data(brutoPrim, dia, [-90, 30]) : null;
    const motivoVisitas = (): string | null => {
      if (!comAlta || !temVisitas) return null;
      if (!visitasCompletas)
        return "As colunas primeira_visita, dias_atendimento e periodo_visitas vão juntas: preencha as três ou deixe as três vazias.";
      if (!prim) return "Data da primeira visita inválida. Use dia/mês/ano.";
      if (alta && prim < alta) return "A primeira visita está antes da alta.";
      if (alta && diasDesde(prim, Date.parse(alta)) > 30)
        return "A primeira visita está mais de 30 dias depois da alta. Confira a data.";
      if (dias === null || (diasPacotes?.length && !diasPacotes.includes(dias)))
        return listaDias
          ? `Dias de atendimento: use ${listaDias}, os dias dos pacotes ativos.`
          : "Dias de atendimento: use os dias de um pacote ativo (ex.: 6 ou 12).";
      if (!periodo) return 'Período das visitas: use "manhã" ou "tarde".';
      if (!enfermeira)
        return "As visitas são da enfermeira: preencha a coluna enfermeira ou deixe as colunas das visitas vazias.";
      return null;
    };
    // 0170: as mesmas recusas do banco, antes de confirmar
    const motivoPrenatal = (): string | null => {
      const algum = !!(brutoEnt || brutoDppF || maternidade || brutoTipo);
      if (!algum) return null;
      if (!(brutoEnt && brutoDppF && maternidade && brutoTipo))
        return "As colunas data_entrevista, dpp_ficha, maternidade e tipo_de_parto vão juntas: preencha as quatro ou deixe as quatro vazias.";
      if (!entrevista)
        return "Data da entrevista inválida. Use dia/mês/ano, até hoje.";
      if (!dppFicha) return "DPP da ficha inválida. Use dia/mês/ano.";
      if (!tipoDeParto)
        return `Tipo de parto: use ${OPCOES_PARTO.map((o) => o.rotulo).join(" ou ")}.`;
      if (!ACEITAM_CONSULTA.includes(etapa!))
        return `Consulta pré-natal feita, mas a etapa é "${ROTULO_ESTAGIO_P2[etapa!]}". Use Consulta realizada ou uma etapa depois dela.`;
      if (dppFicha !== dpp)
        return "A DPP da ficha é diferente da DPP da linha. Confira qual vale antes de importar.";
      return null;
    };
    const motivo = !nome
      ? "Falta o nome."
      : nome.length > 120
        ? "Nome longo demais (até 120 letras)."
        : !tel
          ? "Telefone não parece um número válido. Use DDD e número, por exemplo (11) 91234-5678."
          : !dpp
            ? "Data da DPP inválida. Use dia/mês/ano, por exemplo 15/02/2027, de até 2 meses atrás a 10 meses à frente."
            : !etapa
              ? `Etapa desconhecida. Use uma destas: ${NOMES_ETAPAS}.`
              : brutoNasc && !nasc
                ? "Data do nascimento inválida. Use dia/mês/ano, de hoje até 3 meses atrás."
                : brutoAlta && !alta
                  ? "Data da alta inválida. Use dia/mês/ano, de hoje até 3 meses atrás."
                  : !nasc && PEDEM_NASCIMENTO.includes(etapa)
                    ? `A etapa "${ROTULO_ESTAGIO_P2[etapa]}" pede a data do nascimento (coluna data_nascimento).`
                    : nasc && !ACEITAM_NASCIMENTO.includes(etapa)
                      ? `O bebê já nasceu, mas a etapa é "${ROTULO_ESTAGIO_P2[etapa]}". Use Bebê nasceu, Aguardando alta ou Atendimento liberado.`
                      : !alta && etapa === "atendimento_liberado"
                        ? 'A etapa "Atendimento liberado" pede a data da alta (coluna data_alta).'
                        : alta && etapa !== "atendimento_liberado"
                          ? 'Data da alta só entra com a etapa "Atendimento liberado".'
                          : alta && nasc && alta < nasc
                            ? "A alta está antes do nascimento."
                            : enfermeira && etapa === "assinado"
                              ? "Enfermeira só entra depois do pagamento: mude a etapa ou tire a enfermeira."
                              : vistos.has(tel)
                                ? "Telefone repetido nesta planilha."
                                : (motivoVisitas() ??
                                  motivoVenda({
                                    brutoValor,
                                    valor,
                                    brutoVenda,
                                    venda,
                                    pagamento,
                                    pacote,
                                    exigePacote,
                                  }) ??
                                  motivoPrenatal());
    if (motivo) {
      r.erros.push({ linha, motivo });
      return;
    }
    vistos.add(tel!);
    r.linhas.push({
      linha,
      nome,
      telefoneE164: tel!,
      dpp: dpp!,
      etapa: etapa!,
      dataNascimento: nasc,
      dataAlta: alta,
      enfermeira,
      primeiraVisita: comAlta && visitasCompletas ? prim : null,
      diasAtendimento: comAlta && visitasCompletas ? dias : null,
      periodoVisitas: comAlta && visitasCompletas ? periodo : null,
      valorCentavos: valor,
      dataVenda: venda,
      pacote,
      formaPagamento: pagamento!.forma,
      parcelas: pagamento!.parcelas,
      dataEntrevista: entrevista,
      dppFicha,
      maternidade,
      tipoDeParto,
      aviso: comAlta
        ? visitasCompletas
          ? null
          : AVISO_SEM_VISITAS
        : temVisitas
          ? AVISO_VISITAS_IGNORADAS
          : null,
    });
  });
  return r;
}

/** 0169: as mesmas regras de venda do banco, com a frase para a prévia. */
function motivoVenda(v: {
  brutoValor: string;
  valor: number | null;
  brutoVenda: string;
  venda: string | null;
  pagamento: ReturnType<typeof lerFormaPagamento>;
  pacote: string | null;
  exigePacote: boolean;
}): string | null {
  if (v.brutoValor && v.valor === null)
    return "Valor inválido. Use reais maior que zero, com até duas casas, por exemplo 4.200,00 ou 4200.";
  if (v.brutoVenda && !v.venda)
    return "Data da venda inválida. Use dia/mês/ano, até hoje.";
  if ((v.valor === null) !== (v.venda === null))
    return "Valor e data_venda vão juntos: preencha os dois ou deixe os dois vazios.";
  if (!v.pagamento)
    return `Forma de pagamento: use pix, ou o número de parcelas do cartão com x (de 1x a ${MAX_PARCELAS}x), ou deixe vazio.`;
  if (v.pagamento.forma && v.valor === null)
    return "Forma de pagamento sem valor: preencha valor e data_venda.";
  if (v.exigePacote && !v.pacote)
    return "Esta planilha tem a coluna pacote: preencha o nome do pacote (o sistema não escolhe o mais barato).";
  return null;
}

/** 0169: o que a prévia do banco (api.previa_pacote_legado) devolve quando acha a versão. */
export interface PacoteResolvido {
  pacote_versao_id: string;
  nome: string;
  dias: number;
  vigencia_inicio: string;
  vigencia_fim: string | null;
  valor_centavos: number;
  parcelas_max_sem_juros: number;
  escolha: "nome" | "mais_barato";
}

/** Argumentos da prévia: os mesmos que a gravação usa para achar o pacote. */
export function argumentosPrevia(l: LinhaCliente) {
  return {
    p_pacote: l.pacote ?? undefined,
    p_dias: l.diasAtendimento ?? undefined,
    p_data_venda: l.dataVenda ?? undefined,
  };
}

/** Argumentos de api.importar_cliente_legado (0169), com a versão mostrada na prévia. */
export function argumentosImportacao(l: LinhaCliente, versaoEsperada: string) {
  return {
    nome: l.nome,
    telefone_e164: l.telefoneE164,
    dpp: l.dpp,
    etapa: l.etapa,
    data_nascimento: l.dataNascimento ?? undefined,
    data_alta: l.dataAlta ?? undefined,
    enfermeira: l.enfermeira ?? undefined,
    primeira_visita: l.primeiraVisita ?? undefined,
    dias_atendimento: l.diasAtendimento ?? undefined,
    periodo_visitas: l.periodoVisitas ?? undefined,
    p_valor_centavos: l.valorCentavos ?? undefined,
    p_data_venda: l.dataVenda ?? undefined,
    p_pacote: l.pacote ?? undefined,
    p_forma_pagamento: l.formaPagamento ?? undefined,
    p_parcelas: l.parcelas,
    p_versao_esperada: versaoEsperada,
    p_data_entrevista: l.dataEntrevista ?? undefined,
    p_dpp_ficha: l.dppFicha ?? undefined,
    p_maternidade: l.maternidade ?? undefined,
    p_tipo_de_parto: l.tipoDeParto ?? undefined,
  };
}

/** Alertas da prévia da venda: a linha entra, mas alguém confere. */
export function alertasVenda(l: LinhaCliente, p: PacoteResolvido): string[] {
  const a: string[] = [];
  if (p.escolha === "mais_barato")
    a.push(
      `Sem pacote na planilha: entra no ${p.nome}, o mais barato vigente.`,
    );
  if (l.valorCentavos === null)
    a.push("Sem valor: o contrato entra com valor 0 e a data de hoje.");
  else if (l.valorCentavos !== p.valor_centavos) {
    const dif = l.valorCentavos - p.valor_centavos;
    // ponytail: % arredondado a inteiro só para exibir; nada é gravado daqui
    const pct = Math.round((Math.abs(dif) * 100) / p.valor_centavos);
    a.push(
      `Venda ${dif < 0 ? `${pct}% abaixo` : `${pct}% acima`} da tabela (${formatarMoeda(p.valor_centavos)}): entra o valor vendido, sem recalcular.`,
    );
  }
  if (l.formaPagamento === "cartao" && l.parcelas > p.parcelas_max_sem_juros)
    a.push(
      `${l.parcelas} parcelas, acima das ${p.parcelas_max_sem_juros} sem juros da tabela: fica como histórico, sem juros.`,
    );
  return a;
}

/** 0168: diz se as visitas nasceram. Nulo com as colunas = automação alta desligada ou freio. 0170: e a consulta. */
export function motivoImportada(
  l: {
    primeiraVisita: string | null;
    aviso: string | null;
    dataEntrevista?: string | null;
  },
  r: unknown,
): string {
  const base = textoVisitas(l, r);
  if (!l.dataEntrevista) return base;
  return (r as { consulta_id?: unknown } | null)?.consulta_id
    ? `${base.replace(/\.$/, "")}, com a consulta pré-natal realizada.`
    : `${base} A consulta pré-natal não foi criada: confira.`;
}

function textoVisitas(
  l: { primeiraVisita: string | null; aviso: string | null },
  r: unknown,
): string {
  const visitas = (r as { visitas?: unknown } | null)?.visitas;
  if (l.primeiraVisita) {
    return typeof visitas === "number" && visitas > 0
      ? `Importada, com ${visitas} visitas marcadas.`
      : "Importada, mas as visitas não foram marcadas (a automação de alta está desligada ou pausada). Marque pela agenda.";
  }
  return l.aviso === AVISO_SEM_VISITAS
    ? "Importada, sem visitas."
    : "Importada.";
}

/** Dias dos pacotes ativos com versão vigente hoje: a mesma escolha do banco na 0168. */
export function diasDosPacotes(
  pacotes: readonly {
    dias: number;
    ativo: boolean;
    versoes: readonly { vigenciaInicio: string; vigenciaFim: string | null }[];
  }[],
  hoje: Date = new Date(),
): number[] {
  const dia = new Date(hojeSp(hoje)).toISOString().slice(0, 10);
  return [
    ...new Set(
      pacotes
        .filter(
          (p) =>
            p.ativo &&
            p.versoes.some(
              (v) =>
                v.vigenciaInicio <= dia &&
                (v.vigenciaFim === null || v.vigenciaFim >= dia),
            ),
        )
        .map((p) => p.dias),
    ),
  ].sort((a, b) => a - b);
}
