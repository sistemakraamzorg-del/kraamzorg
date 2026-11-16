import { expect, test } from "@playwright/test";
import {
  entrarComo,
  semRolagemLateral,
  semViolacaoGrave,
} from "./apoio/entrar";

/**
 * Auditoria 2, item 51 (papel contadora) e S-06 (registro de auditoria da
 * diretoria), no modo demonstração. A contadora entra com o código do
 * aplicativo, vê só as notas e o guia, e as notas chegam sem o nome da
 * família. A diretoria consulta o registro com filtros; os outros papéis não
 * abrem a tela.
 */

const COM_ERRO = "00000000-0000-4000-8b00-000000000002";

test("contadora: início, notas sem família e guia de emissão", async ({
  page,
}) => {
  await entrarComo(page, "Contadora");
  await expect(page).toHaveURL(/\/inicio$/);
  await expect(
    page.getByText(/emite e acompanha as notas fiscais/),
  ).toBeVisible();
  await expect(
    page.getByRole("link", { name: "guia de emissão" }),
  ).toBeVisible();
  await semRolagemLateral(page);
  await semViolacaoGrave(page);

  // Fora da navegação dela, volta para o início.
  for (const rota of [
    "/familias",
    "/cobrancas",
    "/financeiro",
    "/conversas",
    "/auditoria",
  ]) {
    await page.goto(rota);
    await expect(page).toHaveURL(/\/inicio$/);
  }

  await page.goto("/notas");
  await expect(
    page.getByRole("heading", { level: 1, name: "Notas fiscais" }),
  ).toBeVisible();
  await expect(page.getByText("Paulo Teste Pagador").first()).toBeVisible();
  await expect(page.getByText("Família Teste Jade")).toHaveCount(0);
  await semRolagemLateral(page);

  await page.goto(`/notas/${COM_ERRO}`);
  await expect(page.getByRole("link", { name: "Ver o contrato" })).toHaveCount(
    0,
  );
  await expect(page.getByRole("link", { name: "Ver a cobrança" })).toHaveCount(
    0,
  );
  await page.getByRole("link", { name: "Guia de emissão" }).click();
  await expect(page).toHaveURL(/\/notas\/guia$/);
  await expect(
    page.getByRole("heading", { level: 1, name: "Guia de emissão de notas" }),
  ).toBeVisible();
  await expect(page.getByText("[confirmar: contadora]")).toBeVisible();
  await semRolagemLateral(page);
  await semViolacaoGrave(page);
});

test("diretoria: registro de auditoria com filtros; o financeiro não abre", async ({
  page,
}) => {
  await entrarComo(page, "Diretoria");
  await page.goto("/auditoria");
  await expect(
    page.getByRole("heading", { level: 1, name: "Registro de auditoria" }),
  ).toBeVisible();
  await expect(
    page.getByRole("cell").filter({ hasText: "Registro de auditoria" }).first(),
  ).toBeVisible();
  await semRolagemLateral(page);
  await semViolacaoGrave(page);

  await page.getByLabel("Ação", { exact: true }).selectOption("leitura");
  await page.getByRole("button", { name: "Filtrar" }).click();
  await expect(page).toHaveURL(/acao=leitura/);
  await expect(page.getByRole("cell", { name: "Alterou" })).toHaveCount(0);

  await entrarComo(page, "Financeiro");
  await page.goto("/auditoria");
  await expect(page).toHaveURL(/\/inicio$/);
});

test("convite e Alterar papéis oferecem o papel Contadora", async ({
  page,
}) => {
  await entrarComo(page, "Diretoria");
  await page.goto("/convidar");
  await expect(page.getByText("Contadora", { exact: true })).toBeVisible();
});
