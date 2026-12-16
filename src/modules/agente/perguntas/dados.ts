import "server-only";
import { traduzirErroBanco } from "@/lib/dados/erros";
import { modoDados } from "@/lib/dados/modo";
import { criarClienteServidor } from "@/lib/db/cliente-servidor";
import type { Database } from "@/lib/db/types";

export type TipoPergunta = Database["public"]["Enums"]["tipo_consulta_equipe"];

export interface PerguntaTela {
  id: string;
  criadoEm: string;
  conversaId: string;
  familiaNome: string | null;
  tipo: TipoPergunta;
  pergunta: string;
}

/**
 * Consultas abertas da Isadora à equipe (`api.consultas_equipe`, 0028; PRD
 * 11.14). O banco confere o papel (comercial, coordenação, diretoria) e já
 * ordena. Erro sobe para a tela dizer que não carregou: lista vazia aqui
 * quer dizer "nenhuma pergunta", nunca "não deu para ler".
 */
export async function listarPerguntasAbertas(): Promise<PerguntaTela[]> {
  // ponytail: a demonstração não tem loja de consultas; criar quando a
  // demonstração precisar mostrar esta tela com dados.
  if (modoDados() === "demonstracao") return [];
  const cliente = await criarClienteServidor();
  const { data, error } = await cliente
    .schema("api")
    .rpc("consultas_equipe", { situacao: "aberta" });
  if (error) throw traduzirErroBanco(error, "ler as perguntas da Isadora");
  return (data ?? []).map((q) => ({
    id: q.id,
    criadoEm: q.criado_em,
    conversaId: q.conversa_id,
    familiaNome: q.familia_nome,
    tipo: q.tipo,
    pergunta: q.pergunta,
  }));
}
