import { generateAuthenticationOptions, generateRegistrationOptions, verifyAuthenticationResponse, verifyRegistrationResponse, type AuthenticationResponseJSON, type RegistrationResponseJSON } from "@simplewebauthn/server";
import { and, eq, gt, isNull, lt } from "drizzle-orm";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { audit, checkPassword, rateLimit } from "./auth";
import { APP_NAME } from "./format";
import { UserError } from "./records";

/** The domain the browser says it is on. A passkey is bound to it and never works elsewhere. */
export type Site = { rpId: string; origin: string };

const MINUTES = 5;
const failed = () => new UserError("Não foi possível confirmar o Face ID. Tenta novamente ou usa a palavra-passe.");

async function keepChallenge(db: Db, challenge: string, userId: string | null) {
  await db.delete(s.challenges).where(lt(s.challenges.expiresAt, new Date()));
  await db.insert(s.challenges).values({ challenge, userId, expiresAt: new Date(Date.now() + MINUTES * 60_000) });
}

/** Deletes the challenge as it checks it, so each one is accepted once. */
const useChallenge = (db: Db, userId: string | null) => async (challenge: string) =>
  (await db.delete(s.challenges).where(and(
    eq(s.challenges.challenge, challenge),
    userId ? eq(s.challenges.userId, userId) : isNull(s.challenges.userId),
    gt(s.challenges.expiresAt, new Date()),
  )).returning()).length === 1;

/** Asks for the password again: a session left open must not be enough to add a new way in. */
export async function registrationOptions(db: Db, user: { id: string; name: string; email: string }, password: string, site: Site) {
  await checkPassword(db, user.id, password);
  const existing = await db.select().from(s.passkeys).where(and(eq(s.passkeys.userId, user.id), eq(s.passkeys.rpId, site.rpId)));
  const options = await generateRegistrationOptions({
    rpName: APP_NAME, rpID: site.rpId, userName: user.email, userDisplayName: user.name,
    userID: new TextEncoder().encode(user.id),
    excludeCredentials: existing.map((p) => ({ id: p.id })),
    authenticatorSelection: { residentKey: "required", userVerification: "required" },
  });
  await keepChallenge(db, options.challenge, user.id);
  return options;
}

export async function addPasskey(db: Db, userId: string, response: RegistrationResponseJSON, name: string, site: Site) {
  const result = await verifyRegistrationResponse({
    response, expectedOrigin: site.origin, expectedRPID: site.rpId, expectedChallenge: useChallenge(db, userId), requireUserVerification: true,
  }).catch(() => { throw failed(); });
  if (!result.verified) throw failed();
  const { id, publicKey, counter } = result.registrationInfo.credential;
  await db.insert(s.passkeys).values({ id, userId, rpId: site.rpId, publicKey: Buffer.from(publicKey), counter, name: name.slice(0, 80) });
  await audit(db, userId, "Face ID ativado", name.slice(0, 80));
}

export async function authenticationOptions(db: Db, site: Site) {
  await rateLimit(db, "passkey", 60, 15);
  // No list of accounts or keys: the phone offers the ones it holds for this domain.
  const options = await generateAuthenticationOptions({ rpID: site.rpId, userVerification: "required" });
  await keepChallenge(db, options.challenge, null);
  return options;
}

export async function passkeyLogin(db: Db, response: AuthenticationResponseJSON, site: Site) {
  const [key] = await db.select().from(s.passkeys).where(and(eq(s.passkeys.id, String(response?.id)), eq(s.passkeys.rpId, site.rpId)));
  if (!key) throw failed();
  const result = await verifyAuthenticationResponse({
    response, expectedOrigin: site.origin, expectedRPID: site.rpId, expectedChallenge: useChallenge(db, null), requireUserVerification: true,
    credential: { id: key.id, publicKey: new Uint8Array(key.publicKey), counter: key.counter },
  }).catch(() => { throw failed(); });
  if (!result.verified) throw failed();
  await db.update(s.passkeys).set({ counter: result.authenticationInfo.newCounter, lastUsedAt: new Date() }).where(eq(s.passkeys.id, key.id));
  await audit(db, key.userId, "início de sessão com Face ID");
  return { id: key.userId };
}

export async function removePasskey(db: Db, userId: string, id: string) {
  const gone = await db.delete(s.passkeys).where(and(eq(s.passkeys.id, id), eq(s.passkeys.userId, userId))).returning();
  if (gone.length) await audit(db, userId, "Face ID removido", gone[0]!.name);
}
