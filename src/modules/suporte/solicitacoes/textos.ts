import type { EstadoSolicitacao, PrioridadeSolicitacao } from "./tipos";

/**
 * Textos de interface da caixa de solicitações (PRD 12). Tom calmo, frases
 * completas, sem travessão (teste em textos.test.ts). Os textos dos avisos e
 * os limites de tamanho não moram aqui: vêm de `parametro.solicitacoes_suporte`.
 */
export const TEXTOS_SOLICITACOES = {
  titulo: "Solicitações",
  subtitulo:
    "Peça ajuda ao suporte do sistema e acompanhe cada pedido até ele ser resolvido.",
  voltar: "Solicitações",
  nova: "Nova solicitação",
  filtroRotulo: "Filtrar por estado",
  filtroTodas: "Todas",
  vazio: {
    titulo: "Nenhuma solicitação por aqui",
    texto:
      "Quando você abrir uma, ela aparece nesta lista com o estado de cada uma. Assim nada se perde.",
    comFiltro: "Nenhuma solicitação neste estado.",
  },
  lista: {
    abertaPor: "Aberta por",
    respondidaPor: "Respondida por",
    comentarios: (n: number) =>
      n === 0
        ? "Sem comentários"
        : n === 1
          ? "1 comentário"
          : `${n} comentários`,
    abrir: "Abrir",
    atualizada: "Atualizada em",
    suas: "Você vê só as solicitações que abriu.",
    truncada:
      "A lista mostra só as mais recentes. As mais antigas ficam de fora; filtre por estado para achar o que procura.",
    todas: "Você vê as solicitações de todos.",
  },
  formulario: {
    dica: "Descreva o que aconteceu e em qual tela. Não escreva nome de família nem dado de saúde.",
    titulo: "Título",
    tituloAjuda: "Uma frase curta que diga o assunto.",
    descricao: "O que aconteceu",
    descricaoAjuda:
      "O que você tentou fazer, o que apareceu e o que esperava ver.",
    prioridade: "Prioridade",
    tela: "Tela onde aconteceu",
    telaVazio: "Nenhuma tela em especial",
    enviar: "Abrir solicitação",
    enviando: "Abrindo",
    cancelar: "Voltar para a lista",
  },
  detalhe: {
    tituloTela: "Solicitação",
    descricao: "Descrição",
    tela: "Tela de origem",
    prioridade: "Prioridade",
    historico: "Histórico",
    semHistorico: "Ainda sem comentários.",
    mudouPara: (estado: string) => `mudou o estado para ${estado}`,
    voce: "Você",
    comentar: "Comentar",
    comentarRotulo: "Seu comentário",
    comentarEnviar: "Enviar comentário",
    comentarEnviando: "Enviando",
    resolvidaAviso: "Esta solicitação está resolvida. Para comentar, reabra.",
    resolvidaDiretoria:
      "Esta solicitação está resolvida. Para comentar, mude o estado para aberta.",
    resolvidaSoReabre:
      "Esta solicitação está resolvida. Só quem abriu ou a diretoria pode reabrir.",
    estadoIgual:
      "A solicitação já está neste estado, então nada foi registrado. Escolha outro estado para registrar a mudança.",
    estado: "Estado",
    estadoTexto: "Comentário junto com a mudança (opcional)",
    estadoEnviar: "Mudar o estado",
    estadoEnviando: "Mudando",
    reabrir: "Reabrir solicitação",
    reabrirEnviando: "Reabrindo",
    reabrirAjuda:
      "Se o problema voltou, reabra para a equipe do suporte ver de novo.",
    salva: "Pronto, registramos.",
  },
  estados: {
    aberta: "Aberta",
    aguardando: "Aguardando retorno",
    resolvida: "Resolvida",
  } satisfies Record<EstadoSolicitacao, string>,
  estadosAjuda: {
    aberta: "Esperando o suporte",
    aguardando: "Esperando um retorno de quem abriu",
    resolvida: "Resolvida",
  } satisfies Record<EstadoSolicitacao, string>,
  prioridades: {
    baixa: "Baixa",
    normal: "Normal",
    alta: "Alta",
  } satisfies Record<PrioridadeSolicitacao, string>,
  erros: {
    titulo_vazio: "Escreva um título para a solicitação.",
    titulo_grande: "O título está grande demais. Encurte e tente de novo.",
    descricao_vazio: "Conte o que aconteceu para a gente poder ajudar.",
    descricao_grande:
      "A descrição está grande demais. Encurte e tente de novo.",
    comentario_vazio: "Escreva o comentário antes de enviar.",
    comentario_grande:
      "O comentário está grande demais. Encurte e tente de novo.",
    prioridade_invalida: "Escolha uma prioridade da lista.",
    tela_invalida: "Escolha a tela da lista ou deixe em branco.",
    estado_invalido: "Escolha um estado da lista.",
    sem_permissao:
      "Só a diretoria muda o estado de uma solicitação. Você pode comentar e, se ela estava resolvida, reabrir.",
    resolvida: "Esta solicitação está resolvida. Reabra para comentar.",
    nao_encontrada: "Não encontramos essa solicitação. Volte para a lista.",
    parametro_ausente:
      "A caixa de solicitações ainda não foi configurada. Avise a diretoria.",
    parametro_incompleto:
      "A caixa de solicitações está com a configuração incompleta. Avise a diretoria.",
    padrao: "Não deu para salvar agora. Tente de novo em instantes.",
    semAcesso: "Seu acesso não permite usar as solicitações.",
    entrada: "Não deu para entender o pedido. Atualize a tela e tente de novo.",
  },
} as const;

/** Frase para o código de recusa do banco (ou da demonstração). */
export function mensagemDoErro(codigo: string | null): string {
  const erros: Record<string, string> = TEXTOS_SOLICITACOES.erros;
  return (codigo && erros[codigo]) || TEXTOS_SOLICITACOES.erros.padrao;
}
