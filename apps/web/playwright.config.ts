import { defineConfig } from "@playwright/test";
import path from "node:path";
// Lê o .env da raiz (senha de teste do nutricionista, entre outros)
try { process.loadEnvFile(path.resolve(process.cwd(), "../../.env")); } catch { /* sem .env */ }
export default defineConfig({
  testDir: "./e2e",
  timeout: 300_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [["list"]],
  use: {
    actionTimeout: 15_000,
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    viewport: { width: 1440, height: 900 },
    launchOptions: { executablePath: process.env.CHROME_PATH ?? "/usr/bin/google-chrome" },
    screenshot: "only-on-failure",
    locale: "pt-BR",
    timezoneId: "America/Sao_Paulo",
  },
  webServer: { command: "pnpm dev", url: "http://localhost:3000/entrar", reuseExistingServer: true, timeout: 120_000 },
});
