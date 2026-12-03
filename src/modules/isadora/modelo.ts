import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type {
  ModeloIA,
  PedidoConversa,
  PedidoEstruturado,
  ResultadoConversa,
  ResultadoEstruturado,
} from "./tipos";

/**
 * [v4.9] A Isadora conversa pela API oficial da Anthropic (PRD D-31, 11.15), SDK
 * `@anthropic-ai/sdk`, chave só no servidor (`ANTHROPIC_API_KEY`).
 *
 * Regras do modelo `claude-sonnet-5-5`, que este arquivo cumpre:
 * - sem `temperature` nem `top_p`; o pensamento fica ligado (nunca `disabled`) e
 *   a profundidade vai em `output_config.effort` (`low` nos classificadores);
 * - sem `tool_choice` forçado (`any` e `tool` dão 400): a saída garantida dos
 *   classificadores vem de `output_config.format` (JSON Schema), e a conversa usa
 *   `auto`, que é o padrão;
 * - `stop_reason: refusal` é falha, nunca resposta: vira "IA fora do ar"
 *   (transferência para a equipe), nunca silêncio;
 * - o Tool Runner do SDK roda as ferramentas (`ferramentas.ts`) até o modelo
 *   parar de pedir, com `max_iterations` vindo de `parametro.agente_modelo`;
 * - `thread: false`: o histórico vai inteiro a cada chamada. O padrão do runner é
 *   uma conversa guardada pelo servidor da Anthropic entre as chamadas, e o texto
 *   das famílias não fica lá (L-07).
 *
 * Cache de prompt: o prefixo é ferramentas, depois o prompt de sistema, depois a
 * base de conhecimento (com o ponto de cache), e só então o que muda a cada
 * mensagem (contexto da conversa, histórico, mensagem nova). Nada que varia entra
 * antes do ponto de cache.
 */

export const MODELO_DA_ISADORA = "claude-sonnet-5-5";

// Rótulo para o modelo (não é texto para a família). Fica no código só como rótulo
// de entrada; se virar texto aprovado, vai para parametro.
const ROTULO_DA_ENTRADA = "Mensagens novas da família, ainda sem resposta (responda a elas):";

function textoDe(conteudo: ReadonlyArray<{ type: string; text?: string }>): string {
  return conteudo
    .filter((bloco) => bloco.type === "text" && typeof bloco.text === "string")
    .map((bloco) => bloco.text as string)
    .join("\n")
    .trim();
}

function descreverErro(erro: unknown): string {
  if (erro instanceof Anthropic.APIError) return `erro_api_${erro.status ?? "sem_status"}`;
  if (erro instanceof Error) return erro.name;
  return "erro";
}

/** Histórico em turnos que alternam user e assistant, com o contexto e a mensagem nova no fim. */
export function montarMensagens(pedido: PedidoConversa): Anthropic.Beta.Messages.BetaMessageParam[] {
  const turnos: { papel: "user" | "assistant"; texto: string }[] = [];
  for (const turno of pedido.historico) {
    const texto = turno.texto.trim();
    if (!texto) continue;
    const anterior = turnos[turnos.length - 1];
    if (anterior && anterior.papel === turno.papel) anterior.texto += `\n\n${texto}`;
    else turnos.push({ papel: turno.papel, texto });
  }
  // A conversa precisa começar por uma fala da família. As falas da Kraamzorg que
  // vêm antes dela (a conversa que a equipe abriu, por exemplo) não se perdem: vão
  // para o bloco de contexto, que o n8n resolvia com a memória do chat.
  const antes: string[] = [];
  while (turnos.length > 0 && turnos[0]?.papel !== "user") antes.push(turnos.shift()!.texto);
  // Falas da família sem resposta, depois da última da Isadora: vão junto da mensagem
  // nova, no mesmo bloco, para não haver dois turnos `user` seguidos.
  const pendentes: string[] = [];
  while (turnos.length > 0 && turnos[turnos.length - 1]?.papel === "user") {
    pendentes.unshift(turnos.pop()!.texto);
  }

  const mensagens: Anthropic.Beta.Messages.BetaMessageParam[] = turnos.map((turno) => ({
    role: turno.papel,
    content: turno.texto,
  }));
  mensagens.push({
    role: "user",
    content: [
      {
        type: "text",
        text:
          antes.length > 0
            ? `${pedido.contexto}\n\n${pedido.tituloMensagensAnteriores}\n${antes.join("\n\n")}`
            : pedido.contexto,
      },
      // [R9, D-36] As fotos vão antes do texto da família: é a ordem que a API recomenda.
      ...(pedido.imagens ?? []).map((imagem) => ({
        type: "image" as const,
        source: { type: "base64" as const, media_type: imagem.mimetype, data: imagem.base64 },
      })),
      { type: "text", text: `${ROTULO_DA_ENTRADA}\n${[...pendentes, pedido.entrada].join("\n\n")}` },
      // Aviso do sistema (segunda chance): bloco próprio, fora da fala da família.
      ...(pedido.avisoDoSistema ? [{ type: "text" as const, text: pedido.avisoDoSistema }] : []),
    ],
  });
  return mensagens;
}

export function montarSistema(pedido: PedidoConversa): Anthropic.Beta.Messages.BetaTextBlockParam[] {
  const base = pedido.base.trim();
  const ponto = { type: "ephemeral" as const };
  if (!base) return [{ type: "text", text: pedido.sistema, cache_control: ponto }];
  return [
    { type: "text", text: pedido.sistema },
    { type: "text", text: base, cache_control: ponto },
  ];
}

export function criarModeloIA(opcoes?: {
  /** Cliente pronto (teste); sem ele, o do ambiente. `null` força "sem chave". */
  client?: Anthropic | null;
  modelo?: string;
}): ModeloIA {
  const modelo = opcoes?.modelo ?? MODELO_DA_ISADORA;
  const cliente = (): Anthropic | null => {
    if (opcoes && "client" in opcoes) return opcoes.client ?? null;
    if (!process.env.ANTHROPIC_API_KEY) return null;
    return new Anthropic({ maxRetries: 2, timeout: 90_000 });
  };

  return {
    async estruturado(pedido: PedidoEstruturado): Promise<ResultadoEstruturado> {
      const client = cliente();
      if (!client) return { ok: false, motivo: "falha", erro: "sem_chave" };
      try {
        const resposta = await client.messages.create({
          model: modelo,
          max_tokens: pedido.maxTokens,
          output_config: {
            effort: pedido.esforco,
            format: { type: "json_schema", schema: pedido.esquema },
          },
          messages: [{ role: "user", content: pedido.prompt }],
        }, { signal: pedido.sinal });
        if (resposta.stop_reason === "refusal") return { ok: false, motivo: "recusa" };
        const texto = textoDe(resposta.content);
        if (resposta.stop_reason === "max_tokens" || !texto) {
          return { ok: false, motivo: "falha", erro: resposta.stop_reason ?? "vazio" };
        }
        return { ok: true, texto };
      } catch (erro) {
        return { ok: false, motivo: "falha", erro: descreverErro(erro) };
      }
    },

    async conversar(pedido: PedidoConversa): Promise<ResultadoConversa> {
      const client = cliente();
      if (!client) return { falhou: true, motivo: "sem_chave", texto: "" };
      try {
        const runner = client.beta.messages.toolRunner({
          model: modelo,
          max_tokens: pedido.maxTokens,
          system: montarSistema(pedido),
          tools: pedido.ferramentas,
          messages: montarMensagens(pedido),
          output_config: { effort: pedido.esforco },
          max_iterations: pedido.maxIteracoes,
          thread: false,
        }, { signal: pedido.sinal });
        // Cada volta do laço: o texto escrito junto de uma chamada de ferramenta não é a
        // resposta final, mas pode ser a única coisa que a família deveria ler se a volta
        // final vier calada (o pipeline decide).
        const voltas: Anthropic.Beta.Messages.BetaMessage[] = [];
        for await (const volta of runner) voltas.push(volta);
        const final = await runner.done();
        const intermediarios = voltas.slice(0, -1).map((volta) => textoDe(volta.content)).filter(Boolean);
        const resumo = voltas.map((volta) => ({
          stop_reason: volta.stop_reason,
          tipos_de_bloco: volta.content.map((bloco) => bloco.type),
          ferramentas: volta.content.flatMap((bloco) => (bloco.type === "tool_use" ? [bloco.name] : [])),
          tamanho_texto: textoDe(volta.content).length,
        }));
        const base = { voltas: resumo, textosIntermediarios: intermediarios };
        if (final.stop_reason === "refusal") return { ...base, falhou: true, motivo: "recusa", texto: "" };
        if (final.stop_reason === "max_tokens") return { ...base, falhou: true, motivo: "max_tokens", texto: "" };
        // Ainda pedindo ferramenta quando o limite de iterações acabou.
        if (final.stop_reason === "tool_use" || final.stop_reason === "pause_turn") {
          return { ...base, falhou: true, motivo: "limite_de_iteracoes", texto: "" };
        }
        return { ...base, falhou: false, motivo: null, texto: textoDe(final.content) };
      } catch (erro) {
        return { falhou: true, motivo: descreverErro(erro), texto: "" };
      }
    },
  };
}
