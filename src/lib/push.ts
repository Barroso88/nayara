/**
 * Web push. Messages go through Apple's or Google's push service, so they never say what the
 * reminder is about: the person opens the app to see it.
 */
import { createECDH } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import webpush from "web-push";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { deriveSecret } from "./crypto";
import { APP_NAME } from "./format";
import { activeReminders, type Reminder } from "./reminders";

/** The server posts to the address the browser gives, so only known push services are accepted. */
const SERVICES = /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/;
export function pushEndpoint(value: string): boolean {
  const url = URL.parse(value);
  return !!url && url.protocol === "https:" && !url.port && !url.username && SERVICES.test(url.hostname);
}

/** The server's push identity, derived from APP_KEY so there is nothing more to configure. */
export function vapidKeys() {
  const ecdh = createECDH("prime256v1");
  const secret = deriveSecret("vapid-p256");
  ecdh.setPrivateKey(secret);
  return { publicKey: ecdh.getPublicKey().toString("base64url"), privateKey: secret.toString("base64url") };
}

const DAILY_FROM = "09:00";
const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

/**
 * What is new enough to announce. Medication: within the hour after its time. Everything else:
 * from 09:00, once when it comes into view and once more on the day.
 */
export function due(list: Reminder[], sent: string[], today: string, time: string) {
  const now = list.flatMap((r) => {
    if (r.type === "toma") {
      const late = minutes(time) - minutes(r.title);
      return late >= 0 && late < 60 ? [r.key] : [];
    }
    if (time < DAILY_FROM) return [];
    return [r.date <= today ? `${r.key}!` : r.key];
  });
  const fresh = now.filter((k) => !sent.includes(k));
  const known = new Set(list.flatMap((r) => [r.key, `${r.key}!`]));
  return { fresh, sent: [...sent.filter((k) => known.has(k)), ...fresh] };
}

type Subscription = typeof s.pushSubscriptions.$inferSelect;
export type Send = (to: Subscription, body: string, icon: string) => Promise<unknown>;

export const deliver: Send = (to, body, icon) =>
  webpush.sendNotification(
    { endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } },
    JSON.stringify({ title: APP_NAME, body, icon }),
    { vapidDetails: { subject: to.origin, ...vapidKeys() }, TTL: 3600, timeout: 10_000 },
  );

/** Sends one message to a subscription, forgetting it if the push service no longer knows it. */
export async function sendTo(db: Db, to: Subscription, body: string, male: boolean, send: Send = deliver) {
  try {
    await send(to, body, male ? "/m-icon-512.png" : "/icon-512.png");
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.id, to.id));
    else console.error("Notificação não enviada:", status ?? (e instanceof Error ? e.message : e));
    return false;
  }
}

/** Only devices that are still signed in are told anything. */
export async function sendDue(db: Db, at: { today: string; time: string }, send: Send = deliver) {
  const rows = await db.select({ to: s.pushSubscriptions, profile: s.profiles }).from(s.pushSubscriptions)
    .innerJoin(s.sessions, and(eq(s.sessions.id, s.pushSubscriptions.sessionId), gt(s.sessions.expiresAt, new Date())))
    .innerJoin(s.profiles, eq(s.profiles.userId, s.pushSubscriptions.userId));
  for (const { to, profile } of rows) {
    const list = await activeReminders(db, to.userId, at.today, profile.settings);
    const next = due(list, to.sent, at.today, at.time);
    const n = next.fresh.length;
    if (n && !(await sendTo(db, to, n === 1 ? "Tens um lembrete." : `Tens ${n} lembretes.`, profile.sex === "masculino", send))) continue;
    await db.update(s.pushSubscriptions).set({ sent: next.sent }).where(eq(s.pushSubscriptions.id, to.id));
  }
}
