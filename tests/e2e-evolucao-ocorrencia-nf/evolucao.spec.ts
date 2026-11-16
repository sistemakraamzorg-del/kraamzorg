import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import {
  entrarComo,
  semRolagemLateral,
  semViolacaoGrave,
} from "../e2e/apoio/entrar";

/**
 * Evolução final (reunião de 15/10), aceite na tela: a enfermeira escreve o
 * texto livre com o painel do período ao lado, entrega para a aprovação, a
 * coordenação devolve ou aprova, e a enfermeira compartilha o relatório com
 * o link curto, que abre o PDF sem sessão. O conteúdo do PDF é conferido nos
 * testes do módulo (src/modules/assistencial/evolucao/final.test.ts).
 */

const AURORA = "00000000-0000-4000-8610-000000000001";
const ESTRELA = "00000000-0000-4000-8610-000000000004";
const PUERPERAL_ENFERMEIRA = `/minhas-evolucoes/${AURORA}/puerperal`;
const PUERPERAL_COORDENACAO = `/evolucoes/${AURORA}/puerperal`;

test.describe.configure({ mode: "serial" });

test.describe("evolução aos médicos", () => {
  test("a coordenação vê os acompanhamentos com o prazo em frase, sem rolagem lateral", async ({
    page,
  }) => {
    await entrarComo(page, "Coordenação");
    await page.goto("/evolucoes");
    await expect(
      page.getByRole("heading", { level: 1, name: "Evoluções" }),
    ).toBeVisible();
    const aurora = page
      .getByRole("listitem")
      .filter({
        has: page.getByRole("heading", { name: "Família Teste Aurora" }),
      })
      .first();
    await expect(aurora).toContainText("No prazo");
    await expect(aurora).toContainText("Evolução final da puérpera");
    await expect(aurora).toContainText("Evolução final do recém-nascido");
    const estrela = page
      .getByRole("listitem")
      .filter({
        has: page.getByRole("heading", { name: "Família Teste Estrela" }),
      })
      .first();
    await expect(estrela).toContainText("Prazo vencido");
    await expect(estrela).toContainText("A coordenação assume");
    const cedro = page
      .getByRole("listitem")
      .filter({
        has: page.getByRole("heading", { name: "Família Teste Cedro" }),
      })
      .first();
    await expect(cedro).toContainText("Falta o contato do médico");
    await semRolagemLateral(page);
    await semViolacaoGrave(page);
  });

  test("o dia a dia mostra data, entrada e saída de cada dia e o checklist como a planilha", async ({
    page,
  }) => {
    await entrarComo(page, "Coordenação");
    await page.goto(`/evolucoes/${ESTRELA}/puerperal`);
    const secao = page.getByRole("region", {
      name: "Dia a dia do atendimento",
    });
    await expect(secao).toBeVisible();
    await expect(secao).toContainText("12 dias com registro de 12 contratados");
    const agenda = secao.getByRole("table", {
      name: "Data, entrada e saída de cada dia",
    });
    await expect(
      agenda.getByRole("columnheader", { name: "D12" }),
    ).toBeVisible();
    for (const linha of [
      "Data",
      "Horário combinado",
      "Entrada na casa",
      "Saída da casa",
      "Tempo na casa",
    ]) {
      await expect(
        agenda.getByRole("rowheader", { name: linha }),
      ).toBeVisible();
    }
    await expect(
      agenda.getByRole("row", { name: /Tempo na casa/ }),
    ).toContainText("de 6h");

    await secao.getByText("Ver as marcações de cada dia").click();
    const checklist = secao.getByRole("table", {
      name: "Marcações do checklist de cada dia",
    });
    await expect(checklist).toBeVisible();
    for (const bloco of [
      "1. Chegada e preparo",
      "2.1 Sinais vitais",
      "3.2 Cuidados com o RN",
      "9. Comunicação",
    ]) {
      await expect(
        checklist.getByRole("columnheader", { name: bloco }),
      ).toBeVisible();
    }
    await expect(
      checklist.getByRole("rowheader", { name: "Acompanhante presente?" }),
    ).toBeVisible();
    await semRolagemLateral(page);
    await semViolacaoGrave(page);
  });

  test("no fim do checklist já assinado a enfermeira vê todas as marcações dos dias", async ({
    page,
  }) => {
    await entrarComo(page, "Enfermeira");
    // Aurora, dia 3: assinado, com os dias 1 e 2 já feitos
    await page.goto("/visita/00000000-0000-4000-8530-000000000003");
    const secao = page.getByRole("region", {
      name: "Dia a dia do atendimento",
    });
    await expect(secao).toBeVisible();
    await expect(secao).toContainText("É só leitura");
    const grade = secao.getByRole("table", {
      name: "Marcações do checklist de cada dia",
    });
    await expect(grade).toBeVisible();
    await expect(
      grade.getByRole("rowheader", { name: "Pressão arterial (mmHg)" }),
    ).toBeVisible();
    await expect(
      grade.getByRole("columnheader", { name: "2.1 Sinais vitais" }),
    ).toBeVisible();
    await semRolagemLateral(page);
    // Só a seção nova: a linha "Evolução" da visita (dias futuros em cinza claro) já
    // tinha contraste baixo e não é deste bloco.
    const axe = await new AxeBuilder({ page })
      .include("section[aria-labelledby=dia-a-dia-titulo]")
      .analyze();
    const graves = axe.violations.filter(
      (v) => v.impact === "serious" || v.impact === "critical",
    );
    expect(graves, JSON.stringify(graves, null, 2)).toEqual([]);
  });

  test("a enfermeira escreve a evolução final com o painel do período ao lado", async ({
    page,
  }) => {
    await entrarComo(page, "Enfermeira");
    await page.goto("/minhas-evolucoes");
    await expect(
      page.getByRole("heading", { level: 1, name: "Evoluções" }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Família Teste Aurora" }),
    ).toBeVisible();
    await page.goto(PUERPERAL_ENFERMEIRA);
    await expect(
      page.getByRole("heading", {
        level: 1,
        name: "Evolução final da puérpera",
      }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Para consulta" }),
    ).toBeVisible();
    await expect(page.getByText("Sinais vitais, menor e maior")).toBeVisible();
    // travessão não sai no relatório: salva, mas não deixa entregar
    await page
      .getByLabel("Texto da evolução")
      .fill("Puérpera em bom estado geral \u2014 amamentação exclusiva.");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(
      page.getByText("Salvo, mas ainda falta corrigir:"),
    ).toBeVisible();
    await expect(page.getByText(/travessão ou meia-risca/)).toBeVisible();
    await semRolagemLateral(page);
    await semViolacaoGrave(page);
  });

  test("com o texto certo, a enfermeira entrega para a aprovação e para de editar", async ({
    page,
  }) => {
    await entrarComo(page, "Enfermeira");
    await page.goto(PUERPERAL_ENFERMEIRA);
    await page
      .getByLabel("Texto da evolução")
      .fill(
        "Puérpera em bom estado geral, com amamentação exclusiva.\n\nA família demonstra autonomia nos cuidados.",
      );
    await page
      .getByRole("button", { name: "Salvar e entregar para aprovação" })
      .click();
    await expect(
      page.getByText(
        /Salvo e entregue\. O documento já está na lista da coordenação/,
      ),
    ).toBeVisible();
    await page.reload();
    await expect(page.getByLabel("Texto da evolução")).toHaveAttribute(
      "readonly",
      "",
    );
    await expect(
      page.getByText(/Entregue para a aprovação da coordenação/),
    ).toBeVisible();
    // a enfermeira não aprova
    await expect(page.getByRole("button", { name: "Aprovar" })).toHaveCount(0);
  });

  test("a coordenação devolve com recado, a enfermeira ajusta, e a coordenação aprova", async ({
    browser,
    page,
  }, info) => {
    await entrarComo(page, "Coordenação");
    await page.goto(PUERPERAL_COORDENACAO);
    await page
      .getByLabel("Recado para a enfermeira, se for devolver")
      .fill("Conte como ficou a pega no último dia.");
    await page.getByRole("button", { name: "Devolver com o recado" }).click();
    await expect(page.getByText(/Devolvido para a enfermeira/)).toBeVisible();

    const enf = await browser.newContext({
      baseURL: info.project.use.baseURL,
      viewport: info.project.use.viewport ?? undefined,
    });
    const paginaEnf = await enf.newPage();
    await entrarComo(paginaEnf, "Enfermeira");
    await paginaEnf.goto(PUERPERAL_ENFERMEIRA);
    await expect(paginaEnf.getByText("Recado da coordenação")).toBeVisible();
    await expect(
      paginaEnf.getByText("Conte como ficou a pega no último dia."),
    ).toBeVisible();
    await paginaEnf
      .getByLabel("Texto da evolução")
      .fill(
        "Puérpera em bom estado geral, com amamentação exclusiva e pega correta no último dia.",
      );
    await paginaEnf
      .getByRole("button", { name: "Salvar e entregar para aprovação" })
      .click();
    await expect(
      paginaEnf.getByText(
        /Salvo e entregue\. O documento já está na lista da coordenação/,
      ),
    ).toBeVisible();
    await enf.close();

    await page.goto(PUERPERAL_COORDENACAO);
    await expect(page.getByText("Aguardando revisão").first()).toBeVisible();
    await page.getByRole("button", { name: "Aprovar" }).click();
    await expect(
      page.getByText(
        /Aprovado\. O documento já aparece como aprovado na lista da enfermeira/,
      ),
    ).toBeVisible();
    await semRolagemLateral(page);
  });

  test("a enfermeira compartilha o relatório e o link curto abre o PDF sem sessão", async ({
    page,
    playwright,
  }, info) => {
    await entrarComo(page, "Enfermeira");
    await page.goto(PUERPERAL_ENFERMEIRA);
    await page.getByRole("button", { name: "Compartilhar relatório" }).click();
    await expect(page.getByRole("status")).toContainText(/copi/i);
    const texto = await page.locator("p.select-all").first().textContent();
    // texto validado na ata de 15/10, com paciente e recém-nascido
    expect(texto).toContain("Me chamo ");
    expect(texto).toContain("e do recém-nascido ");
    expect(texto).toContain("combinado?");
    expect(texto).toContain("Muito obrigada!");
    expect(texto).toContain("instagram.com/kraamzorgbrasil");
    expect(texto).not.toMatch(/[{}]/);
    const caminho = texto?.match(/\/r\/[A-Za-z0-9_-]{20,100}/)?.[0];
    expect(caminho, texto ?? "").toBeTruthy();
    // nada de nome da paciente no link
    expect(caminho).not.toMatch(/Aurora|Teste/);
    await expect(
      page.getByRole("button", { name: "Copiar de novo" }),
    ).toBeVisible();

    const semSessao = await playwright.request.newContext({
      baseURL: info.project.use.baseURL,
    });
    const resposta = await semSessao.get(caminho!);
    expect(resposta.status()).toBe(200);
    expect((await resposta.body()).subarray(0, 5).toString()).toBe("%PDF-");
    const errado = await semSessao.get(
      "/r/token-que-nao-existe-de-jeito-nenhum",
    );
    expect(errado.status()).toBe(404);
    await semSessao.dispose();
  });

  test("a família sem médico com contato fica travada com o aviso e o caminho", async ({
    page,
  }) => {
    await entrarComo(page, "Coordenação");
    await page.goto("/evolucoes");
    const cedro = page
      .getByRole("listitem")
      .filter({
        has: page.getByRole("heading", { name: "Família Teste Cedro" }),
      })
      .first();
    await expect(
      cedro.getByRole("link", { name: "Abrir a ficha da família" }),
    ).toBeVisible();
    await page.goto(
      `/evolucoes/00000000-0000-4000-8610-000000000003/puerperal`,
    );
    await page
      .getByLabel("Texto da evolução")
      .fill("Puérpera em bom estado geral.");
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByText(/médico com e-mail ou telefone/)).toBeVisible();
  });

  test("o comercial não abre as evoluções", async ({ page }) => {
    await entrarComo(page, "Comercial");
    await page.goto("/evolucoes");
    await expect(page).not.toHaveURL(/\/evolucoes/);
  });
});
