import {
  codigoOperacao,
  codigoVenda,
  ErroRepositorio,
} from "@/lib/dados/erros";
import type { OrigemTranscricao } from "@/lib/dados/tipos-venda";

/**
 * Frases para as recusas das funções de sessão de venda (0018_venda.sql,
 * "venda:<código>"). Cada uma diz o que aconteceu e o que fazer
 * (voz.md, seção 5), sem jargão de banco.
 */
const FRASES: Record<string, string> = {
  dados_obrigatorios:
    "Faltou a data, a hora ou quem conduz. Preencha e tente de novo.",
  data_no_passado:
    "Esse horário já passou. Escolha uma data a partir de agora.",
  link_obrigatorio:
    "Cole o link da reunião. A família recebe esse link no lembrete da véspera.",
  link_invalido:
    "Esse link não parece de reunião. Cole o endereço completo, começando com https://.",
  condutor_invalido:
    "Escolha quem conduz a conversa entre as pessoas da lista.",
  familia_inexistente:
    "Essa família não está mais disponível. Atualize a tela.",
  familia_em_estado_sensivel:
    "Esta família está em estado sensível. A conversa de venda fica parada até a coordenação liberar.",
  familia_nao_contatar:
    "Esta família pediu para não ser contatada. Nada foi marcado.",
  sessao_ja_agendada:
    "Esta família já tem uma conversa marcada. Abra a conversa marcada para remarcar.",
  estagio_nao_permite_sessao:
    "A oportunidade desta família está num estágio que não recebe conversa de orientação. Confira em Vendas.",
  transferencia_invalida:
    "Essa transferência não é um pedido de conversa desta família. Abra a partir da fila de transferências.",
  sessao_inexistente:
    "Essa conversa não está mais disponível. Atualize a tela.",
  sessao_nao_agendada:
    "Essa conversa já teve um desfecho registrado. Atualize a tela para ver como ficou.",
  sessao_ainda_nao_aconteceu:
    "A conversa ainda não aconteceu. Registre como foi depois do horário marcado.",
  desfecho_invalido: "Escolha como foi a conversa entre as opções.",
  sessao_sem_gravacao:
    "Conversa cancelada ou remarcada não recebe gravação. Use a conversa que aconteceu.",
  termo_sem_versao:
    "O termo de gravação ainda não tem versão aprovada. Avise a diretoria; nada foi gravado.",
  sem_consentimento:
    "Sem o consentimento da família, a transcrição não pode ser guardada.",
  transcricao_longa:
    "A transcrição passou do tamanho que o sistema guarda. Tire as partes que não são da conversa e tente de novo.",
  sem_transcricao: "Cole a transcrição antes de gerar ou salvar o resumo.",
  resumo_invalido:
    "O resumo veio num formato que o sistema não guarda. Revise os itens e salve de novo.",
  so_quem_conduziu:
    "A gravação desta conversa fica só com quem conduziu e com a diretoria.",
  so_edilaine:
    "Só a Edilaine, a coordenação e a diretoria registram como foi a reunião. Peça a uma delas.",
  sessao_da_isadora:
    "Esta reunião foi marcada pela Isadora e vive no Google Calendar. Para mudar, mova ou apague o evento lá: o CRM se atualiza sozinho em até 30 minutos. Se a família pedir, a Isadora remarca.",
  // R6 (0077): transcrição das reuniões e sugestões da extração.
  extracao_desligada:
    "A busca de dados na transcrição está desligada. Ela só liga depois da aprovação por escrito da diretoria, em Configurações.",
  sugestoes_invalidas:
    "A busca devolveu um formato que o sistema não guarda. Nada foi alterado; tente de novo.",
  sugestao_inexistente:
    "Essa sugestão não está mais disponível. Atualize a tela.",
  sugestao_decidida:
    "Essa sugestão já foi confirmada ou descartada. Atualize a tela para ver como ficou.",
  decisao_invalida: "Escolha confirmar, corrigir ou descartar a sugestão.",
  // R6c (0087): confirmar a extração na família.
  sugestao_da_consulta:
    "Essa sugestão veio da consulta pré-natal. Confirme na entrevista, ao lado do campo.",
  sugestao_sem_destino:
    "Esse dado não atualiza o cadastro da família. Ele fica confirmado para a entrevista.",
  sugestao_nao_confirmada:
    "Confirme a sugestão antes de atualizar o cadastro da família.",
  dpp_fora_da_faixa:
    "Essa data provável do parto está longe demais de hoje para entrar no cadastro. Confira a data com a família. Nada foi alterado.",
  dpp_invalida:
    "Essa data não é uma data válida. Nada foi alterado; escreva a data certa no campo.",
  nascimento_registrado:
    "O nascimento desta família já foi registrado, então a data provável não muda mais. Nada foi alterado.",
  parametro_ausente:
    "Falta um ajuste do sistema para conferir essa data. Avise a equipe técnica; nada foi alterado.",
  resultado_grande:
    "O resultado passou de 300 caracteres. Escreva o essencial: o que a família decidiu ou pediu.",
};

export function fraseErroSessao(erro: unknown, acao: string): string {
  const codigo = codigoVenda(erro);
  if (codigo && FRASES[codigo]) return FRASES[codigo];
  // A transcrição da consulta pré-natal recusa com os códigos da operação.
  const daOperacao = codigoOperacao(erro);
  if (daOperacao === "sem_consulta") {
    return "Essa consulta pré-natal não está mais disponível. Atualize a tela.";
  }
  if (daOperacao === "consulta_encerrada") {
    return "Esta consulta foi encerrada e não recebe transcrição.";
  }
  if (erro instanceof ErroRepositorio) {
    if (erro.codigo === "sem_permissao") {
      return "Seu acesso não permite fazer isso. Se deveria permitir, entre de novo com o código do aplicativo de verificação e tente outra vez.";
    }
    if (erro.codigo === "nao_encontrado") {
      return "Esse registro não está mais disponível. Atualize a tela.";
    }
    if (erro.codigo === "funcao_pendente") {
      return "Esta ação ainda não está disponível no sistema. Nada foi alterado; avise a equipe técnica.";
    }
  }
  return `Não foi possível ${acao} agora. Nada foi alterado; tente de novo em instantes.`;
}

/** [R6d] De onde veio a transcrição guardada, no bloco da gravação. */
export const ORIGEM_TRANSCRICAO: Record<OrigemTranscricao, string> = {
  colada: "Transcrição colada na tela.",
  arquivo: "Transcrição lida de um arquivo de texto.",
  google: "Transcrição que chegou sozinha do Google Meet.",
};

/**
 * [R6d] Com parametro.transcricao_google_ativa ligado, a sessão marcada com
 * evento no Google e a transcrição ainda vazia.
 */
export const TRANSCRICAO_CHEGA_SOZINHA =
  "A transcrição do Google Meet chega sozinha alguns minutos depois do fim da reunião. Se preferir, cole o texto ou escolha o arquivo.";

/**
 * Confirmações que a página da conversa mostra depois de uma ação que
 * redireciona (`?feito=`). Ficam aqui para a ação e a página dizerem a mesma
 * frase.
 */
export const FEITO_SESSAO: Record<string, string> = {
  marcada:
    "Conversa marcada. A família passou para Sessão agendada em Vendas e o lembrete da véspera já está nas tarefas.",
  remarcada:
    "Conversa remarcada. O lembrete antigo saiu das tarefas e o novo entrou com a data certa.",
  desfecho_cancelada:
    "Conversa cancelada. O lembrete da véspera saiu das tarefas.",
  desfecho_leonardo:
    "Registrado. A conversa agora é do Leonardo e a Isadora não escreve mais para esta família. Ele recebeu o resumo da Isadora e o seu resultado, e a tarefa de perguntar como foi já está nas tarefas dele.",
  desfecho_isadora_remarca:
    "Registrado. A Isadora vai oferecer outro horário à família, sem cobrar, e a conversa continua com ela.",
  desfecho_sem_mensagem:
    "Registrado. Nenhuma mensagem foi sugerida porque a família está com o freio ou pediu para não ser contatada.",
  desfecho_tarefa_retorno:
    "Registrado. A tarefa de perguntar à família como foi já está nas tarefas, com o texto pronto e o prazo do retorno.",
  desfecho_tarefa_horario:
    "Registrado. A tarefa de oferecer outro horário já está nas suas tarefas, com o texto pronto.",
};
