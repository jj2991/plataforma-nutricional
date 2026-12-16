/** Paciente de demonstração: evolução em 3 consultas, protocolos de dobras, gasto energético e "ver como paciente". */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";

/** Os registros das linhas do tempo começam fechados: abre o item clicando no cabeçalho. */
async function abrir(item: import("@playwright/test").Locator) {
  const b = item.locator("button[aria-expanded]").first();
  if ((await b.getAttribute("aria-expanded")) === "false") await b.click();
}


async function login(page: Page, email: string, pw: string) {
  await page.goto("/entrar");
  await page.getByLabel("Paciente").fill(email);
  await page.getByLabel("Senha").fill(pw);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}
async function abrirLucas(page: Page, aba: string) {
  await page.goto("/pacientes");
  const href = await page.getByRole("link", { name: /Lucas Martins/ }).first().getAttribute("href");
  await page.goto(`${href}?aba=${aba}`);
  return href!;
}

test("evolução, protocolos e gasto energético do paciente de demonstração", async ({ page }) => {
  await login(page, NUTRI_USER, NUTRI_PASSWORD);
  await abrirLucas(page, "avaliacao");
  await page.getByRole("button", { name: "Nova avaliação" }).click();
  const graficos = page.getByTestId("graficos-evolucao");
  await expect(graficos.getByText("Peso")).toBeVisible();
  await expect(graficos.getByText("-6,0 kg")).toBeVisible(); // 92,0 → 86,0
  await expect(graficos.getByText("% de gordura")).toBeVisible();
  await expect(graficos.getByText("-7,3 %")).toBeVisible(); // 22,6 → 15,3 (JP7)
  await expect(graficos.getByText("Massa gorda")).toBeVisible();
  const quadro = page.getByTestId("quadro-evolucao");
  await expect(quadro.getByRole("row", { name: /^Abdômen/ })).toContainText("-11,0");
  await expect(quadro.getByRole("row", { name: /^Soma de dobras/ })).toContainText("-56,0");

  // Altura vem da última avaliação, em metros com vírgula
  await expect(page.getByLabel("Altura (m)")).toHaveValue("1,78");
  // As 9 dobras ficam sempre visíveis; a fórmula destaca as que usa
  await page.getByLabel("Fórmula utilizada").selectOption("PETROSKI4");
  for (const k of ["Bíceps", "Abdominal", "Tríceps", "Supra-ilíaca", "Axilar média", "Subescapular", "Tórax", "Coxa", "Panturrilha medial"]) await expect(page.getByLabel(k, { exact: true })).toBeVisible();
  for (const [k, v] of [["Subescapular", "15"], ["Tríceps", "10"], ["Supra-ilíaca", "20"], ["Panturrilha medial", "8"]]) await page.getByLabel(k, { exact: true }).fill(v);
  await page.getByLabel("Peso (kg)").fill("86");
  const res = page.getByTestId("avaliacao-form").getByTestId("resultado-composicao");
  await expect(res.getByTestId("res-soma")).toContainText("53,0 mm");
  await expect(res.getByTestId("res-pct-mg")).toContainText("%");
  await expect(res.getByTestId("res-kg-mm")).toContainText("kg");
  await expect(res.getByTestId("res-imc")).not.toContainText("—");
  await expect(page.getByTestId("imc-peso-ideal")).toContainText("27,1"); // 86 / 1,78²
  // Weltman usa abdômen e peso
  await page.getByLabel("Fórmula utilizada").selectOption("WELTMAN");
  await page.getByLabel("Abdômen", { exact: true }).fill("90");
  // homem: 0,31457·90 − 0,10969·86 + 10,8336 = 29,7
  await expect(res.getByTestId("res-pct-mg")).toContainText("29,7%");
  await expect(page.getByRole("heading", { name: /Fotos/ })).toHaveCount(0);

  await page.getByRole("button", { name: "Gasto energético", exact: true }).click();
  await page.getByRole("button", { name: "Novo cálculo" }).click();
  await expect(page.getByLabel("Peso atual (kg)")).toHaveValue("86");
  await expect(page.getByLabel("Altura (m)")).toHaveValue("1,78");
  await expect(page.getByRole("radio", { name: "Calcular por fórmula" })).toHaveAttribute("aria-checked", "true"); // começa na fórmula
  await expect(page.getByLabel("Valor de Proteínas")).toHaveCount(0); // macros só na meta manual
  await page.getByLabel("Fórmula", { exact: true }).selectOption("mifflin_st_jeor");
  await page.getByText("Pouca", { exact: true }).click();
  // Mifflin, homem 33 anos, 86 kg, 178 cm: 10·86 + 6,25·178 − 5·33 + 5 = 1812,5 → × 1,375 = 2492,2
  await expect(page.getByTestId("resultado-energia")).toContainText("1.813 kcal");
  await expect(page.getByTestId("get")).toHaveText("2.492 kcal");
  await page.getByLabel("Fórmula", { exact: true }).selectOption("eer_iom_2023");
  await expect(page.getByTestId("resultado-energia")).toContainText("—");
  // Vírgula decimal: "2,5" g/kg não pode virar "25" nem perder a vírgula
  await page.getByRole("radio", { name: "Cálculo manual" }).click();
  const prot = page.getByLabel("Valor de Proteínas");
  await expect(prot).not.toHaveValue("");
  await prot.selectText();
  await prot.pressSequentially("2,5");
  await expect(prot).toHaveValue("2,5");
  await expect(page.getByTestId("resolved-protein_g")).toContainText("2,50 g/kg");
});

test("resumo com anamnese, avaliação, gasto energético e plano por data", async ({ page }) => {
  await login(page, NUTRI_USER, NUTRI_PASSWORD);
  await abrirLucas(page, "consultas");
  await expect(page.getByRole("button", { name: "Resumo", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Consultas", exact: true })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Diário" })).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Nova consulta" })).toHaveCount(0);
  const consultas = page.getByTestId("consulta");
  await expect(consultas).toHaveCount(3);
  // Tudo começa fechado (a mais recente no topo); ao abrir, vem tudo junto
  const ultima = consultas.first();
  await expect(ultima.getByTestId("secao-resumo")).toHaveCount(0);
  await abrir(ultima);
  await expect(ultima.getByText("Retorno 2").first()).toBeVisible();
  await expect(ultima.getByTestId("secao-resumo")).toContainText("−6 kg desde o início");
  await expect(ultima.getByTestId("secao-anamnese")).toContainText("whey no pós-treino");
  await expect(ultima.getByTestId("secao-avaliacao")).toContainText("86");
  await expect(ultima.getByTestId("secao-avaliacao").getByTestId("rs-pct-mg")).not.toContainText("—");
  await expect(ultima.getByTestId("secao-avaliacao").getByTestId("rs-soma")).toBeVisible();
  await expect(ultima.getByTestId("secao-meta")).toContainText("2.292");
  await expect(ultima.getByTestId("secao-meta").getByTestId("rs-formula")).not.toHaveText("");
  await expect(ultima.getByTestId("secao-dieta").getByTestId("rs-plano-dia").first()).toContainText("Proteína");
  await expect(ultima.getByTestId("secao-dieta")).toContainText("versão 3");
  // A primeira consulta abre ao clicar
  const primeira = consultas.last();
  await expect(primeira.getByTestId("secao-dieta")).toHaveCount(0);
  await primeira.getByRole("button", { name: /Consulta inicial/ }).click();
  await expect(primeira.getByTestId("secao-dieta")).toContainText("versão 1");
  await expect(primeira.getByTestId("secao-anamnese")).toContainText("Reduzir gordura corporal");
  // Cada aba tem a sua linha do tempo
  await page.getByRole("button", { name: "Anamnese", exact: true }).click();
  await expect(page.getByTestId("linha-anamnese").getByTestId("item-linha-do-tempo")).toHaveCount(2);
  await page.getByRole("button", { name: "Gasto energético", exact: true }).click();
  await expect(page.getByTestId("linha-metas").getByTestId("item-linha-do-tempo")).toHaveCount(3);
  await page.getByRole("button", { name: "Plano alimentar", exact: true }).click();
  await expect(page.getByTestId("linha-planos").getByTestId("plano")).toHaveCount(1); // um cartão por plano
  await expect(page.getByTestId("linha-planos").getByTestId("plano")).toContainText("versão 3");
});

test("ver como paciente mostra a mesma tela do app", async ({ page, browser }) => {
  await login(page, NUTRI_USER, NUTRI_PASSWORD);
  const href = await abrirLucas(page, "consultas");
  await page.getByTestId("ver-como-paciente").click();
  await page.waitForURL(`**${href}/como-paciente`);
  const moldura = page.getByTestId("moldura-paciente");
  await expect(moldura.getByText("Olá, Lucas")).toBeVisible();
  await moldura.getByRole("button", { name: "Dieta", exact: true }).click();
  await expect(moldura.getByText("Pré-treino").first()).toBeVisible();
  await expect(moldura.getByRole("button", { name: "+200 ml" })).toHaveCount(0); // aba Hoje fechada
  // O próprio paciente vê o mesmo plano vigente (v3)
  const ctx = await browser.newContext();
  const p2 = await ctx.newPage();
  await login(p2, "paciente@porcao.dev", "11144477735");
  await p2.getByRole("button", { name: "Dieta", exact: true }).click();
  await expect(p2.getByText("Minha dieta")).toBeVisible();
  await expect(p2.getByText("Pré-treino").first()).toBeVisible();
  await ctx.close();
});

test("antes e depois no topo: primeira e última foto", async ({ page, browser }) => {
  await login(page, NUTRI_USER, NUTRI_PASSWORD);
  await abrirLucas(page, "consultas");
  const card = page.getByTestId("antes-depois");
  await expect(card).toBeVisible();
  await expect(card.getByText("6 meses de acompanhamento")).toBeVisible();
  await expect(card.getByTestId("delta-peso")).toHaveText("-6 kg");
  await expect(card.getByTestId("delta-gordura")).toHaveText("-7,3 p.p. gordura");
  const imgs = card.locator("img");
  await expect(imgs).toHaveCount(2);
  for (const i of await imgs.all()) expect(await i.evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0)).toBe(true);
});

test("app do paciente: Início, Dieta, Avaliações e Seu nutri, somente visualização", async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 860 } });
  const p = await ctx.newPage();
  // Senha = CPF, com ou sem pontuação; senha antiga não vale mais
  const ruim = await p.request.post("/api/v1/auth/login", { data: { email: "paciente@porcao.dev", password: "porcao123" } });
  expect(ruim.status()).toBe(401);
  const pont = await p.request.post("/api/v1/auth/login", { data: { email: "PACIENTE@porcao.dev", password: "111.444.777-35" } });
  expect(pont.status()).toBe(200);
  await login(p, "paciente@porcao.dev", "11144477735");
  for (const n of ["Início", "Dieta", "Avaliações", "Seu nutri"]) await expect(p.getByRole("button", { name: n, exact: true })).toBeVisible();
  await expect(p.getByRole("button", { name: "+200 ml" })).toHaveCount(0);
  // Início: resumo da dieta com a próxima refeição e a última avaliação
  await expect(p.getByTestId("resumo-dieta")).toHaveCount(0); // só a próxima refeição, com setas
  const nome = await p.getByTestId("refeicao-nome").textContent();
  await p.getByTestId("refeicao-seguinte").click();
  await expect(p.getByTestId("refeicao-nome")).not.toHaveText(nome!);
  await p.getByTestId("refeicao-anterior").click();
  await expect(p.getByTestId("refeicao-nome")).toHaveText(nome!);
  await expect(p.getByTestId("ultima-avaliacao")).toContainText("Peso");
  await expect(p.getByTestId("previsao-retorno")).toBeVisible(); // previsão da próxima consulta
  // Comparação breve: Última, Duas últimas, Três últimas, Primeira e última
  const breve = p.getByTestId("comparacao-breve");
  await expect(p.getByTestId("resumo-ultima").locator("> div")).toHaveCount(6); // começa na última, com 6 caixas
  await p.getByRole("button", { name: "Três últimas" }).click();
  await expect(breve.locator("thead th")).toHaveCount(5);
  await p.getByRole("button", { name: "Primeira e última" }).click();
  await expect(breve).toContainText("-6,0"); // peso 92,0 → 86,0
  // Dieta: refeições fechadas, abrem ao clicar
  await p.getByTestId("aba-dieta").click();
  await expect(p.getByTestId("slot-aberto")).toHaveCount(0);
  await p.getByTestId("slot-paciente").first().locator("button").click();
  await expect(p.getByTestId("slot-aberto")).toHaveCount(1);
  const dpdf = await p.request.get((await p.getByTestId("dieta-salvar-pdf").getAttribute("href"))!);
  expect(dpdf.headers()["content-type"]).toContain("application/pdf");
  await expect(p.getByTestId("dieta-enviar-pdf")).toBeVisible();
  // Avaliações: todas por data, abrem ao clicar, PDF de cada uma e comparador
  await p.getByTestId("aba-avaliacoes").click();
  await expect(p.getByTestId("avaliacao-item")).toHaveCount(3);
  await p.getByTestId("avaliacao-item").first().locator("button").first().click();
  await expect(p.getByTestId("avaliacao-medidas")).toContainText("Peso");
  const apdf = await p.request.get((await p.getByTestId("avaliacao-pdf").getAttribute("href"))!);
  expect(apdf.status()).toBe(200);
  expect(apdf.headers()["content-type"]).toContain("application/pdf");
  const comp = p.getByTestId("comparador");
  await comp.locator("button").first().click();
  await comp.getByRole("button", { name: "Primeira e última" }).click();
  await expect(comp.getByTestId("quadro-comparador")).toContainText("Diferença");
  await expect(comp.getByTestId("comparador-whats")).toHaveCount(0);
  const cpdf = await p.request.get((await comp.getByTestId("comparador-salvar-pdf").getAttribute("href"))!);
  expect(cpdf.status()).toBe(200);
  // Seu nutri: sem CPF
  await p.getByTestId("aba-nutri").click();
  await expect(p.getByTestId("seu-nutri")).toBeVisible();
  await expect(p.getByTestId("seu-nutri")).not.toContainText("CPF");
  // Gravações pelo login de paciente são recusadas
  const r = await p.request.post("/api/v1/patients/x/water", { data: { ml: 200 } });
  expect(r.status()).toBe(403);
  await ctx.close();
});
