/** Agenda: popup ao clicar na data/horário; Consulta (azul), Previsão de retorno (lilás, topo do dia) e Livre (cinza). */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";

async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(NUTRI_USER);
  await page.getByLabel("Senha").fill(NUTRI_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}
const pad = (n: number) => String(n).padStart(2, "0");

test("agenda: popup com os três tipos, cores e situação", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  // Uma quarta-feira bem no futuro, para não esbarrar em nada
  const d = new Date(Date.now() + (400 + Math.floor(Math.random() * 2000)) * 864e5); d.setDate(d.getDate() + ((3 - d.getDay() + 7) % 7));
  const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const br = d.toLocaleDateString("pt-BR");
  await page.goto(`/agenda?data=${iso}`);
  await expect(page.getByRole("button", { name: "Agendar", exact: true })).toHaveCount(0); // sem barra fixa
  const modal = page.getByTestId("agendamento");

  // Livre (texto) às 10:00 pelo horário vazio
  await page.getByRole("button", { name: `Agendar ${br} 10:00` }).click();
  await modal.getByRole("radio", { name: "Livre" }).click();
  await modal.getByLabel("Texto").fill("Kennede (paciente novo)");
  await modal.getByRole("button", { name: "Agendar" }).click();
  const livre = page.locator('[data-testid="bloco-agenda"][data-kind="livre"]', { hasText: "Kennede" });
  await expect(livre).toBeVisible();
  await expect(livre).toHaveClass(/ag-block-livre/);

  // Consulta às 14:00 com busca de paciente
  await page.getByRole("button", { name: `Agendar ${br} 14:00` }).click();
  await modal.getByRole("radio", { name: "Livre" }).click();
  await modal.getByRole("radio", { name: "Consulta" }).click();
  await modal.getByLabel("Paciente").fill("lucas");
  await modal.getByRole("option", { name: /Lucas Martins/ }).click();
  await modal.getByRole("button", { name: "Agendar" }).click();
  const consulta = page.locator('[data-testid="bloco-agenda"][data-kind="consulta"]', { hasText: "Lucas" });
  await expect(consulta).toBeVisible();
  await expect(consulta).toHaveClass(/ag-block-consulta/);

  // Horário ocupado é recusado (e trocar de tipo e voltar não "trava" o tipo)
  await page.getByRole("button", { name: `Agendar em ${br}` }).click();
  await modal.getByRole("radio", { name: "Previsão de retorno" }).click();
  await modal.getByRole("radio", { name: "Livre" }).click();
  await modal.getByLabel("Horário").fill("14:30");
  await modal.getByLabel("Texto").fill("Conflito");
  await modal.getByRole("button", { name: "Agendar" }).click();
  await expect(modal.getByText("Horário já ocupado")).toBeVisible();
  await modal.getByRole("button", { name: "Cancelar" }).click();

  // Previsão de retorno pela data: fica no topo do dia, em lilás
  await page.getByRole("button", { name: `Agendar em ${br}` }).click();
  await modal.getByRole("radio", { name: "Previsão de retorno" }).click();
  await expect(modal.getByLabel("Horário")).toHaveCount(0);
  await modal.getByLabel("Paciente").fill("Lucas");
  await modal.getByRole("option", { name: /Lucas Martins/ }).click();
  await modal.getByRole("button", { name: "Agendar" }).click();
  const prev = page.getByTestId("previsoes-do-dia").getByRole("button", { name: /Lucas Martins/ });
  await expect(prev).toBeVisible();
  await expect(prev).toHaveClass(/ag-block-previsao/);

  // Situação: confirmar a consulta
  await consulta.click();
  await modal.getByRole("button", { name: "Confirmada" }).click();
  await modal.getByRole("button", { name: "Salvar" }).click();
  await expect(consulta).toContainText("confirmada");

  // Apagar com confirmação (e limpar o que o teste criou)
  // Clicar no bloco abre o popup com Ver perfil, situação e Remover
  await consulta.click();
  await expect(modal.getByRole("link", { name: "Ver perfil" })).toBeVisible();
  await modal.getByRole("button", { name: "Cancelar", exact: true }).click();
  for (const alvo of [livre, consulta, prev]) {
    await alvo.click();
    await modal.getByRole("button", { name: "Remover" }).click();
    await page.getByTestId("confirmar").getByRole("button", { name: "Remover" }).click();
    await expect(alvo).toHaveCount(0);
  }
});

test("ficha do paciente: prever retorno ao fim da consulta", async ({ page }) => {
  await login(page);
  await page.goto("/pacientes");
  const href = await page.getByRole("link", { name: /Lucas Martins/ }).first().getAttribute("href");
  await page.goto(`${href}?aba=consultas`);
  await expect(page.getByTestId("previsao-paciente")).toContainText("08/03/2027"); // do paciente fictício
  await page.getByTestId("consulta").first().getByTestId("prever-retorno").click();
  const modal = page.getByTestId("agendamento");
  await expect(modal.getByRole("radio", { name: "Previsão de retorno" })).toHaveAttribute("aria-checked", "true");
  await expect(modal.getByLabel("Data prevista")).toHaveValue("2027-01-06"); // 07/12 + 30 dias
  await modal.getByRole("button", { name: "60 dias" }).click();
  await expect(modal.getByLabel("Data prevista")).toHaveValue("2027-02-05");
  await modal.getByRole("button", { name: "Agendar" }).click();
  await expect(page.getByTestId("previsao-paciente")).toContainText("05/02/2027");
  // limpar
  await page.getByTestId("previsao-paciente").click();
  await modal.getByRole("button", { name: "Remover" }).click();
  await page.getByTestId("confirmar").getByRole("button", { name: "Remover" }).click();
  await expect(page.getByTestId("previsao-paciente")).toContainText("08/03/2027");
});

test("painel inicial: clicar na agenda de hoje abre o popup; link para a agenda", async ({ page }) => {
  await login(page);
  const t = new Date(); t.setHours(22, 5 + Math.floor(Math.random() * 40), 0, 0);
  const r = await page.request.post("/api/v1/appointments", { data: { kind: "livre", notes: "Teste do painel", startsAt: t.toISOString(), durationMin: 10 } });
  expect(r.ok()).toBe(true);
  await page.goto("/");
  const hoje = page.getByTestId("agenda-hoje");
  await expect(hoje.getByRole("link", { name: /Abrir agenda/ })).toHaveAttribute("href", "/agenda");
  await hoje.getByRole("button", { name: /Teste do painel/ }).click();
  const modal = page.getByTestId("agendamento");
  await expect(modal.getByLabel("Texto")).toHaveValue("Teste do painel");
  await modal.getByRole("button", { name: "Remover" }).click();
  await page.getByTestId("confirmar").getByRole("button", { name: "Remover" }).click();
  await expect(hoje.getByText("Teste do painel")).toHaveCount(0);
});
