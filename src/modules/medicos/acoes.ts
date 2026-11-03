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
const classificacao = z.enum(["parceiro", "assistente"]);

/** Busca na base única de médicos por nome e sobrenome ou pelo CRM (0064). */
export async function acaoBuscarMedicos(
  termo: string,
  filtro: string | null = null,
): Promise<{ resultado?: ResultadoBuscaMedicos; erro?: string }> {
  await exigirSessao("/medicos");
  const t = z.string().max(120).safeParse(termo);
  const c = classificacao.nullable().safeParse(filtro || null);
  if (!t.success || !c.success) return { erro: "Use até 120 letras na busca." };
  try {
    const { relacao } = await obterRepositorios();
    return { resultado: await relacao.medicos.buscar(t.data, c.data) };
  } catch (erro) {
    return { erro: fraseErroRelacao(erro, "buscar os médicos") };
  }
}

const esquemaMedico = z.object({
  medicoId: z.union([z.uuid(), z.literal("")]).default(""),
  nome: z.string().trim().min(2).max(120),
  especialidade,
  classificacao,
  crm: texto(20),
  crmUf: texto(2),
  telefone: texto(30),
  email: texto(200),
  hospital: texto(120),
});

/** Cadastra ou edita um médico da base (parceiro ou assistente, CRM opcional). */
export async function acaoSalvarMedico(
  _anterior: EstadoAcaoRelacao,
  dados: FormData,
): Promise<EstadoAcaoRelacao> {
  await exigirSessao("/medicos");
  const lido = esquemaMedico.safeParse(Object.fromEntries(dados.entries()));
  if (!lido.success) {
    return {
      erro: "Confira o nome, a especialidade e a classificação. Nada foi salvo.",
    };
  }
  try {
    const { relacao } = await obterRepositorios();
    await relacao.medicos.salvar({
      ...lido.data,
      medicoId: lido.data.medicoId || null,
      especialidade: lido.data.especialidade as EspecialidadeMedico,
      classificacao: lido.data.classificacao as ClassificacaoMedico,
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
