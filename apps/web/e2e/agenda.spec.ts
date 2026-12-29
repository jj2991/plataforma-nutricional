/** Agenda: popup ao clicar na data/horário; Consulta (azul), Previsão de retorno (lilás, topo do dia) e Livre (cinza). */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";

/** Os registros das linhas do tempo começam fechados: abre o item clicando no cabeçalho. */
async function abrir(item: import("@playwright/test").Locator) {
  const b = item.locator("button[aria-expanded]").first();
  if ((await b.getAttribute("aria-expanded")) === "false") await b.click();
}


async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("Paciente").fill(NUTRI_USER);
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
  await abrir(page.getByTestId("consulta").first());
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

test("agenda: apenas horários agendados esconde só as horas vazias", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await login(page);
  const d = new Date(Date.now() + (3000 + Math.floor(Math.random() * 3000)) * 864e5); d.setDate(d.getDate() + ((3 - d.getDay() + 7) % 7));
  const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const ids: string[] = await page.evaluate(async (day) => {
    const mk = async (t: string, notes: string) => (await (await fetch("/api/v1/appointments", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "livre", notes, startsAt: new Date(`${day}T${t}:00`).toISOString(), durationMin: 60, modality: "presencial", status: "agendada" }) })).json()).id;
    return [await mk("10:00", "Teste compacto A"), await mk("15:00", "Teste compacto B")];
  }, iso);
  try {
    await page.goto(`/agenda?data=${iso}`);
    await page.evaluate(() => localStorage.removeItem("agenda.apenasAgendados"));
    await page.reload();
    const grade = page.getByTestId("grade-agenda");
    await expect(grade.getByText("12:00", { exact: true })).toBeVisible();
    const sw = page.getByTestId("barra-agenda").getByRole("switch", { name: "Apenas horários agendados" });
    await sw.click();
    await expect(sw).toHaveAttribute("aria-checked", "true");
    await expect(grade.getByText("10:00", { exact: true })).toBeVisible();
    await expect(grade.getByText("15:00", { exact: true })).toBeVisible();
    await expect(grade.getByText("12:00", { exact: true })).toHaveCount(0);
    await expect(grade.getByTestId("previsoes-do-dia")).toHaveCount(7); // os dias da semana continuam; só as horas vazias somem
    const b = page.locator('[data-testid="bloco-agenda"]', { hasText: "Teste compacto B" });
    await expect(b).toBeVisible();
    // Preferência lembrada ao recarregar
    await page.reload();
    await expect(page.getByRole("switch", { name: "Apenas horários agendados" })).toHaveAttribute("aria-checked", "true");
    await page.getByRole("switch", { name: "Apenas horários agendados" }).click();
    await expect(grade.getByText("12:00", { exact: true })).toBeVisible();
  } finally {
    await page.evaluate(async (list) => { for (const id of list) await fetch(`/api/v1/appointments/${id}`, { method: "DELETE" }); }, ids);
  }
});

test("agenda: com apenas horários agendados, clicar na coluna do dia abre novo agendamento", async ({ page }) => {
  await login(page);
  const d = new Date(Date.now() + (6500 + Math.floor(Math.random() * 3000)) * 864e5); d.setDate(d.getDate() + ((3 - d.getDay() + 7) % 7));
  const iso = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  await page.evaluate(() => localStorage.setItem("agenda.apenasAgendados", "1"));
  await page.goto(`/agenda?data=${iso}`);
  const modal = page.getByTestId("agendamento");
  // Semana vazia: não há horário na tela, mas a coluna continua clicável
  await expect(page.getByTestId("agenda-vazia")).toBeVisible();
  const coluna = page.getByRole("button", { name: `Novo agendamento em ${d.toLocaleDateString("pt-BR")}` });
  await coluna.click();
  await expect(modal.getByLabel("Data")).toHaveValue(iso);
  await expect(modal.getByLabel("Horário")).toHaveValue("09:00");
  await modal.getByRole("radio", { name: "Livre" }).click();
  await modal.getByLabel("Texto").fill("Teste coluna");
  await modal.getByRole("button", { name: "Agendar" }).click();
  const bloco = page.locator('[data-testid="bloco-agenda"]', { hasText: "Teste coluna" });
  await expect(bloco).toBeVisible();
  // Já ocupado às 9h: sugere o próximo horário livre
  await coluna.click();
  await expect(modal.getByLabel("Horário")).toHaveValue("10:00");
  await modal.getByRole("button", { name: "Cancelar" }).click();
  await bloco.click();
  await modal.getByRole("button", { name: "Remover" }).click();
  await page.getByTestId("confirmar").getByRole("button", { name: "Remover" }).click();
  await expect(bloco).toHaveCount(0);
});

test("novo agendamento: acha o paciente por qualquer sobrenome", async ({ page }) => {
  // Lista fictícia: muitos com o mesmo sobrenome, para conferir que ninguém fica de fora
  const nomes = [...Array.from({ length: 30 }, (_, i) => `Pessoa${pad(i)} Souza`), "Zilda Maria Araújo de Souza Peçanha"];
  await page.route(/\/api\/v1\/patients$/, (r) => r.fulfill({ json: nomes.map((fullName, i) => ({ id: `p${i}`, fullName })) }));
  await login(page);
  await page.goto("/agenda");
  await page.getByRole("button", { name: /^Agendar em / }).first().click();
  const modal = page.getByTestId("agendamento");
  const zilda = modal.getByRole("option", { name: /Zilda/ });
  for (const busca of ["pecanha", "Araujo", "peçanha zilda", "zilda souza"]) {
    await modal.getByLabel("Paciente").fill(busca);
    await expect(modal.getByRole("option")).toHaveCount(1);
    await expect(zilda).toBeVisible();
  }
  await modal.getByLabel("Paciente").fill("souza");
  await expect(modal.getByRole("option")).toHaveCount(31);
});

test("painel inicial: previsões de retorno por semana, com anterior e próxima", async ({ page }) => {
  await login(page);
  const quarta = new Date(); quarta.setHours(12, 0, 0, 0); quarta.setDate(quarta.getDate() - quarta.getDay() + 3 + 7); // quarta da próxima semana
  const pid = (await (await page.request.get("/api/v1/patients?q=Lucas")).json())[0].id;
  const r = await page.request.post("/api/v1/appointments", { data: { kind: "previsao", patientId: pid, startsAt: quarta.toISOString() } });
  expect(r.ok()).toBe(true);
  const id = (await r.json()).id;
  try {
    await page.goto("/");
    const quadro = page.getByTestId("previsoes-semana");
    const item = quadro.getByRole("button", { name: /Lucas Martins/ });
    await expect(quadro.getByTestId("semana-previsoes")).toContainText("Esta semana");
    await expect(item).toHaveCount(0);
    await quadro.getByRole("button", { name: "Próxima semana" }).click();
    await expect(quadro.getByTestId("semana-previsoes")).toContainText("Próxima semana");
    await expect(item).toBeVisible();
    await quadro.getByRole("button", { name: "Semana anterior" }).click();
    await quadro.getByRole("button", { name: "Semana anterior" }).click();
    await expect(quadro.getByTestId("semana-previsoes")).toContainText("Semana passada");
    await expect(item).toHaveCount(0);
  } finally { await page.request.delete(`/api/v1/appointments/${id}`); }
});
