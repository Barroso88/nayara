import type { Db } from "@/db";
import { tags } from "./family";
import { daysBetween, parseDay } from "./format";
import { listRecords, nextDate } from "./records";

export type Occurrence = {
  id: string;
  source: "eventos" | "consultas" | "exames";
  title: string;
  category: string;
  date: string;
  start: string | null;
  end: string | null;
  location: string | null;
  status: string;
};

type Recurring = { date: string; recurrence: string; recurrenceUntil: string | null };

/** Dates on which an event happens within [from, to]. */
export function expand(e: Recurring, from: string, to: string): string[] {
  if (e.recurrence === "nunca") return e.date >= from && e.date <= to ? [e.date] : [];
  const until = e.recurrenceUntil && e.recurrenceUntil < to ? e.recurrenceUntil : to;
  // Jump close to the window instead of walking from the start.
  const gap = Math.max(0, daysBetween(e.date, from));
  const per = { diária: 1, semanal: 7, mensal: 31, anual: 366 }[e.recurrence] ?? 366;
  const out: string[] = [];
  for (let n = Math.floor(gap / per); out.length < 1000; n++) {
    const d = nextDate(e.date, e.recurrence, n);
    if (d > until) break;
    if (d >= from) out.push(d);
  }
  return out;
}

const minutes = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3));
const span = (o: Occurrence) => {
  const a = minutes(o.start!);
  return [a, o.end ? Math.max(minutes(o.end), a + 1) : a + 60] as const;
};

/** Keys (source:id:date) of timed entries that overlap another on the same day. */
export function conflicts(items: Occurrence[]) {
  const hit = new Set<string>();
  const timed = items.filter((o) => o.start && o.status !== "cancelado");
  for (let i = 0; i < timed.length; i++)
    for (let j = i + 1; j < timed.length; j++) {
      const a = timed[i]!, b = timed[j]!;
      if (a.date !== b.date) continue;
      const [a1, a2] = span(a), [b1, b2] = span(b);
      if (a1 < b2 && b1 < a2) hit.add(occKey(a)).add(occKey(b));
    }
  return hit;
}

export const occKey = (o: Occurrence) => `${o.source}:${o.id}:${o.date}`;

export async function occurrences(db: Db, userId: string, from: string, to: string): Promise<Occurrence[]> {
  const [events, appointments, exams] = await Promise.all([
    listRecords(db, userId, "eventos"),
    listRecords(db, userId, "consultas"),
    listRecords(db, userId, "exames"),
  ]);
  const who = await tags(db, userId);
  const out: Occurrence[] = [];
  for (const e of events)
    for (const date of expand(e, from, to))
      out.push({ id: e.id, source: "eventos", title: e.title, category: e.category, date, start: e.startTime, end: e.endTime, location: e.location, status: e.status });
  for (const a of appointments)
    if (a.date >= from && a.date <= to)
      out.push({
        id: a.id, source: "consultas", title: a.specialty + (a.doctor ? ` · ${a.doctor}` : ""),
        category: a.specialty === "Medicina Dentária" ? "Consulta dentária" : "Consulta médica",
        date: a.date, start: a.startTime, end: a.endTime, location: a.clinic, status: a.status,
      });
  for (const x of exams)
    if (x.date && x.date >= from && x.date <= to)
      out.push({
        id: x.id, source: "exames", title: x.name, category: x.category === "Análises clínicas" ? "Análises clínicas" : "Exame médico",
        date: x.date, start: x.startTime, end: null, location: x.entity,
        status: x.status === "realizado" || x.status === "resultado disponível" ? "concluído" : "agendado",
      });
  for (const o of out) {
    const names = who.names(o.source, o.id);
    if (names) o.title += ` · ${names}`;
  }
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.start ?? "").localeCompare(b.start ?? ""));
}

export const CATEGORY_COLOR: Record<string, string> = {
  "Consulta médica": "#6C8FD1", "Consulta dentária": "#5FA8B5", "Consulta de especialidade": "#7B7FD0",
  "Exame médico": "#A785C9", "Análises clínicas": "#B578C0", "Tratamento": "#9BB56B",
  "Pessoal": "#8FAE62", "Família": "#E58E90", "Viagem": "#EBA24B", "Outro": "#A89D92",
};

const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/[,;]/g, "\\$&").replace(/\r?\n/g, "\\n");
const stamp = (date: string, time?: string | null) => date.replaceAll("-", "") + (time ? `T${time.replace(":", "")}00` : "");

/** iCalendar export, readable by Google Calendar and Apple Calendar. */
export function toIcs(items: Occurrence[]) {
  const now = new Date().toISOString().replace(/[-:]|\.\d{3}/g, "");
  const body = items.filter((o) => o.status !== "cancelado").flatMap((o) => {
    const next = parseDay(o.date);
    next.setDate(next.getDate() + 1);
    return [
      "BEGIN:VEVENT", `UID:${o.source}-${o.id}-${o.date}@minha-vida`, `DTSTAMP:${now}`,
      o.start ? `DTSTART:${stamp(o.date, o.start)}` : `DTSTART;VALUE=DATE:${stamp(o.date)}`,
      ...(o.start && o.end ? [`DTEND:${stamp(o.date, o.end)}`] : []),
      `SUMMARY:${esc(o.title)}`, ...(o.location ? [`LOCATION:${esc(o.location)}`] : []), "END:VEVENT",
    ];
  });
  return ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//MinhaVida//PT", ...body, "END:VCALENDAR", ""].join("\r\n");
}
