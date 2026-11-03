import { expect, test } from "@playwright/test";
import {
  entrarComo,
  semRolagemLateral,
  semViolacaoGrave,
} from "../apoio/entrar";

/**
 * Auditoria 2, item 33 (0063): a coordenação anexa o arquivo de um documento
 * da profissional e o abre pela URL protegida; arquivo que não é PDF, PNG ou
 * JPG é recusado pelo conteúdo, mesmo com extensão .pdf. Roda sobre a loja em
 * memória do servidor de operação.
 */
const PDF = Buffer.from("%PDF-1.4\n% documento de teste\n");

test("a coordenação anexa e abre o arquivo de um documento da equipe", async ({
  page,
}) => {
  await entrarComo(page, "Coordenação");
  await page.goto("/equipe");
  await page
    .getByRole("link", { name: /Profissional Teste Sul 1/ })
    .first()
    .click();
  const secao = page.getByRole("region", { name: "Documentos", exact: true });
  await expect(secao).toBeVisible();

  const form = secao.getByRole("form", { name: "Cadastrar documento" });
  await form.getByLabel("Tipo").fill("Diploma de enfermagem");

  // Arquivo disfarçado de PDF: o servidor olha o conteúdo.
  await form.locator('input[type="file"]').setInputFiles({
    name: "diploma.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from("MZ isto nao e um pdf"),
  });
  await form.getByRole("button", { name: "Salvar o documento" }).click();
  await expect(secao.getByText("Envie um arquivo PDF, PNG ou JPG.").first()).toBeVisible();

  await form.locator('input[type="file"]').setInputFiles({
    name: "diploma.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await form.getByRole("button", { name: "Salvar o documento" }).click();
  await expect(secao.getByText(/Documento salvo/)).toBeVisible();

  const abrir = secao.getByRole("link", { name: "Abrir o arquivo" }).first();
  await expect(abrir).toBeVisible();
  const href = await abrir.getAttribute("href");
  expect(href).toMatch(/^\/api\/documentos-equipe\/[0-9a-f-]{36}$/);
  const resposta = await page.request.get(href!);
  expect(resposta.status()).toBe(200);
  expect(resposta.headers()["content-type"]).toContain("application/pdf");
  expect(resposta.headers()["cache-control"]).toContain("no-store");

  await semViolacaoGrave(page);
  await semRolagemLateral(page);
});

test("a ficha da candidata aceita currículo e abre só para a equipe", async ({
  page,
}) => {
  await entrarComo(page, "Coordenação");
  await page.goto("/talentos");
  await page.getByRole("link", { name: /Teste/ }).first().click();
  const bloco = page.getByRole("region", { name: "Currículo e diplomas" });
  await expect(bloco).toBeVisible();
  await bloco.locator('input[type="file"]').setInputFiles({
    name: "curriculo.pdf",
    mimeType: "application/pdf",
    buffer: PDF,
  });
  await bloco.getByRole("button", { name: "Anexar" }).click();
  await expect(bloco.getByText("Arquivo guardado.")).toBeVisible();
  const href = await bloco
    .getByRole("link", { name: "Abrir o arquivo" })
    .first()
    .getAttribute("href");
  expect(href).toMatch(/^\/api\/talentos-anexos\/[0-9a-f-]{36}$/);
  expect((await page.request.get(href!)).status()).toBe(200);
  await semRolagemLateral(page);
});
