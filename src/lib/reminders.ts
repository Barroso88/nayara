/** Reminders are derived from the data; only "done" and "snoozed" are stored. */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { expand } from "./agenda";
import { coupleReminders } from "./couple";
import { tags } from "./family";
import { addDays, addMonths, daysBetween } from "./format";
import { listRecords } from "./records";

export const REMINDER_TYPES = {
  consulta: "Consultas", exame: "Exames", evento: "Eventos", vacina: "Vacinação", toma: "Tomas de medicação",
  stock: "Medicamentos a terminar", tarefa: "Tarefas", data: "Datas importantes", documento: "Documentos a expirar", adois: "A dois",
} as const;

export type Reminder = { key: string; type: keyof typeof REMINDER_TYPES; title: string; date: string; href: string; note?: string };
/** Time and place, whichever are filled in. */
const whenWhere = (...parts: (string | null)[]) => parts.filter(Boolean).join(" · ") || undefined;

export async function allReminders(db: Db, userId: string, today: string, settings: s.Settings): Promise<Reminder[]> {
  const lead = settings.leadDays ?? 7;
  const muted = new Set(settings.mutedReminders ?? []);
  const out: Reminder[] = [];
  /** Adds a reminder once it is within `days` of its date. Overdue ones stay. */
  const add = (type: Reminder["type"], id: string, title: string, date: string, href: string, days = lead, note?: string) => {
    if (!muted.has(type) && daysBetween(today, date) <= days) out.push({ key: `${type}:${id}:${date}`, type, title, date, href, note });
  };
  const who = await tags(db, userId);
  const person = (id: string) => who.of("vacinacao", id).map((m) => m.id).join() || who.me.id;
  const load = <K extends Parameters<typeof listRecords>[2]>(k: K) => listRecords(db, userId, k);
  const [apps, exams, events, vaccines, meds, tasks, dates, docs, logs] = await Promise.all([
    load("consultas"), load("exames"), load("eventos"), load("vacinacao"), load("medicacao"),
    load("tarefas"), load("datas"), load("documentos"),
    db.select().from(s.medicationLogs).where(and(eq(s.medicationLogs.userId, userId), eq(s.medicationLogs.date, today))),
  ]);
  for (const a of apps)
    if (a.date >= today && a.status !== "cancelado" && a.status !== "concluído")
      add("consulta", a.id, `Consulta de ${a.specialty}`, a.date, `/consultas/${a.id}`, lead, whenWhere(a.startTime, a.clinic));
  for (const x of exams)
    if (x.date && x.date >= today && (x.status === "agendado" || x.status === "solicitado"))
      add("exame", x.id, x.name, x.date, `/exames/${x.id}`, lead, whenWhere(x.startTime, x.entity));
  for (const e of events)
    if (e.status === "agendado" || e.status === "reagendado") {
      // Left empty, the lead time from the settings applies, and only to the next repetition.
      const days = e.reminderDays ?? lead;
      const dates = expand(e, today, addDays(today, days));
      for (const d of e.reminderDays === null ? dates.slice(0, 1) : dates) add("evento", e.id, e.title, d, `/eventos/${e.id}`, days, whenWhere(e.startTime, e.location));
    }
  for (const v of vaccines)
    if (v.nextDoseDate) {
      // A later administration of the same vaccine settles the planned dose.
      const since = v.date ?? addDays(v.nextDoseDate, -1);
      const given = vaccines.some((o) => o.id !== v.id && o.name === v.name && o.date && o.date > since && person(o.id) === person(v.id));
      if (!given) add("vacina", v.id, `Próxima dose prevista: ${v.name}`, v.nextDoseDate, `/vacinacao/${v.id}`);
    }
  for (const m of meds) {
    if (m.status !== "ativo" || (m.startDate && m.startDate > today) || (m.endDate && m.endDate < today)) continue;
    const times = m.times ? m.times.split(", ") : [];
    for (const t of times)
      if (!logs.some((l) => l.medicationId === m.id && l.time === t))
        add("toma", `${m.id}-${t}`, `${t} · ${m.name}`, today, "/medicacao");
    if (m.stock !== null && times.length && m.stock / times.length <= 7)
      add("stock", m.id, `${m.name}: ${m.stock} unidades em stock`, today, `/medicacao/${m.id}`);
    if (m.endDate) add("stock", `${m.id}-fim`, `${m.name}: tratamento a terminar`, m.endDate, `/medicacao/${m.id}`);
  }
  for (const t of tasks)
    if (t.status !== "concluída" && t.dueDate) add("tarefa", t.id, t.title, t.dueDate, `/tarefas/${t.id}`, t.reminderDays ?? lead);
  for (const d of dates) {
    let next = d.date;
    if (d.yearly) for (let n = Number(today.slice(0, 4)) - Number(d.date.slice(0, 4)); (next = addMonths(d.date, 12 * n)) < today; n++);
    if (next >= today) add("data", d.id, d.title, next, `/datas/${d.id}`, d.reminderDays ?? lead);
  }
  for (const d of docs)
    if (d.expiresOn) add("documento", d.id, `${d.title} expira`, d.expiresOn, `/documentos/${d.id}`, Math.max(lead, 30));
  for (const c of await coupleReminders(db, userId, today)) add("adois", c.id, c.title, c.date, "/a-dois", 0);
  for (const r of out) {
    const [, key, id] = r.href.split("/");
    // Dose reminders link to the list; their medicine is in the reminder key.
    const names = who.names(key!, id ?? r.key.slice(r.type.length + 1, r.type.length + 37));
    if (names) r.title += ` · ${names}`;
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || a.title.localeCompare(b.title));
}

export async function activeReminders(db: Db, userId: string, today: string, settings: s.Settings) {
  const [all, state] = await Promise.all([
    allReminders(db, userId, today, settings),
    db.select().from(s.notifications).where(eq(s.notifications.userId, userId)),
  ]);
  const hidden = new Set(state.filter((n) => n.done || (n.snoozedUntil && n.snoozedUntil > today)).map((n) => n.key));
  return all.filter((r) => !hidden.has(r.key));
}

export async function setReminderState(db: Db, userId: string, key: string, state: { done?: boolean; snoozedUntil?: string }) {
  const values = { done: state.done ?? false, snoozedUntil: state.snoozedUntil ?? null, updatedAt: new Date() };
  await db.insert(s.notifications).values({ userId, key: key.slice(0, 200), ...values })
    .onConflictDoUpdate({ target: [s.notifications.userId, s.notifications.key], set: values });
}
