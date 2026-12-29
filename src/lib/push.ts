/**
 * Web push. The content is encrypted for the device, so Apple's or Google's push service cannot
 * read it. It can still be seen on a locked screen, which is why details can be turned off.
 */
import { createECDH } from "node:crypto";
import { and, eq, gt } from "drizzle-orm";
import webpush from "web-push";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { deriveSecret } from "./crypto";
import { APP_NAME, daysBetween, fmtDate } from "./format";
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
export type Message = { title: string; body: string; tag: string };
export type Send = (to: Subscription, message: Message, icon: string) => Promise<unknown>;

/** Shown when the person prefers nothing readable on the lock screen. */
const generic = (n: number): Message => ({ title: APP_NAME, body: n === 1 ? "Tens um lembrete." : `Tens ${n} lembretes.`, tag: "lembretes" });

/** At most this many separate notifications at a time; the rest are only counted. */
const AT_ONCE = 3;

export function describe(r: Reminder, today: string): Message {
  const days = daysBetween(today, r.date);
  const when = days === 0 ? "hoje" : days === 1 ? "amanhã" : days > 1 ? `daqui a ${days} dias` : "em atraso";
  const label: Record<Reminder["type"], string> = {
    toma: "Hora da medicação", consulta: `Consulta ${when}`, exame: `Exame ${when}`, evento: `Evento ${when}`,
    vacina: days < 0 ? "Vacina em atraso" : `Vacina prevista ${when}`, stock: "Medicamento a acabar",
    tarefa: days === 0 ? "Tarefa para hoje" : days < 0 ? "Tarefa em atraso" : `Tarefa ${when}`,
    adois: APP_NAME, data: `Data importante ${when}`, documento: days < 0 ? "Documento expirado" : `Documento expira ${when}`,
  };
  // The title already says these things.
  let text = r.title.replace(/^Próxima dose prevista: |^Consulta de | expira$|: tratamento a terminar$/g, "");
  if (r.key.startsWith("stock:") && r.key.includes("-fim:")) text += `: o tratamento termina ${when}`;
  const note = r.note ?? (days > 1 && r.type !== "toma" && r.type !== "stock" ? fmtDate(r.date) : "");
  return { title: label[r.type], body: [text, note].filter(Boolean).join(" · ").slice(0, 200), tag: r.key };
}

export const deliver: Send = (to, message, icon) =>
  webpush.sendNotification(
    { endpoint: to.endpoint, keys: { p256dh: to.p256dh, auth: to.auth } },
    JSON.stringify({ ...message, icon }),
    { vapidDetails: { subject: to.origin, ...vapidKeys() }, TTL: 3600, timeout: 10_000 },
  );

/** Sends one message to a subscription, forgetting it if the push service no longer knows it. */
export async function sendTo(db: Db, to: Subscription, message: Message, male: boolean, send: Send = deliver) {
  try {
    await send(to, message, male ? "/m-icon-512.png" : "/icon-512.png");
    return true;
  } catch (e) {
    const status = (e as { statusCode?: number }).statusCode;
    if (status === 404 || status === 410) await db.delete(s.pushSubscriptions).where(eq(s.pushSubscriptions.id, to.id));
    else console.error("Notificação não enviada:", status ?? (e instanceof Error ? e.message : e));
    return false;
  }
}

/**
 * Tells one person straight away, saying nothing about the content. The reminder's key is marked
 * as sent, so the regular round does not announce it a second time.
 */
export async function pushNow(db: Db, userId: string, key: string, send: Send = deliver) {
  const rows = await db.select({ to: s.pushSubscriptions, profile: s.profiles }).from(s.pushSubscriptions)
    .innerJoin(s.sessions, and(eq(s.sessions.id, s.pushSubscriptions.sessionId), gt(s.sessions.expiresAt, new Date())))
    .innerJoin(s.profiles, eq(s.profiles.userId, s.pushSubscriptions.userId))
    .where(eq(s.pushSubscriptions.userId, userId));
  for (const { to, profile } of rows) {
    if (profile.settings.mutedReminders?.includes("adois")) continue;
    if (await sendTo(db, to, { title: APP_NAME, body: "Tens uma novidade", tag: key }, profile.sex === "masculino", send))
      await db.update(s.pushSubscriptions).set({ sent: [...to.sent, `${key}!`] }).where(eq(s.pushSubscriptions.id, to.id));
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
    if (next.fresh.length) {
      const male = profile.sex === "masculino";
      const news = next.fresh.map((k) => list.find((r) => k === r.key || k === `${r.key}!`)!);
      const rest = news.length - AT_ONCE;
      const messages = profile.settings.pushDetails === false ? [generic(news.length)] : [
        ...news.slice(0, AT_ONCE).map((r) => describe(r, at.today)),
        ...(rest > 0 ? [{ title: APP_NAME, body: rest === 1 ? "E mais 1 lembrete." : `E mais ${rest} lembretes.`, tag: "lembretes" }] : []),
      ];
      let ok = true;
      for (const m of messages) if (!(ok = await sendTo(db, to, m, male, send))) break;
      if (!ok) continue;
    }
    await db.update(s.pushSubscriptions).set({ sent: next.sent }).where(eq(s.pushSubscriptions.id, to.id));
  }
}
