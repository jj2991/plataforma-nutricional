/** Menu Financeiro: ano e mês, totais, lançamentos do paciente aparecem aqui, exportar PDF/Excel; Dados profissionais. */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test } from "@playwright/test";

test("financeiro por ano e mês, exportação e dados profissionais", async ({ page }) => {
  await page.goto("/entrar");
  await page.getByLabel("Paciente").fill(NUTRI_USER);
  await page.getByLabel("Senha").fill(NUTRI_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));

  // Dados profissionais (valores fictícios)
  await page.goto("/configuracoes");
  const pro = page.getByTestId("config-profissional");
  await pro.getByLabel("Nome completo").fill("Nutricionista Exemplo");
  await pro.getByLabel("CRN").fill("CRN-0 00000");
  await pro.getByRole("button", { name: "Salvar dados profissionais" }).click();
  await expect(pro.getByText("Salvo")).toBeVisible();

  const stamp = Date.now().toString().slice(-6);
  // Lançamento de um paciente (pela API) e uma despesa (pela tela), no ano que vem para não misturar
  const ano = new Date().getFullYear() + 1;
  const patients = await (await page.request.get(`/api/v1/patients?q=Lucas`)).json();
  const patientId = patients[0]?.id ?? null;
  const r = await page.request.post("/api/v1/finance/entries", { data: { kind: "receita", patientId, description: `Pacote ${stamp}`, amountCents: 60000, entryDate: `${ano}-03-15`, method: "pix", paid: true, sessionsIncluded: 3 } });
  expect(r.ok()).toBeTruthy();
  const entry = await r.json();

  await page.goto("/financeiro");
  await page.getByRole("button", { name: "Próximo ano" }).click();
  await page.getByTestId("meses").getByRole("button", { name: "Mar" }).click();
  await expect(page.getByTestId("lancamento").filter({ hasText: `Pacote ${stamp}` })).toBeVisible();
  await expect(page.getByTestId("lancamento").filter({ hasText: `Pacote ${stamp}` })).toContainText(/CPF/);

  await page.getByRole("button", { name: "Novo lançamento" }).click();
  const fl = page.getByTestId("form-lancamento");
  await fl.getByRole("radio", { name: "Despesa" }).click();
  await fl.getByLabel("Descrição").fill(`Aluguel ${stamp}`);
  await fl.getByLabel("Valor (R$)").fill("100");
  await fl.getByLabel("Data").fill(`${ano}-03-20`);
  await fl.getByRole("button", { name: "Salvar lançamento" }).click();
  await expect(page.getByTestId("total-saldo")).toContainText("500,00");

  await page.getByTestId("meses").getByRole("button", { name: "Ano todo" }).click();
  await expect(page.getByTestId("mes-a-mes")).toContainText("Março");

  const xlsx = await page.request.get(`/api/financeiro/exportar?ano=${ano}&formato=xlsx`);
  expect(xlsx.headers()["content-type"]).toContain("spreadsheetml");
  const pdf = await page.request.get(`/api/financeiro/exportar?ano=${ano}&mes=3&formato=pdf`);
  expect(pdf.headers()["content-type"]).toContain("application/pdf");

  // Limpa
  const year = await (await page.request.get(`/api/v1/finance?ano=${ano}`)).json();
  for (const e of year.entries.filter((x: { description: string }) => x.description.endsWith(stamp))) await page.request.delete(`/api/v1/finance/entries/${e.id}`);
  expect(entry.id).toBeTruthy();
});
