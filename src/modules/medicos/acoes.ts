"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { exigirSessao } from "@/lib/auth/sessao";
import { obterRepositorios } from "@/lib/dados/fabrica";
import type {
  ClassificacaoMedico,
  EspecialidadeMedico,
  ResultadoBuscaMedicos,
} from "@/lib/dados/tipos-relacao";
import {
  fraseErroRelacao,
  type EstadoAcaoRelacao,
} from "@/modules/relacao/frases";

const texto = (max: number) => z.string().trim().max(max).default("");
const especialidade = z.enum(["obstetra", "pediatra", "outro"]);

/**
 * [v4.8] D-26: a tela não pergunta mais se o médico é parceiro ou
 * assistente; existe só "médico". A coluna `medico.classificacao` e a
 * lógica da 0064 ficam no banco, e toda gravação manda este valor: é ele
 * que mantém a linha de relacionamento, sem a qual o registro de quem
 * indicou a família recusa o médico (`api.indicacao_registrar`).
 */
const CLASSIFICACAO_PADRAO: ClassificacaoMedico = "parceiro";

/** Busca na base única de médicos por nome e sobrenome ou pelo CRM (0064). */
export async function acaoBuscarMedicos(
  termo: string,
): Promise<{ resultado?: ResultadoBuscaMedicos; erro?: string }> {
  await exigirSessao("/medicos");
  const t = z.string().max(120).safeParse(termo);
  if (!t.success) return { erro: "Use até 120 letras na busca." };
  try {
    const { relacao } = await obterRepositorios();
    return { resultado: await relacao.medicos.buscar(t.data) };
  } catch (erro) {
    return { erro: fraseErroRelacao(erro, "buscar os médicos") };
  }
}

const esquemaMedico = z.object({
  medicoId: z.union([z.uuid(), z.literal("")]).default(""),
  nome: z.string().trim().min(2).max(120),
  especialidade,
  crm: texto(20),
  crmUf: texto(2),
  telefone: texto(30),
  email: texto(200),
  hospital: texto(120),
});

/** Cadastra ou edita um médico da base (CRM opcional). */
export async function acaoSalvarMedico(
  _anterior: EstadoAcaoRelacao,
  dados: FormData,
): Promise<EstadoAcaoRelacao> {
  await exigirSessao("/medicos");
  const lido = esquemaMedico.safeParse(Object.fromEntries(dados.entries()));
  if (!lido.success) {
    return {
      erro: "Confira o nome e a especialidade. Nada foi salvo.",
    };
  }
  try {
    const { relacao } = await obterRepositorios();
    await relacao.medicos.salvar({
      ...lido.data,
      medicoId: lido.data.medicoId || null,
      especialidade: lido.data.especialidade as EspecialidadeMedico,
      classificacao: CLASSIFICACAO_PADRAO,
    });
    revalidatePath("/medicos");
    revalidatePath("/parceiros");
    return { sucesso: "Médico salvo na base." };
  } catch (erro) {
    return { erro: fraseErroRelacao(erro, "salvar o médico") };
  }
}

const esquemaLigar = z.object({
  familiaId: z.uuid(),
  medicoId: z.uuid(),
  especialidade: especialidade.nullable(),
  origem: z.enum(["prenatal", "coordenacao"]),
});

/** Liga o médico da base à família (ficha ou entrevista pré-natal), sem duplicar. */
export async function acaoLigarMedicoFamilia(
  familiaId: string,
  medicoId: string,
  esp: string | null,
  origem: "prenatal" | "coordenacao",
): Promise<EstadoAcaoRelacao> {
  await exigirSessao(origem === "prenatal" ? "/prenatal" : "/familias");
  const lido = esquemaLigar.safeParse({
    familiaId,
    medicoId,
    especialidade: esp || null,
    origem,
  });
  if (!lido.success) return { erro: "Atualize a tela e tente de novo." };
  try {
    const { relacao } = await obterRepositorios();
    await relacao.medicos.ligarFamilia(
      lido.data.familiaId,
      lido.data.medicoId,
      lido.data.especialidade,
      lido.data.origem,
    );
    revalidatePath(`/familias/${lido.data.familiaId}`);
    return { sucesso: "Médico ligado à família." };
  } catch (erro) {
    return { erro: fraseErroRelacao(erro, "ligar o médico à família") };
  }
}
