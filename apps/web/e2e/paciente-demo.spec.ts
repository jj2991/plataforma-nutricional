/** Paciente de demonstração: evolução em 3 consultas, protocolos de dobras, gasto energético e "ver como paciente". */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, email: string, pw: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(pw);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}
async function abrirLucas(page: Page, aba: string) {
  await page.goto("/pacientes");
  const href = await page.getByRole("link", { name: /Lucas Martins/ }).first().getAttribute("href");
  await page.goto(`${href}?aba=${aba}`);
  return href!;
}

test("evolução, protocolos e gasto energético do paciente de demonstração", async ({ page }) => {
  await login(page, NUTRI_USER, NUTRI_PASSWORD);
  await abrirLucas(page, "avaliacao");
  await page.getByRole("button", { name: "Nova avaliação" }).click();
  const graficos = page.getByTestId("graficos-evolucao");
  await expect(graficos.getByText("Peso")).toBeVisible();
  await expect(graficos.getByText("-6,0 kg")).toBeVisible(); // 92,0 → 86,0
  await expect(graficos.getByText("% de gordura")).toBeVisible();
  await expect(graficos.getByText("-7,3 %")).toBeVisible(); // 22,6 → 15,3 (JP7)

  // Petroski masculino pede só subescapular, tríceps, suprailíaca e panturrilha
  await page.getByLabel("Composição corporal").selectOption("PETROSKI4");
  for (const k of ["Subescapular", "Tríceps", "Suprailíaca", "Panturrilha medial"]) await expect(page.getByLabel(k, { exact: true })).toBeVisible();
  await expect(page.getByLabel("Peitoral", { exact: true })).toHaveCount(0);
  for (const [k, v] of [["Subescapular", "15"], ["Tríceps", "10"], ["Suprailíaca", "20"], ["Panturrilha medial", "8"]]) await page.getByLabel(k, { exact: true }).fill(v);
  await expect(page.getByText(/Prévia: .*% de gordura/)).toBeVisible();

  await page.getByRole("button", { name: "Metas", exact: true }).click();
  await page.getByRole("button", { name: "Nova meta" }).click();
  await page.getByLabel("Calcular por fórmula").check();
  await page.getByLabel("Fórmula", { exact: true }).selectOption("mifflin_st_jeor");
  await page.getByText("Pouca", { exact: true }).click();
  // Mifflin, homem 33 anos, 86 kg, 178 cm: 10·86 + 6,25·178 − 5·33 + 5 = 1812,5 → × 1,375 = 2492,2
  await expect(page.getByTestId("resultado-energia")).toContainText("1.813 kcal");
  await expect(page.getByTestId("get")).toHaveText("2.492 kcal");
  // Vírgula decimal: "2,5" g/kg não pode virar "25" nem perder a vírgula
  const prot = page.getByLabel("Valor de Proteínas");
  await prot.fill("");
  await prot.pressSequentially("2,5");
  await expect(prot).toHaveValue("2,5");
  await expect(page.getByTestId("resolved-protein_g")).toContainText("2,50 g/kg");
  await page.getByLabel("Fórmula", { exact: true }).selectOption("eer_iom_2023");
  await expect(page.getByTestId("resultado-energia")).toContainText("—");
});

test("consultas com anamnese, avaliação, meta e plano juntos", async ({ page }) => {
  await login(page, NUTRI_USER, NUTRI_PASSWORD);
  await abrirLucas(page, "consultas");
  await expect(page.getByRole("button", { name: "Consultas", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Diário" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nova consulta" })).toBeVisible();
  const consultas = page.getByTestId("consulta");
  await expect(consultas).toHaveCount(3);
  // A mais recente vem aberta, com tudo junto
  const ultima = consultas.first();
  await expect(ultima.getByText("Retorno 2").first()).toBeVisible();
  await expect(ultima.getByTestId("secao-resumo")).toContainText("−6 kg desde o início");
  await expect(ultima.getByTestId("secao-anamnese")).toContainText("whey no pós-treino");
  await expect(ultima.getByTestId("secao-avaliacao")).toContainText("86");
  await expect(ultima.getByTestId("secao-meta")).toContainText("2.292");
  await expect(ultima.getByTestId("secao-dieta")).toContainText("versão 3");
  // A primeira consulta abre ao clicar
  const primeira = consultas.last();
  await expect(primeira.getByTestId("secao-dieta")).toHaveCount(0);
  await primeira.getByRole("button", { name: /Consulta inicial/ }).click();
  await expect(primeira.getByTestId("secao-dieta")).toContainText("versão 1");
  await expect(primeira.getByTestId("secao-anamnese")).toContainText("Reduzir gordura corporal");
  // Cada aba tem a sua linha do tempo
  await page.getByRole("button", { name: "Anamnese", exact: true }).click();
  await expect(page.getByTestId("linha-anamnese").getByTestId("item-linha-do-tempo")).toHaveCount(2);
  await page.getByRole("button", { name: "Metas", exact: true }).click();
  await expect(page.getByTestId("linha-metas").getByTestId("item-linha-do-tempo")).toHaveCount(3);
  await page.getByRole("button", { name: "Plano alimentar", exact: true }).click();
  await expect(page.getByTestId("linha-planos").getByTestId("item-linha-do-tempo")).toHaveCount(3);
});

test("ver como paciente mostra a mesma tela do app", async ({ page, browser }) => {
  await login(page, NUTRI_USER, NUTRI_PASSWORD);
  const href = await abrirLucas(page, "consultas");
  await page.getByTestId("ver-como-paciente").click();
  await page.waitForURL(`**${href}/como-paciente`);
  const moldura = page.getByTestId("moldura-paciente");
  await expect(moldura.getByText("Olá, Lucas")).toBeVisible();
  await moldura.getByRole("button", { name: "Plano" }).click();
  await expect(moldura.getByText("Pré-treino").first()).toBeVisible();
  await expect(moldura.getByRole("button", { name: "+200 ml" })).toHaveCount(0); // aba Hoje fechada
  // O próprio paciente vê o mesmo plano vigente (v3)
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await login(p2, "paciente@porcao.dev", "porcao123");
  await p2.getByRole("button", { name: "Plano" }).click();
  await expect(p2.getByText("Versão 3")).toBeVisible();
  await expect(p2.getByText("Pré-treino").first()).toBeVisible();
  await ctx.close();
});

test("antes e depois no topo: primeira e última foto", async ({ page, browser }) => {
  await login(page, NUTRI_USER, NUTRI_PASSWORD);
  await abrirLucas(page, "consultas");
  const card = page.getByTestId("antes-depois");
  await expect(card).toBeVisible();
  await expect(card.getByText("6 meses de acompanhamento")).toBeVisible();
  await expect(card.getByTestId("delta-peso")).toHaveText("-6 kg");
  await expect(card.getByTestId("delta-gordura")).toHaveText("-7,3 p.p. gordura");
  const imgs = card.locator("img");
  await expect(imgs).toHaveCount(2);
  for (const i of await imgs.all()) expect(await i.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
  // O paciente vê o mesmo comparativo no topo da tela Hoje
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await login(p2, "paciente@porcao.dev", "porcao123");
  await expect(p2.getByTestId("antes-depois")).toBeVisible();
  await expect(p2.getByTestId("antes-depois").getByText("Depois", { exact: true })).toBeVisible();
  await ctx.close();
});
