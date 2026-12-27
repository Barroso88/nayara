import { mkdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as pgliteDrizzle, type PgliteDatabase } from "drizzle-orm/pglite";
import { migrate as pgliteMigrate } from "drizzle-orm/pglite/migrator";
import { drizzle as pgDrizzle } from "drizzle-orm/postgres-js";
import { migrate as pgMigrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = PgliteDatabase<typeof schema>;

async function connect(dir: string | undefined): Promise<Db> {
  const folder = { migrationsFolder: "drizzle" };
  const url = process.env.DATABASE_URL;
  if (url && dir === undefined) {
    const db = pgDrizzle(postgres(url, { max: 5 }), { schema });
    await pgMigrate(db, folder);
    return db as unknown as Db;
  }
  const path = dir ?? process.env.PGLITE_DIR ?? "data/pg";
  if (!path.startsWith("memory://")) mkdirSync(path, { recursive: true });
  const db = pgliteDrizzle(new PGlite(path), { schema });
  await pgliteMigrate(db, folder);
  return db;
}

// One connection per process, surviving hot reloads.
const store = globalThis as unknown as { appDb?: Promise<Db> };

export const getDb = () => (store.appDb ??= connect(undefined));

/** Isolated in-memory database, used by the tests. */
export const memoryDb = () => connect("memory://");
