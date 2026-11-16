import { expect, test } from "@playwright/test";
import { semRolagemLateral, semViolacaoGrave } from "../apoio/entrar";
import { entrarEmAal2, noCelular } from "./apoio";

/**
 * Agenda da Edilaine (docs/sessoes/agenda-edilaine.md), modo demonstração:
 * sem n8n, os horários livres são simulados. O comercial abre a agenda a
 * partir de Sessões de venda, toca num horário, escolhe a família e o e-mail
 * do convite e marca; a sessão nasce agendada com o link do Meet.
 *
 * Cada projeto marca uma família diferente (o servidor da venda é um só por
 * projeto, mas a loja não pode ter duas reuniões para a mesma família).
 */
test("comercial vê os horários livres da Edilaine e marca a reunião com Meet", async ({
  page,
}, info) => {
  const familia = noCelular(info) ? "Família Teste Jade" : "Família Teste Lua";
  await entrarEmAal2(page, "Comercial");
  await page.goto("/sessoes-venda");
  await page.getByRole("link", { name: "Agenda da Edilaine" }).click();
  await page.waitForURL(/\/sessoes-venda\/agenda/);
  await expect(
    page.getByRole("heading", { name: "Agenda da Edilaine" }),
  ).toBeVisible();

  // A semana desta vez pode estar no fim (sem horário depois das 24 horas):
  // anda até achar uma semana com horário livre.
  const horarios = page.getByRole("link", { name: /^Marcar / });
  for (let i = 0; i < 2 && (await horarios.count()) === 0; i += 1) {
    await page.getByRole("link", { name: "Próxima semana" }).click();
    await page.waitForLoadState("networkidle");
  }
  await semRolagemLateral(page);
  await semViolacaoGrave(page);

  await horarios.nth(noCelular(info) ? 0 : 1).click();
  await expect(
    page.getByRole("heading", { name: "Marcar a reunião" }),
  ).toBeVisible();
  expect(page.url()).not.toMatch(/Fam%C3%ADlia|Teste/);

  await page.getByLabel("Família").selectOption({ label: familia });
  await page
    .getByLabel("E-mail para o convite")
    .fill("familia@exemplo.invalid");
  await page.getByRole("button", { name: "Marcar e enviar o convite" }).click();

  await page.waitForURL(/\/sessoes-venda\/[0-9a-f-]{36}\?feito=marcada/);
  await expect(page.getByText(familia).first()).toBeVisible();
  const link = page.getByRole("link", { name: /Abrir o link da reunião/ });
  await expect(link).toHaveAttribute("href", /^https:\/\/meet\.google\.com\//);
  await semRolagemLateral(page);
});

test("e-mail inválido não marca nada e diz o que corrigir", async ({
  page,
}) => {
  await entrarEmAal2(page, "Comercial");
  await page.goto("/sessoes-venda/agenda");
  const horarios = page.getByRole("link", { name: /^Marcar / });
  for (let i = 0; i < 2 && (await horarios.count()) === 0; i += 1) {
    await page.getByRole("link", { name: "Próxima semana" }).click();
    await page.waitForLoadState("networkidle");
  }
  await horarios.first().click();
  await page
    .getByLabel("Família")
    .selectOption({ label: "Família Teste Íris" });
  await page.getByLabel("E-mail para o convite").fill("sem-arroba");
  await page.getByRole("button", { name: "Marcar e enviar o convite" }).click();
  await expect(page.getByText("Confira o e-mail do convite.")).toBeVisible();
  await expect(page).toHaveURL(/\/sessoes-venda\/agenda/);
});
