import "server-only";
import { betaZodTool } from "@anthropic-ai/sdk/helpers/beta/zod";
import { z } from "zod";
import type { BancoAgente, EntradaAgenda, RespostaAgenda } from "./contratos";
import type { EntradaHandoff, RetornoHandoff } from "./handoff";
import { conferirEmails, DESCRICOES } from "./regras";
import type { FerramentaExecutavel } from "./tipos";

/**
 * [v4.9] As ferramentas do modelo no motor nativo (PRD 11.9): os mesmos nomes e
 * descrições do n8n (`n8n/src/lib/descricoes-ferramentas.mjs`), menos
 * `base_conhecimento` (a base inteira já está no prompt, D-31).
 *
 * Regra que vale para todas: o `conversa_id` é FIXO por execução, vem do banco
 * (`agente.registrar_mensagem` / `reivindicar_execucao`) e nunca de um campo que o
 * modelo preenche. Nenhum schema abaixo tem `conversa_id`, id de evento, id de
 * calendário ou jid; chave extra que o modelo mandar é descartada pelo schema.
 *
 * O que cada chamada devolveu fica em `registro`, no formato dos passos
 * intermediários do agente do n8n, para `lerSaidaAgente` (saúde descartada,
 * handoff desta execução, horários que o validador autoriza, anotação feita)
 * funcionar sem código novo.
 */

export interface PassoDeFerramenta {
  action: { tool: string; toolInput: unknown };
  observation: unknown;
}

export interface RegistroDeFerramentas {
  passos: PassoDeFerramenta[];
  /** `acionar_equipe_saude` rodou e a equipe foi avisada: tudo depois disso é no-op e a fala do modelo é descartada. */
  saudeAcionada: boolean;
  /**
   * `acionar_equipe_saude` rodou e a equipe NÃO foi avisada (registro falhou e o grupo
   * de reserva não recebeu). O pipeline termina a execução com erro, para a varredura
   * repetir; as ferramentas seguintes também viram no-op.
   */
  saudeSemAviso: boolean;
  /**
   * Segunda chance: uma chamada igual (mesmo nome e mesma entrada) que já deu certo
   * na tentativa anterior devolve o resultado guardado, sem refazer o efeito externo
   * (aviso à equipe, anotação, agenda).
   */
  reaproveitar: boolean;
}

export interface ContextoDasFerramentas {
  bloquearContratacao?: boolean;
  /** Chave de tudo: nunca do modelo. */
  conversaId: string;
  banco: BancoAgente;
  agenda: (entrada: EntradaAgenda) => Promise<RespostaAgenda>;
  handoff: (entrada: EntradaHandoff) => Promise<RetornoHandoff>;
  /** parametro.agente_textos_motor.instrucao_apos_saude: o que o modelo lê depois da saúde acionada. */
  instrucaoAposSaude: string;
  /** Só para enviar e para o aviso de reserva; o modelo nunca vê. */
  jid: string;
  telefone: string;
  nome: string;
  textoFamilia: string;
  modo: string;
  /** O texto de alerta já foi à família numa tentativa anterior: a ferramenta de saúde não reenvia. */
  textoAlertaJaSaiu?: boolean;
  ativacao: { alerta_internacao_ativo: boolean; alerta_emocional_ativo: boolean };
}

const MOTIVOS_DE_TRANSFERENCIA = [
  "pediu_humano",
  "reclamacao",
  "bebe_nasceu",
  "pos_venda_operacao",
  "parceiro_medico",
  // [D-39] Foto clínica que a família mandou como contexto: a equipe olha (matriz
  // 11.4: cliente vai à operação e quem está em atendimento à coordenação clínica).
  "midia_recebida",
  "outro",
] as const;

export function criarFerramentas(ctx: ContextoDasFerramentas): {
  ferramentas: FerramentaExecutavel[];
  registro: RegistroDeFerramentas;
} {
  const registro: RegistroDeFerramentas = {
    passos: [],
    saudeAcionada: false,
    saudeSemAviso: false,
    reaproveitar: false,
  };

  // Toda ferramenta passa por aqui: registra o passo, trava depois da saúde e
  // devolve o resultado como texto JSON (nunca uma exceção para o modelo).
  const executar = async (
    nome: string,
    entrada: unknown,
    corpo: () => Promise<unknown>,
  ): Promise<string> => {
    let observacao: unknown;
    // Segunda chance: a mesma chamada que já deu certo não roda de novo (sem `ok: false`).
    const jaFeita = registro.reaproveitar
      ? registro.passos.find(
          (p) =>
            p.action.tool === nome &&
            JSON.stringify(p.action.toolInput) === JSON.stringify(entrada) &&
            (p.observation as { ok?: unknown } | null)?.ok !== false,
        )
      : undefined;
    if (registro.saudeAcionada || registro.saudeSemAviso) {
      observacao = { ok: true, instrucao: ctx.instrucaoAposSaude };
    } else if (jaFeita) {
      observacao = jaFeita.observation;
    } else {
      try {
        observacao = await corpo();
      } catch {
        observacao = { ok: false, erro: "falha_na_ferramenta" };
      }
      if (nome === "acionar_equipe_saude") {
        // Só conta como acionada se o registro aconteceu ou o grupo de reserva recebeu.
        const r = observacao as Partial<RetornoHandoff> | null;
        if (r?.rodou === true || r?.reserva_avisada === true) registro.saudeAcionada = true;
        else registro.saudeSemAviso = true;
      }
    }
    registro.passos.push({ action: { tool: nome, toolInput: entrada }, observation: observacao });
    return JSON.stringify(observacao);
  };

  const fixosDoHandoff = {
    wa_jid: ctx.jid,
    conversa_id: ctx.conversaId,
    nome: ctx.nome,
    texto_familia: ctx.textoFamilia,
    origem_chamada: "agente" as const,
    modo: ctx.modo,
    telefone: ctx.telefone,
    alerta_internacao_ativo: ctx.ativacao.alerta_internacao_ativo,
    alerta_emocional_ativo: ctx.ativacao.alerta_emocional_ativo,
  };

  const chamarBanco = (funcao: Parameters<BancoAgente["chamar"]>[0], args: unknown[]) =>
    ctx.banco.chamar(funcao, args);

  const ferramentas: FerramentaExecutavel[] = [
    betaZodTool({
      name: "consultar_planos",
      description: DESCRICOES.consultar_planos,
      inputSchema: z.object({}),
      run: (entrada) => executar("consultar_planos", entrada, () => chamarBanco("planos_vigentes", [])),
    }),
    betaZodTool({
      name: "verificar_cobertura",
      description: DESCRICOES.verificar_cobertura,
      inputSchema: z.object({
        cidade: z.string().describe("cidade onde a família vai estar depois da alta, como ela escreveu"),
        bairro: z.string().describe("bairro, ou vazio se não souber"),
        uf: z.string().describe("sigla do estado, ou vazio se não souber"),
      }),
      run: (entrada) =>
        executar("verificar_cobertura", entrada, () =>
          chamarBanco("verificar_cobertura", [entrada.cidade, entrada.bairro, entrada.uf]),
        ),
    }),
    betaZodTool({
      name: "verificar_disponibilidade",
      description: DESCRICOES.verificar_disponibilidade,
      inputSchema: z.object({
        dpp: z.string().describe("data provável do parto em dd/mm/aaaa"),
        cidade: z.string().describe("cidade onde a família vai estar depois da alta"),
      }),
      run: (entrada) =>
        executar("verificar_disponibilidade", entrada, () =>
          chamarBanco("verificar_disponibilidade", [entrada.dpp, entrada.cidade]),
        ),
    }),
    betaZodTool({
      name: "atualizar_ficha",
      description: DESCRICOES.atualizar_ficha,
      inputSchema: z.object({
        dados: z.record(z.string(), z.unknown()).describe("objeto só com os campos novos que a família contou"),
      }),
      run: (entrada) =>
        executar("atualizar_ficha", entrada, async () => {
          if (ctx.bloquearContratacao && Object.hasOwn(entrada.dados, "quer_contratar")) {
            const dados = { ...entrada.dados };
            delete dados.quer_contratar;
            if (Object.keys(dados).length) await chamarBanco("atualizar_lead", [ctx.conversaId, dados]);
            return { ok: false, erro: "contratacao_indisponivel_confirmar_semanas" };
          }
          return chamarBanco("atualizar_lead", [ctx.conversaId, entrada.dados]);
        }),
    }),
    betaZodTool({
      name: "registrar_retorno",
      description: DESCRICOES.registrar_retorno,
      inputSchema: z.object({
        quando: z.string().describe("data combinada em dd/mm/aaaa ou semanas-alvo"),
      }),
      run: (entrada) =>
        executar("registrar_retorno", entrada, () =>
          chamarBanco("registrar_marco", [ctx.conversaId, "proximo_contato", entrada.quando]),
        ),
    }),
    betaZodTool({
      name: "marcar_nao_contatar",
      description: DESCRICOES.marcar_nao_contatar,
      inputSchema: z.object({}),
      run: (entrada) =>
        executar("marcar_nao_contatar", entrada, () =>
          chamarBanco("registrar_marco", [ctx.conversaId, "nao_contatar", null]),
        ),
    }),
    betaZodTool({
      name: "anotar_para_leonardo",
      description: DESCRICOES.anotar_para_leonardo,
      inputSchema: z.object({
        anotacao: z
          .string()
          .describe("frase curta com o que a família pediu ou disse, nas palavras dela, sem dado de saúde"),
      }),
      run: (entrada) =>
        executar("anotar_para_leonardo", entrada, () =>
          chamarBanco("registrar_marco", [ctx.conversaId, "anotacao_comercial", entrada.anotacao]),
        ),
    }),
    betaZodTool({
      name: "transferir_para_equipe",
      description: DESCRICOES.transferir_para_equipe,
      inputSchema: z.object({
        motivo: z
          .string()
          .describe(
            `uma exceção de Quando passar para a equipe: ${MOTIVOS_DE_TRANSFERENCIA.join(", ")}`,
          ),
        resumo: z.string().describe("uma ou duas frases só com o que a família disse"),
        solicitacao: z.string().describe("o pedido com as palavras da família"),
        dados: z
          .record(z.string(), z.unknown())
          .describe("o que ajuda a equipe: opções de horário, plano, pagamento preferido, para quem é"),
      }),
      run: (entrada) =>
        executar("transferir_para_equipe", entrada, () =>
          ctx.handoff({
            ...fixosDoHandoff,
            acao: "transferir",
            motivo: entrada.motivo,
            resumo: entrada.resumo,
            solicitacao: entrada.solicitacao,
            // A chave `falha` (IA fora do ar) e as `_` são do motor: o modelo não as escreve.
            dados: Object.fromEntries(Object.entries(entrada.dados).filter(([k]) => k !== "falha" && !k.startsWith("_"))),
            enviar_texto: false,
            tipo: "",
            chave_texto: "",
          }),
        ),
    }),
    betaZodTool({
      name: "acionar_equipe_saude",
      description: DESCRICOES.acionar_equipe_saude,
      inputSchema: z.object({
        tipo: z.string().describe("saude, internacao, emocional ou perda"),
        resumo: z.string().describe("uma frase com o que a família contou"),
      }),
      run: (entrada) =>
        executar("acionar_equipe_saude", entrada, async () => {
          // Marca antes do aviso: se ele não sair, a varredura retoma a conversa.
          await chamarBanco("marcar_alerta_pendente", [ctx.conversaId]).catch(() => undefined);
          return ctx.handoff({
            ...fixosDoHandoff,
            acao: "alerta_saude",
            motivo: "saude",
            tipo: entrada.tipo,
            resumo: entrada.resumo,
            solicitacao: "",
            dados: {},
            enviar_texto: ctx.textoAlertaJaSaiu !== true,
            chave_texto: "",
          });
        }),
    }),
    betaZodTool({
      name: "consultar_horarios_edilaine",
      description: DESCRICOES.consultar_horarios_edilaine,
      inputSchema: z.object({
        modo: z
          .enum(["sugerir", "conferir"])
          .describe("sugerir para oferecer horários, conferir para checar o horário que a família escolheu"),
        preferencia: z
          .string()
          .optional()
          .describe("dia e período que a família prefere, nas palavras dela, ou vazio"),
        id_opcao: z
          .string()
          .optional()
          .describe("id_opcao do horário escolhido (só no modo conferir), como está na ficha ou no retorno da ferramenta"),
      }),
      run: (entrada) =>
        executar("consultar_horarios_edilaine", entrada, () =>
          ctx.agenda({
            operacao: "consultar",
            conversa_id: ctx.conversaId,
            modo: entrada.modo,
            preferencia: entrada.preferencia ?? "",
            id_opcao: entrada.id_opcao ?? "",
            maximo: 2,
          }),
        ),
    }),
    betaZodTool({
      name: "agendar_reuniao",
      description: DESCRICOES.agendar_reuniao,
      inputSchema: z.object({
        id_opcao: z.string().describe("id_opcao do horário conferido e livre"),
        email: z.string().describe("e-mail da pessoa que vai participar, como ela escreveu"),
        email_parceiro: z
          .string()
          .optional()
          .describe("e-mail de quem mais vai participar, ou vazio"),
      }),
      run: (entrada) =>
        executar("agendar_reuniao", entrada, async () => {
          // O e-mail é texto livre que o modelo repassa: o formato é conferido aqui, antes
          // de qualquer chamada à agenda ou ao Google (a agenda confere de novo).
          const emails = conferirEmails({ email: entrada.email, email_parceiro: entrada.email_parceiro ?? "" });
          if (!emails.ok) return { origem: "agenda_isadora", estado: "email_invalido", erro: emails.erro };
          return ctx.agenda({
            operacao: "agendar",
            conversa_id: ctx.conversaId,
            id_opcao: entrada.id_opcao,
            email: emails.email,
            email_parceiro: emails.email_parceiro,
            maximo: 2,
          });
        }),
    }),
    betaZodTool({
      name: "remarcar_reuniao",
      description: DESCRICOES.remarcar_reuniao,
      inputSchema: z.object({
        id_opcao: z.string().describe("id_opcao do novo horário, conferido e livre"),
      }),
      run: (entrada) =>
        executar("remarcar_reuniao", entrada, () =>
          ctx.agenda({
            operacao: "remarcar",
            conversa_id: ctx.conversaId,
            id_opcao: entrada.id_opcao,
            maximo: 2,
          }),
        ),
    }),
    betaZodTool({
      name: "cancelar_reuniao",
      description: DESCRICOES.cancelar_reuniao,
      inputSchema: z.object({
        motivo: z.string().optional().describe("motivo curto, nas palavras da família, ou vazio"),
      }),
      run: (entrada) =>
        executar("cancelar_reuniao", entrada, () =>
          ctx.agenda({
            operacao: "cancelar",
            conversa_id: ctx.conversaId,
            motivo: entrada.motivo ?? "",
            maximo: 2,
          }),
        ),
    }),
    betaZodTool({
      name: "consultar_equipe",
      description: DESCRICOES.consultar_equipe,
      inputSchema: z.object({
        tipo: z
          .enum(["area", "duvida", "mesmo_dia"])
          .describe(
            "area para cidade ou bairro a confirmar, duvida para pergunta sem resposta, mesmo_dia quando a família pede para conversar hoje",
          ),
        pergunta: z.string().describe("a dúvida em uma frase, sem dado de saúde"),
      }),
      run: (entrada) =>
        executar("consultar_equipe", entrada, () =>
          ctx.agenda({
            operacao: "consultar_equipe",
            conversa_id: ctx.conversaId,
            tipo: entrada.tipo,
            pergunta: entrada.pergunta,
            maximo: 2,
          }),
        ),
    }),
  ];

  return { ferramentas, registro };
}
