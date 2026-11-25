/** Resposta falsa da API de mensagens do Claude, para os testes. */
export function respostaClaude(
  conteudo: string | Record<string, unknown>[],
  stopReason = "end_turn",
): Response {
  return Response.json({
    id: "msg_teste",
    type: "message",
    role: "assistant",
    model: "claude-opus-5-5",
    content:
      typeof conteudo === "string" ? [{ type: "text", text: conteudo }] : conteudo,
    stop_reason: stopReason,
    stop_sequence: null,
    usage: { input_tokens: 12, output_tokens: 7 },
  });
}
