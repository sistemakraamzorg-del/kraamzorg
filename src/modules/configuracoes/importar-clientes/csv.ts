import { ROTULO_ESTAGIO_P2 } from "@/modules/crm/pipeline/estagios";
import type { EstagioP2 } from "@/lib/dados/tipos";

/**
 * Planilha das clientes que já assinaram fora do sistema (0161, 0164):
 * colunas nome, telefone, dpp, etapa e, opcionais, data_nascimento,
 * data_alta, enfermeira. Separador vírgula ou ponto e vírgula. O banco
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

export function lerCsvClientes(
  texto: string,
  hoje: Date = new Date(),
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
  const [iNasc, iAlta, iEnf] = [
    "data_nascimento",
    "data_alta",
    "enfermeira",
  ].map((c) => cabecalho.indexOf(c)) as [number, number, number];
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
    // mesmas regras do banco: nascimento e alta não ficam no futuro
    const nasc = brutoNasc ? data(brutoNasc, dia, [-90, 0]) : null;
    const alta = brutoAlta ? data(brutoAlta, dia, [-90, 0]) : null;
    // DPP: 60 dias atrás a 300 à frente; com nascimento, até 60 dias antes dele
    const dpp = data(col[iDpp] ?? "", dia, [
      Math.min(-60, nasc ? diasDesde(nasc, dia) - 60 : -60),
      300,
    ]);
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
                                : null;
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
    });
  });
  return r;
}
