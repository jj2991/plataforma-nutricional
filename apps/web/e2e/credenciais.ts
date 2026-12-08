/**
 * Login do nutricionista nos testes. A senha real não fica no repositório (que é público):
 * defina E2E_NUTRI_PASSWORD no arquivo .env da raiz (veja .env.example).
 */
export const NUTRI_USER = process.env.E2E_NUTRI_USER ?? "ronicardoso";
export const NUTRI_PASSWORD = process.env.E2E_NUTRI_PASSWORD ?? "";
if (!NUTRI_PASSWORD) throw new Error("Defina E2E_NUTRI_PASSWORD no .env da raiz para rodar os testes de ponta a ponta.");
