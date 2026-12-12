// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { TIPOS_CLASSIFICADOR_PEDIDO } from "../../n8n/src/code/ler-classificacao-pedido.js";
import { variaveisDoPrompt } from "../../n8n/src/lib/prompts.mjs";
import {
  carregarPromptAuxiliar,
  carregarPromptDeSistema,
  esquemaDeSaida,
  preencherPrompt,
  renderizarContexto,
  type PromptAuxiliar,
} from "@/modules/isadora/prompt";

const AUXILIARES: PromptAuxiliar[] = [
  "classificar-mensagem",
  "classificar-pedido",
  "reescrever-resposta",
  "isadora-followup",
];
const ARQUIVOS = ["isadora-system", ...AUXILIARES];

function arquivo(nome: string): string {
  return readFileSync(path.join(process.cwd(), "n8n", "prompts", `${nome}.md`), "utf8");
}

describe("prompt de sistema da Isadora (motor nativo)", () => {
  const { estavel, modeloContexto } = carregarPromptDeSistema();

  it("a parte estável não tem variável, para o cache valer entre conversas", () => {
    expect(estavel).not.toContain("{{");
    expect(estavel.length).toBeGreaterThan(10_000);
  });

  it("nenhum valor, data ou nome de família entra na parte estável", () => {
    expect(estavel).not.toMatch(/R\$\s*\d/);
    expect(estavel).not.toMatch(/\b\d{1,2}\/\d{1,2}\/\d{4}\b/);
    expect(estavel).not.toMatch(/\d{1,2}x de/i);
  });

  it("o modelo de contexto traz as variáveis que o n8n já entrega", () => {
    const usadas = variaveisDoPrompt(modeloContexto);
    for (const nome of ["data_hora", "modo", "ficha", "planos", "valores_permitidos", "pdf_status"]) {
      expect(usadas).toContain(nome);
    }
  });

  it("renderizarContexto preenche tudo e falta de campo vira 'não informado'", () => {
    const texto = renderizarContexto(
      modeloContexto,
      { ficha: "Nome: Carla", data_hora: "sábado, 21/11/2026, 21:12", valor: { essencial: "R$ 4.200" } },
      "vendas",
    );
    expect(texto).not.toContain("{{");
    expect(texto).toContain("Nome: Carla");
    expect(texto).toContain("Modo: vendas");
    expect(texto).toContain("não informado");
  });

  it("as regras do treinamento v4 estão escritas", () => {
    const regras: Array<[string, RegExp]> = [
      ["janela a partir do dia seguinte", /a partir do dia seguinte|começa no dia seguinte/i],
      ["nada antes das 9h", /antes das 9h/],
      ["pedido do mesmo dia vai à coordenadora", /mesmo_dia/],
      ["agenda aberta a partir de 20 semanas", /20 semanas/],
      ["vagas limitadas, sem janela ideal de 26 a 34 (v5)", /vagas limitadas/],
      ["reunião em torno de 20 minutos (v5)", /em torno de 20 minutos/],
      ["até seis mensagens (D-33, teste de 12/12)", /de uma a seis mensagens/],
      ["nunca áudio", /nunca envia áudio/i],
      ["PDF antes do valor, ou já enviado (C-18)", /valor sempre sai com a apresentação/i],
      ["Leonardo trata o que não está no PDF", /Leonardo/],
      ["parceiro não é sugerido no convite", /não sugere que o parceiro participe/],
      ["confirma só com evento criado", /criada/],
      ["SAMU 192 vem do sistema", /SAMU 192/],
    ];
    for (const [nome, padrao] of regras) {
      expect(padrao.test(estavel), nome).toBe(true);
    }
  });

  it("v5: sem janela de 26 a 34, sem duração antiga da reunião, e \"pacote\" só na lista de palavras evitadas", () => {
    expect(estavel).not.toMatch(/26 e 34 semanas|chamar com 26 semanas|15 a 20 minutos|30 minutos/);
    const comPacote = estavel.split("\n").filter((l) => /pacote/i.test(l));
    expect(comPacote).toHaveLength(1);
    expect(comPacote[0]).toMatch(/^Palavras que você evita/);
    expect(estavel).toMatch(/São Paulo, Londrina e Curitiba/);
  });

  it("D-39, item 1.1: foto só como contexto, sem avaliação clínica, clínico vai à equipe, só semanas e DPP", () => {
    const secao = estavel.slice(estavel.indexOf("## Foto e áudio"), estavel.indexOf("# Modo cliente"));
    expect(secao.length).toBeGreaterThan(500);
    expect(secao).toMatch(/só como contexto/);
    expect(secao).toMatch(/Nunca avalie, descreva ou comente exame, resultado, laudo, ultrassom/);
    expect(secao).toMatch(/Nunca tome decisão clínica por uma imagem/);
    expect(secao).toMatch(/`acionar_equipe_saude`/);
    expect(secao).toMatch(/`transferir_para_equipe` com o motivo `midia_recebida`/);
    expect(secao).toMatch(/primeiro `atualizar_ficha` com as semanas ou a DPP, depois/);
    expect(secao).toMatch(/Na dúvida se a imagem é clínica, trate como clínica/);
    expect(secao).toMatch(/só esses dois dados, e só em `atualizar_ficha`/);
    expect(secao).toMatch(/Nada mais da imagem vai para a ficha, para `anotar_para_leonardo`, para o resumo/);
    expect(secao).toMatch(/não descreva a imagem/);
    // a regra velha ("a equipe já foi avisada" para toda mídia) só vale quando a imagem não veio
    expect(secao).toMatch(/Se a linha da mídia disser que a equipe já foi avisada, a imagem não veio junto/);
    expect(estavel).toMatch(/Veio uma foto\? Não descrevi nem avaliei nada dela/);
  });

  it("D-39: cabeçalhos citam a decisão; nada de item 1.1 fora de escopo nem de OK pendente da Edilaine", () => {
    const sistema = arquivo("isadora-system");
    const classificador = arquivo("classificar-mensagem");
    expect(sistema).toMatch(/1\.1 Foto e áudio só como contexto \(PRD D-39/);
    expect(sistema).not.toMatch(/1\.1 \(ler exames e ultrassom na imagem, fora de escopo/);
    expect(classificador).toMatch(/perda de outra pessoa sem alerta, PRD D-39/);
    expect(classificador).not.toMatch(/fica para o OK da Edilaine|aguarda OK da Edilaine/i);
    // a regra 7.2 continua no texto que vai ao modelo
    expect(classificador).toMatch(/A perda contada como história de outra pessoa[^.]*é false\. Na dúvida de quem é a perda, true\./);
  });

  it("sem marcas de texto de IA nos exemplos de resposta: sem travessão, meia-risca ou aguardo", () => {
    expect(estavel).not.toMatch(/[\u2014\u2013]/);
    for (const linha of estavel.split("\n").filter((l) => l.startsWith("Isadora:"))) {
      expect(linha, linha).not.toMatch(/aguardo seu contato|fico à disposição/i);
      expect(linha, linha).not.toMatch(/\bPix\b/i);
    }
  });
});

describe("arquivos de prompt", () => {
  it.each(ARQUIVOS)("%s: sem dado real do treinamento (depoimento, telefone, link de acessos)", (nome) => {
    const conteudo = arquivo(nome);
    expect(conteudo).not.toMatch(/docs\.google|drive\.google|live\.com|@gmail/i);
    expect(conteudo).not.toMatch(/\+?55\s?\(?\d{2}\)?\s?9\d{4}[\s-]?\d{4}/);
    expect(conteudo).not.toMatch(/Inspirada em/i);
    expect(conteudo).not.toMatch(/[\u2014\u2013]/);
  });

  it.each(ARQUIVOS)("%s: toda variável usada está documentada na tabela do cabeçalho", (nome) => {
    const conteudo = arquivo(nome);
    const dentro = conteudo.slice(
      conteudo.indexOf("=== INÍCIO DO PROMPT ==="),
      conteudo.indexOf("=== FIM DO PROMPT ==="),
    );
    const cabecalho = conteudo.slice(0, conteudo.indexOf("=== INÍCIO DO PROMPT ==="));
    for (const variavel of variaveisDoPrompt(dentro)) {
      expect(cabecalho).toContain(`\`{{${variavel}}}\``);
    }
  });
});

describe("esquemas de saída estruturada", () => {
  it.each(AUXILIARES)("%s: esquema estrito, todos os campos obrigatórios", (nome) => {
    const esquema = esquemaDeSaida(nome);
    expect(esquema.type).toBe("object");
    expect(esquema.additionalProperties).toBe(false);
    expect(esquema.required.sort()).toEqual(Object.keys(esquema.properties).sort());
  });

  it("classificar-pedido usa exatamente os tipos que o código lê", () => {
    const tipo = esquemaDeSaida("classificar-pedido").properties["tipo"] as { enum: string[] };
    expect([...tipo.enum].sort()).toEqual([...TIPOS_CLASSIFICADOR_PEDIDO].sort());
  });

  it("classificar-mensagem usa as categorias de saúde e de temporalidade do código", () => {
    const p = esquemaDeSaida("classificar-mensagem").properties as Record<string, { enum?: string[] }>;
    expect(p["saude"]?.enum).toEqual(["nenhum", "pergunta_geral", "relato_sintoma", "urgencia"]);
    expect(p["perda_temporalidade"]?.enum).toEqual(["atual", "anterior", "incerta", "nenhuma"]);
    expect(p["tipo_contato"]?.enum).toContain("lead");
  });

  it("os prompts auxiliares continuam com as variáveis que o n8n e o núcleo preenchem", () => {
    expect(variaveisDoPrompt(carregarPromptAuxiliar("classificar-mensagem")).sort()).toEqual(["historico", "mensagem", "modo"]);
    expect(variaveisDoPrompt(carregarPromptAuxiliar("reescrever-resposta")).sort()).toEqual(["resposta", "ultima_mensagem", "violacoes"]);
    const texto = preencherPrompt(carregarPromptAuxiliar("reescrever-resposta"), {
      resposta: "R",
      violacoes: "V",
      ultima_mensagem: "U",
    });
    expect(texto).toContain("Resposta barrada:\nR");
    expect(() => preencherPrompt("{{x}}", {})).toThrow(/sem valor/);
  });
});
