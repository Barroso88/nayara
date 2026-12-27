/**
 * Demo account with fictitious data, for development only.
 * Uses data/demo unless PGLITE_DIR says otherwise. Stop the app first:
 * PGlite accepts a single process at a time.
 */
import { eq } from "drizzle-orm";
import { getDb } from "../src/db";
import { users } from "../src/db/schema";
import { register } from "../src/lib/auth";
import { loadDemo } from "../src/lib/demo";

const DEMO = { name: "Nayara", email: "demo@example.test", password: "demonstracao-local" };

if (process.env.NODE_ENV === "production" || process.env.DATABASE_URL) {
  console.error("O seed só corre em desenvolvimento, com a base de dados local.");
  process.exit(1);
}
process.env.PGLITE_DIR ||= "data/demo";
process.env.ALLOW_REGISTRATION = "true";

const db = await getDb();
const [existing] = await db.select().from(users).where(eq(users.email, DEMO.email));
const user = existing ?? (await register(db, DEMO));
await db.update(users).set({ name: DEMO.name }).where(eq(users.id, user.id));
await loadDemo(db, user.id);
console.log(`Dados de demonstração prontos em ${process.env.PGLITE_DIR}. Conta: ${DEMO.email} (palavra-passe em scripts/seed.ts).`);
process.exit(0);
