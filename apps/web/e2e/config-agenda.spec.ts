/** Configurações › Agenda: horário/dias de atendimento limitam a grade e as cores dos tipos mudam em todo o painel. */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test } from "@playwright/test";

test("configuração da agenda: horário, dias e cores", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/entrar");
  await page.getByLabel("Paciente").fill(NUTRI_USER);
  await page.getByLabel("Senha").fill(NUTRI_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
  try {
    await page.goto("/configuracoes");
    const sec = page.getByTestId("config-agenda");
    await sec.getByLabel("Início do atendimento").selectOption("8");
    await sec.getByLabel("Fim do atendimento").selectOption("18");
    for (const d of ["Sáb", "Dom"]) if ((await sec.getByRole("button", { name: d }).getAttribute("aria-pressed")) === "true") await sec.getByRole("button", { name: d }).click();
    await sec.getByRole("button", { name: "Consulta: cor #ef4444" }).click();
    await sec.getByRole("button", { name: "Salvar agenda" }).click();
    await expect(sec.getByRole("status")).toContainText("Salvo");

    // Uma semana bem no futuro, vazia: só seg–sex e 08:00–17:00 na grade
    const d = new Date(Date.now() + 6000 * 864e5);
    const iso = d.toISOString().slice(0, 10);
    await page.goto(`/agenda?data=${iso}`);
    const grade = page.getByTestId("grade-agenda");
    await expect(grade.getByText("08:00", { exact: true })).toBeVisible();
    await expect(grade.getByText("17:00", { exact: true })).toBeVisible();
    await expect(grade.getByText("07:00", { exact: true })).toHaveCount(0);
    await expect(grade.getByText("18:00", { exact: true })).toHaveCount(0);
    await expect(grade.getByTestId("previsoes-do-dia")).toHaveCount(5);
    // Cor nova aplicada (vermelho) na legenda e no popup
    const dot = page.locator(".ag-dot-consulta").first();
    await expect(dot).toHaveCSS("background-color", "rgb(239, 68, 68)");
  } finally {
    await page.request.put("/api/v1/settings/agenda", { data: { startHour: 9, endHour: 21, days: [0, 1, 2, 3, 4, 5, 6], colors: { consulta: "#0ea5e9", previsao: "#8b5cf6", livre: "#94a3b8" } } });
  }
});
