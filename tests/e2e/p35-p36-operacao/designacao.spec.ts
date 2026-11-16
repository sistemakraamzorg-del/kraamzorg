import { expect, test } from "@playwright/test";
import {
  entrarComo,
  semRolagemLateral,
  semViolacaoGrave,
} from "../apoio/entrar";
import { abrirAlocacao, abrirGruposDoRadar, cartaoRadar } from "./apoio";

/**
 * PRD 6.5 [v4.8], D-25 (Revisão 2, reunião de 10/11/2026): a designação só
 * existe depois do nascimento registrado, é combinada fora do sistema e
 * registrada pelo radar, sem oferta e sem enfermeira backup na tela. A troca
 * no meio do atendimento é na mesma tela, com motivo.
 * Reescrito na frente Operação da R6 e ainda não rodado (Playwright fica para
 * a etapa seguinte): conferir os seletores na primeira rodada.
 */
test("antes do nascimento a tela só explica que a designação vem depois", async ({
  page,
}) => {
  await entrarComo(page, "Coordenação");
  // Lírio: consulta realizada, bebê ainda não nasceu.
  await abrirAlocacao(page, "Família Teste Lírio");
  const bloco = page.locator("[data-designacao='aguarda_nascimento']");
  await expect(bloco).toBeVisible();
  await expect(
    bloco.getByText(/A enfermeira é designada depois do nascimento/),
  ).toBeVisible();
  await expect(page.locator("[data-designar]")).toHaveCount(0);
  await expect(page.getByText(/backup/i)).toHaveCount(0);
  await semViolacaoGrave(page);
  await semRolagemLateral(page);
});

test("com o bebê nascido, a coordenação registra a enfermeira e depois troca com motivo", async ({
  page,
}) => {
  await entrarComo(page, "Coordenação");
  // Tulipa: nasceu e está sem titular; é ela que o radar manda resolver.
  await page.goto("/radar");
  await abrirGruposDoRadar(page);
  await expect(
    cartaoRadar(page, "Família Teste Tulipa").getByText("Sem titular"),
  ).toBeVisible();
  await abrirAlocacao(page, "Família Teste Tulipa");

  // Registro do que foi combinado: nasce valendo, sem motivo.
  const registrar = page.locator("[data-designar='registrar']");
  await registrar
    .getByRole("radiogroup", { name: "Quem vai atender esta família" })
    .getByText("Profissional Teste Sul 1")
    .click();
  await registrar.getByRole("button", { name: "Registrar designação" }).click();
  const bloco = page.locator("[data-designacao]");
  await expect(
    bloco.getByRole("heading", { name: "Profissional Teste Sul 1" }),
  ).toBeVisible();
  await expect(bloco.getByText("Designada", { exact: true })).toBeVisible();

  // Troca: mesma tela, pede o motivo.
  const trocar = page.locator("[data-designar='trocar']");
  await trocar.getByText("Trocar a enfermeira").click();
  await trocar
    .getByRole("radiogroup", { name: /Quem assume no lugar de/ })
    .getByText("Profissional Teste Sul 2")
    .click();
  await trocar.getByRole("button", { name: "Confirmar a troca" }).click();
  await expect(
    trocar.getByText("Escolha quem assume e escreva o motivo da troca."),
  ).toBeVisible();
  await trocar
    .getByLabel("Motivo da troca")
    .fill("Mudança de agenda combinada com a família");
  await trocar.getByRole("button", { name: "Confirmar a troca" }).click();
  await expect(
    bloco.getByRole("heading", { name: "Profissional Teste Sul 2" }),
  ).toBeVisible();
  await expect(page.getByText(/backup/i)).toHaveCount(0);
  await semViolacaoGrave(page);
  await semRolagemLateral(page);

  // No radar, a família aparece com a nova enfermeira e sem o selo.
  await page.goto("/radar");
  await abrirGruposDoRadar(page);
  const cartao = cartaoRadar(page, "Família Teste Tulipa");
  await expect(cartao.getByText(/Profissional Teste Sul 2/)).toBeVisible();
  await expect(cartao.getByText("Sem titular")).toHaveCount(0);
});

test("o radar mostra a janela do parto, quem está sem contato e a ocupação por praça", async ({
  page,
}) => {
  await entrarComo(page, "Coordenação");
  await page.goto("/radar");
  await expect(
    page.getByRole("heading", { level: 1, name: "Radar" }),
  ).toBeVisible();
  await expect(
    page.locator("summary", { hasText: "Na janela do parto" }),
  ).toBeVisible();

  // Ipê passou da data provável, sem contato há mais de dez dias. Nenhum
  // ponto de atenção fala em backup (D-25).
  await abrirGruposDoRadar(page);
  const ipe = cartaoRadar(page, "Família Teste Ipê");
  await expect(ipe.getByText(/Sem contato há/)).toBeVisible();
  await expect(page.getByText("Sem backup")).toHaveCount(0);

  // Margarida já nasceu: espera a alta.
  await expect(
    page.locator("summary", {
      hasText: "Já nasceram: designar e aguardar a alta",
    }),
  ).toBeVisible();
  await expect(
    cartaoRadar(page, "Família Teste Margarida").getByRole("link", {
      name: "Registrar a alta",
    }),
  ).toBeVisible();

  await expect(
    page.getByRole("heading", { name: "Capacidade projetada" }),
  ).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: /^São Paulo, semana de/ }).first(),
  ).toBeVisible();

  await semViolacaoGrave(page);
  await semRolagemLateral(page);
});
