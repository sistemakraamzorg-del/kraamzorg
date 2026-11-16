import type {
  BaseEvolucao,
  ConteudoSalvo,
  TipoEvolucao,
} from "@/lib/dados/tipos-evolucao";
import { formatarData } from "@/lib/formatacao";
import { calcularCurvaPeso } from "@/lib/pdf/curva-peso";
import type { ConteudoEvolucao } from "@/lib/pdf/conteudo";
import { semTravessaoOuMeiaRisca } from "@/lib/pdf/textos";
import type { Faixa } from "@/lib/pdf/tipos";
import { agregarNeonatal, agregarPuerperal } from "./agregar";

/**
 * Evolução final (reunião de 15/10): dois registros separados, um para o
 * obstetra (puérpera) e um para o pediatra (recém-nascido, um por bebê),
 * cada um com um único campo de texto livre que a enfermeira escreve. O
 * sistema só põe a folha de rosto, a assinatura e o painel de consulta ao
 * lado (pesos e sinais vitais do período), que não entra no texto.
 */

export const FORMATO_TEXTO_LIVRE = "texto_livre";

/** O texto livre salvo; vazio para rascunho antigo (estruturado) ou novo. */
export function textoLivreDe(conteudo: ConteudoSalvo | null | undefined): string {
  const dados = conteudo?.dados;
  return dados?.formato === FORMATO_TEXTO_LIVRE && typeof dados.texto === "string"
    ? dados.texto
    : "";
}

/** O que impede o texto de ir para a aprovação e para o PDF. */
export function validarTextoLivre(texto: string, base: BaseEvolucao): string[] {
  const erros: string[] = [];
  if (texto.trim().length === 0) {
    erros.push("Escreva a evolução antes de entregar para a aprovação.");
  }
  if (!semTravessaoOuMeiaRisca(texto)) {
    erros.push(
      "O texto tem travessão ou meia-risca, que não pode sair no relatório. Troque por vírgula, dois-pontos ou ponto.",
    );
  }
  if (/\{\w+\}/.test(texto)) {
    erros.push("O texto tem um trecho entre chaves, como {nome}. Escreva o valor no lugar.");
  }
  const p = base.profissional;
  if (!p || !p.conselho || !p.conselhoUf || !p.conselhoNumero) {
    erros.push(
      "O cadastro da enfermeira está sem conselho, UF ou número. Peça à coordenação para completar.",
    );
  }
  return erros;
}

function periodo(base: BaseEvolucao): string | null {
  const datas = base.visitas.map((v) => v.data).sort();
  const inicio = base.acompanhamento.inicio ?? datas[0];
  const fim = base.acompanhamento.fim ?? datas.at(-1);
  if (!inicio || !fim) return null;
  return `${formatarData(inicio)} a ${formatarData(fim)} (Kraamzorg Brasil)`;
}

/** O documento que vira PDF: folha de rosto, o texto em parágrafos e a assinatura. */
export function conteudoTextoLivre(
  base: BaseEvolucao,
  tipo: TipoEvolucao,
  bebeId: string | null,
  texto: string,
): ConteudoEvolucao {
  const bebe = base.bebes.find((b) => b.id === bebeId);
  const linhas: { rotulo: string; valor: string }[] = [];
  if (tipo === "neonatal" && bebe?.nome) {
    linhas.push({ rotulo: "Recém-nascido", valor: bebe.nome });
  }
  if (base.paciente?.nome) {
    linhas.push({
      rotulo: tipo === "neonatal" ? "Mãe" : "Paciente",
      valor: base.paciente.nome,
    });
  }
  const per = periodo(base);
  if (per) linhas.push({ rotulo: "Período do acompanhamento", valor: per });
  if (base.profissional?.nome) {
    linhas.push({ rotulo: "Enfermeira responsável", valor: base.profissional.nome });
  }

  const paragrafos = texto
    .split(/\n\s*\n/)
    .map((t) => t.trim())
    .filter(Boolean)
    .map((t) => ({ tipo: "paragrafo" as const, texto: t }));
  const p = base.profissional;
  return {
    tipo,
    folhaDeRosto: { linhas },
    secoes: [{ titulo: "Evolução", blocos: paragrafos }],
    assinatura: {
      nome: p?.nome ?? "",
      especialidade: (p && base.funcoes[p.funcao]) ?? "",
      conselho: p?.conselho ?? "",
      conselhoUf: p?.conselhoUf ?? "",
      conselhoNumero: p?.conselhoNumero ?? "",
    },
  };
}

/** O que a tela grava: o texto e o documento montado (nulo enquanto há erro). */
export function salvoDoTextoLivre(
  base: BaseEvolucao,
  tipo: TipoEvolucao,
  bebeId: string | null,
  texto: string,
): { conteudo: ConteudoSalvo; erros: string[] } {
  const erros = validarTextoLivre(texto, base);
  return {
    conteudo: {
      dados: { formato: FORMATO_TEXTO_LIVRE, texto },
      conteudo:
        erros.length === 0
          ? (conteudoTextoLivre(base, tipo, bebeId, texto) as unknown as Record<
              string,
              unknown
            >)
          : null,
    },
    erros,
  };
}

// --- Painel de consulta ------------------------------------------------------

export interface LinhaSinal {
  rotulo: string;
  unidade: string;
  faixa: Faixa;
}

export interface PainelEvolucao {
  /** Pesos registrados no domicílio, por dia de visita (D1 a Dn). */
  pesos: { dia: number; data: string; pesoG: number }[];
  /** A partir do menor peso (K-11); nulos sem peso de nascimento ou sem pesagem. */
  ganhoAbsolutoG: number | null;
  ganhoMedioDiarioGDia: number | null;
  sinais: LinhaSinal[];
}

function sinal(rotulo: string, unidade: string, faixa: Faixa | undefined) {
  return faixa ? [{ rotulo, unidade, faixa }] : [];
}

/** Série de pesos, ganho e menor e maior valor dos sinais vitais do período. */
export function painelDoPeriodo(
  base: BaseEvolucao,
  tipo: TipoEvolucao,
  bebeId: string | null,
): PainelEvolucao {
  if (tipo === "puerperal") {
    const s = agregarPuerperal(base).sinaisVitais;
    return {
      pesos: [],
      ganhoAbsolutoG: null,
      ganhoMedioDiarioGDia: null,
      sinais: [
        ...sinal("Pressão sistólica", "mmHg", s?.paSistolica as Faixa | undefined),
        ...sinal("Pressão diastólica", "mmHg", s?.paDiastolica as Faixa | undefined),
        ...sinal("Frequência cardíaca", "bpm", s?.fc as Faixa | undefined),
        ...sinal("Temperatura", "°C", s?.temperatura as Faixa | undefined),
      ],
    };
  }
  const bebe = base.bebes.find((b) => b.id === bebeId);
  if (!bebe) {
    return { pesos: [], ganhoAbsolutoG: null, ganhoMedioDiarioGDia: null, sinais: [] };
  }
  const d = agregarNeonatal(base, bebe);
  const diaDaData = new Map(base.visitas.map((v) => [v.data, v.diaNumero]));
  const pesagens = (d.pesagens ?? []).filter(
    (p): p is { data: string; pesoG: number; origem: "domicilio" } =>
      p?.origem === "domicilio" && typeof p.pesoG === "number" && !!p.data,
  );
  const pesos = pesagens
    .map((p) => ({ dia: diaDaData.get(p.data) ?? 0, data: p.data, pesoG: p.pesoG }))
    .sort((a, b) => a.dia - b.dia);
  let ganhoAbsolutoG: number | null = null;
  let ganhoMedioDiarioGDia: number | null = null;
  if (bebe.pesoNascimentoG && bebe.dataNascimento && pesagens.length > 0) {
    const curva = calcularCurvaPeso(bebe.pesoNascimentoG, bebe.dataNascimento, pesagens);
    ganhoAbsolutoG = curva.ganhoAbsolutoG;
    ganhoMedioDiarioGDia = curva.ganhoMedioDiarioGDia;
  }
  return {
    pesos,
    ganhoAbsolutoG,
    ganhoMedioDiarioGDia,
    sinais: [
      ...sinal("Temperatura", "°C", d.estadoGeral?.temperatura as Faixa | undefined),
      ...sinal("Frequência cardíaca", "bpm", d.cardiovascular?.fc as Faixa | undefined),
      ...sinal("Frequência respiratória", "irpm", d.respiratorio?.fr as Faixa | undefined),
    ],
  };
}
