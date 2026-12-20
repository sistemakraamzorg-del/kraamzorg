"use server";

import { revalidatePath } from "next/cache";
import { exigirSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { ErroRepositorio } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import {
  argumentosImportacao,
  argumentosPrevia,
  lerCsvClientes,
  motivoImportada,
  type LinhaCliente,
  type PacoteResolvido,
} from "./csv";

/**
 * Confirma a importação das clientes antigas (0161, 0164, 0168). A planilha é lida de
 * novo aqui (a prévia da tela não vale como garantia) e cada linha boa vai
 * para api.importar_cliente_legado, que confere diretoria + AAL2 e valida de
 * novo. Nada é enviado à família: o banco não cria mensagem, tarefa nem
 * cobrança. Com as colunas das visitas (0168), a família com alta ganha as
 * visitas pelo caminho da alta e a enfermeira é avisada. Com a venda (0169),
 * a prévia pergunta ao banco a versão de pacote de cada linha
 * (api.previa_pacote_legado, somente leitura) e a confirmação manda essa
 * versão como p_versao_esperada: se mudou, a linha não entra.
 */

const LIMITE_LINHAS = 1000;

export interface ResultadoLinha {
  linha: number;
  nome: string;
  ok: boolean;
  motivo: string;
}

export type EstadoImportacao =
  | { situacao: "inicial" }
  | { situacao: "erro"; erro: string }
  | { situacao: "feito"; resultados: ResultadoLinha[] };

const FRASES: Record<string, string> = {
  telefone_ja_cadastrado:
    "Esse telefone já está no sistema. Nada foi criado para esta linha.",
  telefone_invalido: "Telefone inválido.",
  dpp_invalida: "Data da DPP inválida.",
  etapa_invalida: "Etapa não aceita.",
  nome_obrigatorio: "Falta o nome.",
  nome_longo: "Nome longo demais.",
  data_nascimento_obrigatoria: "Esta etapa pede a data do nascimento.",
  data_nascimento_invalida:
    "Data do nascimento inválida (não pode ser no futuro nem de mais de 3 meses atrás).",
  nascimento_fora_da_etapa:
    "O bebê já nasceu: use a etapa Bebê nasceu, Aguardando alta ou Atendimento liberado.",
  data_alta_obrigatoria: "A etapa Atendimento liberado pede a data da alta.",
  data_alta_invalida:
    "Data da alta inválida (não pode ser no futuro nem antes do nascimento).",
  alta_fora_da_etapa: "Data da alta só entra com a etapa Atendimento liberado.",
  enfermeira_desconhecida:
    "Nenhuma enfermeira ativa com esse nome ou e-mail. Escreva como está no cadastro da equipe (ou o e-mail dela).",
  enfermeira_ambigua:
    "Há mais de uma enfermeira com esse nome. Use o e-mail dela para não haver dúvida.",
  enfermeira_antes_do_pagamento:
    "Enfermeira só entra depois do pagamento: mude a etapa ou tire a enfermeira.",
  visitas_incompletas:
    "As colunas primeira_visita, dias_atendimento e periodo_visitas vão juntas.",
  primeira_visita_antes_da_alta: "A primeira visita está antes da alta.",
  primeira_visita_invalida:
    "A primeira visita está mais de 30 dias depois da alta.",
  dias_sem_pacote:
    "Não há pacote ativo com esse número de dias. Confira em Pacotes e preços.",
  periodo_invalido: 'Período das visitas: use "manhã" ou "tarde".',
  visitas_sem_enfermeira:
    "As visitas são da enfermeira: preencha a coluna enfermeira.",
  sem_pacote_vigente:
    "Não há pacote ativo com preço vigente. Cadastre um em Pacotes e preços.",
  // 0169: venda
  valor_invalido: "Valor inválido: use reais maior que zero.",
  venda_incompleta: "Valor e data_venda vão juntos.",
  data_venda_invalida: "Data da venda inválida (não pode ser no futuro).",
  forma_pagamento_invalida: "Forma de pagamento: use pix ou Nx (cartão).",
  parcelas_invalidas: "Parcelas do cartão: de 1x a 12x.",
  pagamento_incoerente:
    "Pagamento incoerente: pix é à vista e parcelas só no cartão.",
  pagamento_sem_valor:
    "Forma de pagamento sem valor: preencha valor e data_venda.",
  pacote_desconhecido:
    "Nenhum pacote ativo com esse nome exato. Escreva como está em Pacotes e preços.",
  pacote_dias_incompativeis:
    "O pacote não tem esses dias de atendimento. Confira o pacote ou os dias.",
  pacote_sem_versao_vigente:
    "O pacote não tinha preço vigente na data da venda. Confira em Pacotes e preços.",
  pacote_ambiguo:
    "Mais de uma versão do pacote vale nessa data. Peça para conferir Pacotes e preços.",
  versao_divergente:
    "O pacote mudou desde a prévia. Escolha a planilha de novo e confira.",
  prenatal_incompleto:
    "Entrevista pré-natal pela metade: data da entrevista, DPP da ficha, maternidade e tipo de parto vão juntos.",
  data_entrevista_invalida: "A data da entrevista está no futuro.",
  tipo_de_parto_invalido:
    "Tipo de parto fora das opções do DOC 1 (Vaginal ou Cesárea).",
  etapa_sem_consulta:
    "Com entrevista pré-natal feita, a etapa precisa ser Consulta realizada ou posterior.",
  dpp_conflitante:
    "A DPP da ficha é diferente da DPP da linha. Confira qual vale antes de importar.",
  doc1_sem_versao_vigente:
    "Não há uma versão vigente do DOC 1 com o bloco B. Peça para conferir os instrumentos.",
};

const SEM_PREVIA =
  "A prévia não confirmou o pacote desta linha. Escolha a planilha de novo.";

function frase(erro: unknown): string {
  if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
    return "Só a diretoria, com o código do aplicativo de verificação, importa clientes.";
  }
  // o detalhe vem como "api.importar_cliente_legado: importar_cliente_legado: <código>":
  // o código é o último trecho (o primeiro casamento pegava o nome da função)
  const codigo = /importar_cliente_legado: ([a-z_]+)\s*$/.exec(
    erro instanceof Error ? erro.message : "",
  )?.[1];
  return (
    (codigo && FRASES[codigo]) ??
    "Não deu para importar esta linha agora. Tente de novo."
  );
}

export type PreviaPacote =
  { ok: true; pacote: PacoteResolvido } | { ok: false; motivo: string };

/**
 * Prévia do pacote de cada linha, pela mesma regra do banco
 * (privado.resolver_pacote_legado). Só lê. Chave: número da linha.
 */
export async function acaoPreverPacotes(
  linhas: readonly LinhaCliente[],
): Promise<Record<number, PreviaPacote> | { erro: string }> {
  const sessao = await exigirSessao("/configuracoes");
  if (!sessao.papeis.includes("diretoria")) {
    return { erro: "Só a diretoria importa clientes." };
  }
  if (modoDados() === "demonstracao") {
    return { erro: "Na demonstração a importação não grava nada." };
  }
  if (linhas.length > LIMITE_LINHAS) {
    return { erro: `Importe até ${LIMITE_LINHAS} linhas por vez.` };
  }
  const cliente = await criarClienteServidor();
  const r: Record<number, PreviaPacote> = {};
  for (const l of linhas) {
    try {
      const p = (await rpcPendente(
        cliente,
        "previa_pacote_legado",
        argumentosPrevia(l),
      )) as unknown as PacoteResolvido | { erro: string };
      r[l.linha] =
        "erro" in p
          ? {
              ok: false,
              motivo: frase(new Error(`importar_cliente_legado: ${p.erro}`)),
            }
          : { ok: true, pacote: p };
    } catch (erro) {
      r[l.linha] = { ok: false, motivo: frase(erro) };
    }
  }
  return r;
}

/** Versões da prévia que vieram no formulário: { "linha": "uuid" }. */
function lerVersoes(bruto: FormDataEntryValue | null): Map<number, string> {
  try {
    const o = JSON.parse(typeof bruto === "string" ? bruto : "{}") as unknown;
    return new Map(
      Object.entries(o && typeof o === "object" ? o : {})
        .filter(
          (e): e is [string, string] =>
            typeof e[1] === "string" && /^[0-9a-f-]{36}$/i.test(e[1]),
        )
        .map(([k, v]) => [Number(k), v]),
    );
  } catch {
    return new Map();
  }
}

export async function acaoImportarClientes(
  _anterior: EstadoImportacao,
  formulario: FormData,
): Promise<EstadoImportacao> {
  const sessao = await exigirSessao("/configuracoes");
  if (!sessao.papeis.includes("diretoria")) {
    return { situacao: "erro", erro: "Só a diretoria importa clientes." };
  }
  const texto = formulario.get("csv");
  if (typeof texto !== "string" || !texto.trim()) {
    return { situacao: "erro", erro: "Escolha a planilha de novo." };
  }
  if (texto.length > 500_000) {
    return {
      situacao: "erro",
      erro: "Planilha grande demais. Divida em partes de até 1000 linhas.",
    };
  }
  if (modoDados() === "demonstracao") {
    return {
      situacao: "erro",
      erro: "Na demonstração a importação não grava nada.",
    };
  }

  const { linhas, erros } = lerCsvClientes(texto);
  const versoes = lerVersoes(formulario.get("versoes"));
  // Teto para a importação inteira caber no tempo da página (maxDuration 300 s)
  // e sempre voltar com o relatório de cada linha.
  if (linhas.length > LIMITE_LINHAS) {
    return {
      situacao: "erro",
      erro: `A planilha tem ${linhas.length} linhas. Importe até ${LIMITE_LINHAS} por vez.`,
    };
  }
  const resultados: ResultadoLinha[] = erros.map((e) => ({
    linha: e.linha,
    nome: "",
    ok: false,
    motivo: e.motivo,
  }));
  const cliente = await criarClienteServidor();
  // ponytail: uma chamada por linha, em sequência; 1000 linhas cabem em 300 s
  for (const l of linhas) {
    const versao = versoes.get(l.linha);
    if (!versao) {
      resultados.push({
        linha: l.linha,
        nome: l.nome,
        ok: false,
        motivo: SEM_PREVIA,
      });
      continue;
    }
    try {
      const r = await rpcPendente(
        cliente,
        "importar_cliente_legado",
        argumentosImportacao(l, versao),
      );
      resultados.push({
        linha: l.linha,
        nome: l.nome,
        ok: true,
        motivo: motivoImportada(l, r),
      });
    } catch (erro) {
      const motivo = frase(erro);
      resultados.push({
        linha: l.linha,
        nome: l.nome,
        ok: false,
        motivo:
          l.enfermeira && motivo.includes("enfermeira")
            ? `${motivo} Na planilha: "${l.enfermeira}".`
            : motivo,
      });
    }
  }
  resultados.sort((a, b) => a.linha - b.linha);
  revalidatePath("/pipeline");
  return { situacao: "feito", resultados };
}
