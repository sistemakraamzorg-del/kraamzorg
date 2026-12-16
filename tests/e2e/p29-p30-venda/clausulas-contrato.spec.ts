import { expect, test } from "@playwright/test";
import { semRolagemLateral, semViolacaoGrave } from "../apoio/entrar";
import { dubleTurnstile, entrarEmAal2 } from "./apoio";
import { buscarEmClientes } from "../apoio/buscar";

/**
 * Auditoria 2, item 9 (migration 0065): a diretoria troca o texto de uma
 * cláusula só para um contrato, na revisão do pedido de venda; o comercial
 * vê a troca e não aprova sozinho. Modo demonstração.
 *
 * A Família Teste Estrela está em nutrição (P1), sem contrato, e nenhum
 * outro teste da venda mexe nela. Escrito sem rodar nesta sessão (máquina
 * carregada): a sessão principal roda os e2e juntos e ajusta seletor, se
 * algum rótulo do formulário mudou.
 */
test.describe.configure({ mode: "serial" });

const QUINTA = "Cláusula quinta. Do valor e da forma de pagamento";
let familiaId = "";
let linkFicha = "";

test("o comercial gera o link da ficha e a família preenche", async ({
  page,
  browser,
}) => {
  await entrarEmAal2(page, "Comercial");
  await buscarEmClientes(page, "Estrela");
  await page.getByRole("link", { name: /Família Teste Estrela/ }).click();
  await page.waitForURL(/\/familias\/[0-9a-f-]+$/);
  familiaId = new URL(page.url()).pathname.split("/")[2]!;

  await page.goto(`/familias/${familiaId}/pedido`);
  await page.getByRole("button", { name: "Gerar o link da ficha" }).click();
  const texto = page.getByText(/\/formulario\//);
  await expect(texto).toBeVisible();
  const achado = /(https?:\/\/[^\s]+\/formulario\/[A-Za-z0-9_-]{43})/.exec(
    (await texto.textContent()) ?? "",
  );
  expect(achado).not.toBeNull();
  linkFicha = achado![1]!;

  const familia = await browser.newPage();
  await dubleTurnstile(familia);
  await familia.goto(linkFicha);
  await familia.getByLabel("Nome completo").fill("Estela Teste Estrela");
  await familia.getByLabel("CPF").fill("111.444.777-35");
  await familia.getByLabel("Data de nascimento").fill("12/08/1993");
  await familia.getByLabel("E-mail").fill("estela.teste@exemplo.invalid");
  await familia.getByText("Casada", { exact: true }).click();
  await familia.getByLabel("Profissão").fill("Professora de Teste");
  const dpp = new Date(Date.now() + 45 * 86_400_000);
  await familia
    .getByLabel("Data provável do parto")
    .fill(dpp.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }));
  await familia.getByRole("button", { name: "Continuar" }).click();

  await familia.getByLabel("CEP").fill("01310-100");
  await familia.getByLabel("Rua ou avenida").fill("Rua de Teste");
  await familia.getByLabel("Número", { exact: true }).fill("100");
  await familia.getByLabel("Bairro").fill("Bairro de Teste");
  await familia.getByLabel("Cidade").fill("São Paulo");
  await familia.getByLabel("Estado").fill("sp");
  await familia.getByText("Sim, o mesmo").click();
  await familia.getByRole("button", { name: "Continuar" }).click();

  await familia.getByRole("radio").first().check();
  await familia
    .getByText(/^Pix à vista/)
    .first()
    .click();
  await familia.getByRole("button", { name: "Continuar" }).click();

  await familia.getByLabel("Concordo").check();
  await familia.getByRole("button", { name: "Enviar os dados" }).click();
  await expect(
    familia.getByRole("heading", { level: 1, name: /^Recebemos/ }),
  ).toBeVisible();
  await familia.close();
});

test("a diretoria troca a cláusula só neste contrato e aprova", async ({
  page,
}) => {
  expect(familiaId).not.toBe("");
  await entrarEmAal2(page, "Diretoria");
  await page.goto(`/familias/${familiaId}/pedido`);
  await expect(
    page.getByRole("heading", { name: "Cláusulas deste contrato" }),
  ).toBeVisible();
  await expect(
    page.getByText("Nenhuma cláusula trocada: o contrato sai igual ao modelo."),
  ).toBeVisible();

  await page.getByText(QUINTA, { exact: true }).click();
  const quinta = page.locator("details").filter({ hasText: QUINTA });
  const texto = quinta.getByLabel("Texto da cláusula neste contrato");
  await expect(texto).toHaveValue(/\{total_extenso\}/);
  await texto.fill(
    "Pelo serviço, a CONTRATANTE pagará {total_extenso}, em 2 parcelas: metade na assinatura e metade no 3º dia de atendimento.",
  );
  await quinta.getByLabel("Motivo da mudança").fill("Pagamento em duas vezes");
  await semRolagemLateral(page);
  await semViolacaoGrave(page);
  await quinta.getByRole("button", { name: "Salvar só neste contrato" }).click();
  await expect(
    page.getByText(/Cláusula trocada só neste contrato\. O modelo continua/),
  ).toBeVisible();
  await expect(page.getByText("Trocada neste contrato", { exact: true })).toBeVisible();
});

test("o comercial vê a troca e não aprova sozinho", async ({ page }) => {
  expect(familiaId).not.toBe("");
  await entrarEmAal2(page, "Comercial");
  await page.goto(`/familias/${familiaId}/pedido`);
  await expect(page.getByText("Trocada neste contrato", { exact: true })).toBeVisible();
  await expect(
    page.getByText(/Só a diretoria troca o texto de uma cláusula/),
  ).toBeVisible();
  await expect(page.getByLabel("Texto da cláusula neste contrato")).toHaveCount(
    0,
  );
  await page.getByRole("button", { name: "Aprovar e enviar" }).click();
  await expect(
    page.getByText(
      /desconto, taxa ou cláusula fora do modelo\. Só a diretoria aprova/,
    ),
  ).toBeVisible();
});
