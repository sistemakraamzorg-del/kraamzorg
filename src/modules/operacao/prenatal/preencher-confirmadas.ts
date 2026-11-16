import type { SugestaoConfirmada } from "@/lib/dados/tipos-transcricao";
import type { DefinicaoInstrumento } from "@/lib/instrumentos/schema";
import {
  comValor,
  lerValor,
  type EnderecoCampo,
  type RespostasFormulario,
} from "@/lib/instrumentos/respostas";

/**
 * R6c (PRD 6.3): o que a pessoa já confirmou na conversa de orientação entra
 * na entrevista pré-natal quando ela é aberta, para a coordenação não
 * perguntar de novo. Só preenche campo que existe no DOC 1 e ainda está
 * vazio: resposta que alguém já deu nunca é sobrescrita. Quem chama grava
 * cada `gravar` pelo caminho de quem digita (fila do aparelho) e só depois
 * marca como aplicada a que de fato foi gravada.
 */
export function preencherConfirmadas(
  definicao: DefinicaoInstrumento,
  respostas: RespostasFormulario,
  confirmadas: SugestaoConfirmada[],
): {
  respostas: RespostasFormulario;
  gravar: { id: string; endereco: EnderecoCampo; valor: string }[];
} {
  let atuais = respostas;
  const gravar: { id: string; endereco: EnderecoCampo; valor: string }[] = [];
  for (const confirmada of confirmadas) {
    const [bloco, campo] = confirmada.campo.split(".");
    const existe = definicao.blocos.some(
      (b) =>
        b.id === bloco &&
        !b.repete_por_bebe &&
        b.campos.some((c) => c.id === campo),
    );
    if (!bloco || !campo || !existe) continue;
    const endereco: EnderecoCampo = { bloco, campo };
    const atual = lerValor(atuais, endereco);
    if (atual !== undefined && atual !== "") continue;
    atuais = comValor(atuais, endereco, confirmada.valor);
    gravar.push({ id: confirmada.id, endereco, valor: confirmada.valor });
  }
  return { respostas: atuais, gravar };
}
