import { ROTULO_ESTAGIO_P2 } from "@/modules/crm/pipeline/estagios";
import type { EstagioP2 } from "@/lib/dados/tipos";

/**
 * Planilha das clientes que já assinaram fora do sistema (0161): colunas
 * nome, telefone, dpp, etapa. Separador vírgula ou ponto e vírgula. O banco
 * (api.importar_cliente_legado) valida de novo; aqui é para a prévia dizer
 * o problema de cada linha antes de confirmar.
 */

/** Mesma lista da 0161: depois da assinatura, antes do nascimento. */
export const ETAPAS_IMPORTACAO = [
  "assinado",
  "pagamento_confirmado",
  "nota_fiscal_emitida",
  "aguardando_consulta_prenatal",
  "consulta_prenatal_agendada",
  "consulta_realizada",
  "enfermeira_designada",
  "aguardando_nascimento",
] as const satisfies readonly EstagioP2[];

export interface LinhaCliente {
  linha: number;
  nome: string;
  telefoneE164: string;
  dpp: string;
  etapa: EstagioP2;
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

function data(bruto: string, hoje: Date): string | null {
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
  // mesma faixa do banco: de 60 dias atrás a 300 dias à frente
  const dias =
    (dt.getTime() -
      Date.UTC(hoje.getUTCFullYear(), hoje.getUTCMonth(), hoje.getUTCDate())) /
    86_400_000;
  if (dias < -60 || dias > 300) return null;
  return dt.toISOString().slice(0, 10);
}

export function lerCsvClientes(
  texto: string,
  hoje: Date = new Date(),
): LeituraCsv {
  // ponytail: CSV simples, sem aspas com separador dentro; nome com vírgula vai entre ; ou sem vírgula
  const linhasBrutas = texto.replace(/^\uFEFF/, "").split(/\r?\n/);
  const cabecalho = (linhasBrutas[0] ?? "").split(/[;,]/).map(simples);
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
  const vistos = new Set<string>();
  const r: LeituraCsv = { linhas: [], erros: [] };

  linhasBrutas.slice(1).forEach((bruta, i) => {
    const linha = i + 2;
    if (!bruta.trim()) return;
    const col = bruta.split(/[;,]/).map((c) => c.trim().replace(/^"|"$/g, ""));
    const nome = col[iNome] ?? "";
    const tel = telefone(col[iTel] ?? "");
    const dpp = data(col[iDpp] ?? "", hoje);
    const etapa = ETAPA_POR_NOME.get(simples(col[iEtapa] ?? ""));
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
    });
  });
  return r;
}
