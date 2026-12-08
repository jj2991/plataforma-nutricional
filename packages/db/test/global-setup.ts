import pg from "pg";
import { execFileSync } from "node:child_process";
export default async function () {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://nutri:nutri@localhost:5432/nutri_test";
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  await c.query("drop schema public cascade; create schema public; drop schema if exists drizzle cascade;");
  await c.end();
  execFileSync("npx", ["tsx", "src/migrate.ts", url], { stdio: "inherit" });
  execFileSync("npx", ["tsx", "src/import-taco.ts"], { stdio: "inherit", env: { ...process.env, DATABASE_URL: url } });
}
