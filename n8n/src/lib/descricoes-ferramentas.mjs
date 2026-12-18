// Descrições das ferramentas da Isadora (PRD 11.9): o modelo lê, a família não. Fonte
// única: o fluxo 3 do n8n e o motor nativo (src/modules/isadora/ferramentas.ts)
// importam daqui. Dado puro, sem import.
export const DESCRICOES = {
  base_conhecimento:
    'Busca na base de conhecimento aprovada da Kraamzorg: como o cuidado funciona, perguntas frequentes, objeções, políticas, evidências e depoimentos. Pesquise com as palavras da família. Não serve para dúvida clínica.',
  consultar_planos: 'Lista os planos vigentes com valores e parcelas. Use só se o bloco de planos do contexto vier vazio.',
  verificar_cobertura:
    'Confere se a cidade e o bairro onde a família vai estar depois da alta são atendidos. Devolve atendida, confirmar, nao_atendida ou desconhecida. Nunca use o DDD do telefone.',
  verificar_disponibilidade:
    'Confere se há disponibilidade para a DPP na cidade. Devolve disponivel ou confirmar_com_equipe. Precisa da DPP.',
  atualizar_ficha:
    'Registra na ficha cada dado novo que a família contou. Chaves aceitas em "dados": nome, para_quem, dpp (dd/mm/aaaa), semanas (ex.: "29" ou "29s3d"), cidade, bairro, uf, primeira_gestacao (ou primeiro_bebe), gemelar (ou gemeos), rede_apoio, principal_preocupacao (só o tema, curto), parceiro_participa, plano_interesse (ou plano), pagamento_preferido (ou pagamento), origem, historico_sensivel (só verdadeiro ou falso), quer_contratar, decisao_casal (a pessoa vai conversar com o parceiro antes de decidir), nome_parceiro, nome_gestante (no presente, o nome de quem vai ter o bebê), sem_interesse, fechou_com_outro (só quando a pessoa contar que fechou com outra empresa ou outra solução) e nutricao (só quando a pessoa encerrar a conversa dizendo que vai pensar, achou caro ou deixa para depois). Qualquer outra chave é ignorada, sem erro. Nunca registra perda.',
  registrar_retorno: 'Registra que a família pediu para ser chamada depois, com a data combinada ou as semanas-alvo.',
  marcar_nao_contatar: 'Registra o pedido explícito da família para não receber mais mensagens.',
  transferir_para_equipe:
    'Transfere para a equipe só nas exceções de "Quando passar para a equipe": pediu_humano, reclamacao, bebe_nasceu, pos_venda_operacao, parceiro_medico e outro. Nunca para desconto, parcelamento, contrato, área a confirmar, dúvida sem resposta ou reunião: isso é anotar_para_leonardo, consultar_equipe ou a agenda. Não serve para saúde e perda. Devolve uma instrução; siga a instrução ao pé da letra.',
  acionar_equipe_saude:
    'Aciona a coordenação diante de sinal de saúde ou notícia de perda. O sistema envia a mensagem aprovada e avisa a equipe; depois disso a resposta é só [SILENCIO].',
  consultar_horarios_edilaine:
    'Agenda da Edilaine, consultada naquele momento. modo "sugerir" devolve até duas opções livres, com id_opcao, e grava as opções do dia; use preferencia com o que a família contou ("sábado de manhã", "depois das 20h"). modo "conferir" com o id_opcao que a família escolheu confere se aquele horário continua livre (estado livre) ou devolve duas opções novas (estado ocupado). Estados: opcoes, livre, ocupado, sem_horario, invalida, indisponivel. Nunca cite um horário que esta ferramenta não devolveu.',
  agendar_reuniao:
    'Cria a reunião inicial com a Edilaine: exige o id_opcao já conferido e livre e o email da pessoa (email_parceiro se mais alguém for participar). Consulta a agenda de novo, cria o evento com Google Meet e envia o convite. Só confirme a reunião à família se o estado for criada. Estados: criada, ocupado, email_invalido, invalida, falhou, indisponivel.',
  remarcar_reuniao:
    'Muda a reunião já marcada para outro horário: exige o id_opcao novo, já conferido e livre. Estados: remarcada, ocupado, invalida, falhou, indisponivel. Só confirme o novo horário se o estado for remarcada.',
  cancelar_reuniao:
    'Cancela a reunião marcada, só quando a família pede para cancelar. motivo é curto e nas palavras dela. Estados: cancelada, falhou, indisponivel.',
  consultar_equipe:
    'Pergunta algo à equipe sem passar a conversa adiante. tipo "area" para cidade ou bairro a confirmar, tipo "duvida" para pergunta que você não sabe responder, tipo "mesmo_dia" quando a família pede para conversar hoje; pergunta é a dúvida em uma frase, sem dado de saúde. A conversa continua com você e a resposta da equipe volta por aqui. Devolve uma instrução; siga a instrução.',
  anotar_para_leonardo:
    'Guarda uma frase curta no resumo que o Leonardo recebe depois da reunião com a Edilaine: pedido de desconto, cupom, mais parcelas, outra condição de pagamento, indicação de médico, dúvida de contrato, vontade de contratar ou uma objeção com as palavras da família. Sem dado clínico. Obrigatória sempre que você disser que o Leonardo trata algo depois da reunião.',
};
