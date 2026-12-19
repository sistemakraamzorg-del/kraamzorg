"use server";

import { revalidatePath } from "next/cache";
import { exigirSessao } from "@/lib/auth/sessao";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import { ErroRepositorio } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { rpcPendente } from "@/lib/dados/supabase/comum";
import { lerCsvClientes } from "./csv";

/**
 * Confirma a importação das clientes antigas (0161). A planilha é lida de
 * novo aqui (a prévia da tela não vale como garantia) e cada linha boa vai
 * para api.importar_cliente_legado, que confere diretoria + AAL2 e valida de
 * novo. Nada é enviado à família: o banco não cria mensagem, tarefa,
 * cobrança nem automação.
 */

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
  sem_pacote_vigente:
    "Não há pacote ativo com preço vigente. Cadastre um em Pacotes e preços.",
};

function frase(erro: unknown): string {
  if (erro instanceof ErroRepositorio && erro.codigo === "sem_permissao") {
    return "Só a diretoria, com o código do aplicativo de verificação, importa clientes.";
  }
  const codigo = /importar_cliente_legado: ([a-z_]+)/.exec(
    erro instanceof Error ? erro.message : "",
  )?.[1];
  return (
    (codigo && FRASES[codigo]) ??
    "Não deu para importar esta linha agora. Tente de novo."
  );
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
  const resultados: ResultadoLinha[] = erros.map((e) => ({
    linha: e.linha,
    nome: "",
    ok: false,
    motivo: e.motivo,
  }));
  const cliente = await criarClienteServidor();
  // ponytail: uma chamada por linha, em sequência; planilha de centenas de linhas cabe
  for (const l of linhas) {
    try {
      await rpcPendente(cliente, "importar_cliente_legado", {
        nome: l.nome,
        telefone_e164: l.telefoneE164,
        dpp: l.dpp,
        etapa: l.etapa,
      });
      resultados.push({
        linha: l.linha,
        nome: l.nome,
        ok: true,
        motivo: "Importada.",
      });
    } catch (erro) {
      resultados.push({
        linha: l.linha,
        nome: l.nome,
        ok: false,
        motivo: frase(erro),
      });
    }
  }
  resultados.sort((a, b) => a.linha - b.linha);
  revalidatePath("/pipeline");
  return { situacao: "feito", resultados };
}
