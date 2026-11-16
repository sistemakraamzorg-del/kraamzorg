import "server-only";
import { criarClienteServico } from "@/lib/db/cliente-servico";
import type { Json } from "@/lib/db/types";
import type { LinkEvolucaoRepositorio } from "../tipos-evolucao";
import { exigir } from "./comum";

/**
 * Link curto do relatório de evolução ([15/10]). Sem usuário logado: o
 * servidor chama só public.evolucao_por_link (0052) com o cliente de serviço
 * (motivo link_evolucao). A função confere o token, a validade e o limite de
 * tentativas, grava a leitura no log e devolve só o caminho do PDF.
 */
interface ClienteRpc {
  rpc(
    nome: string,
    argumentos: Record<string, unknown>,
  ): PromiseLike<{
    data: Json | null;
    error: { code?: string; message?: string } | null;
  }>;
}

export function criarLinkEvolucaoSupabase(): LinkEvolucaoRepositorio {
  return {
    async abrir(token, origem) {
      const cliente = criarClienteServico(
        "link_evolucao",
      ) as unknown as ClienteRpc;
      const r = exigir(
        await cliente.rpc("evolucao_por_link", {
          p_token: token,
          p_origem: origem,
        }),
        "evolucao_por_link",
      ) as Record<string, Json>;
      if (r.situacao === "valido" && typeof r.pdf_path === "string") {
        return { situacao: "valido", pdfPath: r.pdf_path };
      }
      return { situacao: r.situacao === "limite" ? "limite" : "invalido" };
    },
  };
}
