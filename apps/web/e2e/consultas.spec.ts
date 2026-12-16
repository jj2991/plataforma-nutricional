/** Resumo automático por data, editar avaliação, financeiro, apagar dia; arquivar e apagar paciente. Usa um paciente próprio. */
import { NUTRI_PASSWORD, NUTRI_USER } from "./credenciais";
import { expect, test, type Page } from "@playwright/test";

/** Os registros das linhas do tempo começam fechados: abre o item clicando no cabeçalho. */
async function abrir(item: import("@playwright/test").Locator) {
  const b = item.locator("button[aria-expanded]").first();
  if ((await b.getAttribute("aria-expanded")) === "false") await b.click();
}


const stamp = Date.now().toString().slice(-6);
function gerarCpf(seed: string) {
  const d = (seed + "987").slice(0, 9).split("").map(Number);
  const dv = (arr: number[]) => { const s = arr.reduce((acc, n, i) => acc + n * (arr.length + 1 - i), 0); const r = (s * 10) % 11; return r === 10 ? 0 : r; };
  d.push(dv(d)); d.push(dv(d));
  return d.join("");
}
async function login(page: Page) {
  await page.goto("/entrar");
  await page.getByLabel("Paciente").fill(NUTRI_USER);
  await page.getByLabel("Senha").fill(NUTRI_PASSWORD);
  await page.getByRole("button", { name: "Entrar" }).click();
  await page.waitForURL((u) => !u.pathname.startsWith("/entrar"));
}

test("resumo se monta pelas datas, editar avaliação, financeiro, apagar dia; arquivar e apagar paciente", async ({ page }) => {
  await login(page);
  const nome = `Teste Consultas ${stamp}`;
  const p = await (await page.request.post("/api/v1/patients", { data: { fullName: nome, birthDate: "1992-05-10", email: `consultas.${stamp}@exemplo.dev`, mobile: "21987650000", cpf: gerarCpf(stamp), sex: "F" } })).json();
  await page.goto(`/pacientes/${p.id}`);

  // Resumo vazio: não precisa criar consulta, ele se monta pelas datas dos registros
  await expect(page.getByRole("button", { name: "Nova consulta" })).toHaveCount(0);
  await expect(page.getByTestId("linha-do-tempo")).toContainText("se monta sozinho");

  // 1ª avaliação (20/11) feita direto na aba
  await page.getByRole("button", { name: "Avaliação física", exact: true }).click();
  const av = page.getByTestId("avaliacao-form");
  await av.getByLabel("Data", { exact: true }).fill("2026-11-20");
  await page.getByLabel("Peso (kg)").fill("61,5");
  await page.getByLabel("Fórmula utilizada").selectOption("");
  await page.getByRole("button", { name: "Salvar avaliação" }).click();
  await expect(page.getByTestId("linha-avaliacao").getByTestId("item-linha-do-tempo")).toHaveCount(1);

  // Editar a avaliação: o mesmo registro muda, sem criar outro
  await abrir(page.getByTestId("linha-avaliacao").getByTestId("item-linha-do-tempo").first());
  await page.getByTestId("linha-avaliacao").getByRole("button", { name: "Editar" }).click();
  await page.getByLabel("Peso (kg)").fill("62");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByTestId("linha-avaliacao").getByTestId("item-linha-do-tempo")).toHaveCount(1);
  await page.getByRole("button", { name: "Resumo", exact: true }).click();
  await expect(page.getByTestId("consulta")).toHaveCount(1);
  const card = page.getByTestId("consulta").first();
  await abrir(card);
  await expect(card.getByText("Consulta inicial")).toBeVisible();
  await expect(card.getByTestId("rs-peso")).toContainText("62,0 kg");

  // 2ª avaliação em outra data: vira outro cartão, sem copiar a primeira
  await page.getByRole("button", { name: "Avaliação física", exact: true }).click();
  if (!(await page.getByTestId("avaliacao-form").isVisible())) await page.getByRole("button", { name: "Nova avaliação" }).click();
  await page.getByTestId("avaliacao-form").getByLabel("Data", { exact: true }).fill("2026-12-04");
  await page.getByLabel("Peso (kg)").fill("60");
  await page.getByRole("button", { name: "Salvar avaliação" }).click();
  await expect(page.getByTestId("linha-avaliacao").getByTestId("item-linha-do-tempo")).toHaveCount(2);
  await page.getByRole("button", { name: "Resumo", exact: true }).click();
  await expect(page.getByTestId("consulta")).toHaveCount(2);
  const novo = page.getByTestId("consulta").first();
  await abrir(novo);
  await expect(novo.getByText("Retorno 1")).toBeVisible();
  await expect(novo.getByTestId("rs-peso")).toContainText("60,0 kg");
  await expect(novo.getByTestId("secao-anamnese")).toHaveCount(0);
  await expect(novo).toContainText("Nada registrado");

  // Texto do dia é opcional: editar resumo salva título e anotação
  await novo.getByRole("button", { name: "Editar resumo" }).click();
  await page.getByTestId("form-consulta").getByLabel("Título").fill("Retorno de dezembro");
  await page.getByTestId("form-consulta").getByLabel("Resumo da consulta").fill("Boa adesão ao plano.");
  await page.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByTestId("consulta").first().getByText("Retorno de dezembro")).toBeVisible();
  await abrir(page.getByTestId("consulta").first());
  await expect(page.getByTestId("consulta").first().getByTestId("secao-resumo")).toContainText("Boa adesão");
  await expect(page.getByTestId("consulta")).toHaveCount(2);

  // Financeiro: novo lançamento, editar, recibo e excluir; CPF sempre visível
  await page.getByRole("button", { name: "Financeiro", exact: true }).click();
  await expect(page.getByTestId("cpf-paciente")).toContainText("CPF ***.");
  await page.getByRole("button", { name: "Novo lançamento" }).click();
  let fl = page.getByTestId("form-lancamento");
  await fl.getByLabel("Descrição").fill("Consulta de 20/11/2026");
  await fl.getByLabel("Valor (R$)").fill("250");
  await fl.getByRole("radio", { name: "A receber" }).click();
  await fl.getByRole("button", { name: "Salvar lançamento" }).click();
  await expect(page.getByTestId("lancamento")).toHaveCount(1);
  await expect(page.getByTestId("fin-aberto")).toContainText("250,00");
  await page.getByTestId("lancamento").getByRole("button", { name: /Editar/ }).click();
  fl = page.getByTestId("form-lancamento");
  await fl.getByLabel("Valor (R$)").fill("280,50");
  await fl.getByRole("button", { name: "Salvar alterações" }).click();
  await expect(page.getByTestId("fin-aberto")).toContainText("280,50");
  await page.getByTestId("lancamento").getByRole("button", { name: "Marcar recebido" }).click();
  await expect(page.getByTestId("fin-recebido")).toContainText("280,50");
  await page.getByTestId("lancamento").getByRole("button", { name: "Recibo" }).click();
  await expect(page.getByTestId("janela-recibo")).toContainText("280,50");
  const pdf = await page.request.get(await page.getByTestId("janela-recibo").getByRole("link", { name: "Visualizar PDF" }).getAttribute("href") ?? "");
  expect(pdf.headers()["content-type"]).toContain("application/pdf");
  await page.getByTestId("janela-recibo").getByRole("button", { name: "Fechar" }).click();
  await expect(page.getByTestId("lancamento")).toContainText("Recibo nº");
  await page.getByTestId("lancamento").getByRole("button", { name: /Excluir/ }).click();
  await page.getByTestId("confirmar").getByRole("button", { name: "Excluir" }).click();
  await expect(page.getByTestId("lancamento")).toHaveCount(0);
  await expect(page.getByTestId("fin-recebido")).toContainText("0,00");

  // Apagar um dia pede confirmação; cancelar não apaga
  await page.getByRole("button", { name: "Resumo", exact: true }).click();
  await abrir(page.getByTestId("consulta").first());
  await page.getByTestId("consulta").first().getByRole("button", { name: "Apagar" }).click();
  await expect(page.getByTestId("confirmar")).toContainText("avaliação física");
  await page.getByTestId("confirmar").getByRole("button", { name: "Cancelar" }).click();
  await expect(page.getByTestId("consulta")).toHaveCount(2);
  await abrir(page.getByTestId("consulta").first());
  await page.getByTestId("consulta").first().getByRole("button", { name: "Apagar" }).click();
  await page.getByRole("button", { name: "Apagar dia" }).click();
  await expect(page.getByTestId("consulta")).toHaveCount(1);
  // A avaliação do dia saiu junto; a outra ficou
  await page.getByRole("button", { name: "Avaliação física", exact: true }).click();
  await expect(page.getByTestId("linha-avaliacao").getByTestId("item-linha-do-tempo")).toHaveCount(1);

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
