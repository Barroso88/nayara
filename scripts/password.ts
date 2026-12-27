/**
 * Sets a new password for a forgotten one, on the computer where the app runs.
 * With PGlite, stop the app first. Ends every session of that account.
 *
 *   npm run db:password -- <account email>
 */
import { createInterface } from "node:readline";
import { Writable } from "node:stream";
import { getDb } from "../src/db";
import { resetPassword } from "../src/lib/auth";

const [email] = process.argv.slice(2);
if (!email) {
  console.error("Uso: npm run db:password -- <email da conta>");
  process.exit(1);
}

// The password is typed, never passed as an argument, so it stays out of the shell history.
let muted = false;
const output = new Writable({ write(chunk, _, done) { if (!muted) process.stdout.write(chunk); done(); } });
const rl = createInterface({ input: process.stdin, output, terminal: !!process.stdin.isTTY });
const lines = rl[Symbol.asyncIterator]();

async function ask(prompt: string) {
  process.stdout.write(prompt);
  muted = true;
  const { value } = await lines.next();
  muted = false;
  process.stdout.write("\n");
  return (value ?? "") as string;
}

const first = await ask("Nova palavra-passe (pelo menos 10 caracteres): ");
const second = await ask("Repete a nova palavra-passe: ");
rl.close();

if (first !== second) {
  console.error("As palavras-passe não coincidem. Nada foi alterado.");
  process.exit(1);
}
try {
  await resetPassword(await getDb(), email, first);
} catch (e) {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
}
console.log("Palavra-passe alterada. Já podes entrar com a nova.");
process.exit(0);
