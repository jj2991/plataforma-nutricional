/** Alimentos › Refeições com "Descrição para o paciente" e Plano alimentar › "Adicionar refeição" (fluxo do Roni no Dietbox). */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test } from "@playwright/test";

const cpf = (seed: string) => {
  const d = seed.padStart(9, "1").slice(-9).split("").map(Number);
  const dv = (arr: number[]) => { const s = arr.reduce((a, n, i) => a + n * (arr.length + 1 - i), 0) % 11; return s < 2 ? 0 : 11 - s; };
  d.push(dv(d)); d.push(dv(d));
  return d.join("");
};

test("refeição com opções escritas vai para o plano e o paciente lê a descrição", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/entrar");
  await page.getByLabel("Paciente").fill(NUTRI_USER);
  await page.getByLabel("Senha").fill(NUTRI_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
  const stamp = String(Date.now()).slice(-6);
  const nome = `Colação ${stamp}`;
  const opcoes = "Batata inglesa (50 g) OU Batata doce (30 g) OU Aipim (20 g)";

  // 1. Alimentos › Refeições: montar no popup, com a descrição para o paciente
  await page.goto("/alimentos");
  await expect(page.getByRole("tab", { name: "Refeições" })).toHaveAttribute("aria-selected", "true");
  for (const aba of ["Cardápios", "Receitas", "Alimentos", "Refeições"]) await page.getByRole("tab", { name: aba }).click();
  await page.getByRole("button", { name: "Nova refeição" }).click();
  const pop = page.getByTestId("refeicao-popup");
  await pop.getByLabel("Descrição da refeição").fill(nome);
  await pop.getByLabel("Tipo").selectOption({ label: "Lanche da manhã" });
  await pop.getByRole("button", { name: "Adicionar alimento" }).click();
  const af = page.getByTestId("adicionar-alimento");
  await af.getByLabel("Lista de alimentos").fill("batata inglesa cozida");
  await af.getByRole("option", { name: /^Batata, inglesa, cozida/ }).first().click();
  await af.getByLabel("Quantidade", { exact: true }).fill("50");
  await expect(af.getByLabel("Descrição para o paciente")).toHaveValue("Batata inglesa cozida (50 gramas)");
  await af.getByLabel("Descrição para o paciente").fill(opcoes);
  await af.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(pop.getByTestId("item-row")).toContainText(opcoes);
  await expect(pop.getByTestId("total-refeicao")).toContainText("50,0 g");
  await pop.getByLabel("Observação").fill("Observação da biblioteca");
  await pop.getByRole("button", { name: "Salvar refeição" }).click();
  await expect(page.locator(`[data-testid="meal-card"][data-name="${nome}"]`)).toBeVisible();

  // 2. Paciente e plano novos; "Adicionar refeição" › Carregar refeição
  const pac = await (await page.request.post("/api/v1/patients", { data: { fullName: `Teste Refeição ${stamp}`, birthDate: "1995-05-05", email: `ref.${stamp}@exemplo.dev`, mobile: "21987650000", cpf: cpf(stamp + "3"), sex: "M" } })).json();
  const plano = await (await page.request.post(`/api/v1/patients/${pac.id}/plans`, { data: { name: "Plano teste" } })).json();
  await page.goto(`/pacientes/${pac.id}/dieta/${plano.id}`);
  await page.getByTestId("adicionar-refeicao").click();
  const pm = page.getByTestId("refeicao-plano");
  await pm.getByRole("button", { name: "Minha biblioteca" }).click(); // começa fechada (16/12)
  await pm.getByLabel("Buscar na biblioteca").fill(stamp);
  await pm.getByTestId("carregar-refeicao").getByRole("button", { name: new RegExp(nome) }).click();
  await expect(pm.getByTestId("item-row")).toContainText(opcoes);
  // 30/12: a observação da refeição salva vem junto, mesmo se já havia outra escrita; "Somar" não repete
  await expect(pm.getByLabel("Observação")).toHaveValue("Observação da biblioteca");
  await pm.getByLabel("Observação").fill("Texto de outra refeição");
  await pm.getByRole("button", { name: "Minha biblioteca" }).click();
  await pm.getByLabel("Buscar na biblioteca").fill(stamp);
  await pm.getByRole("button", { name: "Somar", exact: true }).click();
  await expect(pm.getByLabel("Observação")).toHaveValue("Texto de outra refeição\nObservação da biblioteca");
  await pm.getByRole("button", { name: "Carregar", exact: true }).click();
  await expect(pm.getByLabel("Observação")).toHaveValue("Observação da biblioteca");
  await expect(pm.getByTestId("item-row")).toHaveCount(1);
  await pm.getByRole("textbox", { name: "Horário" }).fill("10:00");
  await pm.getByLabel("Descrição", { exact: true }).fill("Colação");
  await pm.getByLabel("Observação").fill("Pode trocar entre as opções no dia a dia");
  await pm.getByRole("button", { name: "Salvar refeição" }).click();
  const slot = page.locator('[data-testid="slot"][data-slot="Colação"]');
  await expect(slot).toContainText(opcoes);
  await expect(slot).toContainText("Pode trocar entre as opções");
  await expect(page.locator('[data-testid="slot-total"][data-slot="Colação"]')).toContainText("26 kcal"); // TACO batata inglesa cozida 52 kcal/100 g

  // 3. Editar a refeição do plano: muda a quantidade e a soma acompanha
  // 30/12: clicar no alimento abre a refeição já com a edição daquele alimento
  await slot.getByTestId("plan-item").getByText(opcoes).click();
  await expect(pm).toBeVisible();
  await expect(af.getByLabel("Descrição para o paciente")).toHaveValue(opcoes);
  await af.getByLabel("Quantidade", { exact: true }).fill("100");
  await af.getByRole("button", { name: "Salvar", exact: true }).click();
  await pm.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.locator('[data-testid="slot-total"][data-slot="Colação"]')).toContainText("52 kcal");
  type Slot = { label: string; time: string; notes: string; options: { items: { note: string; quantity: number }[] }[] };
  const colacao = async () => { const r = await (await page.request.get(`/api/v1/plans/${plano.id}`)).json(); return { plan: r, slot: (r.draft.days[0]?.slots ?? []).find((s: Slot) => s.label === "Colação") as Slot | undefined }; };
  await expect.poll(async () => (await colacao()).slot?.options[0]?.items[0]?.quantity, { timeout: 15_000 }).toBe(100);
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "salvo", { timeout: 15_000 });
  const { plan: salvo, slot: sl } = await colacao();
  if (!sl) throw new Error("Colação não salva");
  expect(sl.time).toBe("10:00");
  expect(sl.notes).toContain("Pode trocar");
  expect(sl.options[0].items[0].note).toBe(opcoes);
  expect(sl.options[0].items[0].quantity).toBe(100);

  // 4. Publicado: o paciente lê o texto com as opções e a observação
  const d = salvo;
  const pub = await page.request.post(`/api/v1/plans/${plano.id}/publish`, { data: { idempotencyKey: `t${stamp}`, expectedRevision: d.draftRevision } });
  expect(pub.ok()).toBe(true);
  await page.goto(`/pacientes/${pac.id}/como-paciente`);
  await page.getByRole("button", { name: "Dieta", exact: true }).click();
  const sp = page.locator('[data-testid="slot-paciente"][data-slot="Colação"]');
  await sp.locator("button").first().click(); // refeição fechada: abre ao clicar
  await expect(sp).toContainText(opcoes);
  await expect(sp.getByTestId("obs-refeicao")).toContainText("Pode trocar");
});
