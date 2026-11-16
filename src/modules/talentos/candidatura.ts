"use server";

import {
  caminhoAnexoCandidata,
  codigoAleatorio,
  lerAnexoEnviado,
  obterArmazenamento,
} from "@/lib/armazenamento";
import { obterRelacaoPublica } from "@/lib/dados/publico-relacao";
import type { TipoAnexoCandidata } from "@/lib/dados/tipos-relacao";
import { verificarTurnstile } from "@/lib/integracoes/turnstile/cliente";
import { origemAtual } from "@/modules/crm/formulario/origem";

export type EstadoCandidatura =
  | { situacao: "inicial" }
  | { situacao: "recebido"; arquivos?: "falhou" }
  | { situacao: "desligada" }
  | { situacao: "verificacao" }
  | { situacao: "limite" }
  | { situacao: "erro" }
  | { situacao: "corrigir"; erros: Record<string, string> };

const texto = (dados: FormData, chave: string) => {
  const v = dados.get(chave);
  return typeof v === "string" ? v : "";
};

/**
 * Envio da página pública de candidatura (P51 item 3). Sem sessão: confere o
 * Turnstile, chama a função aberta do banco (que recusa se o parâmetro
 * talentos_pagina_publica estiver desligado, confere o consentimento e limita
 * por origem) e devolve só a situação. Nenhum dado da pessoa vai para log.
 */
export async function acaoEnviarCandidatura(
  _anterior: EstadoCandidatura,
  dados: FormData,
): Promise<EstadoCandidatura> {
  try {
    const origem = await origemAtual();
    const verificacao = await verificarTurnstile(
      texto(dados, "cf-turnstile-response") || null,
      origem,
    );
    if (!verificacao.ok) return { situacao: "verificacao" };
    const repositorio = await obterRelacaoPublica();

    // Anexos (0063): conferidos aqui, antes de gravar qualquer coisa. O
    // tipo vem do conteúdo, nunca da extensão nem do que o navegador diz.
    const limites = await repositorio.limitesCandidatura();
    const escolhidos = [
      ...(["curriculo", "diploma"] as const).flatMap((tipo) =>
        dados
          .getAll(tipo)
          .filter((v): v is File => v instanceof File && v.size > 0)
          .map((arquivo) => ({ tipo: tipo as TipoAnexoCandidata, arquivo })),
      ),
    ];
    if (
      limites.maxArquivos !== null &&
      escolhidos.length > limites.maxArquivos
    ) {
      return {
        situacao: "corrigir",
        erros: { arquivos: "arquivo_quantidade" },
      };
    }
    const conferidos = [];
    for (const { tipo, arquivo } of escolhidos) {
      const lido = await lerAnexoEnviado(arquivo, limites.maxBytes);
      if (!lido.ok) {
        return {
          situacao: "corrigir",
          erros: {
            [tipo]:
              limites.maxBytes !== null && arquivo.size > limites.maxBytes
                ? "arquivo_tamanho"
                : "arquivo_tipo",
          },
        };
      }
      conferidos.push({ tipo, ...lido });
    }

    const r = await repositorio.enviarCandidatura(
      {
        nome: texto(dados, "nome").slice(0, 200),
        telefone: texto(dados, "telefone").slice(0, 40),
        email: texto(dados, "email").slice(0, 250),
        cidade: texto(dados, "cidade").slice(0, 120),
        conselho: texto(dados, "conselho").slice(0, 100),
        apresentacao: texto(dados, "apresentacao").slice(0, 2000),
        consentimentoVersao:
          texto(dados, "consentimento") === "sim"
            ? texto(dados, "termoVersao").slice(0, 60)
            : "",
      },
      origem,
    );
    if (r.situacao === "corrigir")
      return { situacao: "corrigir", erros: r.erros };
    if (r.situacao !== "recebido") return { situacao: r.situacao };

    // Só candidata nova recebe anexo; repetida volta sem id e nada é gravado.
    let falhou = false;
    if (r.candidataId && conferidos.length > 0) {
      const armazenamento = obterArmazenamento();
      for (const c of conferidos) {
        const caminho = caminhoAnexoCandidata(
          r.candidataId,
          c.extensao,
          codigoAleatorio(),
        );
        try {
          await armazenamento.salvar(caminho, c.bytes, c.contentType, false);
          const situacao = await repositorio.anexarCandidatura({
            candidataId: r.candidataId,
            tipo: c.tipo,
            caminho,
            tamanhoBytes: c.bytes.length,
          });
          if (situacao !== "ok") {
            falhou = true;
            await armazenamento.remover(caminho).catch(() => {});
          }
        } catch {
          falhou = true;
          await armazenamento.remover(caminho).catch(() => {});
        }
      }
    }
    return falhou
      ? { situacao: "recebido", arquivos: "falhou" }
      : { situacao: "recebido" };
  } catch {
    return { situacao: "erro" };
  }
}
