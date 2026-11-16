import { expect, test } from "@playwright/test";
import {
  entrarComo,
  semRolagemLateral,
  semViolacaoGrave,
} from "../apoio/entrar";

/**
 * Revisão 1 (15/10): Tarefas por equipe ganha a visão em lista e o filtro
 * por pessoa, na URL. Só lê: nenhuma tarefa muda aqui.
 */
test("a coordenação troca para a lista e filtra por pessoa", async ({
  page,
}) => {
  // Entrar com MFA, duas navegações e o axe passam dos 30 s no celular.
  test.setTimeout(60_000);
  await entrarComo(page, /^Coordenação Perfil Teste/);
  await page.goto("/tarefas-equipe");

  await page.getByRole("tab", { name: "Lista" }).click();
  await page.waitForURL(/visao=lista/);
  const lista = page.getByRole("list", { name: "Tarefas abertas em lista" });
  await expect(lista).toBeVisible();
  const todas = await lista.getByRole("listitem").count();
  expect(todas).toBeGreaterThan(0);
  // O axe roda na lista recém-aberta: depois do envio do filtro (navegação
  // por formulário GET) o networkidle não chega no projeto celular.
  await semViolacaoGrave(page);

  const pessoa = page.getByRole("combobox", { name: "Pessoa" });
  const opcao = await pessoa.locator("option").nth(1).getAttribute("value");
  await pessoa.selectOption(opcao!);
  await page.getByRole("button", { name: "Filtrar" }).click();
  await page.waitForURL(/pessoa=/);
  await expect(page).toHaveURL(/visao=lista/);
  expect(await lista.getByRole("listitem").count()).toBeLessThanOrEqual(todas);
  await expect(page.getByRole("link", { name: "Limpar filtro" })).toBeVisible();

  await semRolagemLateral(page);
});
