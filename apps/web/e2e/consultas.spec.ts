/** Consultas: criar, completar pelo cartão, editar e apagar; arquivar e apagar paciente. Usa um paciente próprio. */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";

const stamp = Date.now().toString().slice(-6);
function gerarCpf(seed: string) {
  const d = (seed + "987").slice(0, 9).split("").map(Number);
  const dv = (arr: number[]) => { const s = arr.reduce((acc, n, i) => acc + n * (arr.length + 1 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  d.push(dv(d)); d.push(dv(d));
  return d.join("");
}
async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(NUTRI_USER);
  await page.getByLabel("Senha").fill(NUTRI_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}

test("nova consulta, completar pelo cartão, editar, apagar; arquivar e apagar paciente", async ({ page }) => {
  await login(page);
  const nome = `Teste Consultas ${stamp}`;
  const p = await (await page.request.post("/api/v1/patients", { data: { fullName: nome, birthDate: "1992-05-10", email: `consultas.${stamp}@exemplo.dev`, mobile: "21987650000", cpf: gerarCpf(stamp), sex: "F" } })).json();
  await page.goto(`/pacientes/${p.id}`);

  // Nova consulta
  await page.getByRole("button", { name: "Nova consulta" }).click();
  const form = page.getByTestId("form-consulta");
  await form.getByLabel("Data").fill("2026-11-20");
  await form.getByLabel("Resumo da consulta").fill("Primeiro atendimento: objetivo hipertrofia.");
  await form.getByRole("button", { name: "Criar consulta" }).click();
  const card = page.getByTestId("consulta").first();
  await expect(card.getByText("Consulta inicial")).toBeVisible();
  await expect(card.getByTestId("secao-resumo")).toContainText("objetivo hipertrofia");

  // Adicionar avaliação a partir do cartão: abre a aba já com a data da consulta
  await card.getByRole("button", { name: "Avaliação", exact: true }).click();
  await expect(page.getByTestId("avaliacao-form").getByLabel("Data", { exact: true })).toHaveValue("2026-11-20");
  await page.getByLabel("Peso (kg)").fill("61,5");
  await page.getByLabel("Fórmula utilizada").selectOption("");
  await page.getByRole("button", { name: "Salvar avaliação" }).click();
  await expect(page.getByTestId("linha-avaliacao").getByTestId("item-linha-do-tempo")).toHaveCount(1);
  // Editar a avaliação: o mesmo registro muda, sem criar outro
  await page.getByTestId("linha-avaliacao").getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Peso (kg)").fill("62");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByTestId("linha-avaliacao").getByTestId("item-linha-do-tempo")).toHaveCount(1);
  await page.getByRole("button", { name: "Resumo", exact: true }).click();
  await expect(page.getByTestId("consulta").first().getByTestId("rs-peso")).toContainText("62,0 kg");

  // Financeiro: cobrança e pagamento parcial
  await page.getByRole("button", { name: "Financeiro", exact: true }).click();
  await page.getByRole("button", { name: "Nova cobrança" }).click();
  const fc = page.getByTestId("form-cobranca");
  await fc.getByLabel("Descrição").fill("Consulta de 20/11/2026");
  await fc.getByLabel("Valor (R$)").fill("250");
  await fc.getByRole("button", { name: "Salvar cobrança" }).click();
  await expect(page.getByTestId("cobranca")).toHaveCount(1);
  await expect(page.getByTestId("fin-aberto")).toContainText("250,00");
  await page.getByTestId("cobranca").getByRole("button", { name: "Registrar pagamento" }).click();
  const fp = page.getByTestId("form-pagamento");
  await fp.getByLabel("Valor (R$)").fill("100");
  await fp.getByLabel("Forma").selectOption("pix");
  await fp.getByRole("button", { name: "Salvar" }).click();
  await expect(page.getByTestId("cobranca").getByTestId("saldo")).toContainText("150,00");
  await expect(page.getByTestId("fin-recebido")).toContainText("100,00");
  await expect(page.getByTestId("cobranca")).toContainText("Parcial");
  await page.getByRole("button", { name: "Resumo", exact: true }).click();

  // Editar
  await page.getByRole("button", { name: "Editar consulta" }).click();
  await page.getByTestId("form-consulta").getByLabel("Título").fill("Avaliação de entrada");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByTestId("consulta").first().getByText("Avaliação de entrada")).toBeVisible();

  // Apagar pede confirmação; cancelar não apaga
  await page.getByTestId("consulta").first().getByRole("button", { name: "Apagar" }).click();
  await expect(page.getByTestId("confirmar")).toContainText("avaliação física");
  await page.getByTestId("confirmar").getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByTestId("consulta")).toHaveCount(1);
  await page.getByTestId("consulta").first().getByRole("button", { name: "Apagar" }).click();
  await page.getByRole("button", { name: "Apagar consulta" }).click();
  await expect(page.getByTestId("consulta")).toHaveCount(0);
  // A avaliação do dia saiu junto
  await page.getByRole("button", { name: "Avaliação física", exact: true }).click();
  await expect(page.getByTestId("linha-avaliacao").getByTestId("item-linha-do-tempo")).toHaveCount(0);

  // Arquivar (com confirmação) e reativar
  await page.getByTestId("arquivar-paciente").click();
  await page.getByTestId("confirmar").getByRole("button", { name: "Arquivar" }).click();
  await page.waitForURL(/\/pacientes$/);
  await expect(page.getByText(nome)).toHaveCount(0);
  await page.goto(`/pacientes/${p.id}`);
  await expect(page.getByText("arquivado")).toBeVisible();

  // Apagar paciente
  await page.getByTestId("apagar-paciente").click();
  await page.getByRole("button", { name: "Apagar paciente" }).click();
  await page.waitForURL(/\/pacientes$/);
  expect((await page.request.get(`/api/v1/patients/${p.id}`)).status()).toBe(404);
  const arquivados = await (await page.request.get("/api/v1/patients?archived=1")).json();
  expect(arquivados.some((x: { id: string }) => x.id === p.id)).toBe(false);
});
