/** Plano alimentar: cartão por plano (Editar, PDF, Enviar, Duplicar, Excluir) e a tela de montar a dieta (cardápios, gráficos, distribuição). */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";

const cpf = (seed: string) => {
  const d = seed.padStart(9, "1").slice(-9).split("").map(Number);
  const dv = (arr: number[]) => { const s = arr.reduce((a, n, i) => a + n * (arr.length + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  d.push(dv(d)); d.push(dv(d));
  return d.join("");
};
async function entrar(page: Page) {
  await page.setViewportSize({ width: 1366, height: 900 });
  await page.goto("/entrar");
  await page.getByLabel("Paciente").fill(NUTRI_USER);
  await page.getByLabel("Senha").fill(NUTRI_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}

/** Paciente fictício com um plano publicado (2 refeições feitas com alimentos da TACO). */
async function pacienteComPlano(page: Page, stamp: string) {
  const pac = await (await page.request.post("/api/v1/patients", { data: { fullName: `Teste Planos ${stamp}`, birthDate: "1994-04-04", email: `planos.${stamp}@exemplo.dev`, mobile: "21987651234", cpf: cpf(stamp.slice(-8) + "3"), sex: "F" } })).json();
  const banana = (await (await page.request.get("/api/v1/foods?q=banana%20prata")).json())[0];
  const arroz = (await (await page.request.get("/api/v1/foods?q=arroz%20tipo%201%20cozido")).json())[0];
  const items = await (await page.request.post("/api/v1/library/items", { data: { items: [{ foodId: banana.id, quantity: 100, unit: "g" }, { foodId: arroz.id, quantity: 150, unit: "g" }] } })).json();
  const plano = await (await page.request.post(`/api/v1/patients/${pac.id}/plans`, { data: { name: "Plano base" } })).json();
  const doc = { days: [{ id: "d1", name: "", weekdays: [], slots: [
    { id: "s1", label: "Café da manhã", category: "cafe", time: "08:00", referenceOptionId: "o1", options: [{ id: "o1", name: "Banana", items: [items[0]], origin: null }] },
    { id: "s2", label: "Almoço", category: "almoco", time: "12:30", referenceOptionId: "o2", options: [{ id: "o2", name: "Arroz", items: [items[1]], origin: null }] },
  ] }], showNutrientsToPatient: false, guidance: "", waterGoalMl: 2500 };
  const sv = await (await page.request.put(`/api/v1/plans/${plano.id}/draft`, { data: { draft: doc, revision: 0 } })).json();
  await page.request.post(`/api/v1/plans/${plano.id}/publish`, { data: { idempotencyKey: `pl-${stamp}`, expectedRevision: sv.revision } });
  return { pac, plano };
}

test("plano alimentar: resumo, PDF, enviar, duplicar e excluir", async ({ page, browser }) => {
  const stamp = String(Date.now());
  await entrar(page);
  const { pac, plano } = await pacienteComPlano(page, stamp);
  await page.goto(`/pacientes/${pac.id}?aba=planos`);
  const cartao = page.getByTestId("plano").filter({ has: page.getByText("Plano base", { exact: true }) });
  await expect(cartao).toContainText("versão 1");
  await cartao.locator("button[aria-expanded]").first().click(); // os cartões começam fechados
  await expect(cartao.getByRole("link", { name: "Editar" })).toBeVisible();

  // PDF: visualizar (inline) e salvar (anexo)
  const ver = await page.request.get(`/api/pdf/plano/${plano.id}`);
  expect(ver.headers()["content-type"]).toBe("application/pdf");
  expect(ver.headers()["content-disposition"]).toContain("inline");
  const salvar = await page.request.get(`/api/pdf/plano/${plano.id}?baixar=1`);
  expect(salvar.headers()["content-disposition"]).toContain("attachment");
  expect(salvar.headers()["content-disposition"]).toContain(`plano-alimentar-teste-planos-${stamp}.pdf`);

  // Enviar: link assinado abre o PDF sem login; WhatsApp e e-mail com a mensagem pronta
  await cartao.getByRole("button", { name: "Enviar" }).click();
  const env = page.getByTestId("enviar-plano");
  await expect(env.getByLabel(/Mensagem/)).toHaveValue(/\/api\/pdf\/c\//);
  const msg = await env.getByLabel(/Mensagem/).inputValue();
  const link = msg.match(/https?:\/\/\S+/)![0];
  await expect(env.getByRole("link", { name: "Abrir WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/5521987651234\?text=/);
  await expect(env.getByRole("link", { name: "Abrir e-mail" })).toHaveAttribute("href", new RegExp(`^mailto:planos\\.${stamp}@exemplo\\.dev\\?subject=`));
  const anon = await browser.newContext();
  const pdf = await anon.request.get(link);
  expect(pdf.status()).toBe(200);
  expect(pdf.headers()["content-type"]).toBe("application/pdf");
  expect((await anon.request.get(link.replace(/.$/, (c) => (c === "A" ? "B" : "A")))).status()).toBe(404); // assinatura alterada
  await anon.close();
  await env.getByRole("button", { name: "Fechar" }).click();

  // Duplicar: novo cartão (em montagem)
  await cartao.getByRole("button", { name: "Duplicar" }).click();
  const copia = page.getByTestId("plano").filter({ has: page.getByText("Plano base (cópia)", { exact: true }) });
  await expect(copia).toContainText("em montagem");
  await copia.locator("button[aria-expanded]").first().click(); // o mais novo fica no topo; abre ao clicar
  await expect(copia).toContainText("Café da manhã");

  // Excluir: some da lista; o plano excluído não vale mais para o paciente, o registro fica guardado
  if (!(await cartao.getByRole("button", { name: "Excluir" }).isVisible())) await cartao.locator("button[aria-expanded]").click();

  await cartao.getByRole("button", { name: "Excluir" }).click();
  await page.getByTestId("confirmar").getByRole("button", { name: "Excluir plano" }).click();
  await expect(cartao).toHaveCount(0);
  await expect(page.getByTestId("plano")).toHaveCount(1);
  expect(await (await page.request.get(`/api/v1/patients/${pac.id}/versions`)).json()).toHaveLength(0);
  expect((await page.request.get(`/api/pdf/c/${link.split("/c/")[1]}`)).status()).toBe(404); // link do plano excluído deixa de abrir
});

test("montar dieta: cardápios no topo, biblioteca no editar, gráfico e distribuição", async ({ page }) => {
  const stamp = String(Date.now());
  page.on("dialog", (d) => d.accept(d.type() === "prompt" ? `Cardápio teste ${stamp}` : undefined));
  await entrar(page);
  const { pac, plano } = await pacienteComPlano(page, stamp);
  await page.goto(`/pacientes/${pac.id}/dieta/${plano.id}`);
  // Começa com o cardápio sem nome; sem dias da semana e sem a coluna da biblioteca
  await expect(page.getByLabel("Nome do cardápio")).toHaveValue("");
  await expect(page.getByLabel("Nome do cardápio")).toHaveAttribute("placeholder", "Cardápio sem nome");
  await expect(page.getByText("A. Minha biblioteca")).toHaveCount(0);
  await expect(page.getByText("Dias:")).toHaveCount(0);

  // Contagem à direita e janelas
  await expect(page.getByTestId("contagem").getByTestId("rosca-macros")).toBeVisible();
  await page.getByRole("button", { name: "Gráficos" }).click();
  const g = page.getByTestId("janela-graficos");
  await expect(g.getByTestId("grafico-refeicoes")).toBeVisible();
  await g.getByRole("button", { name: "Agrupar macronutrientes" }).click();
  await expect(g.getByTestId("outros-nutrientes")).toContainText("Fibra alimentar");
  await g.getByRole("button", { name: "Fechar" }).click();
  await page.getByRole("button", { name: "Distribuição" }).click();
  const t = page.getByTestId("janela-distribuicao");
  await expect(t.getByTestId("linha-distribuicao")).toHaveCount(2);
  await expect(t.getByTestId("distribuicao-total")).toContainText("kcal");
  await expect(t).toContainText("g/kg de peso");
  await t.getByRole("button", { name: "Fechar" }).click();

  // Salvar cardápio (vai para Alimentos › Cardápios), duplicar e criar outro
  await page.getByRole("button", { name: "Salvar cardápio" }).click();
  await expect(page.getByText(`Cardápio “Cardápio teste ${stamp}” salvo em Alimentos › Cardápios`)).toBeVisible();
  const salvos = await (await page.request.get("/api/v1/day-templates")).json();
  expect(salvos.some((m: { name: string }) => m.name === `Cardápio teste ${stamp}`)).toBe(true);
  await page.getByRole("button", { name: "Duplicar cardápio" }).click();
  await expect(page.getByRole("tab", { name: `Cardápio teste ${stamp} (cópia)` })).toHaveAttribute("aria-selected", "true");
  await page.getByRole("button", { name: "Novo cardápio" }).click();
  await expect(page.getByRole("tab")).toHaveCount(3);
  await expect(page.getByRole("tab", { name: "Cardápio 3 (sem nome)" })).toHaveAttribute("aria-selected", "true");

  // Biblioteca dentro de Adicionar refeição: carrega uma refeição salva (cardápio é dia inteiro; aqui usamos a receita/ refeição)
  await page.getByTestId("adicionar-refeicao").click();
  const pop = page.getByTestId("refeicao-plano");
  await expect(pop.getByLabel("Buscar na biblioteca")).toHaveCount(0); // começa fechada (Jorge, 16/12)
  await pop.getByRole("button", { name: "Minha biblioteca" }).click();
  await expect(pop.getByLabel("Buscar na biblioteca")).toBeVisible();
  await expect(pop.getByRole("tab", { name: "Refeições" })).toBeVisible();
  await expect(pop.getByRole("tab", { name: "Receitas" })).toBeVisible();
  await pop.getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "salvo", { timeout: 15_000 });
});

test("montar dieta: importar o último plano do paciente; sem opção de kcal para o paciente", async ({ page }) => {
  const stamp = String(Date.now());
  await entrar(page);
  const { pac } = await pacienteComPlano(page, stamp);
  const novo = await (await page.request.post(`/api/v1/patients/${pac.id}/plans`, { data: { name: "Plano novo" } })).json();
  await page.goto(`/pacientes/${pac.id}/dieta/${novo.id}`);
  await expect(page.getByText("Paciente vê kcal e macros")).toHaveCount(0);
  await expect(page.locator('[data-testid="slot"][data-slot="Almoço"]')).not.toContainText("Arroz");
  await page.getByRole("button", { name: "Importar último plano", exact: true }).click();
  await expect(page.locator('[data-testid="slot"][data-slot="Almoço"]')).toContainText("Arroz");
  await expect(page.locator('[data-testid="slot"][data-slot="Café da manhã"]')).toContainText("Banana");
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "salvo", { timeout: 15_000 });
  // de novo, com refeições já montadas: pede confirmação
  await page.getByRole("button", { name: "Importar último plano", exact: true }).click();
  await page.getByTestId("confirmar").getByRole("button", { name: "Importar" }).click();
  await expect(page.locator('[data-testid="slot"]')).toHaveCount(2);
});

test("montar dieta (14/12): adicionar no topo, Por refeição nos gráficos, kcal e composição no editor, PDF corrido", async ({ page }) => {
  const stamp = String(Date.now());
  await entrar(page);
  const { pac, plano } = await pacienteComPlano(page, stamp);
  await page.goto(`/pacientes/${pac.id}/dieta/${plano.id}`);
  // "Adicionar refeição" no topo e no fim
  await expect(page.getByTestId("adicionar-refeicao-topo")).toBeVisible();
  await expect(page.getByTestId("adicionar-refeicao")).toBeVisible();
  // Gráficos com "Por refeição"
  await page.locator('[data-action="ver-graficos"]').click();
  const g = page.getByTestId("janela-graficos");
  await expect(g.getByTestId("graficos-por-refeicao")).toContainText("Café da manhã");
  await expect(g.getByTestId("graficos-por-refeicao")).toContainText("Calorias");
  await page.screenshot({ path: "test-results/graficos-por-refeicao.png" });
  await g.getByRole("button", { name: "Fechar" }).first().click();
  // Editor de alimento: Kcal com PTN/CHO/LIP, mudando com a quantidade; composição completa
  await page.getByTestId("plan-item").first().locator("td").first().click();
  const pm = page.getByTestId("refeicao-plano");
  await pm.getByTestId("item-row").first().locator("td").nth(1).click();
  const af = page.getByTestId("adicionar-alimento");
  const kcal = af.locator('[data-macro="Kcal"]');
  await expect(kcal).toContainText(/\d/);
  const antes = await kcal.innerText();
  await af.getByLabel("Quantidade", { exact: true }).fill("200");
  await expect(kcal).not.toHaveText(antes);
  await expect(af.locator("#af-medida option[value=g]")).toHaveText("Gramas");
  await expect(af.getByLabel("Descrição para o paciente")).toHaveValue(/200 gramas/);
  await page.screenshot({ path: "test-results/editor-alimento.png" });
  await af.locator('[data-action="composicao-completa"]').click();
  const comp = page.getByTestId("composicao-alimento");
  await expect(comp).toContainText("Vitaminas");
  await expect(comp).toContainText("Minerais");
  await expect(comp.locator('[data-nutriente="energy_kcal"]')).toContainText("kcal");
  await page.screenshot({ path: "test-results/composicao.png" });
  // PDF: ver = folha única (corrido); salvar = A4
  const ver = await page.request.get(`/api/pdf/plano/${plano.id}?rascunho=1`);
  expect((await ver.body()).toString("latin1")).toMatch(/\/Count 1\b/);
  const salvo = await page.request.get(`/api/pdf/plano/${plano.id}?baixar=1`);
  expect((await salvo.body()).toString("latin1")).toMatch(/MediaBox \[0 0 595\.28 841\.89\]/);
});
