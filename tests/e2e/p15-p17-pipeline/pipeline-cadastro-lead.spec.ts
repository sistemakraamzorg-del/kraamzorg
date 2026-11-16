import { expect, test } from "@playwright/test";
import { entrarComo, semViolacaoGrave } from "../apoio/entrar";

/**
 * P15 item 4: cadastro manual de lead pelo comercial (família, pessoa e
 * oportunidade com origem), nascendo em Novo no pipeline 1.
 */

test("comercial cadastra um lead manual, que nasce em Novo", async ({
  page,
}) => {
  await entrarComo(page, "Comercial");
  await page.goto("/pipeline?pipeline=1");
  await semViolacaoGrave(page);

  await page.getByRole("button", { name: "Cadastrar família" }).click();
  await expect(
    page.getByRole("heading", { name: "Cadastrar família" }),
  ).toBeVisible();

  await page.getByLabel("Nome da família").fill("Família Teste E2E Cadastro");
  await page
    .getByLabel("Nome do contato")
    .fill("Patrícia Teste E2E Cadastro");
  await page.getByLabel("Telefone do contato").fill("11 91234-5678");
  // [v4.8] D-26: obstetra e pediatra separados; "Outro" abre o texto livre
  await page.getByLabel("Origem").selectOption("indicacao_obstetra");
  await expect(page.getByLabel(/Qual foi a origem/)).toHaveCount(0);
  await page.getByLabel("Origem").selectOption("outro");
  await page.getByLabel(/Qual foi a origem/).fill("Palestra na maternidade");
  await page.getByRole("button", { name: "Cadastrar", exact: true }).click();

  await expect(
    page.getByRole("heading", { name: "Cadastrar família" }),
  ).toBeHidden();
  // Lista (celular) e quadro (computador) coexistem no DOM; só um aparece.
  // [v4.8] D-27: o cartão mostra o nome completo da paciente
  await expect(
    page.getByText("Patrícia Teste E2E Cadastro").filter({ visible: true }),
  ).toBeVisible();
});

test("sem preencher o nome da família, o navegador não deixa enviar", async ({
  page,
}) => {
  await entrarComo(page, "Comercial");
  await page.goto("/pipeline?pipeline=1");

  await page.getByRole("button", { name: "Cadastrar família" }).click();
  await page.getByLabel("Nome do contato").fill("Patrícia");
  await page.getByLabel("Telefone do contato").fill("11912345678");
  await page.getByRole("button", { name: "Cadastrar", exact: true }).click();

  // O diálogo continua aberto: o campo obrigatório barrou o envio.
  await expect(
    page.getByRole("heading", { name: "Cadastrar família" }),
  ).toBeVisible();
});
