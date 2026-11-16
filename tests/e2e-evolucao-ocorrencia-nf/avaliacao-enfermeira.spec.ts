import { expect, test } from "@playwright/test";
import {
  entrarComo,
  semRolagemLateral,
  semViolacaoGrave,
} from "../e2e/apoio/entrar";
import { dubleTurnstile } from "../e2e/p29-p30-venda/apoio";

/**
 * Auditoria 2, itens 42 e 43: a família escolhe a enfermeira na pesquisa; a
 * enfermeira vê a própria média e os comentários, sem o nome da família;
 * coordenação e diretoria veem por enfermeira. Só leitura: nenhum teste envia
 * a pesquisa de demonstração (outros specs usam o mesmo link).
 */

test.describe("avaliação por enfermeira", () => {
  test("a pesquisa pergunta quem cuidou, com titular e backup, sem nome de família", async ({
    page,
  }) => {
    await dubleTurnstile(page);
    await page.goto("/pesquisa/demo-pesquisa-dalia-token-0001");
    await expect(page.getByText(/Quem cuidou de vocês/)).toBeVisible();
    await expect(page.getByText("Profissional Teste Sul 2")).toBeVisible();
    await expect(page.getByText("Profissional Teste Sul 1")).toBeVisible();
    // perguntas além da nota geral
    await expect(page.getByText(/O que mais fez diferença/)).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/Dália|Família Teste/);
    await semRolagemLateral(page);
    await semViolacaoGrave(page);
  });

  test("a enfermeira vê a média e o comentário, sem o nome da família", async ({
    page,
  }) => {
    await entrarComo(page, "Enfermeira");
    await page.goto("/minhas-avaliacoes");
    await expect(
      page.getByRole("heading", { level: 1, name: "Minhas avaliações" }),
    ).toBeVisible();
    await expect(page.getByText("10,0").first()).toBeVisible();
    await expect(page.getByText("A presença todos os dias.")).toBeVisible();
    await expect(page.locator("main")).not.toContainText(/Cedro|Família Teste/);
    await semRolagemLateral(page);
    await semViolacaoGrave(page);
  });

  test("a coordenação vê o resumo por enfermeira e abre os comentários de uma", async ({
    page,
  }) => {
    await entrarComo(page, "Coordenação");
    await page.goto("/pos-venda");
    await expect(
      page.getByRole("heading", { name: "Avaliações por enfermeira" }),
    ).toBeVisible();
    await page.getByRole("link", { name: /Profissional Teste Sul 2/ }).click();
    await expect(
      page.getByRole("heading", {
        name: /Avaliações de Profissional Teste Sul 2/,
      }),
    ).toBeVisible();
    await expect(page.getByText("A presença todos os dias.")).toBeVisible();
    await semViolacaoGrave(page);
  });
});
