import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://nutri:nutri@localhost:5432/nutri_test", STORAGE_DIR: "/tmp/porcao-test-storage" },
    globalSetup: "./test/global-setup.ts",
    fileParallelism: false,
    testTimeout: 30000,
  },
});
