import { drizzle } from "drizzle-orm/node-postgres";
import pg from "pg";
import * as schema from "./schema";

const { Pool } = pg;

if (!process.env.DATABASE_URL) {
  throw new Error(
    "DATABASE_URL must be set. Did you forget to provision a database?",
  );
}

// Em ambientes serverless (Vercel) cada função tem seu próprio pool e vida
// curta: uma conexão por instância evita estourar o limite do Postgres.
const isServerless = !!process.env.VERCEL;

export const pool = new Pool({
  connectionString: process.env.DATABASE_URL,
  ...(isServerless ? { max: 1, idleTimeoutMillis: 10_000 } : {}),
});
export const db = drizzle(pool, { schema });

export * from "./schema";
