"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
  caminhoAnexoCandidata,
  codigoAleatorio,
  lerAnexoEnviado,
  obterArmazenamento,
} from "@/lib/armazenamento";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import {
  ESTADOS_CANDIDATA,
  type EstadoCandidata,
  type TipoAnexoCandidata,
} from "@/lib/dados/tipos-relacao";
import {
  fraseErroRelacao,
  type EstadoAcaoRelacao,
} from "@/modules/relacao/frases";

const texto = (max: number) => z.string().trim().max(max).default("");

const esquemaCandidata = z.object({
  candidataId: z.union([z.uuid(), z.literal("")]).default(""),
  nome: z.string().trim().min(3).max(120),
  telefone: texto(30),
  email: texto(200),
  cidade: texto(80),
  conselho: texto(60),
  apresentacao: texto(1500),
  observacoes: texto(1000),
});

function arquivoDe(dados: FormData, campo: string): File | null {
  const v = dados.get(campo);
  return v instanceof File && v.size > 0 ? v : null;
}

/**
 * Guarda um anexo da candidata (0063): tamanho pelo parâmetro, tipo pelo
 * conteúdo, caminho só com ids no storage privado, registro no banco.
 * Devolve a frase de erro, se o arquivo foi recusado.
 */
async function guardarAnexo(
  candidataId: string,
  tipo: TipoAnexoCandidata,
  arquivo: File,
): Promise<string | null> {
  const { relacao } = await obterRepositorios();
  const { maxBytes } = await relacao.talentos.anexos(candidataId);
  const lido = await lerAnexoEnviado(arquivo, maxBytes);
  if (!lido.ok) return lido.erro;
  const caminho = caminhoAnexoCandidata(
    candidataId,
    lido.extensao,
    codigoAleatorio(),
  );
  const armazenamento = obterArmazenamento();
  await armazenamento.salvar(caminho, lido.bytes, lido.contentType, false);
  try {
    await relacao.talentos.anexar({
      candidataId,
      tipo,
      caminho,
      tamanhoBytes: lido.bytes.length,
    });
  } catch (erro) {
    await armazenamento.remover(caminho).catch(() => {});
    throw erro;
  }
  return null;
}

/** Cadastra ou edita uma candidata no banco de talentos (P51 item 3). */
export async function acaoSalvarCandidata(
  _anterior: EstadoAcaoRelacao,
  dados: FormData,
): Promise<EstadoAcaoRelacao> {
  await exigirSessao("/talentos");
  const lido = esquemaCandidata.safeParse(Object.fromEntries(dados.entries()));
  if (!lido.success)
    return { erro: "Confira o nome da candidata. Nada foi salvo." };
  try {
    const { relacao } = await obterRepositorios();
    const id = await relacao.talentos.salvar({
      candidataId: lido.data.candidataId || null,
      nome: lido.data.nome,
      telefone: lido.data.telefone,
      email: lido.data.email,
      cidade: lido.data.cidade,
      conselho: lido.data.conselho,
      apresentacao: lido.data.apresentacao,
      observacoes: lido.data.observacoes,
    });
    revalidatePath("/talentos");
    revalidatePath(`/talentos/${id}`);
    for (const [campo, tipo] of [
      ["curriculo", "curriculo"],
      ["diploma", "diploma"],
    ] as const) {
      const arquivo = arquivoDe(dados, campo);
      if (!arquivo) continue;
      try {
        const erro = await guardarAnexo(id, tipo, arquivo);
        if (erro) return { erro: `Candidata salva, mas o arquivo não subiu. ${erro}` };
      } catch {
        return {
          erro: "Candidata salva, mas o arquivo não subiu. Anexe de novo na ficha dela.",
        };
      }
    }
    return { sucesso: "Candidata salva." };
  } catch (erro) {
    return { erro: fraseErroRelacao(erro, "salvar a candidata") };
  }
}

/** Anexa currículo, diploma ou outro arquivo à candidata (0063). */
export async function acaoAnexarCandidata(
  _anterior: EstadoAcaoRelacao,
  dados: FormData,
): Promise<EstadoAcaoRelacao> {
  await exigirSessao("/talentos");
  const lido = z
    .object({
      candidataId: z.uuid(),
      tipo: z.enum(["curriculo", "diploma", "outro"]),
    })
    .safeParse({
      candidataId: dados.get("candidataId"),
      tipo: dados.get("tipo"),
    });
  const arquivo = arquivoDe(dados, "arquivo");
  if (!lido.success || !arquivo)
    return { erro: "Escolha o tipo e o arquivo. Nada foi guardado." };
  try {
    const erro = await guardarAnexo(lido.data.candidataId, lido.data.tipo, arquivo);
    if (erro) return { erro };
    revalidatePath(`/talentos/${lido.data.candidataId}`);
    return { sucesso: "Arquivo guardado." };
  } catch (erro) {
    return { erro: fraseErroRelacao(erro, "guardar o arquivo") };
  }
}

/** Muda a etapa da candidata no processo de seleção (P51 item 3). */
export async function acaoMudarEstadoCandidata(
  candidataId: string,
  estado: string,
): Promise<EstadoAcaoRelacao> {
  await exigirSessao("/talentos");
  const id = z.uuid().safeParse(candidataId);
  if (
    !id.success ||
    !(ESTADOS_CANDIDATA as readonly string[]).includes(estado)
  ) {
    return { erro: "Atualize a tela e tente de novo." };
  }
  try {
    const { relacao } = await obterRepositorios();
    await relacao.talentos.mudarEstado(id.data, estado as EstadoCandidata);
    revalidatePath("/talentos");
    revalidatePath(`/talentos/${id.data}`);
    return { sucesso: "Etapa atualizada." };
  } catch (erro) {
    return { erro: fraseErroRelacao(erro, "mudar a etapa") };
  }
}

/**
 * Entrevista: as respostas do roteiro de 26 perguntas e as notas de 1 a 5 dos
 * 10 critérios. Os campos são `resposta:<id>` e `nota:<id>`; o banco confere
 * que cada id existe no roteiro vigente. Nota em branco fica sem nota.
 */
export async function acaoAvaliarCandidata(
  _anterior: EstadoAcaoRelacao,
  dados: FormData,
): Promise<EstadoAcaoRelacao> {
  await exigirSessao("/talentos");
  const id = z.uuid().safeParse(String(dados.get("candidataId") ?? ""));
  if (!id.success) return { erro: "Atualize a tela e tente de novo." };
  const respostas: Record<string, string> = {};
  const notas: Record<string, number> = {};
  for (const [chave, valor] of dados.entries()) {
    if (typeof valor !== "string") continue;
    if (chave.startsWith("resposta:")) {
      const t = valor.trim();
      if (t) respostas[chave.slice(9)] = t.slice(0, 2000);
    } else if (chave.startsWith("nota:")) {
      if (valor.trim() === "") continue;
      const n = Number(valor);
      if (!Number.isInteger(n) || n < 1 || n > 5) {
        return { erro: "A nota é um número inteiro de 1 a 5. Nada foi salvo." };
      }
      notas[chave.slice(5)] = n;
    }
  }
  const observacoes = String(dados.get("observacoes") ?? "")
    .trim()
    .slice(0, 1500);
  try {
    const { relacao } = await obterRepositorios();
    const r = await relacao.talentos.avaliar({
      candidataId: id.data,
      respostas,
      notas,
      observacoes,
    });
    revalidatePath("/talentos");
    revalidatePath(`/talentos/${id.data}`);
    return {
      sucesso: r.completa
        ? `Avaliação salva. Média ${r.media?.toFixed(1).replace(".", ",") ?? ""} nos ${r.criteriosTotal} critérios.`
        : `Avaliação salva com ${r.criteriosAvaliados} de ${r.criteriosTotal} critérios. Você pode completar depois.`,
    };
  } catch (erro) {
    return { erro: fraseErroRelacao(erro, "salvar a avaliação") };
  }
}
