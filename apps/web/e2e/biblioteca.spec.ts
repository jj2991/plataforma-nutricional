/** Alimentos (Cardápios, Refeições, Receitas, Meus alimentos) e "Minha biblioteca" no plano do paciente. */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";

const cpf = (seed: string) => {
  const d = seed.padStart(9, "1").slice(-9).split("").map(Number);
  const dv = (arr: number[]) => { const s = arr.reduce((a, n, i) => a + n * (arr.length + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  d.push(dv(d)); d.push(dv(d));
  return d.join("");
};
async function entrar(page: Page) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/entrar");
  await page.getByLabel("Paciente").fill(NUTRI_USER);
  await page.getByLabel("Senha").fill(NUTRI_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}
async function addFood(scope: ReturnType<Page["locator"]>, query: string, exactName: string, qty: string) {
  await scope.getByRole("button", { name: "Adicionar alimento" }).click();
  const af = scope.page().getByTestId("adicionar-alimento");
  await af.getByLabel("Lista de alimentos").fill(query);
  await af.getByRole("option", { name: new RegExp(`^${exactName}`) }).first().click();
  await af.getByLabel("Quantidade", { exact: true }).fill(qty);
  await af.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(af).toHaveCount(0);
}

test("meus alimentos com micronutrientes, tabela IBGE e receitas (editar, duplicar, favoritar)", async ({ page }) => {
  await entrar(page);
  const stamp = String(Date.now()).slice(-6);
  // Tabelas incorporadas: IBGE traz vitaminas e minerais
  await page.goto("/alimentos?aba=alimentos");
  await page.getByLabel("Buscar nas tabelas").fill("sapoti");
  await page.getByLabel("Tabela", { exact: true }).selectOption("IBGE");
  const linha = page.getByTestId("alimento-linha").filter({ hasText: "Sapoti" }).first();
  await expect(linha).toContainText("IBGE");
  await linha.getByText("Sapoti").click();
  await expect(page.getByText("Vitamina C: 13,0 mg")).toBeVisible();

  // Meus alimentos: criar com micronutriente e medida caseira, editar e excluir
  await page.getByRole("tab", { name: "Meus alimentos" }).click();
  await page.getByRole("button", { name: "Novo alimento" }).click();
  const f = page.getByTestId("meu-alimento");
  const nome = `Pasta de amendoim ${stamp}`;
  await f.getByLabel("Descrição *").fill(nome);
  await f.getByLabel("Porção (g) *").fill("15");
  await f.getByLabel("Nome da porção").fill("1 colher de sopa");
  await f.getByLabel(/^Calorias \*/).fill("90");
  await f.getByLabel(/^Proteína \*/).fill("4");
  await f.getByLabel(/^Carboidrato \*/).fill("3");
  await f.getByLabel(/^Lipídio \*/).fill("7,5");
  await f.getByLabel(/^Fibra alimentar/).fill("1,2");
  await f.getByText("Gorduras", { exact: true }).click();
  await f.getByLabel(/^Gordura monoinsaturada/).fill("3,8");
  await f.getByText("Vitaminas", { exact: true }).click();
  await f.getByLabel(/^Vitamina E/).fill("1,4");
  await f.getByRole("button", { name: "Adicionar medida caseira" }).click();
  await f.getByLabel("Medida", { exact: true }).fill("colher de chá");
  await f.getByLabel("Gramas", { exact: true }).fill("5");
  await f.getByRole("button", { name: "Salvar alimento" }).click();
  await expect(f).toHaveCount(0);
  const meu = page.getByTestId("meus-alimentos").getByTestId("alimento-linha").filter({ hasText: nome });
  await expect(meu).toContainText("1 colher de sopa (15 g)");
  await expect(meu).toContainText("90");
  await meu.getByText(nome).click();
  await expect(page.getByText("Gordura monoinsaturada: 3,8 g")).toBeVisible();
  await page.getByRole("button", { name: `Editar ${nome}` }).click();
  await expect(f.getByLabel(/^Vitamina E/)).toHaveValue("1,4");
  await f.getByLabel(/^Calorias \*/).fill("94");
  await f.getByRole("button", { name: "Salvar alimento" }).click();
  await expect(meu).toContainText("94");

  // Receitas: nova, favoritar, duplicar, editar
  await page.goto("/alimentos?aba=receitas");
  await page.getByRole("button", { name: "Nova receita" }).click();
  const rp = page.getByTestId("receita-popup");
  const rec = `Panqueca ${stamp}`;
  await rp.getByLabel("Nome da receita").fill(rec);
  await rp.getByLabel("Rendimento pronto (g)").fill("200");
  await rp.getByLabel("Porção (g)").fill("100");
  await rp.getByLabel("Buscar alimento").fill("banana prata");
  await rp.getByRole("button", { name: /^Banana, prata, crua/ }).first().click();
  await rp.getByRole("button", { name: /^Adicionar/ }).first().click();
  await rp.getByRole("button", { name: "Salvar receita" }).click();
  await expect(rp).toHaveCount(0);
  const card = page.locator(`[data-testid="receita"][data-name="${rec}"]`);
  await card.getByRole("button", { name: `Favoritar ${rec}` }).click();
  await expect(card.getByLabel("favorita")).toBeVisible();
  await card.getByRole("button", { name: `Duplicar ${rec}` }).click();
  await expect(page.locator(`[data-testid="receita"][data-name="${rec} (cópia)"]`)).toBeVisible();
  await card.getByRole("button", { name: `Editar ${rec}` }).click();
  await rp.getByLabel("Nome da receita").fill(`${rec} editada`);
  await rp.getByRole("button", { name: "Salvar receita" }).click();
  await expect(page.locator(`[data-testid="receita"][data-name="${rec} editada"]`)).toBeVisible();

  // Excluir meu alimento
  await page.goto("/alimentos?aba=alimentos");
  await page.getByRole("tab", { name: "Meus alimentos" }).click();
  await page.getByRole("button", { name: `Excluir ${nome}` }).click();
  await page.getByTestId("confirmar").getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByTestId("meus-alimentos").getByText(nome)).toHaveCount(0);
});

test("refeição: arrastar, editar ao clicar, excluir; novo cardápio; Minha biblioteca no plano", async ({ page }) => {
  await entrar(page);
  const stamp = String(Date.now()).slice(-6);
  // Refeição: tipo, sem tags/preparo/grupo, reordenar arrastando, editar clicando no alimento
  await page.goto("/alimentos?aba=refeicoes");
  await expect(page.getByLabel("Tipos de refeições")).toBeVisible();
  await expect(page.getByLabel("Tag")).toHaveCount(0);
  await page.getByRole("button", { name: "Nova refeição" }).click();
  const pop = page.getByTestId("refeicao-popup");
  const nome = `Lanche ${stamp}`;
  await pop.getByLabel("Descrição da refeição").fill(nome);
  await pop.getByLabel("Tipo").selectOption({ label: "Lanche da tarde" });
  await expect(pop.getByLabel(/Modo de preparo|Tags|Grupo de versões/)).toHaveCount(0);
  await addFood(pop, "banana prata", "Banana, prata, crua", "100");
  await addFood(pop, "aveia flocos", "Aveia, flocos, crua", "30");
  const nomes = () => pop.getByTestId("item-row").evaluateAll((rs) => rs.map((r) => r.getAttribute("data-food")));
  expect(await nomes()).toEqual(["Banana, prata, crua", "Aveia, flocos, crua"]);
  await pop.getByRole("button", { name: "Mover Aveia, flocos, crua", exact: true }).dragTo(pop.getByTestId("item-row").first());
  await expect.poll(nomes).toEqual(["Aveia, flocos, crua", "Banana, prata, crua"]);
  await pop.getByRole("button", { name: "Mover Aveia, flocos, crua", exact: true }).press("ArrowDown");
  await expect.poll(nomes).toEqual(["Banana, prata, crua", "Aveia, flocos, crua"]);
  await pop.getByTestId("item-row").filter({ hasText: "Aveia" }).getByText(/Aveia/).first().click();
  const af = page.getByTestId("adicionar-alimento");
  await expect(af.getByRole("heading", { name: "Editar alimento" })).toBeVisible();
  await af.getByLabel("Quantidade", { exact: true }).fill("40");
  await af.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(pop.getByTestId("item-row").filter({ hasText: "Aveia" })).toContainText("40,0 g");
  // Trocar alimento: mantém a quantidade e a posição
  await pop.getByTestId("item-row").filter({ hasText: "Banana" }).getByText(/Banana/).first().click();
  await af.getByRole("button", { name: "Trocar alimento" }).click();
  await expect(af.getByTestId("trocando-alimento")).toBeVisible();
  await af.getByLabel("Lista de alimentos").fill("banana nanica");
  await af.getByRole("option", { name: /^Banana, nanica, crua/ }).first().click();
  await expect(af.getByLabel("Quantidade", { exact: true })).toHaveValue("100");
  await af.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect.poll(nomes).toEqual(["Banana, nanica, crua", "Aveia, flocos, crua"]);
  await expect(pop.getByTestId("item-row").first()).toContainText("100,0 g");
  await pop.getByRole("button", { name: "Salvar refeição" }).click();
  const mc = page.locator(`[data-testid="meal-card"][data-name="${nome}"]`);
  await expect(mc).toBeVisible();

  // Novo cardápio do zero, carregando a refeição salva
  await page.goto("/alimentos?aba=cardapios");
  await page.getByRole("button", { name: "Novo cardápio" }).click();
  const cp = page.getByTestId("cardapio-popup");
  const cardapio = `Cardápio ${stamp}`;
  await cp.getByLabel("Nome do cardápio").fill(cardapio);
  await cp.getByRole("button", { name: "Adicionar refeição" }).click();
  const pm = page.getByTestId("refeicao-plano");
  await pm.getByRole("button", { name: "Minha biblioteca" }).click(); // começa fechada (16/12)
  await pm.getByLabel("Buscar na biblioteca").fill(stamp);
  await pm.getByTestId("carregar-refeicao").getByRole("button", { name: new RegExp(nome) }).click();
  await pm.getByRole("textbox", { name: "Horário" }).fill("16:00");
  await pm.getByRole("button", { name: "Salvar refeição" }).click();
  await expect(cp.getByTestId("cardapio-refeicao")).toHaveCount(1);
  await cp.getByRole("button", { name: "Salvar cardápio" }).click();
  await expect(page.locator(`[data-testid="cardapio"][data-name="${cardapio}"]`)).toBeVisible();

  // Excluir a refeição: some da biblioteca, mas o cardápio guarda a cópia
  await page.goto("/alimentos?aba=refeicoes");
  await mc.getByRole("button", { name: "Excluir" }).click();
  await page.getByTestId("confirmar").getByRole("button", { name: "Excluir" }).click();
  await expect(mc).toHaveCount(0);

  // Plano do paciente: Minha biblioteca › Cardápios e Receitas
  const pac = await (await page.request.post("/api/v1/patients", { data: { fullName: `Teste Biblioteca ${stamp}`, birthDate: "1995-05-05", email: `bib.${stamp}@exemplo.dev`, mobile: "21987650000", cpf: cpf(stamp + "7"), sex: "M" } })).json();
  const plano = await (await page.request.post(`/api/v1/patients/${pac.id}/plans`, { data: { name: "Plano teste" } })).json();
  const rec = await (await page.request.post("/api/v1/recipes", { data: { name: `Bolo ${stamp}`, yieldGrams: 100, portionGrams: 50, portionLabel: "fatia", ingredients: [{ foodId: (await (await page.request.get("/api/v1/foods?q=banana%20prata")).json())[0].id, quantity: 100, unit: "g" }] } })).json();
  await page.goto(`/pacientes/${pac.id}/dieta/${plano.id}`);
  // Topo: carregar cardápio salvo; a biblioteca (refeições e receitas) fica dentro de "Editar refeição"
  await page.getByLabel("Carregar cardápio salvo").selectOption({ label: cardapio });
  const slot = page.locator('[data-testid="slot"]').filter({ hasText: "Banana" });
  await expect(slot).toBeVisible();
  await slot.first().getByRole("button", { name: "Editar" }).first().click();
  const ref = page.getByTestId("refeicao-plano");
  await ref.getByRole("button", { name: "Minha biblioteca" }).click();
  await ref.getByRole("tab", { name: "Receitas" }).click();
  await ref.locator(`[data-testid="biblioteca-receita"][data-name="${rec.name}"]`).getByRole("button", { name: "Adicionar" }).click();
  await ref.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.locator('[data-testid="slot"]').filter({ hasText: rec.name })).toBeVisible();
});
