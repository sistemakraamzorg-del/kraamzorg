// @vitest-environment node
import { describe, expect, it } from "vitest";
import { ErroConfigMotor, lerConfigDoResultado, lerConfigMotor, motorDoBanco } from "./config";
import { criarBancoFalso, criarEventos } from "./testes/duble";

// O que `agente.config_motor()` devolve com os parâmetros da migration 0092.
const DO_BANCO = {
  ok: true,
  envio: { max_blocos: 4, pausa_max_ms: 2200, pausa_min_ms: 800, tamanho_alvo: 220, digitacao_max_ms: 4500, digitacao_min_ms: 1500 },
  motor: "nativo",
  modelo: {
    esforco: "medium",
    max_tokens: 4096,
    max_tokens_classificador: 2048,
    max_iteracoes: 10,
    historico_mensagens: 30,
    esforco_classificador: "low",
    historico_classificador: 12,
  },
  textos: {
    linha_midia: "[a família enviou {midia} com a legenda: {legenda}; a equipe já foi avisada]",
    nomes_midia: { video: "um vídeo", imagem: "uma foto", padrao: "um arquivo", documento: "um documento" },
    prefixo_equipe: "[Mensagem enviada pela equipe humana da Kraamzorg] ",
    grupo_reserva_jid: "",
    grupo_reserva_texto: '[NÃO REGISTRADO NO SISTEMA] Possível alerta de saúde · {telefone} · "{texto_familia}"',
    resumo_ia_fora_do_ar: "IA fora do ar, responder a família",
    contexto_titulo: "Contexto desta conversa agora (informação do sistema, não é fala da família):",
    contexto_remissao: '({variavel}, no bloco "Contexto desta conversa")',
    historico_anterior_titulo: "Mensagens da Kraamzorg que vêm antes do histórico abaixo (a família está respondendo a elas):",
    instrucao_apos_saude: "A coordenação já foi acionada. Não faça mais nada nesta conversa e responda apenas [SILENCIO].",
    resumo_teto_execucoes: "Volume de mensagens fora do comum nesta conversa. A Isadora parou de responder por enquanto. Ler a conversa e assumir o atendimento",
  },
  varredura: { lote: 20, janela_horas: 24, tentativas_max: 3, minutos_sem_resposta: 5 },
  agrupamento_segundos: 20,
  execucao_expira_segundos: 420,
};

describe("config do motor", () => {
  it("lê o que o banco devolve, em camelCase", () => {
    const c = lerConfigDoResultado(DO_BANCO);
    expect(c.motor).toBe("nativo");
    expect(c.envio).toMatchObject({ maxBlocos: 4, tamanhoAlvo: 220, digitacaoMinMs: 1500, pausaMaxMs: 2200 });
    expect(c.modelo).toMatchObject({ maxIteracoes: 10, esforco: "medium", esforcoClassificador: "low", maxTokensClassificador: 2048 });
    expect(c.textos.prefixoEquipe).toContain("equipe humana");
    expect(c.agrupamentoSegundos).toBe(20);
    expect(c.execucaoExpiraSegundos).toBe(420);
  });

  it("parâmetro faltando ou inválido falha com o nome do campo, nunca vira valor padrão do código", () => {
    const { envio: _envio, ...semEnvio } = DO_BANCO;
    expect(() => lerConfigDoResultado(semEnvio)).toThrow(ErroConfigMotor);
    expect(() => lerConfigDoResultado(semEnvio)).toThrow(/envio/);
    expect(() => lerConfigDoResultado({ ...DO_BANCO, modelo: { ...DO_BANCO.modelo, max_iteracoes: 0 } })).toThrow(/max_iteracoes/);
    expect(() => lerConfigDoResultado({ ok: false, erro: "erro_interno" })).toThrow(ErroConfigMotor);
  });

  it("só 'nativo' liga o motor nativo", async () => {
    const eventos = criarEventos();
    const nativo = criarBancoFalso(eventos, {}, { config_motor: () => ({ ok: true, motor: "nativo" }) });
    expect(await motorDoBanco(nativo.banco)).toBe("nativo");
    const n8n = criarBancoFalso(eventos, {}, { config_motor: () => ({ ok: true, motor: "n8n" }) });
    expect(await motorDoBanco(n8n.banco)).toBe("n8n");
    const erro = criarBancoFalso(eventos, {}, { config_motor: () => ({ ok: false, erro: "x" }) });
    // Erro do banco não vira "n8n" calado: lança, e o webhook responde 503.
    await expect(motorDoBanco(erro.banco)).rejects.toThrow("config_motor");
    const lido = criarBancoFalso(eventos, {}, { config_motor: () => DO_BANCO });
    expect((await lerConfigMotor(lido.banco)).motor).toBe("nativo");
  });
});
