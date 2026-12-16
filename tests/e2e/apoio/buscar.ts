import type { Page } from "@playwright/test";

/**
 * LGPD-03: o termo da busca não vai mais na URL (`?busca=` deixou de ser
 * lido). Os roteiros buscam como a pessoa busca: digitam no campo e dão
 * Enter.
 */

/** Abre Clientes e busca pelo termo (a lista filtra e o servidor confirma). */
export async function buscarEmClientes(page: Page, termo: string) {
  await page.goto("/familias");
  const campo = page.getByRole("searchbox", { name: "Buscar" });
  await campo.fill(termo);
  await campo.press("Enter");
}

/** Abre Vendas no endereço dado e busca pelo termo (o endereço ganha só a chave `b`). */
export async function buscarEmVendas(page: Page, url: string, termo: string) {
  await page.goto(url);
  const campo = page.locator('input[name="busca"]:visible');
  await campo.fill(termo);
  await campo.press("Enter");
  await page.waitForURL(/[?&]b=/);
}
