/**
 * Restores a backup from the command line, replacing that account's data.
 * Reads the encrypted daily copies (.copia, needs the same APP_KEY) and JSON exports.
 * With PGlite, stop the app first.
 *
 *   npm run db:restore -- <file> <account email>
 */
import { readFileSync } from "node:fs";
import { eq } from "drizzle-orm";
import { getDb } from "../src/db";
import { users } from "../src/db/schema";
import { importData } from "../src/lib/backup";
import { decryptBytes } from "../src/lib/crypto";

const [file, email] = process.argv.slice(2);
if (!file || !email) {
  console.error("Uso: npm run db:restore -- <ficheiro .copia ou .json> <email da conta>");
  process.exit(1);
}

const raw = readFileSync(file);
const text = (file.endsWith(".copia") ? decryptBytes(raw) : raw).toString("utf8");

const db = await getDb();
const [user] = await db.select().from(users).where(eq(users.email, email.trim().toLowerCase()));
if (!user) {
  console.error("Não existe nenhuma conta com esse email.");
  process.exit(1);
}
await importData(db, user.id, JSON.parse(text));
console.log("Dados restaurados.");
process.exit(0);
