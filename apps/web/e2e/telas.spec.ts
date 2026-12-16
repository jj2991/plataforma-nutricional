/** Smoke test: todas as telas abrem sem erro; receita entra na refeição; agenda bloqueia dupla reserva; secretária não vê dados clínicos. */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";

async function login(page: Page, email: string, pw: string) {
  await page.goto("/entrar");
  await page.getByLabel("Paciente").fill(email);
  await page.getByLabel("Senha").fill(pw);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}

test("telas do painel abrem sem erros", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await login(page, NUTRI_USER, NUTRI_PASSWORD);
  for (const p of ["/", "/pacientes", "/pacientes/novo", "/biblioteca", "/alimentos", "/agenda", "/financeiro", "/configuracoes", "/n/roni-cardoso"]) {
    await page.goto(p);
    await expect(page.locator("body")).not.toContainText("Application error");
  }
  await page.goto("/alimentos?aba=alimentos");
  await expect(page.locator('[data-code="TACO"]')).toContainText("dados reais importados");
  await expect(page.locator('[data-code="IBGE"]')).toContainText("dados reais importados");
  await expect(page.locator('[data-code="IBGE"]')).toContainText("1971 itens");
  await expect(page.locator('[data-code="TBCA"]')).toContainText("aguardando autorização");
  expect(errors).toEqual([]);
});

test("receita com rendimento vira item de refeição", async ({ page }) => {
  await login(page, NUTRI_USER, NUTRI_PASSWORD);
  await page.goto("/alimentos?aba=receitas");
  const n = `Panqueca ${Date.now().toString().slice(-5)}`;
  await page.getByRole("button", { name: "Nova receita" }).click();
  await page.getByLabel("Nome da receita").fill(n);
  await page.getByLabel("Rendimento pronto (g)").fill("150");
  await page.getByLabel("Porção (g)").fill("75");
  const picker = page.getByTestId("food-picker").first();
  await picker.getByLabel("Buscar alimento").fill("ovo cozido");
  await picker.getByRole("button", { name: /^Ovo, de galinha, inteiro, cozido/ }).first().click();
  await picker.getByLabel("Qtd.").fill("100");
  await picker.getByRole("button", { name: "Adicionar" }).click();
  await expect(picker.getByLabel("Buscar alimento")).toHaveValue("");
  await picker.getByLabel("Buscar alimento").fill("aveia flocos");
  await picker.getByRole("button", { name: /^Aveia, flocos, crua/ }).first().click();
  await picker.getByLabel("Qtd.").fill("50");
  await picker.getByRole("button", { name: "Adicionar" }).click();
  await page.getByRole("button", { name: "Salvar receita" }).click();
  await expect(page.getByTestId("receita").filter({ hasText: n })).toContainText("rende 150 g");
  // usar na refeição: 1 porção (75 g) = metade da receita = (146 + 197) / 2 = 171,5 kcal
  await page.getByRole("tab", { name: "Refeições" }).click();
  await page.getByRole("button", { name: "Nova refeição" }).click();
  const form = page.getByTestId("refeicao-popup");
  await form.getByRole("button", { name: "Adicionar alimento" }).click();
  const af = page.getByTestId("adicionar-alimento");
  await af.getByLabel("Lista de alimentos").fill(n);
  await af.getByRole("option", { name: new RegExp(`^${n}`) }).click();
  await af.getByLabel("Quantidade do alimento").selectOption({ label: "porção (75 g)" });
  await af.getByLabel("Quantidade", { exact: true }).fill("1");
  await af.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(form.getByTestId("total-refeicao")).toContainText("172 kcal");
});

test("agenda impede dupla reserva e secretária não acessa dados clínicos", async ({ page }) => {
  await login(page, "secretaria@porcao.dev", "porcao123");
  const t = new Date(Date.now() + (50 + Math.floor(Math.random() * 3000)) * 864e5); t.setUTCHours(13, 0, 0, 0);
  const r1 = await page.request.post("/api/v1/appointments", { data: { kind: "livre", notes: "Teste de dupla reserva", startsAt: t.toISOString(), durationMin: 60 } });
  expect(r1.ok()).toBe(true);
  const r2 = await page.request.post("/api/v1/appointments", { data: { kind: "livre", notes: "Outro", startsAt: new Date(t.getTime() + 30 * 60000).toISOString(), durationMin: 30 } });
  expect(r2.status()).toBe(409);
  // Previsão de retorno não ocupa horário; livre sem texto é recusado
  expect((await page.request.post("/api/v1/appointments", { data: { kind: "livre", startsAt: new Date(t.getTime() + 3 * 3600000).toISOString(), durationMin: 30 } })).status()).toBe(422);
  expect((await page.request.delete(`/api/v1/appointments/${(await r1.json()).id}`)).ok()).toBe(true);
  const pts = await (await page.request.get("/api/v1/patients")).json();
  if (pts[0]) {
    expect((await page.request.get(`/api/v1/patients/${pts[0].id}/anamnesis`)).status()).toBe(403);
    expect((await page.request.post(`/api/v1/patients/${pts[0].id}/reveal-cpf`)).status()).toBe(403);
  }
  await page.goto("/alimentos");
  await expect(page).toHaveURL(/\/alimentos/); // página existe, mas a API de refeições recusa
  expect((await page.request.get("/api/v1/patients/x/plans")).status()).toBeGreaterThanOrEqual(403);
});
