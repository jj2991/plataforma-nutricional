import "./env";
import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const g = globalThis as unknown as { __porcaoPool?: pg.Pool };
export const pool = g.__porcaoPool ?? new pg.Pool({ connectionString: process.env.DATABASE_URL, max: process.env.VERCEL ? 3 : 10 });
if (process.env.NODE_ENV !== "production") g.__porcaoPool = pool;
export const db = drizzle(pool, { schema });
export type DB = typeof db;
