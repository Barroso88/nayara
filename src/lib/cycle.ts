/**
 * Menstrual cycle tracking. Recorded facts are stored encrypted; everything
 * returned by `analyze` is a calendar estimate and must be labelled as such.
 * None of it is contraception guidance or a diagnosis.
 */
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { blindIndex, decryptText, encryptText } from "./crypto";
import { addDays, daysBetween, today } from "./format";
import { UserError } from "./records";

export const FLOWS = ["nenhum", "escasso", "leve", "moderado", "abundante"] as const;
export const PAIN = ["Sem dor", "Ligeira", "Moderada", "Forte"] as const;
export const SYMPTOMS = { colicas: "Cólicas", cabeca: "Dor de cabeça", inchaco: "Inchaço", acne: "Acne", mama: "Sensibilidade mamária" } as const;
export type Symptom = keyof typeof SYMPTOMS;
export const MUCUS = ["seco", "pegajoso", "cremoso", "aquoso", "elástico (clara de ovo)"] as const;

export type Period = { id: string; start: string; end: string | null; notes: string | null; demo: boolean };
export type DayLog = {
  id: string; date: string; demo: boolean;
  flow: (typeof FLOWS)[number] | null; pain: number | null; mood: number | null; energy: number | null; sleep: number | null;
  symptoms: Symptom[]; mucus: (typeof MUCUS)[number] | null; other: string | null; notes: string | null;
};

/* ---------- estimates (pure) ---------- */

const PLAUSIBLE = { min: 15, max: 90 }; // outside this, a period is most likely missing from the records
const MAX_PERIOD = 15;
const average = (v: number[]) => (v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null);

export type Phase = "menstrual" | "folicular" | "ovulatória" | "lútea";
export type Estimate = { start: string; end: string; ovulation: string | null; fertileFrom: string | null; fertileTo: string | null };

export function analyze(periods: Period[], now: string, { paused = false } = {}) {
  const sorted = periods.filter((p) => p.start <= now).sort((a, b) => a.start.localeCompare(b.start));
  const cycles = sorted.map((p, i) => {
    const next = sorted[i + 1];
    const length = next ? daysBetween(p.start, next.start) : null;
    return {
      id: p.id, start: p.start, end: p.end, length,
      periodDays: p.end ? daysBetween(p.start, p.end) + 1 : null,
      gap: length !== null && (length < PLAUSIBLE.min || length > PLAUSIBLE.max),
      different: false,
    };
  });
  const lengths = cycles.filter((c) => c.length !== null && !c.gap).map((c) => c.length!);
  const recent = lengths.slice(-6);
  const avgCycle = average(recent);
  const avgPeriod = average(cycles.flatMap((c) => (c.periodDays ? [c.periodDays] : [])).slice(-6));
  const shortest = recent.length > 1 ? Math.min(...recent) : null;
  const longest = recent.length > 1 ? Math.max(...recent) : null;
  const spread = shortest !== null ? longest! - shortest : null;
  if (lengths.length >= 3) {
    const median = [...lengths].sort((a, b) => a - b)[Math.floor(lengths.length / 2)]!;
    for (const c of cycles) c.different = c.length !== null && !c.gap && Math.abs(c.length - median) > 7;
  }

  const last = sorted.at(-1) ?? null;
  const duration = avgPeriod ?? 5;
  const enough = recent.length >= 3; // ovulation is only estimated from three complete cycles

  const estimate = (start: string): Estimate => {
    // Ovulation is assumed 14 days before the following period.
    const ovulation = enough ? addDays(start, avgCycle! - 14) : null;
    return { start, end: addDays(start, duration - 1), ovulation, fertileFrom: ovulation && addDays(ovulation, -5), fertileTo: ovulation && addDays(ovulation, 1) };
  };

  const predictable = !paused && last !== null && avgCycle !== null;
  const expected = predictable ? addDays(last.start, avgCycle) : null;
  const overdue = expected && now > expected ? daysBetween(expected, now) : 0;
  // Once the expected date has passed, nothing further ahead is worth drawing.
  const current = predictable ? estimate(last.start) : null;
  const upcoming = predictable && !overdue ? Array.from({ length: 6 }, (_, i) => estimate(addDays(last.start, avgCycle * (i + 1)))) : [];

  const day = last ? daysBetween(last.start, now) + 1 : null;
  const bleeding = last ? (last.end ? now <= last.end : day! <= duration) : false;
  let phase: Phase | null = null;
  if (!paused && bleeding) phase = "menstrual";
  else if (current?.ovulation && !overdue) {
    const toOvulation = daysBetween(now, current.ovulation);
    phase = toOvulation > 1 ? "folicular" : toOvulation >= -1 ? "ovulatória" : "lútea";
  }

  return {
    cycles, avgCycle, avgPeriod, shortest, longest, spread, completed: recent.length, enough,
    last, expected, overdue, current, upcoming, day, phase, duration,
  };
}
export type Analysis = ReturnType<typeof analyze>;

/** Last day to paint for a recorded period. An open one only runs on while it is plausibly ongoing. */
export const recordedEnd = (p: Period, now: string) => p.end ?? (daysBetween(p.start, now) < 10 ? now : p.start);

export function dayMarks(date: string, periods: Period[], a: Analysis, now: string) {
  const recorded = periods.some((p) => date >= p.start && date <= recordedEnd(p, now));
  const estimates = [a.current, ...a.upcoming].filter((e): e is Estimate => e !== null);
  const predicted = !recorded && date > now && a.upcoming.some((e) => date >= e.start && date <= e.end);
  const ovulation = !recorded && estimates.some((e) => e.ovulation === date);
  const fertile = !recorded && !predicted && estimates.some((e) => e.fertileFrom !== null && date >= e.fertileFrom && date <= e.fertileTo!);
  return { recorded, predicted, fertile, ovulation };
}

/* ---------- storage ---------- */

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const validDate = (d: string) => DATE.test(d) && !Number.isNaN(Date.parse(d)) && new Date(`${d}T00:00:00Z`).toISOString().startsWith(d);
const isUuid = (v: string) => z.uuid().safeParse(v).success;
const keyFor = (userId: string, kind: string, date: string) => blindIndex(`${userId}|${kind}|${date}`);
const mine = (userId: string, id: string) => and(eq(s.cycleEntries.id, id), eq(s.cycleEntries.userId, userId));

export async function cycleData(db: Db, userId: string) {
  const rows = await db.select().from(s.cycleEntries).where(eq(s.cycleEntries.userId, userId));
  const periods: Period[] = [];
  const days: DayLog[] = [];
  for (const r of rows) {
    const value = { ...JSON.parse(decryptText(r.data)), id: r.id, demo: r.demo };
    if (r.kind === "period") periods.push(value);
    else days.push(value);
  }
  periods.sort((a, b) => b.start.localeCompare(a.start));
  days.sort((a, b) => b.date.localeCompare(a.date));
  return { periods, days };
}

export async function savePeriod(db: Db, userId: string, input: { start: string; end?: string | null; notes?: string | null }, id?: string) {
  const start = String(input.start ?? "");
  const end = input.end ? String(input.end) : null;
  const notes = String(input.notes ?? "").trim() || null;
  if (!validDate(start)) throw new UserError("Indica a data de início.");
  if (start > today()) throw new UserError("A data de início não pode ser no futuro.");
  if (end) {
    if (!validDate(end)) throw new UserError("Data de fim inválida.");
    if (end < start) throw new UserError("A data de fim é anterior à de início.");
    if (end > today()) throw new UserError("A data de fim não pode ser no futuro.");
    if (daysBetween(start, end) >= MAX_PERIOD) throw new UserError(`Um período não pode ter mais de ${MAX_PERIOD} dias. Confirma as datas.`);
  }
  if (notes && notes.length > 2000) throw new UserError("Notas demasiado longas.");
  const { periods } = await cycleData(db, userId);
  if (id && !periods.some((p) => p.id === id)) throw new UserError("Período não encontrado.");
  if (periods.some((p) => p.id !== id && start <= (p.end ?? p.start) && (end ?? start) >= p.start))
    throw new UserError("Já existe um período registado nessas datas.");

  const values = { key: keyFor(userId, "period", start), data: encryptText(JSON.stringify({ start, end, notes })), demo: false, updatedAt: new Date() };
  if (id) await db.update(s.cycleEntries).set(values).where(mine(userId, id));
  else await db.insert(s.cycleEntries).values({ ...values, userId, kind: "period" });
}

const optional = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (v === "" || v === undefined || v === null ? null : v), schema.nullable());
const scale = (min: number, max: number) => optional(z.coerce.number().int().min(min).max(max));
export const daySchema = z.object({
  date: z.string().refine(validDate, "Data inválida."),
  flow: optional(z.enum(FLOWS)),
  pain: scale(0, 3), mood: scale(1, 5), energy: scale(1, 5), sleep: scale(1, 5),
  symptoms: z.array(z.enum(Object.keys(SYMPTOMS) as [Symptom, ...Symptom[]])).default([]),
  mucus: optional(z.enum(MUCUS)),
  other: optional(z.string().trim().max(300)),
  notes: optional(z.string().trim().max(5000)),
});

/** One entry per day; saving an entirely empty day removes it. */
export async function saveDay(db: Db, userId: string, input: unknown) {
  const parsed = daySchema.safeParse(input);
  if (!parsed.success) throw new UserError("Há um valor inválido no registo do dia.");
  const { date, ...values } = parsed.data;
  if (date > today()) throw new UserError("Não é possível registar dias no futuro.");
  const key = keyFor(userId, "day", date);
  if (Object.values(values).every((v) => v === null || (Array.isArray(v) && !v.length))) {
    await db.delete(s.cycleEntries).where(and(eq(s.cycleEntries.userId, userId), eq(s.cycleEntries.key, key)));
    return false;
  }
  const data = encryptText(JSON.stringify({ date, ...values }));
  await db.insert(s.cycleEntries).values({ userId, kind: "day", key, data })
    .onConflictDoUpdate({ target: s.cycleEntries.key, set: { data, demo: false, updatedAt: new Date() } });
  return true;
}

export async function deleteEntry(db: Db, userId: string, id: string) {
  const [gone] = isUuid(id) ? await db.delete(s.cycleEntries).where(mine(userId, id)).returning({ id: s.cycleEntries.id }) : [];
  if (!gone) throw new UserError("Registo não encontrado.");
}

/** Removes every cycle and women's health record. Documents stay in the vault, unassociated. */
export async function deleteAllCycleData(db: Db, userId: string) {
  await db.transaction(async (tx) => {
    for (const t of [s.cycleEntries, s.womenRecords, s.pregnancies]) await tx.delete(t).where(eq(t.userId, userId));
    for (const type of ["feminina", "gravidez"])
      await tx.update(s.documents).set({ linkedType: null, linkedId: null }).where(and(eq(s.documents.userId, userId), eq(s.documents.linkedType, type)));
  });
}

/** Rows for backups and restores: plain content, re-encrypted and re-keyed on the way back in. */
export async function exportEntries(db: Db, userId: string) {
  const rows = await db.select().from(s.cycleEntries).where(eq(s.cycleEntries.userId, userId));
  return rows.map((r) => ({ kind: r.kind, demo: r.demo, ...JSON.parse(decryptText(r.data)) }));
}

export async function importEntries(db: Db, userId: string, rows: any[]) {
  await db.delete(s.cycleEntries).where(eq(s.cycleEntries.userId, userId));
  for (const { kind, demo, ...value } of rows) {
    if (kind !== "period" && kind !== "day") continue;
    const date = String(kind === "period" ? value.start : value.date);
    if (!validDate(date)) continue;
    await db.insert(s.cycleEntries).values({ userId, kind, demo: !!demo, key: keyFor(userId, kind, date), data: encryptText(JSON.stringify(value)) })
      .onConflictDoNothing();
  }
}
