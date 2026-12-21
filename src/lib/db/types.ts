// Gerado por scripts/gerar-tipos-local.mjs (pnpm db:types:local).
// Não edite à mão: rode o script de novo depois de cada migration.
// Mesmo formato do `supabase gen types typescript` (pnpm db:types).

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

export type Database = {
  // Permite instanciar o createClient com as opções certas do PostgREST.
  __InternalSupabase: {
    PostgrestVersion: "12";
  };
  api: {
    Tables: {
      [_ in never]: never;
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      acionar_freio: {
        Args: {
          estado: Database["public"]["Enums"]["estado_sensivel"];
          familia_id: string;
          motivo?: string;
        };
        Returns: Json;
      };
      agenda: {
        Args: { ate: string; desde: string; profissional_id?: string };
        Returns: Json;
      };
      agendar_consulta_prenatal: {
        Args: {
          agendada_para: string;
          conduzida_por?: string;
          familia_id: string;
        };
        Returns: Json;
      };
      agendar_sessao_venda: {
        Args: {
          agendada_para: string;
          conduzida_por: string;
          familia_id: string;
          handoff_id?: string;
          link_reuniao: string;
          opcoes_informadas?: string;
        };
        Returns: Json;
      };
      alertas_clinicos: {
        Args: { familia_id?: string; situacao?: string };
        Returns: Json;
      };
      alocacao_familia: {
        Args: { familia_id: string };
        Returns: Json;
      };
      apresentacao_profissional: {
        Args: { profissional_id: string };
        Returns: Json;
      };
      aprovar_desconto: {
        Args: { oportunidade_id: string };
        Returns: Json;
      };
      aprovar_pedido_venda: {
        Args: { contrato_id: string };
        Returns: Json;
      };
      alterar_clausula_pedido: {
        Args: {
          clausula: string;
          contrato_id: string;
          motivo: string;
          texto: string;
        };
        Returns: Json;
      };
      clausulas_do_pedido: {
        Args: { contrato_id: string };
        Returns: Json;
      };
      definir_papeis: {
        Args: {
          papeis: Database["public"]["Enums"]["papel_usuario"][];
          usuario_id: string;
        };
        Returns: Json;
      };
      usuarios_para_vincular_profissional: {
        Args: { profissional_id?: string };
        Returns: {
          nome: string;
          usuario_id: string;
        }[];
      };
      gerar_link_ficha_pedido: {
        Args: {
          gestante_nome?: string;
          oportunidade_id: string;
          pagador_nome?: string;
          pagador_pessoa_id?: string;
          para_quem?: string;
        };
        Returns: Json;
      };
      pedido_cobranca: {
        Args: { contrato_id: string };
        Returns: Json;
      };
      pedido_registrar_link: {
        Args: { cobranca_id: string; slug?: string; url: string };
        Returns: Json;
      };
      pedido_venda: {
        Args: { familia_id: string };
        Returns: Json;
      };
      revisar_pedido_venda: {
        Args: {
          condicoes_especiais: string | null;
          contrato_id: string;
          desconto_centavos: number | null;
          forma_pagamento: string;
          modelo: string;
          motivo: string;
          pacote_versao_id: string;
          taxa_deslocamento_centavos: number;
        };
        Returns: Json;
      };
      aprovar_evolucao: {
        Args: { p_relatorio_id: string; p_versao_base?: number };
        Returns: Json;
      };
      arquivo_da_nota: {
        Args: { p_nota_id: string; p_tipo: string };
        Returns: Json;
      };
      atribuir_designacao: {
        Args: {
          familia_id: string;
          motivo: string;
          papel: Database["public"]["Enums"]["papel_designacao"];
          profissional_id: string;
        };
        Returns: Json;
      };
      atualizar_ocorrencia: {
        Args: {
          p_nota?: string;
          p_ocorrencia_id: string;
          p_prioridade?: string;
          p_privada?: boolean;
          p_responsavel_id?: string;
          p_status?: string;
          p_versao_base?: number;
        };
        Returns: Json;
      };
      atualizar_status_modelo_whatsapp: {
        Args: { p_id: string; p_motivo?: string; p_status: string };
        Returns: undefined;
      };
      audio_da_visita_para_ouvir: {
        Args: { audio_id: string };
        Returns: Json;
      };
      audios_da_familia: {
        Args: { p_familia_id: string };
        Returns: Json;
      };
      audios_do_acompanhamento: {
        Args: { p_acompanhamento_id: string };
        Returns: Json;
      };
      avancar_pos_venda: {
        Args: { p_pos_venda_id: string };
        Returns: Json;
      };
      baixar_cobranca_manual: {
        Args: {
          cobranca_id: string;
          comprovante_path: string;
          motivo: string;
          valor_pago_centavos: number;
        };
        Returns: Json;
      };
      base_conhecimento_aprovar: {
        Args: { id: string };
        Returns: Json;
      };
      base_conhecimento_listar: {
        Args: never;
        Returns: Json;
      };
      base_conhecimento_salvar: {
        Args: {
          fonte?: string;
          id: string;
          texto: string;
          tipo: string;
          titulo: string;
        };
        Returns: Json;
      };
      base_evolucao: {
        Args: { p_acompanhamento_id: string };
        Returns: Json;
      };
      buscar_duplicatas_pipeline: {
        Args: never;
        Returns: Json;
      };
      card_enfermeira: {
        Args: { familia_id: string };
        Returns: Json;
      };
      capacidade: {
        Args: { semanas?: number };
        Returns: Json;
      };
      checklist_visita: {
        Args: { visita_id: string };
        Returns: Json;
      };
      cobranca: {
        Args: { cobranca_id: string };
        Returns: Json;
      };
      cobrancas: {
        Args: { situacao?: string };
        Returns: Json;
      };
      concluir_envio_contrato: {
        Args: { autentique_doc_id: string; contrato_id: string };
        Returns: Json;
      };
      condutores_sessao_venda: {
        Args: never;
        Returns: { id: string; nome: string }[];
      };
      consultas_equipe: {
        Args: { situacao?: string };
        Returns: {
          conversa_id: string;
          criado_em: string;
          destino: Database["public"]["Enums"]["handoff_destino"];
          devolvida_em: string;
          expira_em: string;
          familia_id: string;
          familia_nome: string;
          id: string;
          pergunta: string;
          preferencia: Json;
          respondida_em: string;
          respondida_por_nome: string;
          resposta: string;
          status: Database["public"]["Enums"]["status_consulta_equipe"];
          tipo: Database["public"]["Enums"]["tipo_consulta_equipe"];
        }[];
      };
      contato_medico_situacao: {
        Args: { familia_id: string };
        Returns: Json;
      };
      contrato_situacao: {
        Args: { familia_id: string };
        Returns: Json;
      };
      copiloto_config: {
        Args: never;
        Returns: Json;
      };
      copiloto_conversao: {
        Args: { ate?: string; desde?: string };
        Returns: Json;
      };
      copiloto_historico: {
        Args: { limite?: number };
        Returns: Json;
      };
      copiloto_leads_origem: {
        Args: { ate?: string; desde?: string };
        Returns: Json;
      };
      copiloto_ocupacao: {
        Args: { semana_desde?: string; semanas?: number };
        Returns: Json;
      };
      copiloto_pipeline: {
        Args: { pipeline?: number };
        Returns: Json;
      };
      copiloto_receita: {
        Args: { ate?: string; desde?: string };
        Returns: Json;
      };
      copiloto_registrar: {
        Args: {
          ferramenta: string;
          motivo?: string;
          parametros: Json;
          pergunta: string;
          situacao: string;
          tokens_entrada?: number;
          tokens_saida?: number;
        };
        Returns: Json;
      };
      dados_contrato: {
        Args: { completo?: boolean; pessoa_id: string };
        Returns: Json;
      };
      dados_emissao_nota: {
        Args: { p_nota_id: string };
        Returns: Json;
      };
      dados_envio_evolucao: {
        Args: { p_relatorio_id: string };
        Returns: Json;
      };
      dados_link_pagamento: {
        Args: { cobranca_id: string };
        Returns: Json;
      };
      dados_para_contrato: {
        Args: { contrato_id: string };
        Returns: Json;
      };
      desfazer_freio: {
        Args: { familia_id: string };
        Returns: Json;
      };
      despesas: {
        Args: { mes?: string };
        Returns: Json;
      };
      devolver_evolucao: {
        Args: { p_motivo: string; p_relatorio_id: string };
        Returns: Json;
      };
      dre: {
        Args: { mes?: string };
        Returns: Json;
      };
      eliminar_titular: {
        Args: { familia_id: string; motivo: string };
        Returns: Json;
      };
      enviar_evolucao_para_revisao: {
        Args: { p_relatorio_id: string; p_versao_base?: number };
        Returns: Json;
      };
      equipe: {
        Args: { dia?: string; incluir_inativas?: boolean; regiao_id?: string };
        Returns: Json;
      };
      escala_semanal: {
        Args: { regiao_id?: string; semana?: string };
        Returns: Json;
      };
      evolucao: {
        Args: { p_relatorio_id: string };
        Returns: Json;
      };
      evolucoes: {
        Args: { p_situacao?: string };
        Returns: Json;
      };
      extrato: {
        Args: { importacao_id?: string };
        Returns: Json;
      };
      familias_do_dia: {
        Args: { dia?: string };
        Returns: {
          bairro: string;
          cidade: string;
          contato_nome: string;
          contato_telefone: string;
          data: string;
          data_alta: string;
          data_inicio_efetivo: string;
          data_nascimento: string;
          dia_numero: number;
          dpp: string;
          endereco_atendimento: Json;
          estado_sensivel: Database["public"]["Enums"]["estado_sensivel"];
          familia_id: string;
          gemelar: boolean;
          hora_prevista: string;
          nome_exibicao: string;
          profissional_id: string;
          uf: string;
          visita_estado: Database["public"]["Enums"]["estado_visita"];
          visita_id: string;
        }[];
      };
      fechar_alerta_clinico: {
        Args: { alerta_id: string; versao_base?: number };
        Returns: Json;
      };
      ficha_assistencial: {
        Args: { familia_id: string };
        Returns: Json;
      };
      gerar_cobranca: {
        Args: { contrato_id: string };
        Returns: Json;
      };
      gerar_link_formulario_contrato: {
        Args: { oportunidade_id: string };
        Returns: Json;
      };
      gravar_transcricao_audio: {
        Args: { p_audio_id: string; p_texto: string };
        Returns: Json;
      };
      gerar_link_pesquisa: {
        Args: { p_pos_venda_id: string };
        Returns: Json;
      };
      importar_cliente_legado: {
        Args: {
          data_alta?: string;
          data_nascimento?: string;
          dias_atendimento?: number;
          dpp: string;
          enfermeira?: string;
          etapa: string;
          nome: string;
          p_data_entrevista?: string;
          p_data_venda?: string;
          p_dpp_ficha?: string;
          p_forma_pagamento?: string;
          p_maternidade?: string;
          p_pacote?: string;
          p_parcelas?: number;
          p_tipo_de_parto?: string;
          p_valor_centavos?: number;
          p_versao_esperada?: string;
          periodo_visitas?: Database["public"]["Enums"]["periodo_visita"];
          primeira_visita?: string;
          telefone_e164: string;
        };
        Returns: Json;
      };
      importar_extrato: {
        Args: { arquivo_hash: string; formato: string; linhas: Json };
        Returns: Json;
      };
      inadimplencia: {
        Args: never;
        Returns: Json;
      };
      indicacao_registrar: {
        Args: {
          familia_id: string;
          familia_promotora_id?: string;
          medico_id?: string;
          observacao?: string;
        };
        Returns: Json;
      };
      indicacoes_relatorio: {
        Args: { ate?: string; desde?: string };
        Returns: Json;
      };
      iniciar_transcricao_audio: {
        Args: { p_audio_id: string };
        Returns: Json;
      };
      iniciar_emissao_nota: {
        Args: { p_nota_id: string };
        Returns: Json;
      };
      justificar_freio: {
        Args: { familia_id: string; motivo: string };
        Returns: Json;
      };
      lancamentos: {
        Args: { mes?: string };
        Returns: Json;
      };
      lead_origem: {
        Args: { familias?: string[] };
        Returns: {
          codigo_origem: string;
          familia_id: string;
          indicacao_familia_id: string;
          indicacao_medico_id: string;
          origem: Database["public"]["Enums"]["origem_lead"];
          origem_outro: string | null;
          utm: Json;
        }[];
      };
      liberar_envio_contrato: {
        Args: { contrato_id: string };
        Returns: Json;
      };
      log_auditoria: {
        Args: {
          ate?: string;
          desde?: string;
          entidade?: string;
          entidade_id?: string;
          limite?: number;
        };
        Returns: Database["public"]["Tables"]["log_auditoria"]["Row"][];
      };
      log_auditoria_consulta: {
        Args: {
          acao?: string;
          ate: string;
          desde: string;
          entidade?: string;
          pagina?: number;
          por_pagina?: number;
          usuario_id?: string;
        };
        Returns: Json;
      };
      manuais_listar: {
        Args: never;
        Returns: Json;
      };
      manual_confirmar_leitura: {
        Args: { versao_id: string };
        Returns: Json;
      };
      manual_leituras: {
        Args: { manual_id: string };
        Returns: Json;
      };
      manual_obter: {
        Args: { manual_id: string };
        Returns: Json;
      };
      manual_salvar: {
        Args: {
          ativo?: boolean;
          categoria: string;
          conteudo: string;
          manual_id: string;
          papeis_alvo: Database["public"]["Enums"]["papel_usuario"][];
          resumo_mudanca?: string;
          titulo: string;
        };
        Returns: Json;
      };
      marcar_pesquisa_enviada: {
        Args: { p_pos_venda_id: string };
        Returns: Json;
      };
      marcar_equipe: {
        Args: { categoria: string; conversa_id?: string; familia_id?: string };
        Returns: Json;
      };
      marketing_canais: {
        Args: never;
        Returns: Json;
      };
      marketing_canal_salvar: {
        Args: {
          ativo?: boolean;
          codigo: string;
          id: string;
          nome: string;
          origem: Database["public"]["Enums"]["origem_lead"];
        };
        Returns: Json;
      };
      marketing_custo_salvar: {
        Args: { canal_id: string; mes: string; valor_centavos: number };
        Returns: Json;
      };
      marketing_exportar: {
        Args: { ate?: string; desde?: string };
        Returns: Json;
      };
      marketing_funil: {
        Args: { ate?: string; desde?: string };
        Returns: { estagio: string; oportunidades: number; pipeline: number }[];
      };
      marketing_leads_por_origem: {
        Args: { ate?: string; desde?: string };
        Returns: {
          ganhos: number;
          leads: number;
          origem: Database["public"]["Enums"]["origem_lead"];
          qualificados: number;
        }[];
      };
      marketing_relatorio: {
        Args: { ate?: string; desde?: string };
        Returns: Json;
      };
      mesclar_familias: {
        Args: {
          familia_fica_id: string;
          familia_perde_id: string;
          oportunidade_fica_id?: string;
        };
        Returns: Json;
      };
      metricas_agente: {
        Args: { ate: string; desde: string };
        Returns: Json;
      };
      meus_pagamentos: {
        Args: never;
        Returns: Json;
      };
      minhas_ofertas: {
        Args: never;
        Returns: Json;
      };
      modelo_whatsapp_aprovado: {
        Args: { p_idioma?: string; p_mensagem_chave: string };
        Returns: Json;
      };
      modelos_whatsapp: {
        Args: never;
        Returns: Json;
      };
      nota_fiscal: {
        Args: { p_nota_id: string };
        Returns: Json;
      };
      nomes_de_clientes: {
        Args: { p_familias: string[] };
        Returns: {
          familia_id: string;
          nome: string;
        }[];
      };
      notas_fiscais: {
        Args: { p_situacao?: string };
        Returns: Json;
      };
      ocorrencia: {
        Args: { p_ocorrencia_id: string };
        Returns: Json;
      };
      ocorrencias: {
        Args: { p_familia_id?: string; p_situacao?: string };
        Returns: Json;
      };
      oferecer_designacao: {
        Args: {
          familia_id: string;
          papel: Database["public"]["Enums"]["papel_designacao"];
          profissional_id: string;
        };
        Returns: Json;
      };
      pagamentos_equipe: {
        Args: { mes?: string };
        Returns: Json;
      };
      pagar_equipe: {
        Args: { data?: string; pagamento_id: string };
        Returns: Json;
      };
      painel_executivo: {
        Args: { mes?: string };
        Returns: Json;
      };
      parametros_da_tela: {
        Args: { chaves?: string[] };
        Returns: { atualizado_em: string; chave: string; valor: Json }[];
      };
      parceiro_contato_registrar: {
        Args: { medico_id: string; observacao?: string };
        Returns: Json;
      };
      parceiro_salvar: {
        Args: {
          email?: string;
          especialidade: Database["public"]["Enums"]["especialidade_medico"];
          estado?: string;
          hospital?: string;
          medico_id: string;
          nome: string;
          observacao?: string;
          proximo_contato_em?: string;
          telefone?: string;
        };
        Returns: Json;
      };
      parceiro_tarefa_criar: {
        Args: { medico_id: string; titulo: string; vence_em?: string };
        Returns: Json;
      };
      parceiros_listar: {
        Args: never;
        Returns: Json;
      };
      pausar_conversa: {
        Args: { conversa_id: string; motivo?: string };
        Returns: Json;
      };
      pdf_evolucao: {
        Args: { p_relatorio_id: string };
        Returns: Json;
      };
      pipeline_colunas: { Args: never; Returns: Json };
      pipeline_colunas_p1: { Args: never; Returns: Json };
      pipeline_equipe: {
        Args: never;
        Returns: {
          automatico: boolean;
          categoria: string;
          conversa_id: string;
          familia_id: string | null;
          nome: string | null;
          ultima_atividade_em: string;
        }[];
      };
      pipeline_pendencias: {
        Args: { familias: string[] };
        Returns: {
          contrato_assinado: boolean;
          familia_id: string;
          pagamento_confirmado: boolean;
        }[];
      };
      pode_enviar_mensagem: {
        Args: {
          canal?: Database["public"]["Enums"]["modo_mensageria"];
          categoria: Database["public"]["Enums"]["categoria_automacao"];
          familia_id: string;
        };
        Returns: Json;
      };
      portal_familia: {
        Args: never;
        Returns: Json;
      };
      portal_familia_acessos: {
        Args: { familia_id?: string };
        Returns: Json;
      };
      portal_familia_liberar: {
        Args: { pessoa_id: string };
        Returns: Json;
      };
      portal_familia_suspender: {
        Args: { pessoa_id: string };
        Returns: Json;
      };
      portal_familias: {
        Args: never;
        Returns: Json;
      };
      portal_hoje: {
        Args: { dia?: string };
        Returns: Json;
      };
      portal_perfil: {
        Args: never;
        Returns: Json;
      };
      pos_vendas: {
        Args: { p_situacao?: string };
        Returns: Json;
      };
      prenatal_abrir: {
        Args: { familia_id: string };
        Returns: Json;
      };
      prenatal_concluir: {
        Args: { consulta_id: string };
        Returns: Json;
      };
      prenatal_consultas: {
        Args: never;
        Returns: Json;
      };
      prenatal_estado: {
        Args: { familia_id: string };
        Returns: Json;
      };
      prenatal_salvar_campo: {
        Args: {
          bloco: string;
          campo: string;
          consulta_id: string;
          item_id?: string;
          motivo?: string;
          progresso?: Json;
          valor: Json;
          versao_base?: number;
        };
        Returns: Json;
      };
      previa_pacote_legado: {
        Args: { p_data_venda?: string; p_dias?: number; p_pacote?: string };
        Returns: Json;
      };
      previsao_recebimentos: {
        Args: never;
        Returns: Json;
      };
      profissionais_portal: {
        Args: never;
        Returns: Json;
      };
      profissional_portal_salvar: {
        Args: {
          autoriza_foto: boolean;
          autoriza_nome: boolean;
          foto_path?: string;
          profissional_id: string;
        };
        Returns: Json;
      };
      proposta: {
        Args: { oportunidade_id: string };
        Returns: Json;
      };
      radar_nascimentos: {
        Args: { regiao_id?: string };
        Returns: Json;
      };
      reagendar_cascata: {
        Args: {
          acompanhamento_id: string;
          forcar?: boolean;
          motivo?: string;
          nova_data_inicio: string;
          simular?: boolean;
        };
        Returns: Json;
      };
      reagendar_visita: {
        Args: {
          data: string;
          forcar?: boolean;
          hora_prevista?: string;
          motivo?: string;
          profissional_id?: string;
          simular?: boolean;
          visita_id: string;
        };
        Returns: Json;
      };
      reconciliar_extrato: {
        Args: { importacao_id?: string };
        Returns: Json;
      };
      reenviar_notificacao_handoff: {
        Args: { handoff_id: string };
        Returns: Json;
      };
      registrar_acionamento_alerta: {
        Args: {
          acionado_em: string;
          alerta_id: string;
          conduta_adotada: string;
          orientacao_medica: string;
          sinal_identificado: string;
          versao_base: number;
        };
        Returns: Json;
      };
      registrar_adendo: {
        Args: { conteudo: string; motivo: string; registro_id: string };
        Returns: Json;
      };
      registrar_alerta_clinico: {
        Args: {
          bebe_id?: string;
          campo?: string;
          instrumento_versao: string;
          manual?: boolean;
          regra_id: string;
          valor_observado?: string;
          visita_id: string;
        };
        Returns: Json;
      };
      registrar_alta: {
        Args: {
          data_alta: string;
          familia_id: string;
          periodo?: Database["public"]["Enums"]["periodo_visita"];
          primeira_visita?: string;
        };
        Returns: Json;
      };
      registrar_anexo_audio: {
        Args: { arquivo_path: string; duracao_seg?: number; visita_id: string };
        Returns: Json;
      };
      registrar_atendimento: {
        Args: {
          alertas?: Json;
          assinado_em_ms: number;
          assinatura: string;
          dados: Json;
          instrumento_versao: string;
          resumo: string;
          sincronizado_de?: string;
          visita_id: string;
        };
        Returns: Json;
      };
      registrar_chegada: {
        Args: {
          quando?: string;
          via_sincronizacao?: boolean;
          visita_id: string;
        };
        Returns: Json;
      };
      registrar_contrato_gerado: {
        Args: { contrato_id: string; pdf_path: string; pdf_sha256: string };
        Returns: Json;
      };
      registrar_desfecho_sessao_venda: {
        Args: {
          desfecho: Database["public"]["Enums"]["status_sessao"];
          parceiro_presente?: boolean;
          resultado?: string;
          sessao_id: string;
        };
        Returns: Json;
      };
      registrar_envio_evolucao: {
        Args: {
          p_enviados: Json;
          p_erro?: string;
          p_pdf_path: string;
          p_relatorio_id: string;
        };
        Returns: Json;
      };
      registrar_envio_tarefa: {
        Args: { tarefa_id: string; texto: string };
        Returns: Json;
      };
      registrar_gravacao_sessao_venda: {
        Args: {
          consentimento: boolean;
          sessao_id: string;
          transcricao?: string;
        };
        Returns: Json;
      };
      registrar_inscricao_push: {
        Args: { p_chaves: Json; p_endpoint: string };
        Returns: undefined;
      };
      registrar_link_pagamento: {
        Args: { cobranca_id: string; slug?: string; url: string };
        Returns: Json;
      };
      registrar_nascimento: {
        Args: {
          bebes: Json;
          data_nascimento: string;
          familia_id: string;
          previsao_alta?: string;
        };
        Returns: Json;
      };
      registrar_nota_manual: {
        Args: {
          p_emitida_em: string;
          p_nota_id: string;
          p_numero: string;
          p_pdf_path?: string;
          p_provider?: string;
          p_xml_path?: string;
        };
        Returns: Json;
      };
      registrar_ocorrencia: {
        Args: {
          p_descricao: string;
          p_familia_id: string;
          p_prioridade: string;
          p_privada: boolean;
          p_profissional_id: string;
          p_responsavel_id?: string;
          p_tipo: string;
          p_titulo: string;
        };
        Returns: Json;
      };
      registrar_previsao_alta: {
        Args: { familia_id: string; previsao_alta: string };
        Returns: Json;
      };
      registrar_resultado_nota: {
        Args: {
          p_erro?: string;
          p_estado: string;
          p_nota_id: string;
          p_numero?: string;
          p_pdf_path?: string;
          p_provider_ref?: string;
          p_xml_path?: string;
        };
        Returns: Json;
      };
      registrar_saida: {
        Args: {
          quando?: string;
          via_sincronizacao?: boolean;
          visita_id: string;
        };
        Returns: Json;
      };
      remarcar_sessao_venda: {
        Args: {
          agendada_para: string;
          conduzida_por?: string;
          link_reuniao?: string;
          sessao_id: string;
        };
        Returns: Json;
      };
      remover_bloqueio_agenda: {
        Args: { id: string };
        Returns: Json;
      };
      remover_despesa: {
        Args: { despesa_id: string; motivo: string };
        Returns: undefined;
      };
      remover_inscricao_push: {
        Args: { p_endpoint: string };
        Returns: undefined;
      };
      reservar_envio_contrato: {
        Args: { contrato_id: string };
        Returns: Json;
      };
      resolver_transferencia: {
        Args: { desfecho: string; handoff_id: string };
        Returns: Json;
      };
      responder_consulta_equipe: {
        Args: { consulta_id: string; resposta?: string };
        Returns: Json;
      };
      responder_designacao: {
        Args: { aceita: boolean; designacao_id: string; motivo?: string };
        Returns: Json;
      };
      responsaveis_ocorrencia: {
        Args: never;
        Returns: Json;
      };
      retomar_agente: {
        Args: { conversa_id: string };
        Returns: Json;
      };
      retomar_pausa_conversa: {
        Args: { conversa_id: string };
        Returns: Json;
      };
      reverter_freio: {
        Args: {
          estado: Database["public"]["Enums"]["estado_sensivel"];
          familia_id: string;
          justificativa: string;
        };
        Returns: Json;
      };
      revogar_sessoes: {
        Args: { usuario_id: string };
        Returns: Json;
      };
      salvar_bloqueio_agenda: {
        Args: {
          fim: string;
          id: string;
          inicio: string;
          motivo: string;
          profissional_id: string;
        };
        Returns: Json;
      };
      salvar_despesa: {
        Args: {
          canal?: Database["public"]["Enums"]["origem_lead"];
          categoria: string;
          data: string;
          descricao: string;
          despesa_id: string;
          fornecedor: string;
          valor_centavos: number;
        };
        Returns: Json;
      };
      salvar_documento_profissional: {
        Args: {
          id: string;
          numero: string;
          profissional_id: string;
          tipo: string;
          validade: string;
        };
        Returns: Json;
      };
      salvar_evolucao: {
        Args: {
          p_acompanhamento_id: string;
          p_bebe_id: string;
          p_conteudo: Json;
          p_erros: Json;
          p_tipo: string;
          p_versao_base?: number;
        };
        Returns: Json;
      };
      salvar_modelo_whatsapp: {
        Args: {
          p_categoria: string;
          p_id: string;
          p_idioma: string;
          p_mensagem_chave: string;
          p_nome_meta: string;
          p_texto: string;
          p_valores_padrao?: Json;
          p_variaveis: string[];
        };
        Returns: string;
      };
      salvar_pipeline_colunas: {
        Args: { p_colunas: Json; p_pipeline: number };
        Returns: undefined;
      };
      trocar_foto_profissional: {
        Args: { caminho: string; profissional_id: string };
        Returns: Json;
      };
      salvar_apresentacao_profissional: {
        Args: { apresentacao: string; profissional_id: string };
        Returns: Json;
      };
      salvar_profissional: {
        Args: {
          adicional_deslocamento_centavos: number;
          ativa: boolean;
          conselho_numero: string;
          conselho_uf: string;
          funcao: string;
          id: string;
          nome: string;
          regioes: string[];
          telefone_e164: string;
          usuario_id?: string;
          valor_hora_centavos: number;
          vinculo: Database["public"]["Enums"]["vinculo_profissional"];
        };
        Returns: Json;
      };
      salvar_proposta: {
        Args: {
          condicao_id?: string;
          desconto_motivo?: string;
          desconto_pct?: number;
          oportunidade_id: string;
          pacote_versao_id: string;
          pagador_nome?: string;
          pagador_pessoa_id?: string;
          para_quem?: string;
          parcelas: number;
        };
        Returns: Json;
      };
      salvar_resumo_sessao_venda: {
        Args: { resumo: Json; sessao_id: string };
        Returns: Json;
      };
      sessao_venda_gravacao: {
        Args: { sessao_id: string };
        Returns: Json;
      };
      sessoes_venda: {
        Args: {
          ate?: string;
          da_familia?: string;
          da_sessao?: string;
          desde?: string;
        };
        Returns: {
          agendada_para: string;
          agendada_por: Database["public"]["Enums"]["origem_agendamento_sessao"];
          conduzida_por: string;
          conduzida_por_nome: string;
          conversa_com: string;
          criado_em: string;
          data_nascimento: string;
          dpp: string;
          estado_sensivel: Database["public"]["Enums"]["estado_sensivel"];
          familia_id: string;
          familia_nome: string;
          gravacao_registrada: boolean;
          id: string;
          lembrete_enviado_em: string;
          link_reuniao: string;
          opcoes_informadas: string;
          parceiro_presente: boolean;
          pode_ver_gravacao: boolean;
          realizada_em: string;
          resultado: string;
          resumo_isadora: string;
          status: Database["public"]["Enums"]["status_sessao"];
        }[];
      };
      sincronizacao_item: {
        Args: { item_id: string };
        Returns: Json;
      };
      sincronizacao_registrar: {
        Args: {
          campo: string;
          conflito?: Json;
          criado_no_cliente_em: string;
          entidade: string;
          entidade_id: string;
          item_id: string;
          payload: Json;
          status: Database["public"]["Enums"]["status_sync"];
          versao_base: number;
        };
        Returns: undefined;
      };
      status_cobranca: {
        Args: { familia_id: string };
        Returns: {
          cobranca_id: string;
          contrato_id: string;
          nota_status: Database["public"]["Enums"]["status_nota"];
          pago_em: string;
          parcela: number;
          status: Database["public"]["Enums"]["status_cobranca"];
          vencimento: string;
        }[];
      };
      status_entrega_conversa: {
        Args: { p_conversa_id: string };
        Returns: Json;
      };
      status_equipe: {
        Args: { regiao_id?: string; semana?: string };
        Returns: {
          dia: string;
          nome: string;
          profissional_id: string;
          status: Database["public"]["Enums"]["status_profissional"];
        }[];
      };
      supervisao_medica_telefone: {
        Args: never;
        Returns: string;
      };
      talento_avaliar: {
        Args: {
          candidata_id: string;
          notas: Json;
          observacoes?: string;
          respostas: Json;
        };
        Returns: Json;
      };
      talento_estado: {
        Args: { candidata_id: string; estado: string };
        Returns: Json;
      };
      documentos_profissional_arquivos: {
        Args: { profissional_id: string };
        Returns: Json;
      };
      documento_profissional_caminho: {
        Args: { documento_id: string };
        Returns: Json;
      };
      anexar_documento_profissional: {
        Args: { caminho: string; documento_id: string };
        Returns: Json;
      };
      registrar_familia_anexo: {
        Args: {
          anexo_id: string;
          bytes: number;
          familia_id: string;
          sha256: string;
        };
        Returns: string;
      };
      listar_familia_anexos: {
        Args: { familia_id: string };
        Returns: Json;
      };
      obter_familia_anexo: {
        Args: { anexo_id: string; familia_id: string };
        Returns: string;
      };
      anexar_pdf_contrato_legado: {
        Args: { p_contrato_id: string; p_familia_id: string; p_sha256: string };
        Returns: string;
      };
      reservar_pdf_legado_autentique: {
        Args: {
          p_contrato_id: string;
          p_familia_id: string;
          p_documento: string;
          p_sha256: string;
          p_detalhe_sha256: string;
        };
        Returns: Json;
      };
      ligar_pdf_legado_autentique: {
        Args: {
          p_reserva_id: string;
          p_contrato_id: string;
          p_familia_id: string;
          p_documento: string;
          p_sha256: string;
          p_detalhe_sha256: string;
          p_so_conferir: boolean;
        };
        Returns: string;
      };
      desfazer_pdf_legado_autentique: {
        Args: { p_reserva_id: string };
        Returns: string;
      };
      talento_anexos: {
        Args: { candidata_id: string };
        Returns: Json;
      };
      talento_anexar: {
        Args: {
          candidata_id: string;
          caminho: string;
          tamanho_bytes: number;
          tipo: string;
        };
        Returns: Json;
      };
      talento_anexo_caminho: {
        Args: { anexo_id: string };
        Returns: Json;
      };
      talento_obter: {
        Args: { candidata_id: string };
        Returns: Json;
      };
      talento_salvar: {
        Args: {
          apresentacao?: string;
          candidata_id: string;
          cidade?: string;
          conselho?: string;
          email?: string;
          nome: string;
          observacoes?: string;
          telefone?: string;
        };
        Returns: Json;
      };
      talentos_listar: {
        Args: { estado?: string };
        Returns: Json;
      };
      talentos_roteiro: {
        Args: never;
        Returns: Json;
      };
      tarefas_por_equipe: {
        Args: never;
        Returns: Json;
      };
      transicionar: {
        Args: {
          entidade_id: string;
          maquina: string;
          motivo?: string;
          para: string;
        };
        Returns: Json;
      };
      transicoes_permitidas: {
        Args: { de?: string; maquina: string };
        Returns: {
          automatica: boolean;
          destino: string;
          origem: string;
          papel_minimo: Database["public"]["Enums"]["papel_usuario"];
          pode: boolean;
        }[];
      };
      trilha_salvar: {
        Args: {
          ativa: boolean;
          manual_ids: string[];
          nome: string;
          papel_alvo: Database["public"]["Enums"]["papel_usuario"];
          trilha_id: string;
        };
        Returns: Json;
      };
      trilhas_listar: {
        Args: never;
        Returns: Json;
      };
      ultima_ingestao_base: {
        Args: never;
        Returns: Json;
      };
      voltar_para_leads: { Args: { conversa_id: string }; Returns: Json };
      vincular_nova_gestacao: {
        Args: { familia_anterior_id: string; familia_id: string };
        Returns: Json;
      };
      whatsapp_janela_horas: {
        Args: never;
        Returns: number;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
  public: {
    Tables: {
      acompanhamento: {
        Row: {
          atualizado_em: string;
          contrato_id: string;
          criado_em: string;
          criado_por: string | null;
          dias_contratados: number;
          encerramento: string | null;
          estado: Database["public"]["Enums"]["estado_acompanhamento"];
          familia_id: string;
          horas_por_visita: number;
          id: string;
          inicio_efetivo: string | null;
          periodo: Database["public"]["Enums"]["periodo_visita"] | null;
          previsao_alta: string | null;
        };
        Insert: {
          atualizado_em?: string;
          contrato_id: string;
          criado_em?: string;
          criado_por?: string | null;
          dias_contratados: number;
          encerramento?: string | null;
          estado?: Database["public"]["Enums"]["estado_acompanhamento"];
          familia_id: string;
          horas_por_visita: number;
          id?: string;
          inicio_efetivo?: string | null;
          periodo?: Database["public"]["Enums"]["periodo_visita"] | null;
          previsao_alta?: string | null;
        };
        Update: {
          atualizado_em?: string;
          contrato_id?: string;
          criado_em?: string;
          criado_por?: string | null;
          dias_contratados?: number;
          encerramento?: string | null;
          estado?: Database["public"]["Enums"]["estado_acompanhamento"];
          familia_id?: string;
          horas_por_visita?: number;
          id?: string;
          inicio_efetivo?: string | null;
          periodo?: Database["public"]["Enums"]["periodo_visita"] | null;
          previsao_alta?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "acompanhamento_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contrato";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "acompanhamento_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "acompanhamento_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
        ];
      };
      alerta_clinico: {
        Row: {
          acionado_em: string | null;
          atualizado_em: string;
          bebe_id: string | null;
          campo: string | null;
          conduta: string;
          conduta_adotada: string | null;
          criado_em: string;
          criado_por: string | null;
          familia_id: string;
          fechado_em: string | null;
          fechado_por: string | null;
          id: string;
          instrumento_versao: string;
          orientacao_medica: string | null;
          reconhecido_em: string | null;
          reconhecido_por: string | null;
          regra_id: string;
          severidade: Database["public"]["Enums"]["severidade"];
          sinal_identificado: string | null;
          valor_observado: string | null;
          versao: number;
          visita_id: string | null;
        };
        Insert: {
          acionado_em?: string | null;
          atualizado_em?: string;
          bebe_id?: string | null;
          campo?: string | null;
          conduta: string;
          conduta_adotada?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          familia_id: string;
          fechado_em?: string | null;
          fechado_por?: string | null;
          id?: string;
          instrumento_versao: string;
          orientacao_medica?: string | null;
          reconhecido_em?: string | null;
          reconhecido_por?: string | null;
          regra_id: string;
          severidade: Database["public"]["Enums"]["severidade"];
          sinal_identificado?: string | null;
          valor_observado?: string | null;
          versao?: number;
          visita_id?: string | null;
        };
        Update: {
          acionado_em?: string | null;
          atualizado_em?: string;
          bebe_id?: string | null;
          campo?: string | null;
          conduta?: string;
          conduta_adotada?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          familia_id?: string;
          fechado_em?: string | null;
          fechado_por?: string | null;
          id?: string;
          instrumento_versao?: string;
          orientacao_medica?: string | null;
          reconhecido_em?: string | null;
          reconhecido_por?: string | null;
          regra_id?: string;
          severidade?: Database["public"]["Enums"]["severidade"];
          sinal_identificado?: string | null;
          valor_observado?: string | null;
          versao?: number;
          visita_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "alerta_clinico_bebe_id_fkey";
            columns: ["bebe_id"];
            isOneToOne: false;
            referencedRelation: "bebe";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alerta_clinico_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alerta_clinico_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alerta_clinico_fechado_por_fkey";
            columns: ["fechado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alerta_clinico_reconhecido_por_fkey";
            columns: ["reconhecido_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "alerta_clinico_regra_id_instrumento_versao_fkey";
            columns: ["regra_id", "instrumento_versao"];
            isOneToOne: false;
            referencedRelation: "regra_alerta";
            referencedColumns: ["id", "instrumento_versao"];
          },
          {
            foreignKeyName: "alerta_clinico_visita_id_fkey";
            columns: ["visita_id"];
            isOneToOne: false;
            referencedRelation: "visita";
            referencedColumns: ["id"];
          },
        ];
      };
      anexo_audio: {
        Row: {
          arquivo_path: string;
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          duracao_seg: number | null;
          id: string;
          retencao_ate: string | null;
          status: Database["public"]["Enums"]["status_audio"];
          transcricao: string | null;
          versao: number;
          visita_id: string;
        };
        Insert: {
          arquivo_path: string;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          duracao_seg?: number | null;
          id?: string;
          retencao_ate?: string | null;
          status?: Database["public"]["Enums"]["status_audio"];
          transcricao?: string | null;
          versao?: number;
          visita_id: string;
        };
        Update: {
          arquivo_path?: string;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          duracao_seg?: number | null;
          id?: string;
          retencao_ate?: string | null;
          status?: Database["public"]["Enums"]["status_audio"];
          transcricao?: string | null;
          versao?: number;
          visita_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "anexo_audio_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "anexo_audio_visita_id_fkey";
            columns: ["visita_id"];
            isOneToOne: false;
            referencedRelation: "visita";
            referencedColumns: ["id"];
          },
        ];
      };
      automacao: {
        Row: {
          acoes: Json;
          ativa: boolean;
          usa_dpp: boolean;
          categoria: Database["public"]["Enums"]["categoria_automacao"];
          condicoes: Json;
          descricao: string | null;
          executor: Database["public"]["Enums"]["executor_automacao"];
          gatilho: Json;
          id: string;
          nome: string;
        };
        Insert: {
          acoes: Json;
          ativa?: boolean;
          usa_dpp?: boolean;
          categoria: Database["public"]["Enums"]["categoria_automacao"];
          condicoes?: Json;
          descricao?: string | null;
          executor: Database["public"]["Enums"]["executor_automacao"];
          gatilho: Json;
          id: string;
          nome: string;
        };
        Update: {
          acoes?: Json;
          ativa?: boolean;
          usa_dpp?: boolean;
          categoria?: Database["public"]["Enums"]["categoria_automacao"];
          condicoes?: Json;
          descricao?: string | null;
          executor?: Database["public"]["Enums"]["executor_automacao"];
          gatilho?: Json;
          id?: string;
          nome?: string;
        };
        Relationships: [];
      };
      automacao_execucao: {
        Row: {
          agendada_para: string | null;
          atualizado_em: string;
          automacao_id: string;
          criado_em: string;
          criado_por: string | null;
          erro: string | null;
          executada_em: string | null;
          familia_id: string | null;
          id: string;
          motivo_aborto: string | null;
          payload: Json | null;
          status: Database["public"]["Enums"]["status_execucao"];
        };
        Insert: {
          agendada_para?: string | null;
          atualizado_em?: string;
          automacao_id: string;
          criado_em?: string;
          criado_por?: string | null;
          erro?: string | null;
          executada_em?: string | null;
          familia_id?: string | null;
          id?: string;
          motivo_aborto?: string | null;
          payload?: Json | null;
          status?: Database["public"]["Enums"]["status_execucao"];
        };
        Update: {
          agendada_para?: string | null;
          atualizado_em?: string;
          automacao_id?: string;
          criado_em?: string;
          criado_por?: string | null;
          erro?: string | null;
          executada_em?: string | null;
          familia_id?: string | null;
          id?: string;
          motivo_aborto?: string | null;
          payload?: Json | null;
          status?: Database["public"]["Enums"]["status_execucao"];
        };
        Relationships: [
          {
            foreignKeyName: "automacao_execucao_automacao_id_fkey";
            columns: ["automacao_id"];
            isOneToOne: false;
            referencedRelation: "automacao";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "automacao_execucao_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "automacao_execucao_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
        ];
      };
      bebe: {
        Row: {
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          data_nascimento: string | null;
          familia_id: string;
          id: string;
          nome: string | null;
          ordem: number;
          peso_alta_g: number | null;
          peso_nascimento_g: number | null;
          sexo: string | null;
          tipo_parto: string | null;
        };
        Insert: {
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          data_nascimento?: string | null;
          familia_id: string;
          id?: string;
          nome?: string | null;
          ordem?: number;
          peso_alta_g?: number | null;
          peso_nascimento_g?: number | null;
          sexo?: string | null;
          tipo_parto?: string | null;
        };
        Update: {
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          data_nascimento?: string | null;
          familia_id?: string;
          id?: string;
          nome?: string | null;
          ordem?: number;
          peso_alta_g?: number | null;
          peso_nascimento_g?: number | null;
          sexo?: string | null;
          tipo_parto?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "bebe_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bebe_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
        ];
      };
      bloqueio_agenda: {
        Row: {
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          fim: string;
          id: string;
          inicio: string;
          motivo: string;
          profissional_id: string;
        };
        Insert: {
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          fim: string;
          id?: string;
          inicio: string;
          motivo: string;
          profissional_id: string;
        };
        Update: {
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          fim?: string;
          id?: string;
          inicio?: string;
          motivo?: string;
          profissional_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "bloqueio_agenda_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "bloqueio_agenda_profissional_id_fkey";
            columns: ["profissional_id"];
            isOneToOne: false;
            referencedRelation: "profissional";
            referencedColumns: ["id"];
          },
        ];
      };
      cidade: {
        Row: {
          aliases: string[];
          atendida: boolean;
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          id: string;
          nome: string;
          observacao: string | null;
          regiao_id: string | null;
          requer_confirmacao: boolean;
          taxa_deslocamento_centavos: number;
          uf: string;
        };
        Insert: {
          aliases?: string[];
          atendida?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          nome: string;
          observacao?: string | null;
          regiao_id?: string | null;
          requer_confirmacao?: boolean;
          taxa_deslocamento_centavos?: number;
          uf: string;
        };
        Update: {
          aliases?: string[];
          atendida?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          nome?: string;
          observacao?: string | null;
          regiao_id?: string | null;
          requer_confirmacao?: boolean;
          taxa_deslocamento_centavos?: number;
          uf?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cidade_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cidade_regiao_id_fkey";
            columns: ["regiao_id"];
            isOneToOne: false;
            referencedRelation: "regiao";
            referencedColumns: ["id"];
          },
        ];
      };
      cobranca: {
        Row: {
          atualizado_em: string;
          capture_method: string | null;
          comprovante_url: string | null;
          contrato_id: string;
          criado_em: string;
          criado_por: string | null;
          external_id: string;
          id: string;
          invoice_slug: string | null;
          link_pagamento: string | null;
          pago_em: string | null;
          parcela: number;
          parcelas_cartao: number | null;
          provider: string;
          status: Database["public"]["Enums"]["status_cobranca"];
          transaction_nsu: string | null;
          valor_centavos: number;
          valor_pago_centavos: number | null;
          vencimento: string;
        };
        Insert: {
          atualizado_em?: string;
          capture_method?: string | null;
          comprovante_url?: string | null;
          contrato_id: string;
          criado_em?: string;
          criado_por?: string | null;
          external_id: string;
          id?: string;
          invoice_slug?: string | null;
          link_pagamento?: string | null;
          pago_em?: string | null;
          parcela?: number;
          parcelas_cartao?: number | null;
          provider?: string;
          status?: Database["public"]["Enums"]["status_cobranca"];
          transaction_nsu?: string | null;
          valor_centavos: number;
          valor_pago_centavos?: number | null;
          vencimento: string;
        };
        Update: {
          atualizado_em?: string;
          capture_method?: string | null;
          comprovante_url?: string | null;
          contrato_id?: string;
          criado_em?: string;
          criado_por?: string | null;
          external_id?: string;
          id?: string;
          invoice_slug?: string | null;
          link_pagamento?: string | null;
          pago_em?: string | null;
          parcela?: number;
          parcelas_cartao?: number | null;
          provider?: string;
          status?: Database["public"]["Enums"]["status_cobranca"];
          transaction_nsu?: string | null;
          valor_centavos?: number;
          valor_pago_centavos?: number | null;
          vencimento?: string;
        };
        Relationships: [
          {
            foreignKeyName: "cobranca_contrato_id_fkey";
            columns: ["contrato_id"];
            isOneToOne: false;
            referencedRelation: "contrato";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "cobranca_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      condicao_comercial: {
        Row: {
          ativa: boolean;
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          id: string;
          nome: string;
          observacao: string | null;
          requer_aprovacao: boolean;
          tipo: string;
          valor: number;
        };
        Insert: {
          ativa?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          nome: string;
          observacao?: string | null;
          requer_aprovacao?: boolean;
          tipo: string;
          valor: number;
        };
        Update: {
          ativa?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          nome?: string;
          observacao?: string | null;
          requer_aprovacao?: boolean;
          tipo?: string;
          valor?: number;
        };
        Relationships: [
          {
            foreignKeyName: "condicao_comercial_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      consulta_equipe: {
        Row: {
          atualizado_em: string;
          conversa_id: string;
          criado_em: string;
          criado_por: string | null;
          destino: Database["public"]["Enums"]["handoff_destino"];
          devolvida_em: string | null;
          expira_em: string | null;
          familia_id: string | null;
          id: string;
          notificada_em: string | null;
          pergunta: string;
          preferencia: Json;
          reservada_em: string | null;
          respondida_em: string | null;
          respondida_por: string | null;
          resposta: string | null;
          status: Database["public"]["Enums"]["status_consulta_equipe"];
          tipo: Database["public"]["Enums"]["tipo_consulta_equipe"];
        };
        Insert: {
          atualizado_em?: string;
          conversa_id: string;
          criado_em?: string;
          criado_por?: string | null;
          destino?: Database["public"]["Enums"]["handoff_destino"];
          devolvida_em?: string | null;
          expira_em?: string | null;
          familia_id?: string | null;
          id?: string;
          notificada_em?: string | null;
          pergunta: string;
          preferencia?: Json;
          reservada_em?: string | null;
          respondida_em?: string | null;
          respondida_por?: string | null;
          resposta?: string | null;
          status?: Database["public"]["Enums"]["status_consulta_equipe"];
          tipo: Database["public"]["Enums"]["tipo_consulta_equipe"];
        };
        Update: {
          atualizado_em?: string;
          conversa_id?: string;
          criado_em?: string;
          criado_por?: string | null;
          destino?: Database["public"]["Enums"]["handoff_destino"];
          devolvida_em?: string | null;
          expira_em?: string | null;
          familia_id?: string | null;
          id?: string;
          notificada_em?: string | null;
          pergunta?: string;
          preferencia?: Json;
          reservada_em?: string | null;
          respondida_em?: string | null;
          respondida_por?: string | null;
          resposta?: string | null;
          status?: Database["public"]["Enums"]["status_consulta_equipe"];
          tipo?: Database["public"]["Enums"]["tipo_consulta_equipe"];
        };
        Relationships: [
          {
            foreignKeyName: "consulta_equipe_conversa_id_fkey";
            columns: ["conversa_id"];
            isOneToOne: false;
            referencedRelation: "conversa";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "consulta_equipe_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "consulta_equipe_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "consulta_equipe_respondida_por_fkey";
            columns: ["respondida_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      consulta_prenatal: {
        Row: {
          agendada_para: string | null;
          atualizado_em: string;
          conduzida_por: string | null;
          criado_em: string;
          criado_por: string | null;
          familia_id: string;
          ficha: Json;
          id: string;
          iniciada_em: string | null;
          instrumento_versao: string;
          periodo_preferido:
            Database["public"]["Enums"]["periodo_visita"][] | null;
          plano_cuidado: string | null;
          progresso: Json;
          realizada_em: string | null;
          status: Database["public"]["Enums"]["status_consulta"];
          urgente: boolean;
          versao: number;
        };
        Insert: {
          agendada_para?: string | null;
          atualizado_em?: string;
          conduzida_por?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          familia_id: string;
          ficha?: Json;
          id?: string;
          iniciada_em?: string | null;
          instrumento_versao: string;
          periodo_preferido?:
            Database["public"]["Enums"]["periodo_visita"][] | null;
          plano_cuidado?: string | null;
          progresso?: Json;
          realizada_em?: string | null;
          status?: Database["public"]["Enums"]["status_consulta"];
          urgente?: boolean;
          versao?: number;
        };
        Update: {
          agendada_para?: string | null;
          atualizado_em?: string;
          conduzida_por?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          familia_id?: string;
          ficha?: Json;
          id?: string;
          iniciada_em?: string | null;
          instrumento_versao?: string;
          periodo_preferido?:
            Database["public"]["Enums"]["periodo_visita"][] | null;
          plano_cuidado?: string | null;
          progresso?: Json;
          realizada_em?: string | null;
          status?: Database["public"]["Enums"]["status_consulta"];
          urgente?: boolean;
          versao?: number;
        };
        Relationships: [
          {
            foreignKeyName: "consulta_prenatal_conduzida_por_fkey";
            columns: ["conduzida_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "consulta_prenatal_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "consulta_prenatal_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
        ];
      };
      contrato: {
        Row: {
          assinado_em: string | null;
          assinado_fora_do_sistema: boolean;
          atualizado_em: string;
          autentique_doc_id: string | null;
          contratante_pessoa_id: string | null;
          criado_em: string;
          criado_por: string | null;
          desconto_centavos: number;
          enviado_em: string | null;
          familia_id: string;
          formulario_expira_em: string | null;
          formulario_token_hash: string | null;
          id: string;
          pacote_versao_id: string;
          pagador_pessoa_id: string | null;
          parcelas: number;
          pdf_assinado_sha256: string | null;
          pdf_path: string | null;
          status: Database["public"]["Enums"]["status_contrato"];
          taxa_deslocamento_centavos: number;
          template_versao: string;
          testemunha_pessoa_id: string | null;
          valor_centavos: number;
        };
        Insert: {
          assinado_em?: string | null;
          assinado_fora_do_sistema?: boolean;
          atualizado_em?: string;
          autentique_doc_id?: string | null;
          contratante_pessoa_id?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          desconto_centavos?: number;
          enviado_em?: string | null;
          familia_id: string;
          formulario_expira_em?: string | null;
          formulario_token_hash?: string | null;
          id?: string;
          pacote_versao_id: string;
          pagador_pessoa_id?: string | null;
          parcelas?: number;
          pdf_assinado_sha256?: string | null;
          pdf_path?: string | null;
          status?: Database["public"]["Enums"]["status_contrato"];
          taxa_deslocamento_centavos?: number;
          template_versao: string;
          testemunha_pessoa_id?: string | null;
          valor_centavos: number;
        };
        Update: {
          assinado_em?: string | null;
          assinado_fora_do_sistema?: boolean;
          atualizado_em?: string;
          autentique_doc_id?: string | null;
          contratante_pessoa_id?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          desconto_centavos?: number;
          enviado_em?: string | null;
          familia_id?: string;
          formulario_expira_em?: string | null;
          formulario_token_hash?: string | null;
          id?: string;
          pacote_versao_id?: string;
          pagador_pessoa_id?: string | null;
          parcelas?: number;
          pdf_assinado_sha256?: string | null;
          pdf_path?: string | null;
          status?: Database["public"]["Enums"]["status_contrato"];
          taxa_deslocamento_centavos?: number;
          template_versao?: string;
          testemunha_pessoa_id?: string | null;
          valor_centavos?: number;
        };
        Relationships: [
          {
            foreignKeyName: "contrato_contratante_pessoa_id_fkey";
            columns: ["contratante_pessoa_id"];
            isOneToOne: false;
            referencedRelation: "pessoa";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_pacote_versao_id_fkey";
            columns: ["pacote_versao_id"];
            isOneToOne: false;
            referencedRelation: "pacote_versao";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_pagador_pessoa_id_fkey";
            columns: ["pagador_pessoa_id"];
            isOneToOne: false;
            referencedRelation: "pessoa";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "contrato_testemunha_pessoa_id_fkey";
            columns: ["testemunha_pessoa_id"];
            isOneToOne: false;
            referencedRelation: "pessoa";
            referencedColumns: ["id"];
          },
        ];
      };
      conversa: {
        Row: {
          agente_encerrado_em: string | null;
          agente_encerrado_motivo: string | null;
          agente_pausa_motivo: string | null;
          agente_pausado_ate: string | null;
          atualizado_em: string;
          canal: Database["public"]["Enums"]["canal_contato"];
          classificacao: Database["public"]["Enums"]["classificacao_contato"];
          criado_em: string;
          criado_por: string | null;
          familia_id: string | null;
          id: string;
          iniciada_por: Database["public"]["Enums"]["enviado_por"] | null;
          nome_contato_salvo: string | null;
          nome_whatsapp: string | null;
          pessoa_id: string | null;
          primeira_msg_em: string | null;
          telefone_e164: string | null;
          ultima_entrada_em: string | null;
          ultima_mensagem_em: string | null;
          ultima_saida_em: string | null;
          wa_jid: string | null;
          wa_lid: string | null;
        };
        Insert: {
          agente_encerrado_em?: string | null;
          agente_encerrado_motivo?: string | null;
          agente_pausa_motivo?: string | null;
          agente_pausado_ate?: string | null;
          atualizado_em?: string;
          canal?: Database["public"]["Enums"]["canal_contato"];
          classificacao?: Database["public"]["Enums"]["classificacao_contato"];
          criado_em?: string;
          criado_por?: string | null;
          familia_id?: string | null;
          id?: string;
          iniciada_por?: Database["public"]["Enums"]["enviado_por"] | null;
          nome_contato_salvo?: string | null;
          nome_whatsapp?: string | null;
          pessoa_id?: string | null;
          primeira_msg_em?: string | null;
          telefone_e164?: string | null;
          ultima_entrada_em?: string | null;
          ultima_mensagem_em?: never;
          ultima_saida_em?: string | null;
          wa_jid?: string | null;
          wa_lid?: string | null;
        };
        Update: {
          agente_encerrado_em?: string | null;
          agente_encerrado_motivo?: string | null;
          agente_pausa_motivo?: string | null;
          agente_pausado_ate?: string | null;
          atualizado_em?: string;
          canal?: Database["public"]["Enums"]["canal_contato"];
          classificacao?: Database["public"]["Enums"]["classificacao_contato"];
          criado_em?: string;
          criado_por?: string | null;
          familia_id?: string | null;
          id?: string;
          iniciada_por?: Database["public"]["Enums"]["enviado_por"] | null;
          nome_contato_salvo?: string | null;
          nome_whatsapp?: string | null;
          pessoa_id?: string | null;
          primeira_msg_em?: string | null;
          telefone_e164?: string | null;
          ultima_entrada_em?: string | null;
          ultima_mensagem_em?: never;
          ultima_saida_em?: string | null;
          wa_jid?: string | null;
          wa_lid?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "conversa_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversa_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "conversa_pessoa_id_fkey";
            columns: ["pessoa_id"];
            isOneToOne: false;
            referencedRelation: "pessoa";
            referencedColumns: ["id"];
          },
        ];
      };
      designacao: {
        Row: {
          acompanhamento_id: string;
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          direta: boolean;
          id: string;
          motivo_direta: string | null;
          motivo_recusa: string | null;
          oferecida_em: string;
          papel: Database["public"]["Enums"]["papel_designacao"];
          prazo_resposta_em: string | null;
          profissional_id: string;
          respondida_em: string | null;
          status: Database["public"]["Enums"]["status_designacao"];
        };
        Insert: {
          acompanhamento_id: string;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          direta?: boolean;
          id?: string;
          motivo_direta?: string | null;
          motivo_recusa?: string | null;
          oferecida_em?: string;
          papel: Database["public"]["Enums"]["papel_designacao"];
          prazo_resposta_em?: string | null;
          profissional_id: string;
          respondida_em?: string | null;
          status?: Database["public"]["Enums"]["status_designacao"];
        };
        Update: {
          acompanhamento_id?: string;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          direta?: boolean;
          id?: string;
          motivo_direta?: string | null;
          motivo_recusa?: string | null;
          oferecida_em?: string;
          papel?: Database["public"]["Enums"]["papel_designacao"];
          prazo_resposta_em?: string | null;
          profissional_id?: string;
          respondida_em?: string | null;
          status?: Database["public"]["Enums"]["status_designacao"];
        };
        Relationships: [
          {
            foreignKeyName: "designacao_acompanhamento_id_fkey";
            columns: ["acompanhamento_id"];
            isOneToOne: false;
            referencedRelation: "acompanhamento";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "designacao_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "designacao_profissional_id_fkey";
            columns: ["profissional_id"];
            isOneToOne: false;
            referencedRelation: "profissional";
            referencedColumns: ["id"];
          },
        ];
      };
      documento_profissional: {
        Row: {
          arquivo_path: string | null;
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          id: string;
          numero: string | null;
          profissional_id: string;
          tipo: string;
          validade: string | null;
        };
        Insert: {
          arquivo_path?: string | null;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          numero?: string | null;
          profissional_id: string;
          tipo: string;
          validade?: string | null;
        };
        Update: {
          arquivo_path?: string | null;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          numero?: string | null;
          profissional_id?: string;
          tipo?: string;
          validade?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "documento_profissional_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "documento_profissional_profissional_id_fkey";
            columns: ["profissional_id"];
            isOneToOne: false;
            referencedRelation: "profissional";
            referencedColumns: ["id"];
          },
        ];
      };
      evento_familia: {
        Row: {
          criado_em: string;
          criado_por: string | null;
          dados: Json;
          familia_id: string;
          id: number;
          restrito: boolean;
          tipo: string;
          titulo: string;
        };
        Insert: {
          criado_em?: string;
          criado_por?: string | null;
          dados?: Json;
          familia_id: string;
          id?: number;
          restrito?: boolean;
          tipo: string;
          titulo: string;
        };
        Update: {
          criado_em?: string;
          criado_por?: string | null;
          dados?: Json;
          familia_id?: string;
          id?: number;
          restrito?: boolean;
          tipo?: string;
          titulo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "evento_familia_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
        ];
      };
      familia: {
        Row: {
          atualizado_em: string;
          automacoes_dpp_ativas: boolean;
          bairro: string | null;
          cidade_id: string | null;
          cidade_informada: string | null;
          codigo_origem: string | null;
          criado_em: string;
          criado_por: string | null;
          data_alta: string | null;
          data_inicio_efetivo: string | null;
          data_nascimento: string | null;
          dpp: string | null;
          endereco_atendimento: Json | null;
          estado_sensivel: Database["public"]["Enums"]["estado_sensivel"];
          estado_sensivel_em: string | null;
          estado_sensivel_motivo: string | null;
          estado_sensivel_por: string | null;
          familia_anterior_id: string | null;
          gemelar: boolean;
          historico_sensivel: boolean;
          id: string;
          indicacao_familia_id: string | null;
          indicacao_medico_id: string | null;
          mesclada_em_id: string | null;
          municipio_codigo_ibge: number | null;
          nao_contatar: boolean;
          nao_contatar_em: string | null;
          nao_contatar_motivo: string | null;
          nome_exibicao: string;
          origem: Database["public"]["Enums"]["origem_lead"];
          origem_outro: string | null;
          primeira_gestacao: boolean | null;
          regiao_id: string | null;
          utm: Json | null;
        };
        Insert: {
          atualizado_em?: string;
          automacoes_dpp_ativas?: boolean;
          bairro?: string | null;
          cidade_id?: string | null;
          cidade_informada?: string | null;
          codigo_origem?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          data_alta?: string | null;
          data_inicio_efetivo?: string | null;
          data_nascimento?: string | null;
          dpp?: string | null;
          endereco_atendimento?: Json | null;
          estado_sensivel?: Database["public"]["Enums"]["estado_sensivel"];
          estado_sensivel_em?: string | null;
          estado_sensivel_motivo?: string | null;
          estado_sensivel_por?: string | null;
          familia_anterior_id?: string | null;
          gemelar?: boolean;
          historico_sensivel?: boolean;
          id?: string;
          indicacao_familia_id?: string | null;
          indicacao_medico_id?: string | null;
          mesclada_em_id?: string | null;
          municipio_codigo_ibge?: number | null;
          nao_contatar?: boolean;
          nao_contatar_em?: string | null;
          nao_contatar_motivo?: string | null;
          nome_exibicao: string;
          origem?: Database["public"]["Enums"]["origem_lead"];
          origem_outro?: string | null;
          primeira_gestacao?: boolean | null;
          regiao_id?: string | null;
          utm?: Json | null;
        };
        Update: {
          atualizado_em?: string;
          automacoes_dpp_ativas?: boolean;
          bairro?: string | null;
          cidade_id?: string | null;
          cidade_informada?: string | null;
          codigo_origem?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          data_alta?: string | null;
          data_inicio_efetivo?: string | null;
          data_nascimento?: string | null;
          dpp?: string | null;
          endereco_atendimento?: Json | null;
          estado_sensivel?: Database["public"]["Enums"]["estado_sensivel"];
          estado_sensivel_em?: string | null;
          estado_sensivel_motivo?: string | null;
          estado_sensivel_por?: string | null;
          familia_anterior_id?: string | null;
          gemelar?: boolean;
          historico_sensivel?: boolean;
          id?: string;
          indicacao_familia_id?: string | null;
          indicacao_medico_id?: string | null;
          mesclada_em_id?: string | null;
          municipio_codigo_ibge?: number | null;
          nao_contatar?: boolean;
          nao_contatar_em?: string | null;
          nao_contatar_motivo?: string | null;
          nome_exibicao?: string;
          origem?: Database["public"]["Enums"]["origem_lead"];
          origem_outro?: string | null;
          primeira_gestacao?: boolean | null;
          regiao_id?: string | null;
          utm?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "familia_cidade_id_fkey";
            columns: ["cidade_id"];
            isOneToOne: false;
            referencedRelation: "cidade";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "familia_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "familia_familia_anterior_id_fkey";
            columns: ["familia_anterior_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "familia_indicacao_familia_id_fkey";
            columns: ["indicacao_familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "familia_mesclada_em_id_fkey";
            columns: ["mesclada_em_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "familia_municipio_codigo_ibge_fkey";
            columns: ["municipio_codigo_ibge"];
            isOneToOne: false;
            referencedRelation: "municipio";
            referencedColumns: ["codigo_ibge"];
          },
          {
            foreignKeyName: "familia_regiao_id_fkey";
            columns: ["regiao_id"];
            isOneToOne: false;
            referencedRelation: "regiao";
            referencedColumns: ["id"];
          },
        ];
      };
      familia_anexo: {
        Row: {
          bytes: number;
          caminho: string;
          categoria: string;
          criado_em: string;
          criado_por: string;
          familia_id: string;
          id: string;
          mime: string;
          sha256: string;
        };
        Insert: {
          bytes: number;
          caminho: string;
          categoria?: string;
          criado_em?: string;
          criado_por: string;
          familia_id: string;
          id: string;
          mime?: string;
          sha256: string;
        };
        Update: {
          bytes?: number;
          caminho?: string;
          categoria?: string;
          criado_em?: string;
          criado_por?: string;
          familia_id?: string;
          id?: string;
          mime?: string;
          sha256?: string;
        };
        Relationships: [
          {
            foreignKeyName: "familia_anexo_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "familia_anexo_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
        ];
      };
      fila_sincronizacao: {
        Row: {
          campo: string | null;
          conflito: Json | null;
          criado_no_cliente_em: string;
          entidade: string;
          entidade_id: string | null;
          id: string;
          payload: Json;
          recebido_em: string;
          status: Database["public"]["Enums"]["status_sync"];
          tentativas: number;
          usuario_id: string;
          versao_base: number | null;
        };
        Insert: {
          campo?: string | null;
          conflito?: Json | null;
          criado_no_cliente_em: string;
          entidade: string;
          entidade_id?: string | null;
          id: string;
          payload: Json;
          recebido_em?: string;
          status?: Database["public"]["Enums"]["status_sync"];
          tentativas?: number;
          usuario_id: string;
          versao_base?: number | null;
        };
        Update: {
          campo?: string | null;
          conflito?: Json | null;
          criado_no_cliente_em?: string;
          entidade?: string;
          entidade_id?: string | null;
          id?: string;
          payload?: Json;
          recebido_em?: string;
          status?: Database["public"]["Enums"]["status_sync"];
          tentativas?: number;
          usuario_id?: string;
          versao_base?: number | null;
        };
        Relationships: [];
      };
      handoff: {
        Row: {
          assumido_em: string | null;
          assumido_por: string | null;
          atualizado_em: string;
          conversa_id: string | null;
          criado_em: string;
          criado_por: string | null;
          dados: Json;
          destino: Database["public"]["Enums"]["handoff_destino"];
          familia_id: string | null;
          id: string;
          motivo: Database["public"]["Enums"]["handoff_motivo"];
          notificacao_ok: boolean | null;
          notificado_em: string | null;
          prioridade: Database["public"]["Enums"]["prioridade"];
          resolvido_em: string | null;
          resumo: string;
          sla_vence_em: string | null;
          solicitacao: string | null;
          status: Database["public"]["Enums"]["status_handoff"];
        };
        Insert: {
          assumido_em?: string | null;
          assumido_por?: string | null;
          atualizado_em?: string;
          conversa_id?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          dados?: Json;
          destino: Database["public"]["Enums"]["handoff_destino"];
          familia_id?: string | null;
          id?: string;
          motivo: Database["public"]["Enums"]["handoff_motivo"];
          notificacao_ok?: boolean | null;
          notificado_em?: string | null;
          prioridade: Database["public"]["Enums"]["prioridade"];
          resolvido_em?: string | null;
          resumo: string;
          sla_vence_em?: string | null;
          solicitacao?: string | null;
          status?: Database["public"]["Enums"]["status_handoff"];
        };
        Update: {
          assumido_em?: string | null;
          assumido_por?: string | null;
          atualizado_em?: string;
          conversa_id?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          dados?: Json;
          destino?: Database["public"]["Enums"]["handoff_destino"];
          familia_id?: string | null;
          id?: string;
          motivo?: Database["public"]["Enums"]["handoff_motivo"];
          notificacao_ok?: boolean | null;
          notificado_em?: string | null;
          prioridade?: Database["public"]["Enums"]["prioridade"];
          resolvido_em?: string | null;
          resumo?: string;
          sla_vence_em?: string | null;
          solicitacao?: string | null;
          status?: Database["public"]["Enums"]["status_handoff"];
        };
        Relationships: [
          {
            foreignKeyName: "handoff_assumido_por_fkey";
            columns: ["assumido_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handoff_conversa_id_fkey";
            columns: ["conversa_id"];
            isOneToOne: false;
            referencedRelation: "conversa";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handoff_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "handoff_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
        ];
      };
      instrumento: {
        Row: {
          aprovado_em: string | null;
          aprovado_por: string | null;
          atualizado_em: string;
          codigo: string;
          criado_em: string;
          criado_por: string | null;
          definicao: Json;
          id: string;
          versao: string;
          vigente: boolean;
        };
        Insert: {
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          atualizado_em?: string;
          codigo: string;
          criado_em?: string;
          criado_por?: string | null;
          definicao: Json;
          id?: string;
          versao: string;
          vigente?: boolean;
        };
        Update: {
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          atualizado_em?: string;
          codigo?: string;
          criado_em?: string;
          criado_por?: string | null;
          definicao?: Json;
          id?: string;
          versao?: string;
          vigente?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "instrumento_aprovado_por_fkey";
            columns: ["aprovado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "instrumento_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      log_auditoria: {
        Row: {
          acao: string;
          criado_em: string;
          entidade: string;
          entidade_id: string | null;
          id: number;
          ip: string | null;
          origem: string | null;
          usuario_id: string | null;
          valor_antes: Json | null;
          valor_depois: Json | null;
        };
        Insert: {
          acao: string;
          criado_em?: string;
          entidade: string;
          entidade_id?: string | null;
          id?: number;
          ip?: string | null;
          origem?: string | null;
          usuario_id?: string | null;
          valor_antes?: Json | null;
          valor_depois?: Json | null;
        };
        Update: {
          acao?: string;
          criado_em?: string;
          entidade?: string;
          entidade_id?: string | null;
          id?: number;
          ip?: string | null;
          origem?: string | null;
          usuario_id?: string | null;
          valor_antes?: Json | null;
          valor_depois?: Json | null;
        };
        Relationships: [];
      };
      medico: {
        Row: {
          atualizado_em: string;
          capturado_em: string | null;
          criado_em: string;
          criado_por: string | null;
          email: string | null;
          especialidade: Database["public"]["Enums"]["especialidade_medico"];
          familia_id: string | null;
          hospital: string | null;
          id: string;
          nome: string;
          origem_cadastro: string | null;
          telefone_e164: string | null;
        };
        Insert: {
          atualizado_em?: string;
          capturado_em?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          email?: string | null;
          especialidade: Database["public"]["Enums"]["especialidade_medico"];
          familia_id?: string | null;
          hospital?: string | null;
          id?: string;
          nome: string;
          origem_cadastro?: string | null;
          telefone_e164?: string | null;
        };
        Update: {
          atualizado_em?: string;
          capturado_em?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          email?: string | null;
          especialidade?: Database["public"]["Enums"]["especialidade_medico"];
          familia_id?: string | null;
          hospital?: string | null;
          id?: string;
          nome?: string;
          origem_cadastro?: string | null;
          telefone_e164?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "medico_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "medico_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
        ];
      };
      mensagem: {
        Row: {
          conteudo: string | null;
          conversa_id: string;
          criado_em: string;
          criado_por: string | null;
          direcao: Database["public"]["Enums"]["direcao_mensagem"];
          enviada_em: string;
          enviado_por: Database["public"]["Enums"]["enviado_por"];
          id: string;
          midia_path: string | null;
          tipo: string;
          transcricao: string | null;
          wa_message_id: string | null;
        };
        Insert: {
          conteudo?: string | null;
          conversa_id: string;
          criado_em?: string;
          criado_por?: string | null;
          direcao: Database["public"]["Enums"]["direcao_mensagem"];
          enviada_em?: string;
          enviado_por: Database["public"]["Enums"]["enviado_por"];
          id?: string;
          midia_path?: string | null;
          tipo?: string;
          transcricao?: string | null;
          wa_message_id?: string | null;
        };
        Update: {
          conteudo?: string | null;
          conversa_id?: string;
          criado_em?: string;
          criado_por?: string | null;
          direcao?: Database["public"]["Enums"]["direcao_mensagem"];
          enviada_em?: string;
          enviado_por?: Database["public"]["Enums"]["enviado_por"];
          id?: string;
          midia_path?: string | null;
          tipo?: string;
          transcricao?: string | null;
          wa_message_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "mensagem_conversa_id_fkey";
            columns: ["conversa_id"];
            isOneToOne: false;
            referencedRelation: "conversa";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "mensagem_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      mensagem_modelo: {
        Row: {
          aprovado_em: string | null;
          aprovado_por: string | null;
          atualizado_em: string;
          canal: Database["public"]["Enums"]["canal_contato"];
          chave: string;
          destinatario: string;
          status: Database["public"]["Enums"]["status_conteudo"];
          texto: string;
          variaveis: string[];
        };
        Insert: {
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          atualizado_em?: string;
          canal?: Database["public"]["Enums"]["canal_contato"];
          chave: string;
          destinatario: string;
          status?: Database["public"]["Enums"]["status_conteudo"];
          texto: string;
          variaveis?: string[];
        };
        Update: {
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          atualizado_em?: string;
          canal?: Database["public"]["Enums"]["canal_contato"];
          chave?: string;
          destinatario?: string;
          status?: Database["public"]["Enums"]["status_conteudo"];
          texto?: string;
          variaveis?: string[];
        };
        Relationships: [];
      };
      municipio: {
        Row: {
          codigo_ibge: number;
          nome: string;
          regiao_intermediaria: string;
          uf: string;
        };
        Insert: {
          codigo_ibge: number;
          nome: string;
          regiao_intermediaria: string;
          uf: string;
        };
        Update: {
          codigo_ibge?: number;
          nome?: string;
          regiao_intermediaria?: string;
          uf?: string;
        };
        Relationships: [];
      };
      nota_fiscal: {
        Row: {
          atualizado_em: string;
          cobranca_id: string;
          criado_em: string;
          criado_por: string | null;
          edicao: number;
          emitida_em: string | null;
          erro: string | null;
          id: string;
          manual: boolean;
          numero: string | null;
          pdf_path: string | null;
          provider: string;
          provider_ref: string | null;
          status: Database["public"]["Enums"]["status_nota"];
          tentativas: number;
          ultima_tentativa_em: string | null;
          xml_path: string | null;
        };
        Insert: {
          atualizado_em?: string;
          cobranca_id: string;
          criado_em?: string;
          criado_por?: string | null;
          edicao?: number;
          emitida_em?: string | null;
          erro?: string | null;
          id?: string;
          manual?: boolean;
          numero?: string | null;
          pdf_path?: string | null;
          provider: string;
          provider_ref?: string | null;
          status?: Database["public"]["Enums"]["status_nota"];
          tentativas?: number;
          ultima_tentativa_em?: string | null;
          xml_path?: string | null;
        };
        Update: {
          atualizado_em?: string;
          cobranca_id?: string;
          criado_em?: string;
          criado_por?: string | null;
          edicao?: number;
          emitida_em?: string | null;
          erro?: string | null;
          id?: string;
          manual?: boolean;
          numero?: string | null;
          pdf_path?: string | null;
          provider?: string;
          provider_ref?: string | null;
          status?: Database["public"]["Enums"]["status_nota"];
          tentativas?: number;
          ultima_tentativa_em?: string | null;
          xml_path?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "nota_fiscal_cobranca_id_fkey";
            columns: ["cobranca_id"];
            isOneToOne: false;
            referencedRelation: "cobranca";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "nota_fiscal_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      notificacao: {
        Row: {
          atualizado_em: string;
          canais: string[];
          corpo: string | null;
          criado_em: string;
          criado_por: string | null;
          id: string;
          lida_em: string | null;
          link: string | null;
          papel: Database["public"]["Enums"]["papel_usuario"] | null;
          prioridade: Database["public"]["Enums"]["prioridade"];
          titulo: string;
          usuario_id: string | null;
        };
        Insert: {
          atualizado_em?: string;
          canais?: string[];
          corpo?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          lida_em?: string | null;
          link?: string | null;
          papel?: Database["public"]["Enums"]["papel_usuario"] | null;
          prioridade?: Database["public"]["Enums"]["prioridade"];
          titulo: string;
          usuario_id?: string | null;
        };
        Update: {
          atualizado_em?: string;
          canais?: string[];
          corpo?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          lida_em?: string | null;
          link?: string | null;
          papel?: Database["public"]["Enums"]["papel_usuario"] | null;
          prioridade?: Database["public"]["Enums"]["prioridade"];
          titulo?: string;
          usuario_id?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "notificacao_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "notificacao_usuario_id_fkey";
            columns: ["usuario_id"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      ocorrencia: {
        Row: {
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          descricao: string;
          edicao: number;
          familia_id: string | null;
          historico: Json;
          id: string;
          prioridade: Database["public"]["Enums"]["prioridade"];
          privada: boolean;
          profissional_id: string | null;
          resolvida_em: string | null;
          responsavel_id: string | null;
          sla_vence_em: string | null;
          status: Database["public"]["Enums"]["status_ocorrencia"];
          tipo: Database["public"]["Enums"]["tipo_ocorrencia"];
          titulo: string;
        };
        Insert: {
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          descricao: string;
          edicao?: number;
          familia_id?: string | null;
          historico?: Json;
          id?: string;
          prioridade: Database["public"]["Enums"]["prioridade"];
          privada?: boolean;
          profissional_id?: string | null;
          resolvida_em?: string | null;
          responsavel_id?: string | null;
          sla_vence_em?: string | null;
          status?: Database["public"]["Enums"]["status_ocorrencia"];
          tipo: Database["public"]["Enums"]["tipo_ocorrencia"];
          titulo: string;
        };
        Update: {
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          descricao?: string;
          edicao?: number;
          familia_id?: string | null;
          historico?: Json;
          id?: string;
          prioridade?: Database["public"]["Enums"]["prioridade"];
          privada?: boolean;
          profissional_id?: string | null;
          resolvida_em?: string | null;
          responsavel_id?: string | null;
          sla_vence_em?: string | null;
          status?: Database["public"]["Enums"]["status_ocorrencia"];
          tipo?: Database["public"]["Enums"]["tipo_ocorrencia"];
          titulo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "ocorrencia_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ocorrencia_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ocorrencia_profissional_id_fkey";
            columns: ["profissional_id"];
            isOneToOne: false;
            referencedRelation: "profissional";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "ocorrencia_responsavel_id_fkey";
            columns: ["responsavel_id"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      oportunidade: {
        Row: {
          atualizado_em: string;
          cadencia_etapa: number;
          classificacao:
            Database["public"]["Enums"]["classificacao_lead"] | null;
          condicao_id: string | null;
          criado_em: string;
          criado_por: string | null;
          desconto_aprovado_por: string | null;
          desconto_motivo: string | null;
          desconto_pct: number;
          estagio_p1: Database["public"]["Enums"]["estagio_p1"] | null;
          estagio_p2: Database["public"]["Enums"]["estagio_p2"] | null;
          familia_id: string;
          id: string;
          motivo_perda: Database["public"]["Enums"]["motivo_perda"] | null;
          motivo_perda_detalhe: string | null;
          pagador_pessoa_id: string | null;
          pagamento_preferido: string | null;
          para_quem: string | null;
          pdf_enviado_em: string | null;
          pipeline: number;
          plano_interesse_pacote_id: string | null;
          proximo_contato_em: string | null;
          qualificacao: Json;
          responsavel_id: string | null;
          score: number | null;
          sessao_interesse_em: string | null;
        };
        Insert: {
          atualizado_em?: string;
          cadencia_etapa?: number;
          classificacao?:
            Database["public"]["Enums"]["classificacao_lead"] | null;
          condicao_id?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          desconto_aprovado_por?: string | null;
          desconto_motivo?: string | null;
          desconto_pct?: number;
          estagio_p1?: Database["public"]["Enums"]["estagio_p1"] | null;
          estagio_p2?: Database["public"]["Enums"]["estagio_p2"] | null;
          familia_id: string;
          id?: string;
          motivo_perda?: Database["public"]["Enums"]["motivo_perda"] | null;
          motivo_perda_detalhe?: string | null;
          pagador_pessoa_id?: string | null;
          pagamento_preferido?: string | null;
          para_quem?: string | null;
          pdf_enviado_em?: string | null;
          pipeline: number;
          plano_interesse_pacote_id?: string | null;
          proximo_contato_em?: string | null;
          qualificacao?: Json;
          responsavel_id?: string | null;
          score?: number | null;
          sessao_interesse_em?: string | null;
        };
        Update: {
          atualizado_em?: string;
          cadencia_etapa?: number;
          classificacao?:
            Database["public"]["Enums"]["classificacao_lead"] | null;
          condicao_id?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          desconto_aprovado_por?: string | null;
          desconto_motivo?: string | null;
          desconto_pct?: number;
          estagio_p1?: Database["public"]["Enums"]["estagio_p1"] | null;
          estagio_p2?: Database["public"]["Enums"]["estagio_p2"] | null;
          familia_id?: string;
          id?: string;
          motivo_perda?: Database["public"]["Enums"]["motivo_perda"] | null;
          motivo_perda_detalhe?: string | null;
          pagador_pessoa_id?: string | null;
          pagamento_preferido?: string | null;
          para_quem?: string | null;
          pdf_enviado_em?: string | null;
          pipeline?: number;
          plano_interesse_pacote_id?: string | null;
          proximo_contato_em?: string | null;
          qualificacao?: Json;
          responsavel_id?: string | null;
          score?: number | null;
          sessao_interesse_em?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "oportunidade_condicao_id_fkey";
            columns: ["condicao_id"];
            isOneToOne: false;
            referencedRelation: "condicao_comercial";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "oportunidade_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "oportunidade_desconto_aprovado_por_fkey";
            columns: ["desconto_aprovado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "oportunidade_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "oportunidade_pagador_pessoa_id_fkey";
            columns: ["pagador_pessoa_id"];
            isOneToOne: false;
            referencedRelation: "pessoa";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "oportunidade_plano_interesse_pacote_id_fkey";
            columns: ["plano_interesse_pacote_id"];
            isOneToOne: false;
            referencedRelation: "pacote";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "oportunidade_responsavel_id_fkey";
            columns: ["responsavel_id"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      pacote: {
        Row: {
          ativo: boolean;
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          dias: number;
          gemelar: boolean;
          id: string;
          linha: string | null;
          nome: string;
          ordem: number;
          pagina_pdf: number | null;
          sob_medida: boolean;
        };
        Insert: {
          ativo?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          dias: number;
          gemelar?: boolean;
          id?: string;
          linha?: string | null;
          nome: string;
          ordem?: number;
          pagina_pdf?: number | null;
          sob_medida?: boolean;
        };
        Update: {
          ativo?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          dias?: number;
          gemelar?: boolean;
          id?: string;
          linha?: string | null;
          nome?: string;
          ordem?: number;
          pagina_pdf?: number | null;
          sob_medida?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: "pacote_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      pacote_versao: {
        Row: {
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          destaque: string | null;
          horas_por_visita: number;
          id: string;
          inclui: string[] | null;
          nao_inclui: string[] | null;
          pacote_id: string;
          parcelas_max_sem_juros: number;
          valor_centavos: number;
          vigencia_fim: string | null;
          vigencia_inicio: string;
        };
        Insert: {
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          destaque?: string | null;
          horas_por_visita: number;
          id?: string;
          inclui?: string[] | null;
          nao_inclui?: string[] | null;
          pacote_id: string;
          parcelas_max_sem_juros?: number;
          valor_centavos: number;
          vigencia_fim?: string | null;
          vigencia_inicio: string;
        };
        Update: {
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          destaque?: string | null;
          horas_por_visita?: number;
          id?: string;
          inclui?: string[] | null;
          nao_inclui?: string[] | null;
          pacote_id?: string;
          parcelas_max_sem_juros?: number;
          valor_centavos?: number;
          vigencia_fim?: string | null;
          vigencia_inicio?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pacote_versao_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pacote_versao_pacote_id_fkey";
            columns: ["pacote_id"];
            isOneToOne: false;
            referencedRelation: "pacote";
            referencedColumns: ["id"];
          },
        ];
      };
      parametro: {
        Row: {
          atualizado_em: string;
          atualizado_por: string | null;
          chave: string;
          descricao: string | null;
          restrito: boolean;
          valor: Json;
        };
        Insert: {
          atualizado_em?: string;
          atualizado_por?: string | null;
          chave: string;
          descricao?: string | null;
          restrito?: boolean;
          valor: Json;
        };
        Update: {
          atualizado_em?: string;
          atualizado_por?: string | null;
          chave?: string;
          descricao?: string | null;
          restrito?: boolean;
          valor?: Json;
        };
        Relationships: [];
      };
      perfil: {
        Row: {
          ativo: boolean;
          atualizado_em: string;
          criado_em: string;
          email: string;
          id: string;
          nome: string;
          profissional_id: string | null;
          telefone_e164: string | null;
        };
        Insert: {
          ativo?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          email: string;
          id: string;
          nome: string;
          profissional_id?: string | null;
          telefone_e164?: string | null;
        };
        Update: {
          ativo?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          email?: string;
          id?: string;
          nome?: string;
          profissional_id?: string | null;
          telefone_e164?: string | null;
        };
        Relationships: [];
      };
      pessoa: {
        Row: {
          atualizado_em: string;
          consentimentos: Json;
          contato_principal: boolean;
          criado_em: string;
          criado_por: string | null;
          email: string | null;
          familia_id: string;
          id: string;
          idade: number | null;
          nome: string;
          ocupacao: string | null;
          papel: Database["public"]["Enums"]["papel_pessoa"];
          telefone_e164: string | null;
        };
        Insert: {
          atualizado_em?: string;
          consentimentos?: Json;
          contato_principal?: boolean;
          criado_em?: string;
          criado_por?: string | null;
          email?: string | null;
          familia_id: string;
          id?: string;
          idade?: number | null;
          nome: string;
          ocupacao?: string | null;
          papel: Database["public"]["Enums"]["papel_pessoa"];
          telefone_e164?: string | null;
        };
        Update: {
          atualizado_em?: string;
          consentimentos?: Json;
          contato_principal?: boolean;
          criado_em?: string;
          criado_por?: string | null;
          email?: string | null;
          familia_id?: string;
          id?: string;
          idade?: number | null;
          nome?: string;
          ocupacao?: string | null;
          papel?: Database["public"]["Enums"]["papel_pessoa"];
          telefone_e164?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "pessoa_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pessoa_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
        ];
      };
      pessoa_dados_contrato: {
        Row: {
          atualizado_em: string;
          cpf: string | null;
          criado_em: string;
          criado_por: string | null;
          data_nascimento: string | null;
          endereco_residencial: Json | null;
          id: string;
          pessoa_id: string;
          preenchido_via: string;
        };
        Insert: {
          atualizado_em?: string;
          cpf?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          data_nascimento?: string | null;
          endereco_residencial?: Json | null;
          id?: string;
          pessoa_id: string;
          preenchido_via?: string;
        };
        Update: {
          atualizado_em?: string;
          cpf?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          data_nascimento?: string | null;
          endereco_residencial?: Json | null;
          id?: string;
          pessoa_id?: string;
          preenchido_via?: string;
        };
        Relationships: [
          {
            foreignKeyName: "pessoa_dados_contrato_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pessoa_dados_contrato_pessoa_id_fkey";
            columns: ["pessoa_id"];
            isOneToOne: true;
            referencedRelation: "pessoa";
            referencedColumns: ["id"];
          },
        ];
      };
      pos_venda: {
        Row: {
          acao_executada_em: string | null;
          acompanhamento_id: string;
          atualizado_em: string;
          autorizacao_imagem: boolean | null;
          classificacao:
            Database["public"]["Enums"]["classificacao_nps"] | null;
          criado_em: string;
          criado_por: string | null;
          depoimento_autorizado: boolean | null;
          edicao: number;
          estagio: Database["public"]["Enums"]["estagio_p4"];
          id: string;
          nps: number | null;
          pesquisa_enviada_em: string | null;
          pesquisa_expira_em: string | null;
          pesquisa_respondida_em: string | null;
          pesquisa_token_hash: string | null;
          respostas: Json | null;
        };
        Insert: {
          acao_executada_em?: string | null;
          acompanhamento_id: string;
          atualizado_em?: string;
          autorizacao_imagem?: boolean | null;
          classificacao?:
            Database["public"]["Enums"]["classificacao_nps"] | null;
          criado_em?: string;
          criado_por?: string | null;
          depoimento_autorizado?: boolean | null;
          edicao?: number;
          estagio?: Database["public"]["Enums"]["estagio_p4"];
          id?: string;
          nps?: number | null;
          pesquisa_enviada_em?: string | null;
          pesquisa_expira_em?: string | null;
          pesquisa_respondida_em?: string | null;
          pesquisa_token_hash?: string | null;
          respostas?: Json | null;
        };
        Update: {
          acao_executada_em?: string | null;
          acompanhamento_id?: string;
          atualizado_em?: string;
          autorizacao_imagem?: boolean | null;
          classificacao?:
            Database["public"]["Enums"]["classificacao_nps"] | null;
          criado_em?: string;
          criado_por?: string | null;
          depoimento_autorizado?: boolean | null;
          edicao?: number;
          estagio?: Database["public"]["Enums"]["estagio_p4"];
          id?: string;
          nps?: number | null;
          pesquisa_enviada_em?: string | null;
          pesquisa_expira_em?: string | null;
          pesquisa_respondida_em?: string | null;
          pesquisa_token_hash?: string | null;
          respostas?: Json | null;
        };
        Relationships: [
          {
            foreignKeyName: "pos_venda_acompanhamento_id_fkey";
            columns: ["acompanhamento_id"];
            isOneToOne: true;
            referencedRelation: "acompanhamento";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "pos_venda_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      profissional: {
        Row: {
          adicional_deslocamento_centavos: number;
          apresentacao: string | null;
          ativa: boolean;
          atualizado_em: string;
          conselho: string | null;
          conselho_numero: string | null;
          conselho_uf: string | null;
          criado_em: string;
          criado_por: string | null;
          funcao: string;
          id: string;
          nome: string;
          regioes: string[];
          telefone_e164: string | null;
          usuario_id: string | null;
          valor_hora_centavos: number | null;
          vinculo: Database["public"]["Enums"]["vinculo_profissional"];
        };
        Insert: {
          adicional_deslocamento_centavos?: number;
          apresentacao?: string | null;
          ativa?: boolean;
          atualizado_em?: string;
          conselho?: string | null;
          conselho_numero?: string | null;
          conselho_uf?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          funcao: string;
          id?: string;
          nome: string;
          regioes?: string[];
          telefone_e164?: string | null;
          usuario_id?: string | null;
          valor_hora_centavos?: number | null;
          vinculo?: Database["public"]["Enums"]["vinculo_profissional"];
        };
        Update: {
          adicional_deslocamento_centavos?: number;
          apresentacao?: string | null;
          ativa?: boolean;
          atualizado_em?: string;
          conselho?: string | null;
          conselho_numero?: string | null;
          conselho_uf?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          funcao?: string;
          id?: string;
          nome?: string;
          regioes?: string[];
          telefone_e164?: string | null;
          usuario_id?: string | null;
          valor_hora_centavos?: number | null;
          vinculo?: Database["public"]["Enums"]["vinculo_profissional"];
        };
        Relationships: [
          {
            foreignKeyName: "profissional_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "profissional_usuario_id_fkey";
            columns: ["usuario_id"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      regiao: {
        Row: {
          ativa: boolean;
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          id: string;
          limite_familias_semana: number;
          nome: string;
          praca: string;
          taxa_deslocamento_centavos: number;
        };
        Insert: {
          ativa?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          limite_familias_semana: number;
          nome: string;
          praca: string;
          taxa_deslocamento_centavos?: number;
        };
        Update: {
          ativa?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          limite_familias_semana?: number;
          nome?: string;
          praca?: string;
          taxa_deslocamento_centavos?: number;
        };
        Relationships: [
          {
            foreignKeyName: "regiao_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      registro_adendo: {
        Row: {
          autor_id: string;
          conteudo: string;
          criado_em: string;
          id: string;
          motivo: string;
          registro_id: string;
        };
        Insert: {
          autor_id: string;
          conteudo: string;
          criado_em?: string;
          id?: string;
          motivo: string;
          registro_id: string;
        };
        Update: {
          autor_id?: string;
          conteudo?: string;
          criado_em?: string;
          id?: string;
          motivo?: string;
          registro_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "registro_adendo_autor_id_fkey";
            columns: ["autor_id"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "registro_adendo_registro_id_fkey";
            columns: ["registro_id"];
            isOneToOne: false;
            referencedRelation: "registro_atendimento";
            referencedColumns: ["id"];
          },
        ];
      };
      registro_atendimento: {
        Row: {
          assinado_em: string;
          assinatura: string;
          criado_em: string;
          dados: Json;
          id: string;
          instrumento_versao: string;
          profissional_id: string;
          resumo_descritivo: string;
          sincronizado_de: string | null;
          visita_id: string;
        };
        Insert: {
          assinado_em: string;
          assinatura: string;
          criado_em?: string;
          dados: Json;
          id?: string;
          instrumento_versao: string;
          profissional_id: string;
          resumo_descritivo: string;
          sincronizado_de?: string | null;
          visita_id: string;
        };
        Update: {
          assinado_em?: string;
          assinatura?: string;
          criado_em?: string;
          dados?: Json;
          id?: string;
          instrumento_versao?: string;
          profissional_id?: string;
          resumo_descritivo?: string;
          sincronizado_de?: string | null;
          visita_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "registro_atendimento_profissional_id_fkey";
            columns: ["profissional_id"];
            isOneToOne: false;
            referencedRelation: "profissional";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "registro_atendimento_visita_id_fkey";
            columns: ["visita_id"];
            isOneToOne: false;
            referencedRelation: "visita";
            referencedColumns: ["id"];
          },
        ];
      };
      regra_alerta: {
        Row: {
          ativa: boolean;
          campo: string | null;
          condicao: Json | null;
          conduta: string;
          descricao: string;
          grupo: string;
          id: string;
          instrumento_versao: string;
          severidade: Database["public"]["Enums"]["severidade"];
        };
        Insert: {
          ativa?: boolean;
          campo?: string | null;
          condicao?: Json | null;
          conduta: string;
          descricao: string;
          grupo: string;
          id: string;
          instrumento_versao: string;
          severidade: Database["public"]["Enums"]["severidade"];
        };
        Update: {
          ativa?: boolean;
          campo?: string | null;
          condicao?: Json | null;
          conduta?: string;
          descricao?: string;
          grupo?: string;
          id?: string;
          instrumento_versao?: string;
          severidade?: Database["public"]["Enums"]["severidade"];
        };
        Relationships: [];
      };
      regua_faixa: {
        Row: {
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          gatilho_comercial: string;
          id: string;
          mensagem_chave: string;
          objetivo: string;
          ordem: number;
          semana_max: number | null;
          semana_min: number | null;
        };
        Insert: {
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          gatilho_comercial: string;
          id?: string;
          mensagem_chave: string;
          objetivo: string;
          ordem: number;
          semana_max?: number | null;
          semana_min?: number | null;
        };
        Update: {
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          gatilho_comercial?: string;
          id?: string;
          mensagem_chave?: string;
          objetivo?: string;
          ordem?: number;
          semana_max?: number | null;
          semana_min?: number | null;
        };
        Relationships: [
          {
            foreignKeyName: "regua_faixa_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "regua_faixa_mensagem_chave_fkey";
            columns: ["mensagem_chave"];
            isOneToOne: false;
            referencedRelation: "mensagem_modelo";
            referencedColumns: ["chave"];
          },
        ];
      };
      relatorio_medico: {
        Row: {
          acompanhamento_id: string;
          aprovado_em: string | null;
          aprovado_por: string | null;
          atualizado_em: string;
          bebe_id: string | null;
          conteudo: Json;
          criado_em: string;
          criado_por: string | null;
          destinatarios: Json | null;
          edicao: number;
          enviado_em: string | null;
          erro_envio: string | null;
          erros_validacao: Json;
          id: string;
          nota_revisao: string | null;
          pdf_path: string | null;
          profissional_id: string;
          status: Database["public"]["Enums"]["status_relatorio"];
          tipo: Database["public"]["Enums"]["tipo_relatorio"];
        };
        Insert: {
          acompanhamento_id: string;
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          atualizado_em?: string;
          bebe_id?: string | null;
          conteudo: Json;
          criado_em?: string;
          criado_por?: string | null;
          destinatarios?: Json | null;
          edicao?: number;
          enviado_em?: string | null;
          erro_envio?: string | null;
          erros_validacao?: Json;
          id?: string;
          nota_revisao?: string | null;
          pdf_path?: string | null;
          profissional_id: string;
          status?: Database["public"]["Enums"]["status_relatorio"];
          tipo: Database["public"]["Enums"]["tipo_relatorio"];
        };
        Update: {
          acompanhamento_id?: string;
          aprovado_em?: string | null;
          aprovado_por?: string | null;
          atualizado_em?: string;
          bebe_id?: string | null;
          conteudo?: Json;
          criado_em?: string;
          criado_por?: string | null;
          destinatarios?: Json | null;
          edicao?: number;
          enviado_em?: string | null;
          erro_envio?: string | null;
          erros_validacao?: Json;
          id?: string;
          nota_revisao?: string | null;
          pdf_path?: string | null;
          profissional_id?: string;
          status?: Database["public"]["Enums"]["status_relatorio"];
          tipo?: Database["public"]["Enums"]["tipo_relatorio"];
        };
        Relationships: [
          {
            foreignKeyName: "relatorio_medico_acompanhamento_id_fkey";
            columns: ["acompanhamento_id"];
            isOneToOne: false;
            referencedRelation: "acompanhamento";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relatorio_medico_aprovado_por_fkey";
            columns: ["aprovado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relatorio_medico_bebe_id_fkey";
            columns: ["bebe_id"];
            isOneToOne: false;
            referencedRelation: "bebe";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relatorio_medico_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "relatorio_medico_profissional_id_fkey";
            columns: ["profissional_id"];
            isOneToOne: false;
            referencedRelation: "profissional";
            referencedColumns: ["id"];
          },
        ];
      };
      sessao_venda: {
        Row: {
          agendada_para: string | null;
          agendada_por: Database["public"]["Enums"]["origem_agendamento_sessao"];
          atualizado_em: string;
          conduzida_por: string | null;
          criado_em: string;
          criado_por: string | null;
          evento_calendar_id: string | null;
          familia_id: string;
          id: string;
          lembrete_enviado_em: string | null;
          link_reuniao: string | null;
          opcoes_informadas: string | null;
          parceiro_presente: boolean | null;
          realizada_em: string | null;
          resultado: string | null;
          status: Database["public"]["Enums"]["status_sessao"];
        };
        Insert: {
          agendada_para?: string | null;
          agendada_por?: Database["public"]["Enums"]["origem_agendamento_sessao"];
          atualizado_em?: string;
          conduzida_por?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          evento_calendar_id?: string | null;
          familia_id: string;
          id?: string;
          lembrete_enviado_em?: string | null;
          link_reuniao?: string | null;
          opcoes_informadas?: string | null;
          parceiro_presente?: boolean | null;
          realizada_em?: string | null;
          resultado?: string | null;
          status?: Database["public"]["Enums"]["status_sessao"];
        };
        Update: {
          agendada_para?: string | null;
          agendada_por?: Database["public"]["Enums"]["origem_agendamento_sessao"];
          atualizado_em?: string;
          conduzida_por?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          evento_calendar_id?: string | null;
          familia_id?: string;
          id?: string;
          lembrete_enviado_em?: string | null;
          link_reuniao?: string | null;
          opcoes_informadas?: string | null;
          parceiro_presente?: boolean | null;
          realizada_em?: string | null;
          resultado?: string | null;
          status?: Database["public"]["Enums"]["status_sessao"];
        };
        Relationships: [
          {
            foreignKeyName: "sessao_venda_conduzida_por_fkey";
            columns: ["conduzida_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessao_venda_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessao_venda_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
        ];
      };
      sessao_venda_gravacao: {
        Row: {
          atualizado_em: string;
          consentimento_em: string | null;
          consentimento_gravacao: boolean;
          consentimento_versao: string | null;
          criado_em: string;
          criado_por: string | null;
          gravacao_path: string | null;
          id: string;
          resumo: Json | null;
          sessao_id: string;
          transcricao: string | null;
        };
        Insert: {
          atualizado_em?: string;
          consentimento_em?: string | null;
          consentimento_gravacao?: boolean;
          consentimento_versao?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          gravacao_path?: string | null;
          id?: string;
          resumo?: Json | null;
          sessao_id: string;
          transcricao?: string | null;
        };
        Update: {
          atualizado_em?: string;
          consentimento_em?: string | null;
          consentimento_gravacao?: boolean;
          consentimento_versao?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          gravacao_path?: string | null;
          id?: string;
          resumo?: Json | null;
          sessao_id?: string;
          transcricao?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "sessao_venda_gravacao_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessao_venda_gravacao_sessao_id_fkey";
            columns: ["sessao_id"];
            isOneToOne: true;
            referencedRelation: "sessao_venda";
            referencedColumns: ["id"];
          },
        ];
      };
      sessao_venda_opcao: {
        Row: {
          atualizado_em: string;
          conferida_em: string | null;
          consultada_em: string;
          conversa_id: string;
          criado_em: string;
          criado_por: string | null;
          descartada_em: string | null;
          escolhida_em: string | null;
          fim: string;
          id: string;
          inicio: string;
          valida_ate: string;
        };
        Insert: {
          atualizado_em?: string;
          conferida_em?: string | null;
          consultada_em: string;
          conversa_id: string;
          criado_em?: string;
          criado_por?: string | null;
          descartada_em?: string | null;
          escolhida_em?: string | null;
          fim: string;
          id?: string;
          inicio: string;
          valida_ate: string;
        };
        Update: {
          atualizado_em?: string;
          conferida_em?: string | null;
          consultada_em?: string;
          conversa_id?: string;
          criado_em?: string;
          criado_por?: string | null;
          descartada_em?: string | null;
          escolhida_em?: string | null;
          fim?: string;
          id?: string;
          inicio?: string;
          valida_ate?: string;
        };
        Relationships: [
          {
            foreignKeyName: "sessao_venda_opcao_conversa_id_fkey";
            columns: ["conversa_id"];
            isOneToOne: false;
            referencedRelation: "conversa";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "sessao_venda_opcao_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      tarefa: {
        Row: {
          atualizado_em: string;
          concluida_em: string | null;
          concluida_por: string | null;
          criado_em: string;
          criado_por: string | null;
          familia_id: string | null;
          id: string;
          origem_automacao_id: string | null;
          papel_responsavel:
            Database["public"]["Enums"]["papel_usuario"] | null;
          payload: Json;
          prioridade: Database["public"]["Enums"]["prioridade"];
          responsavel_id: string | null;
          status: Database["public"]["Enums"]["status_tarefa"];
          tipo: Database["public"]["Enums"]["tipo_tarefa"];
          titulo: string;
          vence_em: string | null;
        };
        Insert: {
          atualizado_em?: string;
          concluida_em?: string | null;
          concluida_por?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          familia_id?: string | null;
          id?: string;
          origem_automacao_id?: string | null;
          papel_responsavel?:
            Database["public"]["Enums"]["papel_usuario"] | null;
          payload?: Json;
          prioridade?: Database["public"]["Enums"]["prioridade"];
          responsavel_id?: string | null;
          status?: Database["public"]["Enums"]["status_tarefa"];
          tipo: Database["public"]["Enums"]["tipo_tarefa"];
          titulo: string;
          vence_em?: string | null;
        };
        Update: {
          atualizado_em?: string;
          concluida_em?: string | null;
          concluida_por?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          familia_id?: string | null;
          id?: string;
          origem_automacao_id?: string | null;
          papel_responsavel?:
            Database["public"]["Enums"]["papel_usuario"] | null;
          payload?: Json;
          prioridade?: Database["public"]["Enums"]["prioridade"];
          responsavel_id?: string | null;
          status?: Database["public"]["Enums"]["status_tarefa"];
          tipo?: Database["public"]["Enums"]["tipo_tarefa"];
          titulo?: string;
          vence_em?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: "tarefa_concluida_por_fkey";
            columns: ["concluida_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tarefa_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tarefa_familia_id_fkey";
            columns: ["familia_id"];
            isOneToOne: false;
            referencedRelation: "familia";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "tarefa_responsavel_id_fkey";
            columns: ["responsavel_id"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      termo_alerta: {
        Row: {
          acao: Database["public"]["Enums"]["acao_termo_alerta"];
          ativo: boolean;
          atualizado_em: string;
          criado_em: string;
          criado_por: string | null;
          id: string;
          mensagem_chave: string;
          termo: string;
        };
        Insert: {
          acao?: Database["public"]["Enums"]["acao_termo_alerta"];
          ativo?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          mensagem_chave?: string;
          termo: string;
        };
        Update: {
          acao?: Database["public"]["Enums"]["acao_termo_alerta"];
          ativo?: boolean;
          atualizado_em?: string;
          criado_em?: string;
          criado_por?: string | null;
          id?: string;
          mensagem_chave?: string;
          termo?: string;
        };
        Relationships: [
          {
            foreignKeyName: "termo_alerta_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "termo_alerta_mensagem_chave_fkey";
            columns: ["mensagem_chave"];
            isOneToOne: false;
            referencedRelation: "mensagem_modelo";
            referencedColumns: ["chave"];
          },
        ];
      };
      usuario_papel: {
        Row: {
          papel: Database["public"]["Enums"]["papel_usuario"];
          usuario_id: string;
        };
        Insert: {
          papel: Database["public"]["Enums"]["papel_usuario"];
          usuario_id: string;
        };
        Update: {
          papel?: Database["public"]["Enums"]["papel_usuario"];
          usuario_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: "usuario_papel_usuario_id_fkey";
            columns: ["usuario_id"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
        ];
      };
      visita: {
        Row: {
          acompanhamento_id: string;
          atualizado_em: string;
          checkin_em: string | null;
          checkout_em: string | null;
          criado_em: string;
          criado_por: string | null;
          data: string;
          dia_numero: number;
          estado: Database["public"]["Enums"]["estado_visita"];
          hora_prevista: string | null;
          id: string;
          profissional_id: string;
          versao: number;
        };
        Insert: {
          acompanhamento_id: string;
          atualizado_em?: string;
          checkin_em?: string | null;
          checkout_em?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          data: string;
          dia_numero: number;
          estado?: Database["public"]["Enums"]["estado_visita"];
          hora_prevista?: string | null;
          id?: string;
          profissional_id: string;
          versao?: number;
        };
        Update: {
          acompanhamento_id?: string;
          atualizado_em?: string;
          checkin_em?: string | null;
          checkout_em?: string | null;
          criado_em?: string;
          criado_por?: string | null;
          data?: string;
          dia_numero?: number;
          estado?: Database["public"]["Enums"]["estado_visita"];
          hora_prevista?: string | null;
          id?: string;
          profissional_id?: string;
          versao?: number;
        };
        Relationships: [
          {
            foreignKeyName: "visita_acompanhamento_id_fkey";
            columns: ["acompanhamento_id"];
            isOneToOne: false;
            referencedRelation: "acompanhamento";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "visita_criado_por_fkey";
            columns: ["criado_por"];
            isOneToOne: false;
            referencedRelation: "perfil";
            referencedColumns: ["id"];
          },
          {
            foreignKeyName: "visita_profissional_id_fkey";
            columns: ["profissional_id"];
            isOneToOne: false;
            referencedRelation: "profissional";
            referencedColumns: ["id"];
          },
        ];
      };
    };
    Views: {
      familia_elegivel_marketing: {
        Row: {
          cidade_id: string | null;
          codigo_origem: string | null;
          criado_em: string | null;
          dpp: string | null;
          gemelar: boolean | null;
          id: string | null;
          indicacao_familia_id: string | null;
          indicacao_medico_id: string | null;
          nome_exibicao: string | null;
          origem: Database["public"]["Enums"]["origem_lead"] | null;
          primeira_gestacao: boolean | null;
          regiao_id: string | null;
          utm: Json | null;
        };
        Relationships: [];
      };
      ocupacao_projetada: {
        Row: {
          capacidade_dias: number | null;
          dias_atendimento: number | null;
          familias: number | null;
          ocupacao_pct: number | null;
          regiao: string | null;
          regiao_id: string | null;
          semana: string | null;
        };
        Relationships: [];
      };
    };
    Functions: {
      candidatura_abrir: {
        Args: never;
        Returns: Json;
      };
      candidatura_anexar: {
        Args: {
          candidata_id: string;
          caminho: string;
          tamanho_bytes: number;
          tipo: string;
        };
        Returns: Json;
      };
      candidatura_limites: {
        Args: never;
        Returns: Json;
      };
      candidatura_enviar: {
        Args: { dados: Json; origem?: string };
        Returns: Json;
      };
      captacao_iniciar: {
        Args: { canal: string; origem?: string; utm?: Json };
        Returns: Json;
      };
      captacao_pagina: {
        Args: { canal: string };
        Returns: Json;
      };
      cobranca_avisar_falha_link: {
        Args: { p_cobranca_id: string; p_motivo: string };
        Returns: undefined;
      };
      cobranca_baixar: {
        Args: {
          p_invoice_slug: string;
          p_metodo: string;
          p_order_nsu: string;
          p_parcelas: number;
          p_recibo_url: string;
          p_transaction_nsu: string;
          p_valor_pago: number;
        };
        Returns: Json;
      };
      cobranca_do_pedido: {
        Args: { p_order_nsu: string };
        Returns: Json;
      };
      cobranca_registrar_link: {
        Args: { p_cobranca_id: string; p_slug?: string; p_url: string };
        Returns: Json;
      };
      cobrancas_sem_link: {
        Args: { p_contrato_id: string };
        Returns: Json;
      };
      contrato_do_documento: {
        Args: { p_documento_id: string };
        Returns: Json;
      };
      contrato_registrar_assinatura: {
        Args: { p_documento_id: string; p_pdf_path: string };
        Returns: Json;
      };
      formulario_contrato_abrir: {
        Args: { origem?: string; token: string };
        Returns: Json;
      };
      formulario_contrato_enviar: {
        Args: { dados: Json; origem?: string; token: string };
        Returns: Json;
      };
      ig: {
        Args: { data: string; dpp: string };
        Returns: { dias: number; semanas: number; texto: string };
      };
      inscricao_push_expirada: {
        Args: { p_endpoint: string };
        Returns: undefined;
      };
      inscricoes_push: {
        Args: { p_usuario_ids: string[] };
        Returns: Json;
      };
      mensagem_registrar_status: {
        Args: {
          p_codigo_erro: string;
          p_ocorrido_em: string;
          p_status: string;
          p_wa_message_id: string;
        };
        Returns: Json;
      };
      nota_para_emissao_automatica: {
        Args: { p_cobranca_id: string };
        Returns: Json;
      };
      nota_registrar_resultado: {
        Args: {
          p_erro?: string;
          p_estado: string;
          p_nota_id: string;
          p_numero?: string;
          p_pdf_path?: string;
          p_provider_ref?: string;
          p_xml_path?: string;
        };
        Returns: Json;
      };
      pesquisa_abrir: {
        Args: { p_origem?: string; p_token: string };
        Returns: Json;
      };
      pesquisa_enviar: {
        Args: { p_origem?: string; p_respostas: Json; p_token: string };
        Returns: Json;
      };
      portal_familia_localizar: {
        Args: { email: string; origem?: string };
        Returns: Json;
      };
      portal_familia_pagina: {
        Args: never;
        Returns: Json;
      };
      portal_familia_vincular: {
        Args: { email: string; usuario_id: string };
        Returns: Json;
      };
      saude_registrar_webhook: {
        Args: { p_ok: boolean; p_origem: string };
        Returns: undefined;
      };
      saude_sistema: {
        Args: never;
        Returns: Json;
      };
      site_lead_receber: {
        Args: { dados: Json; origem?: string };
        Returns: Json;
      };
    };
    Enums: {
      acao_termo_alerta: "handoff_saude" | "bloqueio_total";
      canal_contato:
        "whatsapp" | "site" | "email" | "telefone" | "presencial" | "outro";
      categoria_automacao: "interna" | "operacional" | "conteudo" | "marketing";
      classificacao_contato:
        | "nao_classificado"
        | "lead"
        | "cliente"
        | "candidata"
        | "parceiro_medico"
        | "fornecedor"
        | "consultorio"
        | "outro"
        | "enfermeira"
        | "prestador";
      classificacao_lead: "quente" | "morno" | "frio";
      classificacao_nps: "promotor" | "neutro" | "detrator";
      direcao_mensagem: "entrada" | "saida";
      enviado_por: "cliente" | "ia" | "humano" | "sistema";
      especialidade_medico: "obstetra" | "pediatra" | "outro";
      estado_acompanhamento:
        | "aguardando"
        | "ativo"
        | "em_execucao"
        | "ultima_visita_realizada"
        | "pendencias"
        | "encerrado"
        | "suspenso"
        | "interrompido_familia"
        | "interrompido_clinico"
        | "intercorrencia";
      estado_sensivel:
        "normal" | "atencao" | "bloqueio_total" | "encerrado_sensivel";
      estado_visita:
        | "agendada"
        | "confirmada"
        | "a_caminho"
        | "iniciada"
        | "concluida"
        | "ficha_pendente"
        | "ficha_entregue"
        | "encerrada"
        | "reagendada"
        | "cancelada"
        | "nao_realizada_familia"
        | "nao_realizada_profissional";
      estagio_p1:
        | "novo"
        | "em_conversa_ia"
        | "qualificado"
        | "sessao_venda_agendada"
        | "sessao_venda_realizada"
        | "nutricao"
        | "nao_qualificado"
        | "fora_de_cobertura"
        | "perdido";
      estagio_p2:
        | "proposta_enviada"
        | "em_negociacao"
        | "ganho"
        | "contrato_gerado"
        | "aguardando_assinatura"
        | "assinado"
        | "cobranca_gerada"
        | "pagamento_confirmado"
        | "nota_fiscal_emitida"
        | "aguardando_consulta_prenatal"
        | "consulta_prenatal_agendada"
        | "consulta_realizada"
        | "enfermeira_designada"
        | "aguardando_nascimento"
        | "bebe_nasceu"
        | "aguardando_alta"
        | "atendimento_liberado"
        | "perdido"
        | "cancelado"
        | "distrato"
        | "intercorrencia";
      estagio_p4:
        | "protocolo_ultimo_dia_concluido"
        | "pesquisa_enviada"
        | "pesquisa_respondida"
        | "classificado"
        | "acao_executada"
        | "arquivado";
      executor_automacao: "sistema" | "agente" | "humano_tarefa";
      handoff_destino: "comercial" | "coordenacao_clinica" | "operacao";
      handoff_motivo:
        | "contratar"
        | "reuniao"
        | "condicao_comercial"
        | "cobertura_taxa"
        | "reembolso_fiscal"
        | "bebe_nasceu"
        | "pos_venda_operacao"
        | "duvida_sem_resposta"
        | "saude"
        | "perda"
        | "reclamacao"
        | "pediu_humano"
        | "parceiro_medico"
        | "midia_recebida"
        | "validacao_resposta"
        | "estado_sensivel_escreveu"
        | "outro"
        | "audio_nao_transcrito"
        | "reuniao_realizada";
      modo_agente: "desligado" | "teste" | "producao";
      modo_mensageria: "manual" | "uazapi" | "cloud_api";
      motivo_perda:
        | "fora_de_cobertura"
        | "preco"
        | "sem_disponibilidade"
        | "achou_que_nao_precisaria"
        | "optou_outro_servico"
        | "parceiro_nao_aprovou"
        | "sem_resposta"
        | "familia_assumiu"
        | "perda_gestacional"
        | "nao_contatar"
        | "sem_interesse"
        | "outro";
      origem_agendamento_sessao: "isadora" | "humano";
      origem_lead:
        | "instagram_organico"
        | "meta_ads"
        | "google"
        | "site"
        | "indicacao_medica"
        | "indicacao_obstetra"
        | "indicacao_pediatra"
        | "indicacao_cliente"
        | "indicacao_amigo"
        | "presente"
        | "evento"
        | "outro"
        | "desconhecida";
      papel_designacao: "titular" | "backup";
      papel_pessoa:
        "mae" | "parceiro" | "acompanhante" | "responsavel" | "presenteador";
      papel_usuario:
        | "comercial"
        | "enfermeira"
        | "financeiro"
        | "marketing"
        | "coordenacao"
        | "diretoria"
        | "contadora";
      periodo_visita: "manha" | "tarde" | "noite_avaliar";
      prioridade: "normal" | "alta" | "maxima";
      severidade: "imediato" | "prioritario" | "atencao" | "informativo";
      status_audio: "pendente" | "transcrevendo" | "transcrito" | "erro";
      status_cobranca:
        "aberta" | "paga" | "vencida" | "cancelada" | "estornada";
      status_consulta:
        "pendente" | "agendada" | "realizada" | "nao_realizada" | "cancelada";
      status_consulta_equipe:
        "aberta" | "respondida" | "expirada" | "cancelada";
      status_conteudo: "rascunho" | "aprovado" | "arquivado";
      status_contrato:
        | "rascunho"
        | "aguardando_dados"
        | "gerado"
        | "enviado"
        | "assinado"
        | "cancelado"
        | "distrato";
      status_designacao:
        "oferecida" | "aceita" | "recusada" | "expirada" | "cancelada";
      status_execucao:
        "agendada" | "executada" | "abortada_freio" | "falhou" | "cancelada";
      status_handoff: "aberto" | "assumido" | "resolvido" | "cancelado";
      status_ingestao: "ok" | "falhou";
      status_nota:
        "pendente" | "processando" | "emitida" | "erro" | "cancelada";
      status_ocorrencia:
        | "aberta"
        | "triagem"
        | "responsavel_definido"
        | "em_acompanhamento"
        | "resolvida"
        | "encerrada";
      status_profissional:
        | "em_visita"
        | "em_atendimento"
        | "reservada"
        | "backup"
        | "oferta_pendente"
        | "folga"
        | "livre";
      status_relatorio:
        "rascunho" | "em_revisao" | "aprovado" | "enviado" | "erro_envio";
      status_sessao:
        "agendada" | "realizada" | "nao_compareceu" | "remarcada" | "cancelada";
      status_sync: "pendente" | "processado" | "conflito" | "erro";
      status_tarefa: "aberta" | "em_andamento" | "concluida" | "cancelada";
      tipo_consulta_equipe:
        "area" | "duvida" | "horario_edilaine" | "mesmo_dia";
      tipo_conteudo:
        | "institucional"
        | "faq"
        | "objecao"
        | "politica"
        | "depoimento"
        | "equipe"
        | "cobertura"
        | "plano";
      tipo_ocorrencia:
        | "intercorrencia"
        | "contato_perdido"
        | "registro_atrasado"
        | "capacidade"
        | "experiencia"
        | "reclamacao"
        | "detrator"
        | "outro";
      tipo_relatorio: "puerperal" | "neonatal";
      tipo_tarefa:
        | "nutricao_contato"
        | "followup_comercial"
        | "agendar_sessao"
        | "enviar_formulario_contrato"
        | "checkin_dpp"
        | "agendar_prenatal"
        | "designar_profissional"
        | "obter_contato_medico"
        | "emitir_evolucao"
        | "escuta_neutro"
        | "enviar_pesquisa"
        | "enviar_guia"
        | "cobranca_atraso"
        | "documento_vencendo"
        | "outro"
        | "registrar_desfecho_sessao"
        | "responder_consulta_isadora";
      vinculo_profissional:
        "clt" | "pj" | "mei" | "autonoma" | "socia" | "a_definir";
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">;

type DefaultSchema = DatabaseWithoutInternals[Extract<
  keyof Database,
  "public"
>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema["Tables"] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema["Enums"] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals;
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  api: {
    Enums: {},
  },
  public: {
    Enums: {
      acao_termo_alerta: ["handoff_saude", "bloqueio_total"],
      canal_contato: [
        "whatsapp",
        "site",
        "email",
        "telefone",
        "presencial",
        "outro",
      ],
      categoria_automacao: ["interna", "operacional", "conteudo", "marketing"],
      classificacao_contato: [
        "nao_classificado",
        "lead",
        "cliente",
        "candidata",
        "parceiro_medico",
        "fornecedor",
        "consultorio",
        "outro",
        "enfermeira",
        "prestador",
      ],
      classificacao_lead: ["quente", "morno", "frio"],
      classificacao_nps: ["promotor", "neutro", "detrator"],
      direcao_mensagem: ["entrada", "saida"],
      enviado_por: ["cliente", "ia", "humano", "sistema"],
      especialidade_medico: ["obstetra", "pediatra", "outro"],
      estado_acompanhamento: [
        "aguardando",
        "ativo",
        "em_execucao",
        "ultima_visita_realizada",
        "pendencias",
        "encerrado",
        "suspenso",
        "interrompido_familia",
        "interrompido_clinico",
        "intercorrencia",
      ],
      estado_sensivel: [
        "normal",
        "atencao",
        "bloqueio_total",
        "encerrado_sensivel",
      ],
      estado_visita: [
        "agendada",
        "confirmada",
        "a_caminho",
        "iniciada",
        "concluida",
        "ficha_pendente",
        "ficha_entregue",
        "encerrada",
        "reagendada",
        "cancelada",
        "nao_realizada_familia",
        "nao_realizada_profissional",
      ],
      estagio_p1: [
        "novo",
        "em_conversa_ia",
        "qualificado",
        "sessao_venda_agendada",
        "sessao_venda_realizada",
        "nutricao",
        "nao_qualificado",
        "fora_de_cobertura",
        "perdido",
      ],
      estagio_p2: [
        "proposta_enviada",
        "em_negociacao",
        "ganho",
        "contrato_gerado",
        "aguardando_assinatura",
        "assinado",
        "cobranca_gerada",
        "pagamento_confirmado",
        "nota_fiscal_emitida",
        "aguardando_consulta_prenatal",
        "consulta_prenatal_agendada",
        "consulta_realizada",
        "enfermeira_designada",
        "aguardando_nascimento",
        "bebe_nasceu",
        "aguardando_alta",
        "atendimento_liberado",
        "perdido",
        "cancelado",
        "distrato",
        "intercorrencia",
      ],
      estagio_p4: [
        "protocolo_ultimo_dia_concluido",
        "pesquisa_enviada",
        "pesquisa_respondida",
        "classificado",
        "acao_executada",
        "arquivado",
      ],
      executor_automacao: ["sistema", "agente", "humano_tarefa"],
      handoff_destino: ["comercial", "coordenacao_clinica", "operacao"],
      handoff_motivo: [
        "contratar",
        "reuniao",
        "condicao_comercial",
        "cobertura_taxa",
        "reembolso_fiscal",
        "bebe_nasceu",
        "pos_venda_operacao",
        "duvida_sem_resposta",
        "saude",
        "perda",
        "reclamacao",
        "pediu_humano",
        "parceiro_medico",
        "midia_recebida",
        "validacao_resposta",
        "estado_sensivel_escreveu",
        "outro",
        "audio_nao_transcrito",
        "reuniao_realizada",
      ],
      modo_agente: ["desligado", "teste", "producao"],
      modo_mensageria: ["manual", "uazapi", "cloud_api"],
      motivo_perda: [
        "fora_de_cobertura",
        "preco",
        "sem_disponibilidade",
        "achou_que_nao_precisaria",
        "optou_outro_servico",
        "parceiro_nao_aprovou",
        "sem_resposta",
        "familia_assumiu",
        "perda_gestacional",
        "nao_contatar",
        "sem_interesse",
        "outro",
      ],
      origem_agendamento_sessao: ["isadora", "humano"],
      origem_lead: [
        "instagram_organico",
        "meta_ads",
        "google",
        "site",
        "indicacao_medica",
        "indicacao_obstetra",
        "indicacao_pediatra",
        "indicacao_cliente",
        "indicacao_amigo",
        "presente",
        "evento",
        "outro",
        "desconhecida",
      ],
      papel_designacao: ["titular", "backup"],
      papel_pessoa: [
        "mae",
        "parceiro",
        "acompanhante",
        "responsavel",
        "presenteador",
      ],
      papel_usuario: [
        "comercial",
        "enfermeira",
        "financeiro",
        "marketing",
        "coordenacao",
        "diretoria",
        "contadora",
      ],
      periodo_visita: ["manha", "tarde", "noite_avaliar"],
      prioridade: ["normal", "alta", "maxima"],
      severidade: ["imediato", "prioritario", "atencao", "informativo"],
      status_audio: ["pendente", "transcrevendo", "transcrito", "erro"],
      status_cobranca: ["aberta", "paga", "vencida", "cancelada", "estornada"],
      status_consulta: [
        "pendente",
        "agendada",
        "realizada",
        "nao_realizada",
        "cancelada",
      ],
      status_consulta_equipe: ["aberta", "respondida", "expirada", "cancelada"],
      status_conteudo: ["rascunho", "aprovado", "arquivado"],
      status_contrato: [
        "rascunho",
        "aguardando_dados",
        "gerado",
        "enviado",
        "assinado",
        "cancelado",
        "distrato",
      ],
      status_designacao: [
        "oferecida",
        "aceita",
        "recusada",
        "expirada",
        "cancelada",
      ],
      status_execucao: [
        "agendada",
        "executada",
        "abortada_freio",
        "falhou",
        "cancelada",
      ],
      status_handoff: ["aberto", "assumido", "resolvido", "cancelado"],
      status_ingestao: ["ok", "falhou"],
      status_nota: ["pendente", "processando", "emitida", "erro", "cancelada"],
      status_ocorrencia: [
        "aberta",
        "triagem",
        "responsavel_definido",
        "em_acompanhamento",
        "resolvida",
        "encerrada",
      ],
      status_profissional: [
        "em_visita",
        "em_atendimento",
        "reservada",
        "backup",
        "oferta_pendente",
        "folga",
        "livre",
      ],
      status_relatorio: [
        "rascunho",
        "em_revisao",
        "aprovado",
        "enviado",
        "erro_envio",
      ],
      status_sessao: [
        "agendada",
        "realizada",
        "nao_compareceu",
        "remarcada",
        "cancelada",
      ],
      status_sync: ["pendente", "processado", "conflito", "erro"],
      status_tarefa: ["aberta", "em_andamento", "concluida", "cancelada"],
      tipo_consulta_equipe: ["area", "duvida", "horario_edilaine", "mesmo_dia"],
      tipo_conteudo: [
        "institucional",
        "faq",
        "objecao",
        "politica",
        "depoimento",
        "equipe",
        "cobertura",
        "plano",
      ],
      tipo_ocorrencia: [
        "intercorrencia",
        "contato_perdido",
        "registro_atrasado",
        "capacidade",
        "experiencia",
        "reclamacao",
        "detrator",
        "outro",
      ],
      tipo_relatorio: ["puerperal", "neonatal"],
      tipo_tarefa: [
        "nutricao_contato",
        "followup_comercial",
        "agendar_sessao",
        "enviar_formulario_contrato",
        "checkin_dpp",
        "agendar_prenatal",
        "designar_profissional",
        "obter_contato_medico",
        "emitir_evolucao",
        "escuta_neutro",
        "enviar_pesquisa",
        "enviar_guia",
        "cobranca_atraso",
        "documento_vencendo",
        "outro",
        "registrar_desfecho_sessao",
        "responder_consulta_isadora",
      ],
      vinculo_profissional: [
        "clt",
        "pj",
        "mei",
        "autonoma",
        "socia",
        "a_definir",
      ],
    },
  },
} as const;
