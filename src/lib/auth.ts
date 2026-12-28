import { and, eq, lt, ne, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { hashPassword, newToken, sha256, verifyPassword } from "./crypto";
import { UserError } from "./records";

export const SESSION_DAYS = 30;
const password = z.string().min(10, "A palavra-passe precisa de pelo menos 10 caracteres.").max(200);
const email = z.string().trim().toLowerCase().pipe(z.email("Email inválido."));

export async function audit(db: Db, userId: string, action: string, detail?: string) {
  await db.insert(s.auditLogs).values({ userId, action, detail });
}

export async function rateLimit(db: Db, key: string, max: number, windowMinutes: number) {
  const now = new Date();
  await db.delete(s.rateLimits).where(lt(s.rateLimits.resetAt, now));
  const [row] = await db.insert(s.rateLimits)
    .values({ key, count: 1, resetAt: new Date(now.getTime() + windowMinutes * 60_000) })
    .onConflictDoUpdate({ target: s.rateLimits.key, set: { count: sql`${s.rateLimits.count} + 1` } })
    .returning();
  if (row!.count > max) throw new UserError(`Demasiadas tentativas. Volta a tentar dentro de ${windowMinutes} minutos.`);
}

export async function registrationOpen(db: Db) {
  if (process.env.ALLOW_REGISTRATION !== "false") return true;
  // Closed by configuration: only the very first account can still be created.
  return (await db.select({ id: s.users.id }).from(s.users).limit(1)).length === 0;
}

const DEFAULT_HABITS = [
  { name: "Água", unit: "copos", target: 8, step: 1 },
  { name: "Atividade física", unit: "minutos", target: 30, step: 10 },
  { name: "Leitura", unit: "páginas", target: 10, step: 5 },
  { name: "Meditação", unit: "minutos", target: 10, step: 5 },
];

export async function register(db: Db, input: { name: string; email: string; password: string }) {
  if (!(await registrationOpen(db))) throw new UserError("O registo está fechado.");
  const parsed = z.object({ name: z.string().trim().min(1, "Indica o teu nome.").max(80), email, password }).safeParse(input);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]!.message);
  const { name, password: plain } = parsed.data;
  if ((await db.select().from(s.users).where(eq(s.users.email, parsed.data.email))).length)
    throw new UserError("Já existe uma conta com este email.");
  const [user] = await db.insert(s.users).values({ name, email: parsed.data.email, passwordHash: await hashPassword(plain) }).returning();
  await db.insert(s.profiles).values({ userId: user!.id });
  await db.insert(s.habits).values(DEFAULT_HABITS.map((h) => ({ ...h, userId: user!.id })));
  await audit(db, user!.id, "conta criada");
  return user!;
}

/** Verified against when the email is unknown, so timing does not reveal accounts. */
let dummy: Promise<string> | undefined;

export async function login(db: Db, rawEmail: string, plain: string) {
  const address = rawEmail.trim().toLowerCase().slice(0, 200);
  await rateLimit(db, `login:${address}`, 8, 15);
  const [user] = await db.select().from(s.users).where(eq(s.users.email, address));
  const ok = await verifyPassword(plain.slice(0, 200), user?.passwordHash ?? (await (dummy ??= hashPassword(newToken()))));
  if (!user || !ok) throw new UserError("Email ou palavra-passe incorretos.");
  await db.delete(s.rateLimits).where(eq(s.rateLimits.key, `login:${address}`));
  await audit(db, user.id, "início de sessão");
  return user;
}

export async function createSession(db: Db, userId: string, userAgent: string | null) {
  const token = newToken();
  const expiresAt = new Date(Date.now() + SESSION_DAYS * 864e5);
  await db.insert(s.sessions).values({ id: sha256(token), userId, userAgent: userAgent?.slice(0, 300), expiresAt });
  return { token, expiresAt };
}

export async function sessionUser(db: Db, token: string) {
  const id = sha256(token);
  const [row] = await db.select({ session: s.sessions, user: s.users }).from(s.sessions)
    .innerJoin(s.users, eq(s.users.id, s.sessions.userId)).where(eq(s.sessions.id, id));
  if (!row || row.session.expiresAt < new Date()) return null;
  if (Date.now() - row.session.lastSeenAt.getTime() > 5 * 60_000)
    await db.update(s.sessions).set({ lastSeenAt: new Date() }).where(eq(s.sessions.id, id));
  return { id: row.user.id, name: row.user.name, email: row.user.email, sessionId: id };
}

export const endSession = (db: Db, userId: string, sessionId: string) =>
  db.delete(s.sessions).where(and(eq(s.sessions.id, sessionId), eq(s.sessions.userId, userId)));

export async function checkPassword(db: Db, userId: string, plain: string) {
  await rateLimit(db, `password:${userId}`, 8, 15);
  const [user] = await db.select().from(s.users).where(eq(s.users.id, userId));
  if (!user || !(await verifyPassword(plain, user.passwordHash))) throw new UserError("A palavra-passe atual está errada.");
}

/**
 * Sets a new password without the old one. Only for the command line: whoever can run it
 * already controls the machine and its data. Never expose this through the web app.
 */
export async function resetPassword(db: Db, rawEmail: string, next: string) {
  const address = rawEmail.trim().toLowerCase();
  const parsed = password.safeParse(next);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]!.message);
  const [user] = await db.select().from(s.users).where(eq(s.users.email, address));
  if (!user) throw new UserError("Não existe nenhuma conta com esse email.");
  await db.update(s.users).set({ passwordHash: await hashPassword(parsed.data) }).where(eq(s.users.id, user.id));
  await db.delete(s.sessions).where(eq(s.sessions.userId, user.id));
  await db.delete(s.passkeys).where(eq(s.passkeys.userId, user.id));
  await db.delete(s.rateLimits).where(eq(s.rateLimits.key, `login:${address}`));
  await audit(db, user.id, "palavra-passe reposta no computador");
}

export async function changeCredentials(db: Db, userId: string, sessionId: string, input: { current: string; email: string; next: string }) {
  await checkPassword(db, userId, input.current);
  const address = email.safeParse(input.email);
  if (!address.success) throw new UserError("Email inválido.");
  const patch: Partial<typeof s.users.$inferInsert> = { email: address.data };
  if (input.next) {
    const next = password.safeParse(input.next);
    if (!next.success) throw new UserError(next.error.issues[0]!.message);
    patch.passwordHash = await hashPassword(next.data);
  }
  await db.update(s.users).set(patch).where(eq(s.users.id, userId));
  if (patch.passwordHash) await db.delete(s.sessions).where(and(eq(s.sessions.userId, userId), ne(s.sessions.id, sessionId)));
  await audit(db, userId, "credenciais alteradas");
}

export async function deleteAccount(db: Db, userId: string, plain: string) {
  await checkPassword(db, userId, plain);
  await db.delete(s.users).where(eq(s.users.id, userId)); // cascades to every record
}
