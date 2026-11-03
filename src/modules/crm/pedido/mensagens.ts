import { codigoVenda } from "@/lib/dados/erros";
import { fraseErroContrato } from "@/modules/crm/contrato/mensagens";
import { fraseErroProposta } from "@/modules/crm/proposta/mensagens";

/**
 * Frases das recusas do pedido de venda (0051, "venda:<código>"). O que é
 * comum com a proposta e o contrato cai nas frases de lá. Erro diz o que
 * aconteceu e o que fazer (PRD 20.3).
 */
const FRASES: Record<string, string> = {
  estagio_nao_permite_pedido:
    "Esta família já passou do pedido de venda, ou saiu do funil. O link da ficha não sai daqui.",
  sem_gestante:
    "Falta o nome de quem recebe o cuidado. Escreva o nome da gestante para gerar o link.",
  pedido_ja_em_andamento:
    "O contrato desta família já foi gerado. Siga pelo pedido ou pelo contrato; um novo link não é preciso.",
  sem_pacote_vigente:
    "Não há pacote vigente hoje para oferecer na ficha. Avise a diretoria; nada foi gerado.",
  pedido_fora_de_revisao:
    "O pedido só pode ser revisado ou aprovado depois que a ficha chega e antes de o contrato sair.",
  cobranca_ja_gerada:
    "A cobrança deste pedido já existe. Para mudar valores agora, fale com o financeiro.",
  forma_invalida: "Escolha Pix ou cartão.",
  modelo_invalido: "Escolha o modelo do contrato.",
  taxa_invalida: "A taxa de deslocamento não pode ser negativa.",
  desconto_invalido: "O desconto precisa ficar entre zero e o valor do pacote.",
  condicoes_longas:
    "As condições especiais passam de 2.000 caracteres. Resuma o combinado.",
  condicoes_com_travessao:
    "As condições especiais têm travessão, que não pode ir no contrato. Troque por vírgula ou ponto.",
  revisao_sem_motivo: "Escreva o motivo da revisão, para ficar registrado.",
  pedido_sem_forma:
    "A ficha ainda não tem forma de pagamento. Escolha Pix ou cartão na revisão.",
  pedido_precisa_diretoria:
    "O pedido tem desconto, taxa ou cláusula fora do modelo. Só a diretoria aprova; peça a ela para abrir o pedido e aprovar.",
  clausula_inexistente:
    "Esta cláusula não está mais no modelo do contrato. Atualize a tela e escolha de novo.",
  clausula_longa:
    "O texto da cláusula passou do limite de caracteres. Resuma e salve de novo.",
  clausula_com_travessao:
    "O texto da cláusula tem travessão, que não pode ir no contrato. Troque por vírgula ou ponto.",
  pedido_sem_aprovacao:
    "Aprove o pedido antes de gerar o contrato e o link de pagamento.",
};

export function fraseErroPedido(erro: unknown, acao: string): string {
  const codigo = codigoVenda(erro);
  if (codigo && FRASES[codigo]) return FRASES[codigo];
  const contrato = fraseErroContrato(erro, acao);
  if (!contrato.startsWith("Não foi possível")) return contrato;
  return fraseErroProposta(erro, acao);
}
