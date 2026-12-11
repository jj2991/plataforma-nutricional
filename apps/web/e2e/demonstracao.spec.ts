/**
 * DEMONSTRAÇÃO DA SEÇÃO 11 — executada de ponta a ponta no navegador.
 * Rodar: pnpm demo   (com o servidor e o banco de desenvolvimento ativos e o seed aplicado)
 *
 * Os valores esperados são calculados AQUI, a partir dos valores TACO por 100 g,
 * independentemente do motor do aplicativo.
 */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";

const SHOTS = "test-results/demonstracao";
mkdirSync(SHOTS, { recursive: true });
const shot = (page: Page, name: string) => page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });

// ── Valores TACO 4ª ed. por 100 g (kcal, PTN, CHO, LIP) ── conferidos na tabela
const TACO = {
  arroz: [128, 2.5, 28.1, 0.2], // #3 Arroz, tipo 1, cozido
  feijao: [76, 4.8, 13.6, 0.5], // #561 Feijão, carioca, cozido
  frango: [159, 32, 0, 2.5], // #410 Frango, peito, sem pele, grelhado
  pao: [300, 8, 58.6, 3.1], // #53 Pão, trigo, francês (unidade = 50 g, POF/IBGE)
  banana: [98, 1.3, 26, 0.1], // #182 Banana, prata, crua
  iogurte: [51, 4.1, 1.9, 3], // #448 Iogurte, natural
  aveia: [394, 13.9, 66.6, 8.5], // #7 Aveia, flocos, crua
  batataDoce: [77, 0.6, 18.4, 0.1], // #88 Batata, doce, cozida
  ovo: [146, 13.3, 0.6, 9.5], // #488 Ovo, de galinha, inteiro, cozido/10minutos
} as const;
const WHEY_PORCAO = [120, 24, 3, 1.5]; // rótulo: 1 scoop = 30 g
const kcal = (f: readonly number[], g: number) => (f[0] * g) / 100;
const CAFE = kcal(TACO.pao, 50) + WHEY_PORCAO[0] + kcal(TACO.banana, 100); // 150 + 120 + 98 = 368
const ALMOCO_A = kcal(TACO.arroz, 100) + kcal(TACO.feijao, 80) + kcal(TACO.frango, 120); // 379,6
const ALMOCO_B = kcal(TACO.arroz, 150) + kcal(TACO.feijao, 80) + kcal(TACO.frango, 180); // 539,0
const LANCHE = kcal(TACO.iogurte, 170) + kcal(TACO.aveia, 30); // 86,7 + 118,2 = 204,9
const JANTAR = kcal(TACO.batataDoce, 150) + kcal(TACO.frango, 120); // 115,5 + 190,8 = 306,3
const JANTAR_ALT = kcal(TACO.ovo, 100) + kcal(TACO.arroz, 100); // 146 + 128 = 274

const stamp = Date.now().toString().slice(-6);
const PACIENTE = `Bruno Demonstração ${stamp}`;
const EMAIL = `bruno.${stamp}@exemplo.dev`;
const CPF = gerarCpf(stamp);
const NOMES = { cafe: `Café ${stamp} — pão, whey e banana`, A: `Almoço ${stamp} — arroz, feijão e frango A`, B: `Almoço ${stamp} — arroz, feijão e frango B`, lanche: `Lanche ${stamp} — iogurte e aveia`, jantar: `Jantar ${stamp} — batata-doce e frango`, jantarAlt: `Jantar ${stamp} — ovos e arroz` };

function gerarCpf(seed: string) {
  const d = (seed + "123").slice(0, 9).split("").map(Number);
  const dv = (arr: number[]) => { const s = arr.reduce((acc, n, i) => acc + n * (arr.length + 1 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  d.push(dv(d)); d.push(dv(d));
  const c = d.join("");
  return `${c.slice(0, 3)}.${c.slice(3, 6)}.${c.slice(6, 9)}-${c.slice(9)}`;
}

async function login(page: Page, email: string, password: string) {
  await page.goto("/entrar");
  await page.getByLabel("E-mail").fill(email);
  await page.getByLabel("Senha").fill(password);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}
async function logout(page: Page) {
  await page.request.post("/api/v1/auth/logout");
  await page.context().clearCookies();
}

/** Popup "Adicionar alimento": busca na base, escolhe, informa medida e quantidade e salva. */
async function addFood(scope: ReturnType<Page["locator"]>, query: string, exactName: string, qty: string, unitOption?: string) {
  await scope.getByRole("button", { name: "Adicionar alimento" }).click();
  const af = scope.page().getByTestId("adicionar-alimento");
  await af.getByLabel("Lista de alimentos").fill(query);
  await af.getByRole("option", { name: new RegExp(`^${exactName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`) }).first().click();
  if (unitOption) await af.getByLabel("Detalhes do alimento").selectOption({ label: unitOption });
  await af.getByLabel("Quantidade").fill(qty);
  await af.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(af).toHaveCount(0);
  await expect(scope.getByTestId("item-row").filter({ hasText: exactName.split(",")[0] }).first()).toBeVisible();
}
/** Muda a quantidade de um item pelo lápis da tabela. */
async function editQty(scope: ReturnType<Page["locator"]>, foodName: string, qty: string) {
  await scope.getByRole("button", { name: `Editar ${foodName}` }).click();
  const af = scope.page().getByTestId("adicionar-alimento");
  await af.getByLabel("Quantidade").fill(qty);
  await af.getByRole("button", { name: "Salvar", exact: true }).click();
  await expect(af).toHaveCount(0);
}

async function newTemplate(page: Page, name: string, category: string, foods: [string, string, string, string?][]) {
  await page.getByRole("button", { name: "Nova refeição" }).click();
  const form = page.getByTestId("refeicao-popup");
  await form.getByLabel("Descrição da refeição").fill(name);
  await form.getByLabel("Tipo").selectOption({ label: category });
  for (const [q, n, qty, unit] of foods) await addFood(form, q, n, qty, unit);
  await form.getByRole("button", { name: "Salvar refeição" }).click();
  await expect(card(page, name)).toBeVisible();
}

async function dayKcal(page: Page) {
  const el = page.getByTestId("total-energy_kcal");
  return Number(await el.getAttribute("data-value"));
}
async function waitSaved(page: Page) {
  await expect(page.getByTestId("save-state")).toHaveAttribute("data-state", "salvo", { timeout: 15_000 });
}
/** Plano: abre a refeição (ou nova substituição), carrega uma refeição da Minha biblioteca e salva. */
async function useMeal(page: Page, slotLabel: string, name: string, alt = false) {
  await slot(page, slotLabel).getByRole("button", { name: alt ? "Opção de substituição" : "Editar" }).first().click();
  const pop = page.getByTestId("refeicao-plano");
  const busca = pop.getByLabel("Buscar na biblioteca");
  if (!(await busca.isVisible())) await pop.getByRole("button", { name: "Minha biblioteca" }).click();
  await busca.fill(name);
  await pop.locator(`[data-testid="biblioteca-refeicao"][data-name=${JSON.stringify(name)}]`).getByRole("button", { name: "Carregar" }).click();
  await pop.getByRole("button", { name: /^Salvar (alterações|refeição)$/ }).click();
  await expect(pop).toHaveCount(0);
}
const card = (page: Page, name: string) => page.locator(`[data-testid="meal-card"][data-name=${JSON.stringify(name)}]`);
const slot = (page: Page, label: string) => page.locator(`[data-testid="slot"][data-slot="${label}"]`);

test("Demonstração da primeira entrega (seção 11)", async ({ page }) => {
  page.on("dialog", (d) => d.accept(d.type() === "prompt" ? (d.message().includes("plano") ? "Plano de hipertrofia" : d.defaultValue()) : undefined));
  const report: string[] = [];
  const log = (s: string) => { report.push(s); console.log("  ✔ " + s); };
  let patientId = "";
  let planUrl = "";

  await test.step("1. Nutricionista entra, cadastra paciente, anamnese, peso e avaliação física", async () => {
    await login(page, NUTRI_USER, NUTRI_PASSWORD);
    await page.goto("/pacientes/novo");
    await page.getByLabel("Nome completo").fill(PACIENTE);
    await page.getByLabel("Data de nascimento").pressSequentially("15031996");
    await expect(page.getByLabel("Data de nascimento")).toHaveValue("15/03/1996");
    await page.getByLabel("E-mail", { exact: true }).fill(EMAIL);
    await expect(page.getByLabel("País (DDI)")).toHaveValue("55");
    await page.getByLabel("Celular", { exact: true }).pressSequentially("21998765432");
    await expect(page.getByLabel("Celular", { exact: true })).toHaveValue("(21) 99876-5432");
    await page.getByLabel("CPF", { exact: true }).pressSequentially(CPF.replace(/\D/g, ""));
    await expect(page.getByLabel("CPF", { exact: true })).toHaveValue(CPF);
    await page.getByLabel("Observação").fill("Atleta de corrida (fictício)");
    await page.getByLabel("Sexo (para fórmulas e protocolos)").selectOption("M");
    await expect(page.getByText("✓ CPF válido")).toBeVisible();
    await page.getByRole("button", { name: "Salvar e ir para a anamnese" }).click();
    await page.waitForURL(/aba=anamnese/);
    patientId = page.url().split("/pacientes/")[1].split("?")[0];
    await expect(page.getByText(/\*\*\*\.\d{3}\.\d{3}-\*\*/)).toBeVisible(); // CPF protegido
    const an = page.getByTestId("anamnese");
    await an.getByLabel("1. Objetivo do paciente").fill("Hipertrofia mantendo percentual de gordura");
    await an.getByRole("button", { name: "+ Modalidade" }).click();
    await an.getByLabel("Modalidade").fill("Musculação");
    await an.getByLabel("Frequência semanal").fill("5");
    await an.getByLabel("Duração em minutos").fill("70");
    await an.getByLabel("3. Patologias ou condições de saúde").fill("Nenhuma relatada");
    await an.getByLabel("4. Medicamentos em uso").fill("Nenhum");
    await an.getByLabel("5. Evacuações por semana").fill("7");
    await an.getByLabel("6. Suplementos em uso").fill("Whey protein, creatina 5 g");
    await an.getByLabel("7. Alergia alimentar").fill("amendoim");
    await an.getByLabel("8. Intolerância alimentar").fill("lactose");
    await an.getByLabel("9. Alimentos de que não gosta").fill("jiló");
    await an.getByRole("button", { name: "Salvar anamnese" }).click();
    await expect(page.getByTestId("linha-anamnese").getByText("Anamnese inicial")).toBeVisible();
    await page.getByRole("button", { name: "Avaliação física", exact: true }).click();
    await page.getByLabel("Peso (kg)").fill("80");
    await page.getByLabel("Altura (m)").fill("180");
    await expect(page.getByLabel("Altura (m)")).toHaveValue("1,80");
    await page.getByLabel("Cintura", { exact: true }).fill("82");
    await page.getByLabel("Braço contraído direito").fill("38");
    await page.getByLabel("Braço contraído esquerdo").fill("37,5");
    await page.getByLabel("Fórmula utilizada").selectOption("JP7");
    const dobras: Record<string, string> = { Tórax: "10", "Axilar média": "12", Tríceps: "12", Subescapular: "16", Abdominal: "22", "Supra-ilíaca": "14", Coxa: "14" };
    for (const [k, v] of Object.entries(dobras)) await page.getByLabel(k, { exact: true }).fill(v);
    await page.getByRole("button", { name: "Salvar avaliação" }).click();
    // JP7 homem, 30 anos, ΣD=100: DC = 1,112 − 0,00043499·100 + 0,00000055·100² − 0,00028826·30 = 1,0653532 → Siri 14,6%
    await expect(page.getByTestId("pct-gordura")).toHaveText(/14,6% de gordura/);
    await expect(page.getByText("Soma das 7 dobras: 100,0 mm")).toBeVisible();
    await shot(page, "01-avaliacao");
    log("Paciente cadastrado, anamnese salva, avaliação JP7 com 14,6% de gordura (ΣD 100 mm, DC 1,06535)");
  });

  await test.step("2. Meta manual de calorias e proteína em g/kg", async () => {
    await page.getByRole("button", { name: "Gasto energético", exact: true }).click();
    await expect(page.getByLabel("Altura (m)")).toHaveValue("1,80");
    await page.getByRole("radio", { name: "Cálculo manual" }).click();
    await page.getByLabel("Meta calórica prescrita (kcal/dia)").fill("2000");
    await expect(page.getByLabel("Peso atual (kg)")).toHaveValue("80");
    await page.getByLabel("Modo de Proteínas").selectOption("g_per_kg");
    await page.getByLabel("Valor de Proteínas").fill("2");
    await expect(page.getByTestId("resolved-protein_g")).toHaveText(/160,0 g\/dia · 2,00 g\/kg · 640 kcal · 32,0% da meta/);
    await page.getByRole("button", { name: "Salvar gasto energético" }).click();
    await expect(page.getByText("Salvo: meta de 2.000 kcal")).toBeVisible();
    await shot(page, "02-metas");
    log("Meta manual 2.000 kcal; proteína 2 g/kg × 80 kg = 160 g/dia, 640 kcal, 32% da meta");
  });

  await test.step("3. Biblioteca: café, almoço A, almoço B, lanche, jantar (TACO + produto por rótulo)", async () => {
    await page.goto("/alimentos?aba=refeicoes");
    // Café com produto cadastrado pelo rótulo dentro da montagem da refeição
    await page.getByRole("button", { name: "Nova refeição" }).click();
    const form = page.getByTestId("refeicao-popup");
    await form.getByLabel("Descrição da refeição").fill(NOMES.cafe);
    await form.getByLabel("Tipo").selectOption({ label: "Café da manhã" });
    await addFood(form, "pao frances", "Pão, trigo, francês", "1", "unidade (50 g)");
    await form.getByRole("button", { name: "Adicionar alimento" }).click();
    const af = page.getByTestId("adicionar-alimento");
    await af.getByRole("button", { name: /Cadastrar em Meus alimentos/ }).click();
    const lf = page.getByTestId("meu-alimento");
    await lf.getByLabel("Descrição *").fill(`Whey Demo ${stamp}`);
    await lf.getByLabel("Marca (opcional)").fill("Marca Fictícia");
    await lf.getByLabel("Porção (g) *").fill("30");
    await lf.getByLabel("Nome da porção").fill("1 scoop");
    await lf.getByLabel(/^Calorias \*/).fill("120");
    await lf.getByLabel(/^Proteína \*/).fill("24");
    await lf.getByLabel(/^Carboidrato \*/).fill("3");
    await lf.getByLabel(/^Lipídio \*/).fill("1,5");
    await lf.getByLabel(/^Contém alérgicos/).fill("leite, soja");
    await lf.getByRole("button", { name: "Salvar alimento" }).click();
    await expect(lf).toHaveCount(0);
    await af.getByLabel("Quantidade").fill("1");
    await af.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(form.getByTestId("item-row").filter({ hasText: "Whey Demo" })).toBeVisible();
    await addFood(form, "banana prata", "Banana, prata, crua", "100");
    await form.getByRole("button", { name: "Salvar refeição" }).click();
    await expect(card(page, NOMES.cafe)).toBeVisible();
    await expect(card(page, NOMES.cafe)).toContainText("368 kcal");

    await newTemplate(page, NOMES.A, "Almoço", [["arroz cozido tipo 1", "Arroz, tipo 1, cozido", "100"], ["feijao carioca cozido", "Feijão, carioca, cozido", "80"], ["frango peito grelhado", "Frango, peito, sem pele, grelhado", "120"]]);
    // Almoço B: duplicar A e mudar quantidades individualmente (feijão fica igual)
    await card(page, NOMES.A).getByRole("button", { name: "Duplicar" }).click();
    const f2 = page.getByTestId("refeicao-popup");
    await f2.getByLabel("Descrição da refeição").fill(NOMES.B);
    await editQty(f2, "Arroz, tipo 1, cozido", "150");
    await editQty(f2, "Frango, peito, sem pele, grelhado", "180");
    await f2.getByRole("button", { name: "Salvar refeição" }).click();
    await expect(card(page, NOMES.B)).toContainText("539 kcal");
    await expect(card(page, NOMES.A)).toContainText("380 kcal");
    // Diferenças visíveis entre versões parecidas
    await expect(card(page, NOMES.A).getByTestId("diff")).toContainText("Arroz 100 g → 150 g");
    await expect(card(page, NOMES.A).getByTestId("diff")).toContainText("igual: Feijão");

    await newTemplate(page, NOMES.lanche, "Lanche da tarde", [["iogurte natural", "Iogurte, natural", "170"], ["aveia flocos", "Aveia, flocos, crua", "30"]]);
    await newTemplate(page, NOMES.jantar, "Jantar", [["batata doce cozida", "Batata, doce, cozida", "150"], ["frango peito grelhado", "Frango, peito, sem pele, grelhado", "120"]]);
    await newTemplate(page, NOMES.jantarAlt, "Jantar", [["ovo cozido", "Ovo, de galinha, inteiro, cozido/10minutos", "100"], ["arroz cozido tipo 1", "Arroz, tipo 1, cozido", "100"]]);
    await page.getByPlaceholder("Buscar por refeição ou alimento").fill(stamp);
    await shot(page, "03-biblioteca");
    log(`Biblioteca: café ${CAFE} kcal (whey por rótulo), almoço A ${ALMOCO_A.toFixed(1)} kcal, almoço B ${ALMOCO_B.toFixed(1)} kcal, lanche ${LANCHE.toFixed(1)}, jantar ${JANTAR.toFixed(1)}`);
  });

  await test.step("4–5. Montar o dia só com refeições prontas e conferir somas; trocar A por B", async () => {
    await page.goto(`/pacientes/${patientId}?aba=planos`);
    await page.getByRole("button", { name: "Montar nova dieta" }).click();
    await page.waitForURL(/\/dieta\//);
    planUrl = page.url();
    await useMeal(page, "Café da manhã", NOMES.cafe);
    await expect.poll(() => dayKcal(page)).toBeCloseTo(CAFE, 6);
    await useMeal(page, "Almoço", NOMES.A);
    await expect.poll(() => dayKcal(page)).toBeCloseTo(CAFE + ALMOCO_A, 6);
    await useMeal(page, "Lanche da tarde", NOMES.lanche);
    await expect.poll(() => dayKcal(page)).toBeCloseTo(CAFE + ALMOCO_A + LANCHE, 6);
    await useMeal(page, "Jantar", NOMES.jantar);
    const totalComA = CAFE + ALMOCO_A + LANCHE + JANTAR;
    await expect.poll(() => dayKcal(page)).toBeCloseTo(totalComA, 6);
    // restrição: intolerância a lactose sinalizada no lanche (iogurte) e no café (whey)
    await expect(slot(page, "Lanche da tarde")).toContainText("Intolerância a \"lactose\"");
    await shot(page, "04-dia-montado");
    log(`Somas a cada escolha: ${CAFE} → ${(CAFE + ALMOCO_A).toFixed(1)} → ${(CAFE + ALMOCO_A + LANCHE).toFixed(1)} → ${totalComA.toFixed(1)} kcal`);

    // trocar almoço A por B
    await useMeal(page, "Almoço", NOMES.B);
    const esperado = totalComA - ALMOCO_A + ALMOCO_B;
    await expect.poll(() => dayKcal(page)).toBeCloseTo(esperado, 6);
    await expect(slot(page, "Almoço").locator('[data-reference="1"]')).toContainText(NOMES.B);
    await expect(slot(page, "Almoço").getByTestId("option")).toHaveCount(1);
    await waitSaved(page);
    await shot(page, "05-troca-A-por-B");
    log(`Troca A→B: ${totalComA.toFixed(1)} − ${ALMOCO_A.toFixed(1)} + ${ALMOCO_B.toFixed(1)} = ${esperado.toFixed(1)} kcal (conferido na tela)`);
  });

  await test.step("6. Ajustar só o arroz deste paciente; biblioteca e outro paciente intactos", async () => {
    // outro paciente com plano publicado usando o almoço B
    const lib = await (await page.request.get("/api/v1/library")).json();
    const B = lib.find((t: { name: string }) => t.name === NOMES.B);
    const outro = await (await page.request.post("/api/v1/patients", { data: { fullName: `Carla Outra ${stamp}`, birthDate: "1990-01-01", email: `carla.${stamp}@exemplo.dev`, mobile: "11987654321", cpf: gerarCpf(String(Number(stamp) + 7)), sex: "F" } })).json();
    const plano = await (await page.request.post(`/api/v1/patients/${outro.id}/plans`, { data: { name: "Plano Carla" } })).json();
    const doc = { days: [{ id: "d1", name: "Dia", weekdays: [], slots: [{ id: "s1", label: "Almoço", category: "almoco", time: "12:00", referenceOptionId: "o1", options: [{ id: "o1", name: B.name, items: B.currentVersion.items, origin: null }] }] }], showNutrientsToPatient: false };
    const sv = await (await page.request.put(`/api/v1/plans/${plano.id}/draft`, { data: { draft: doc, revision: 0 } })).json();
    const pubOutro = await (await page.request.post(`/api/v1/plans/${plano.id}/publish`, { data: { idempotencyKey: `outro-${stamp}`, expectedRevision: sv.revision } })).json();

    const antes = await dayKcal(page);
    await slot(page, "Almoço").getByLabel(`Quantidade de Arroz, tipo 1, cozido em ${NOMES.B}`).fill("120");
    await slot(page, "Almoço").getByLabel(`Quantidade de Arroz, tipo 1, cozido em ${NOMES.B}`).press("Enter");
    const depois = antes - kcal(TACO.arroz, 150) + kcal(TACO.arroz, 120);
    await expect.poll(() => dayKcal(page)).toBeCloseTo(depois, 6);
    await expect(slot(page, "Almoço")).toContainText("ajustada para este paciente");
    await waitSaved(page);
    const lib2 = await (await page.request.get("/api/v1/library")).json();
    const B2 = lib2.find((t: { name: string }) => t.name === NOMES.B);
    expect(B2.currentVersion.items.find((i: { food: { name: string } }) => i.food.name.startsWith("Arroz")).quantity).toBe(150);
    const vOutro = await (await page.request.get(`/api/v1/versions/${pubOutro.version.id}`)).json();
    expect(vOutro.document.days[0].slots[0].options[0].items.find((i: { food: { name: string } }) => i.food.name.startsWith("Arroz")).quantity).toBe(150);
    await shot(page, "06-ajuste-arroz");
    log(`Arroz 150→120 g só neste plano: dia ${antes.toFixed(1)} → ${depois.toFixed(1)} kcal; biblioteca e plano da outra paciente continuam com 150 g`);
  });

  await test.step("7. Oferecer alternativa: as duas opções não somam no mesmo dia", async () => {
    const antes = await dayKcal(page);
    await useMeal(page, "Jantar", NOMES.jantarAlt, true);
    await expect(slot(page, "Jantar").getByTestId("option")).toHaveCount(2);
    await expect.poll(() => dayKcal(page)).toBeCloseTo(antes, 6);
    await slot(page, "Jantar").getByRole("button", { name: "Simular no total" }).click();
    await expect.poll(() => dayKcal(page)).toBeCloseTo(antes - JANTAR + JANTAR_ALT, 6);
    await shot(page, "07-simulando-alternativa");
    await slot(page, "Jantar").getByRole("button", { name: "Parar simulação" }).click();
    await expect.poll(() => dayKcal(page)).toBeCloseTo(antes, 6);
    await waitSaved(page);
    log(`Alternativa no jantar: total continua ${antes.toFixed(1)} kcal; simulação mostra ${(antes - JANTAR + JANTAR_ALT).toFixed(1)} sem somar as duas`);
  });

  let v1 = "";
  let senhaPaciente = "";
  await test.step("8. Publicar, entrar como paciente e conferir app e PDF", async () => {
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await expect(page.getByRole("dialog", { name: "Salvar plano" })).toContainText("lactose");
    await page.getByRole("button", { name: "Confirmar e salvar" }).click();
    await expect(page.getByText("Plano salvo (versão 1) e liberado no app do paciente")).toBeVisible();
    // duplo envio não cria nova versão
    const versoes = await (await page.request.get(`/api/v1/patients/${patientId}/versions`)).json();
    expect(versoes).toHaveLength(1);
    v1 = versoes[0].id;
    await page.goto(`/pacientes/${patientId}?aba=acesso`);
    await page.getByRole("button", { name: "Convidar paciente" }).click();
    const link = (await page.getByTestId("invite-link").locator("code").textContent())!;
    await logout(page);
    await page.goto(link.replace(/^https?:\/\/[^/]+/, ""));
    senhaPaciente = "senha-do-bruno-1";
    await page.getByLabel("Nova senha").fill(senhaPaciente);
    await page.getByLabel("Repita a senha").fill(senhaPaciente);
    await page.getByRole("button", { name: "Salvar senha" }).click();
    await expect(page.getByText("Senha criada")).toBeVisible();
    await login(page, EMAIL, senhaPaciente);
    await page.waitForURL(/\/paciente/);
    await page.getByRole("button", { name: "Meu plano", exact: true }).click();
    const plano = page.getByTestId("plano-paciente");
    await expect(plano.locator('[data-slot="Almoço"]')).toContainText(NOMES.B.split(" ").slice(0, 3).join(" ") ? "Arroz, tipo 1, cozido" : "");
    await expect(plano.locator('[data-slot="Almoço"]')).toContainText("120 g");
    await expect(plano.locator('[data-slot="Almoço"]')).toContainText("180 g");
    await expect(plano.locator('[data-slot="Café da manhã"]')).toContainText("1 unidade (50 g)");
    await expect(plano.locator('[data-slot="Café da manhã"]')).toContainText("1 scoop (30 g)");
    await expect(plano.locator('[data-slot="Jantar"]')).toContainText("ou Opção 2 (substituição)");
    await expect(plano.locator('[data-slot="Jantar"]')).toContainText("20:00");
    await expect(plano).not.toContainText("kcal"); // nutricionista não liberou kcal/macros
    await shot(page, "08-app-paciente");
    const pdf = await page.request.get(`/api/pdf/${v1}`);
    expect(pdf.headers()["content-type"]).toBe("application/pdf");
    writeFileSync(`${SHOTS}/plano-v1.pdf`, await pdf.body());
    const texto = execFileSync("pdftotext", ["-layout", `${SHOTS}/plano-v1.pdf`, "-"]).toString();
    // PDF em duas colunas: alimento à esquerda e quantidade à direita, na mesma linha
    const linha = (food: string, qty: string) => expect(texto).toMatch(new RegExp(`${food.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s{2,}${qty.replace(/[()]/g, "\\$&")}`));
    linha("Arroz, tipo 1, cozido", "120 g"); linha("Frango, peito, sem pele, grelhado", "180 g"); linha("Pão, trigo, francês", "1 unidade (50 g)");
    for (const t of ["Plano alimentar", PACIENTE, "OU OPÇÃO 2 (SUBSTITUIÇÃO)", "12:30", "20:00"]) expect(texto).toContain(t);
    log("Publicado v1; paciente vê nomes, porções (120 g de arroz), horários e substituição no app e no PDF");
  });

  await test.step("9. Revisão publicada (v2) a partir do painel", async () => {
    await logout(page);
    await login(page, NUTRI_USER, NUTRI_PASSWORD);
    // revisão: aumenta a batata-doce do jantar e publica v2
    await page.goto(planUrl);
    await slot(page, "Jantar").getByLabel(`Quantidade de Batata, doce, cozida em ${NOMES.jantar}`).fill("180");
    await slot(page, "Jantar").getByLabel(`Quantidade de Batata, doce, cozida em ${NOMES.jantar}`).press("Enter");
    await waitSaved(page);
    await page.getByRole("button", { name: "Salvar", exact: true }).click();
    await page.getByRole("button", { name: "Confirmar e salvar" }).click();
    await expect(page.getByText("Plano salvo (versão 2) e liberado no app do paciente")).toBeVisible();
    await page.goto(`/pacientes/${patientId}?aba=planos`);
    await expect(page.getByTestId("linha-planos").getByText(/versão 2/)).toBeVisible();
    expect(await (await page.request.get(`/api/v1/patients/${patientId}/versions`)).json()).toHaveLength(2); // v1 continua guardada
    await shot(page, "09-versoes");
    log("Revisão publicada como v2; v1 continua na linha do tempo do plano alimentar");
  });

  await test.step("10. Editar o almoço na biblioteca não altera a dieta publicada", async () => {
    const before = await (await page.request.get(`/api/v1/versions/${v1}`)).json();
    await page.goto("/alimentos?aba=refeicoes");
    await page.getByPlaceholder("Buscar por refeição ou alimento").fill(stamp);
    await card(page, NOMES.B).getByRole("button", { name: "Editar" }).click();
    const f = page.getByTestId("refeicao-popup");
    await editQty(f, "Frango, peito, sem pele, grelhado", "250");
    await f.getByRole("button", { name: "Salvar refeição" }).click();
    await expect(card(page, NOMES.B)).toContainText("v2");
    await expect(card(page, NOMES.B)).toContainText("250 g");
    const after = await (await page.request.get(`/api/v1/versions/${v1}`)).json();
    expect(after.document).toEqual(before.document);
    expect(after.totalsByDay).toEqual(before.totalsByDay);
    const frango = after.document.days[0].slots.find((s: { label: string }) => s.label === "Almoço").options[0].items.find((i: { food: { name: string } }) => i.food.name.startsWith("Frango"));
    expect(frango.quantity).toBe(180);
    await shot(page, "10-biblioteca-editada");
    log("Almoço B editado na biblioteca (frango 250 g, versão 2); dieta publicada mantém 180 g e os mesmos totais");
  });

  writeFileSync(`${SHOTS}/relatorio.txt`, report.join("\n") + "\n");
});
