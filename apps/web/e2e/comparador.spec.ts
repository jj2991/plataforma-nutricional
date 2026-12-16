/** Comparador de avaliações (números, gráficos, PDF e envio), Editar cadastro e acesso do paciente ao app. Usa o paciente fictício. */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";

async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("Paciente").fill(NUTRI_USER);
  await page.getByLabel("Senha").fill(NUTRI_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}
async function abrirLucas(page: Page, aba: string) {
  await page.goto("/pacientes");
  const href = (await page.getByRole("link", { name: /Lucas Martins/ }).first().getAttribute("href"))!;
  await page.goto(`${href}?aba=${aba}`);
  return href.split("/").pop()!;
}

test("comparador: escolher avaliações, números, gráficos, PDF e link para o paciente", async ({ page, browser }) => {
  await login(page);
  const id = await abrirLucas(page, "avaliacao");
  // Editar cadastro fica junto dos botões do topo
  await expect(page.getByTestId("editar-cadastro")).toHaveAttribute("href", `/pacientes/${id}/cadastro`);
  const comp = page.getByTestId("comparador");
  await comp.getByRole("button", { name: /Comparar avaliações/ }).click();
  await expect(comp).toContainText("0 de 3 escolhidas"); // abre sem nenhuma marcada
  await expect(comp).toContainText("Escolha ao menos uma avaliação");
  await comp.getByRole("button", { name: "Primeira e última" }).click();
  await expect(comp).toContainText("2 de 3 escolhidas");
  await expect(comp.getByTestId("quadro-comparador").locator("thead th")).toHaveCount(4); // medida + 2 datas + diferença
  await expect(comp.getByTestId("quadro-comparador")).toContainText("-6,0"); // peso 92 → 86
  await expect(comp.getByTestId("graficos-evolucao")).toBeVisible();
  await comp.getByRole("button", { name: "Todas" }).click();
  await expect(comp.getByTestId("quadro-comparador").locator("thead th")).toHaveCount(5);
  // PDF: visualizar e salvar
  const ver = await page.request.get((await comp.getByTestId("comparador-ver-pdf").getAttribute("href"))!);
  expect(ver.headers()["content-type"]).toBe("application/pdf");
  expect(ver.headers()["content-disposition"]).toContain("inline");
  const salvar = await page.request.get((await comp.getByTestId("comparador-salvar-pdf").getAttribute("href"))!);
  expect(salvar.headers()["content-disposition"]).toContain("attachment");
  // Link assinado abre sem login; alterado ou sem assinatura, não
  const ids = new URL((await comp.getByTestId("comparador-ver-pdf").getAttribute("href"))!, "http://x").searchParams.get("ids")!.split(",");
  const { path } = await (await page.request.post(`/api/v1/patients/${id}/assessments/share`, { data: { ids } })).json();
  const anon = await browser.newContext();
  expect((await anon.request.get(path)).headers()["content-type"]).toBe("application/pdf");
  expect((await anon.request.get(path.replace(/.$/, (c: string) => (c === "A" ? "B" : "A")))).status()).toBe(422);
  expect((await anon.request.get(path.split("&e=")[0])).status()).toBe(401);
  await anon.close();
});

test("acesso ao app: desativar, regra automática e reativar", async ({ page, browser }) => {
  await login(page);
  const id = await abrirLucas(page, "acesso");
  const box = page.getByTestId("acesso-app");
  const sw = box.getByTestId("acesso-switch");
  await expect(sw).toHaveAttribute("aria-checked", "true");
  const tentar = async () => {
    const ctx = await browser.newContext();
    const r = await ctx.request.post("/api/v1/auth/login", { data: { email: "paciente@porcao.dev", password: "11144477735" } });
    await ctx.close();
    return r.status();
  };
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "false");
  expect(await tentar()).toBe(403);
  await sw.click();
  await expect(sw).toHaveAttribute("aria-checked", "true");
  expect(await tentar()).toBe(200);
  // Regra: 7 dias após a última previsão de retorno (Lucas tem previsão em 08/03/2027)
  await box.getByLabel("Dias após a previsão de retorno").fill("7");
  await box.getByTestId("acesso-salvar-regra").click();
  await expect(box.getByTestId("acesso-status")).toContainText("15/03/2027");
  // Volta ao padrão para não afetar os outros testes
  await page.request.put(`/api/v1/patients/${id}/app-access`, { data: { enabled: true, rule: { mode: "manual", days: 30 } } });
});

test("gasto energético: começa na fórmula; cálculo manual por regra de bolso e por g/kg", async ({ page }) => {
  await login(page);
  await abrirLucas(page, "metas");
  await page.getByRole("button", { name: "Novo cálculo" }).click();
  await expect(page.getByRole("radio", { name: "Calcular por fórmula" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByLabel("Peso atual (kg)")).toHaveValue("86");
  await page.getByRole("radio", { name: "Cálculo manual" }).click();
  await page.getByText("Regra de bolso", { exact: true }).click();
  await page.getByLabel("kcal por quilo de peso").fill("30");
  await expect(page.getByTestId("resultado-manual")).toContainText("2.580 kcal/dia"); // 30 × 86
  await page.getByText("Gramas por quilo", { exact: true }).click();
  await page.getByLabel("Proteína (g/kg)").fill("2");
  await page.getByLabel("Carboidrato (g/kg)").fill("4");
  await page.getByLabel("Gordura (g/kg)").fill("1");
  await expect(page.getByTestId("resultado-manual")).toContainText("2.838 kcal/dia"); // (8 + 16 + 9) × 86
  await expect(page.getByTestId("resolved-protein_g")).toContainText("172,0 g/dia");
  await page.getByRole("button", { name: "Salvar gasto energético" }).click();
  await expect(page.getByText("Salvo: meta de 2.838 kcal")).toBeVisible();
  const item = page.getByTestId("linha-metas").getByTestId("item-linha-do-tempo").first();
  await expect(item).toContainText("gramas por quilo");
  const head = item.locator("button[aria-expanded]").first();
  await head.click();
  if ((await head.getAttribute("aria-expanded")) !== "true") await head.click();
  await expect(item).toContainText("Gramas por quilo (P 2 · C 4 · G 1 g/kg)");
  await item.getByRole("button", { name: "Apagar" }).click();
  await page.getByTestId("confirmar").getByRole("button", { name: "Apagar" }).click();
});
