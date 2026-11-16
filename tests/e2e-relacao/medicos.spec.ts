import { expect, test } from "@playwright/test";
import {
  entrarComo,
  semRolagemLateral,
  semViolacaoGrave,
} from "../e2e/apoio/entrar";

/**
 * Auditoria 2, itens 45 a 47 (0064) · Base única de médicos: busca por nome
 * e sobrenome ou CRM, cadastro com CRM e UF, link de conferência no Guia
 * Médico do CREMESP e o médico da base escolhido na ficha da família.
 * [v4.8] D-26: a tela não mostra mais parceiro x assistente. Modo
 * demonstração.
 */

test.describe.configure({ mode: "serial" });

test("base de médicos: busca por nome e sobrenome, CRM e link do CREMESP", async ({
  page,
}) => {
  await entrarComo(page, "Comercial");
  await page.goto("/medicos");
  await expect(
    page.getByRole("heading", { level: 1, name: "Médicos" }),
  ).toBeVisible();

  await page.getByLabel("Procurar médico").fill("obstetra assistente");
  const item = page.locator("[data-medico='Dra. Teste Assistente Obstetra']");
  await expect(item).toBeVisible();
  await expect(item.getByText("CRM 0000123/SP")).toBeVisible();
  // D-26: nem selo nem filtro de classificação na tela
  await expect(item.getByText("Médico assistente")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Médico parceiro" }),
  ).toHaveCount(0);
  const guia = item.getByRole("link", { name: /Guia Médico do CREMESP/ });
  await expect(guia).toHaveAttribute("href", /guiamedico\.cremesp\.org\.br/);
  await expect(guia).toHaveAttribute("target", "_blank");

  await semRolagemLateral(page);
  await semViolacaoGrave(page);
});

test("base de médicos: cadastra com CRM, sem perguntar a classificação, e recusa o mesmo nome", async ({
  page,
}) => {
  await entrarComo(page, "Comercial");
  await page.goto("/medicos");
  await page.getByRole("button", { name: "Cadastrar médico na base" }).click();
  await page.getByLabel("Nome completo").fill("Dra. Cadastro Teste E2E");
  await expect(page.getByLabel("Classificação")).toHaveCount(0);
  await page.getByLabel("CRM", { exact: true }).fill("0000777");
  await page.getByLabel("UF do CRM").selectOption("SP");
  await page.getByRole("button", { name: "Salvar médico" }).click();
  await expect(page.getByText("Médico salvo na base.")).toBeVisible();

  // a mesma pessoa de novo: a base não duplica
  await page.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("button", { name: "Cadastrar médico na base" }).click();
  await page.getByLabel("Nome completo").fill("cadastro teste e2e");
  await page.getByRole("button", { name: "Salvar médico" }).click();
  await expect(
    page.getByText(/Já existe um médico com este nome e esta especialidade/),
  ).toBeVisible();
});

test("ficha da família: escolhe o obstetra na base e ele aparece com o CRM", async ({
  page,
}) => {
  await entrarComo(page, "Coordenação");
  await page.goto("/familias");
  await page.locator("a[href^='/familias/']").first().click();
  const cartao = page.getByRole("heading", { name: "Médicos da família" });
  await expect(cartao).toBeVisible();

  await page.getByLabel("Escolher como").selectOption("obstetra");
  await page
    .getByRole("button", { name: "Escolher da base de médicos" })
    .click();
  await page.getByLabel("Procurar médico").fill("assistente obstetra");
  await page
    .getByRole("button", { name: "Escolher: Dra. Teste Assistente Obstetra" })
    .click();
  const contato = page.locator("[data-medico-familia='obstetra']");
  await expect(
    contato.getByText("Dra. Teste Assistente Obstetra"),
  ).toBeVisible();
  await expect(contato.getByText("CRM 0000123/SP")).toBeVisible();
  await semRolagemLateral(page);
});
