import { expect, test } from "@playwright/test";
import {
  entrarComo,
  semRolagemLateral,
  semViolacaoGrave,
} from "../apoio/entrar";
import { buscarEmVendas } from "../apoio/buscar";

/**
 * Auditoria 2, item 49: o pipeline de Vendas em Kanban, Lista e Tabela. A
 * escolha fica na URL, os filtros valem nas três e a Tabela ordena pelo
 * cabeçalho. Só leitura. Roda no celular (390 px) e no computador.
 */

test.describe("Vendas: Kanban, Lista e Tabela", () => {
  test("as três abas existem e a escolha fica na URL", async ({ page }) => {
    await entrarComo(page, "Comercial");
    await page.goto("/pipeline?pipeline=1");
    const abas = page.getByRole("tablist", { name: "Como ver as famílias" });
    await expect(
      abas.getByRole("tab", { name: "Kanban", selected: true }),
    ).toBeVisible();
    await abas.getByRole("tab", { name: "Lista" }).click();
    await expect(page).toHaveURL(/visao=lista/);
    await expect(page.getByTestId("lista-pipeline")).toBeVisible();
    await semRolagemLateral(page);
    await semViolacaoGrave(page);
  });

  test("a busca vale na Lista", async ({ page }) => {
    await entrarComo(page, "Comercial");
    await buscarEmVendas(page, "/pipeline?pipeline=1&visao=lista", "Aurora");
    await expect(
      page.getByRole("link", { name: /Aurora/ }).first(),
    ).toBeVisible();
    await expect(page.getByTestId("lista-pipeline")).not.toContainText("Dália");
  });

  test("a Tabela tem as seis colunas e ordena pelo cabeçalho", async ({
    page,
  }) => {
    await entrarComo(page, "Comercial");
    await page.goto("/pipeline?pipeline=1&visao=tabela");
    const tabela = page.getByRole("table");
    for (const nome of [
      "Família",
      "Etapa",
      "Etiqueta",
      "Responsável",
      "Última interação",
      "Próxima ação",
    ]) {
      await expect(
        tabela.getByRole("columnheader", { name: nome }),
      ).toBeVisible();
    }
    await tabela.getByRole("link", { name: "Família", exact: true }).click();
    await expect(page).toHaveURL(/ordem=familia&dir=asc/);
    await expect(
      tabela.getByRole("columnheader", { name: "Família" }),
    ).toHaveAttribute("aria-sort", "ascending");
    await page
      .getByRole("table")
      .getByRole("link", { name: "Família", exact: true })
      .click();
    await expect(page).toHaveURL(/dir=desc/);
    await semViolacaoGrave(page);
  });

  test("o Kanban continua sendo a visão padrão", async ({ page }) => {
    await entrarComo(page, "Comercial");
    await page.goto("/pipeline?pipeline=1");
    await expect(page.getByTestId("lista-pipeline")).toHaveCount(0);
    await expect(page.getByText("Sessão não realizada").first()).toBeVisible();
  });
});
