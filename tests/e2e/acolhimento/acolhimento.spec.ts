import { expect, test } from "@playwright/test";
import {
  entrarComo,
  semRolagemLateral,
  semViolacaoGrave,
} from "../apoio/entrar";

/**
 * Camada de acolhimento (docs/design/DESIGN.md, seção 11; voz.md), modo
 * demonstração. Só lê a loja em memória: nenhum teste aqui muda estado,
 * então celular e computador rodam os mesmos passos sem disputar linha.
 *
 * A Família Teste Bruma do seed está em bloqueio total depois de um relato
 * de perda (transferência "Perda gestacional" para a coordenação clínica).
 */

test("conversa de uma família em luto: Isadora desligada, sem triagem, sem prazo e sem vermelho (DESIGN.md 11.8)", async ({
  page,
}) => {
  await entrarComo(page, "Comercial");
  await page.goto("/conversas");
  // A linha da família com freio abre a conversa; a prévia fica fechada.
  const linha = page.getByRole("link", { name: /Família Teste Bruma/ });
  await expect(
    linha.getByText(/Prévia fechada|recebida (ontem )?às/i),
  ).toBeVisible();
  await linha.click();
  await page.waitForURL(/\/conversas\/[0-9a-f-]+$/);

  // A conversa aberta (ao lado da lista no computador, em tela cheia no
  // celular) é a tela da família: nela nada pode ser vermelho.
  const conteudo = page.getByRole("region", {
    name: "Conversa com Família Teste Bruma",
  });
  await expect(
    conteudo.getByText("A Isadora está desligada para esta família"),
  ).toBeVisible();
  await expect(
    conteudo.getByText("A Isadora está conduzindo esta conversa"),
  ).toHaveCount(0);
  await expect(
    conteudo.getByRole("button", { name: /não lead|outro assunto/i }),
  ).toHaveCount(0);
  await expect(
    conteudo.getByRole("button", { name: "Pausar a Isadora" }),
  ).toHaveCount(0);
  await expect(conteudo.getByText(/venceu há|vira fato/)).toHaveCount(0);
  await expect(conteudo.getByText("sem registro").first()).toBeVisible();
  await expect(
    conteudo.getByText(/recebida (ontem )?às/).first(),
  ).toBeVisible();
  // Nada em `alerta` na tela de uma família em luto.
  await expect(conteudo.locator(".text-alerta, .bg-alerta-lavado")).toHaveCount(
    0,
  );

  await semRolagemLateral(page);
  await semViolacaoGrave(page);
});

test("fila: a perda mostra a hora do relato, em ameixa, e o destino em frase", async ({
  page,
}) => {
  await entrarComo(page, "Comercial");
  // A fila mora em "Esperando alguém", na lista das conversas (30/09).
  await page.goto("/transferencias");
  await expect(page).toHaveURL(/\/conversas\?filtro=esperando$/);

  const perda = page.getByRole("link").filter({
    has: page.getByText("Perda gestacional", { exact: true }),
  });
  await expect(perda.getByText("Família Teste Bruma")).toBeVisible();
  await expect(perda.getByText(/recebida (ontem )?às/i)).toBeVisible();
  await expect(perda.getByText(/venceu há|vence em/)).toHaveCount(0);
  await expect(perda.locator(".text-alerta, .bg-alerta-lavado")).toHaveCount(0);
  await expect(
    perda.getByText(
      /recebida (ontem )?às \d{2}:\d{2}, com a coordenação clínica/i,
    ),
  ).toBeVisible();
});

test("Início abre pelo dia, com a frase de estado em vez da palavra da aba (DESIGN.md 11.4)", async ({
  page,
}) => {
  await entrarComo(page, "Comercial");
  await page.goto("/inicio");

  await expect(
    page.getByRole("heading", {
      level: 1,
      name: /^(Domingo|Segunda|Terça|Quarta|Quinta|Sexta|Sábado), \d{2}\/\d{2}$/,
    }),
  ).toBeVisible();
  // A frase de estado é um parágrafo; o trio de cartões-resumo logo abaixo
  // (direção "Colo", v4.4) também junta "transferências" e "atrasada" no
  // texto do bloco, então o seletor olha só o parágrafo da frase.
  await expect(
    page.locator("p").filter({
      hasText: /transferências?.*(vencem? hoje|atrasadas?|nenhuma tarefa)/,
    }),
  ).toBeVisible();
  await expect(page).toHaveTitle(/^Início/);
  await semRolagemLateral(page);
});

test("pipeline no celular: página sem rolagem lateral, busca à vista e filtros recolhidos (DESIGN.md 11.5)", async ({
  page,
}, info) => {
  test.skip(info.project.name !== "celular", "só a largura de 390 px");
  await entrarComo(page, "Comercial");
  await page.goto("/pipeline");

  await semRolagemLateral(page);
  await expect(page.getByRole("searchbox", { name: "Buscar" })).toBeVisible();
  await expect(page.getByLabel("Região")).toBeHidden();
  await page.getByRole("button", { name: /^Filtros/ }).click();
  const folha = page.getByRole("dialog", { name: "Filtrar as vendas" });
  await expect(folha.getByLabel("Região")).toBeVisible();
  await expect(
    folha.getByRole("button", { name: "Mostrar famílias" }),
  ).toBeVisible();
});

test("tela sem módulo diz o que a pessoa vai ter, sem ler a especificação (DESIGN.md 11.7)", async ({
  page,
}) => {
  // /hoje virou tela de verdade no P38, /notas no P43 e /financeiro no P46;
  // o início da coordenação e da diretoria, no polimento da direção Colo. O
  // início do financeiro segue sem módulo até o P46 receber o resumo do dia.
  await entrarComo(page, "Financeiro");
  await page.goto("/inicio");

  await expect(
    page.getByRole("heading", {
      level: 2,
      name: "Esta parte ainda está em construção.",
    }),
  ).toBeVisible();
  await expect(page.getByText(/aparecer aqui|régua de dias/)).toHaveCount(0);
  await expect(
    page.getByText(/Aqui você vai ver o que pede atenção no financeiro/),
  ).toBeVisible();
});

test("números do mês em frase, uma linha por métrica, com a meta ao lado (DESIGN.md 11.10)", async ({
  page,
}) => {
  await entrarComo(page, "Diretoria");
  await page.goto("/agente");

  const lista = page.getByRole("list", { name: "Números do mês da Isadora" });
  await expect(lista).toBeVisible();
  await expect(lista.getByRole("listitem")).toHaveCount(7);
  await expect(
    lista.getByText(/leads do período fecharam contrato/),
  ).toBeVisible();
  await expect(lista.getByText("Meta: 7% ou mais")).toBeVisible();
  await semRolagemLateral(page);
});
