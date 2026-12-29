/** Generic, user-scoped CRUD. Every query here filters by userId. */
import { randomUUID } from "node:crypto";
import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { audit } from "./auth";
import { peopleIds, setPeople } from "./family";
import { decryptText, encryptBytes, encryptText } from "./crypto";
import { addDays, addMonths, MEASURES, unitFor, type MeasureKind } from "./format";
import { RESOURCES, type Field, type Resource, SHAREABLE } from "./resources";

export const TABLES = {
  eventos: s.events, consultas: s.appointments, exames: s.examinations, medicacao: s.medications,
  vacinacao: s.vaccinations, condicoes: s.medicalConditions, alergias: s.allergies, medidas: s.healthMeasurements,
  documentos: s.documents, tarefas: s.tasks, listas: s.listItems, datas: s.importantDates, notas: s.notes,
  diario: s.wellnessEntries, habitos: s.habits, feminina: s.womenRecords, gravidez: s.pregnancies,
} as const;

export type ResourceKey = keyof typeof TABLES;
export type Row<K extends ResourceKey> = (typeof TABLES)[K]["$inferSelect"];
export type AnyRow = Record<string, any> & { id: string; demo: boolean };

export class UserError extends Error {}

const isUuid = (v: string) => z.uuid().safeParse(v).success;
const table = (key: ResourceKey) => TABLES[key] as any;
const scoped = (key: ResourceKey, userId: string, id: string) => and(eq(table(key).id, id), eq(table(key).userId, userId));

function open(key: ResourceKey, row: any): AnyRow {
  const out = { ...row };
  for (const f of RESOURCES[key]!.fields) if (f.secret && out[f.name]) out[f.name] = decryptText(out[f.name]);
  return out;
}

export async function listRecords<K extends ResourceKey>(db: Db, userId: string, key: K): Promise<(Row<K> & AnyRow)[]> {
  const rows = await db.select().from(table(key)).where(eq(table(key).userId, userId));
  return rows.map((r) => open(key, r)) as any;
}

export async function getRecord<K extends ResourceKey>(db: Db, userId: string, key: K, id: string): Promise<(Row<K> & AnyRow) | null> {
  if (!isUuid(id)) return null;
  const [row] = await db.select().from(table(key)).where(scoped(key, userId, id));
  return row ? (open(key, row) as any) : null;
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

function fieldSchema(f: Field) {
  const label = f.label;
  let base: z.ZodType;
  if (f.type === "checkbox") return z.preprocess((v) => v === "on" || v === "true", z.boolean());
  if (f.type === "number") {
    base = z.coerce.number({ error: `${label}: indica um número.` })
      .min(f.min ?? -1e9, `${label}: valor demasiado baixo.`).max(f.max ?? 1e9, `${label}: valor demasiado alto.`);
  } else {
    let str = z.string().trim().max(f.type === "textarea" ? 20000 : 300, `${label}: texto demasiado longo.`);
    if (f.type === "date") str = str.regex(DATE, `${label}: data inválida.`);
    if (f.type === "time") str = str.regex(TIME, `${label}: hora inválida.`);
    if (f.type === "datetime") str = str.regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/, `${label}: data e hora inválidas.`);
    if (f.type === "times") str = str.refine((v) => v.split(",").every((t) => TIME.test(t.trim())), `${label}: usa o formato 08:00, 20:00.`);
    base = str;
    if (f.type === "select") {
      const values = f.options!.map((o) => (typeof o === "string" ? o : o.value));
      base = str.refine((v) => values.includes(v), `${label}: opção inválida.`);
      if (/^\d+$/.test(values[0]!)) base = base.transform(Number);
    }
  }
  const empty = (v: unknown) => (v === undefined || v === null || (typeof v === "string" && v.trim() === "") ? null : v);
  return f.required
    ? z.preprocess((v) => empty(v) ?? undefined, z.any().refine((v) => v !== undefined, `${label}: campo obrigatório.`).pipe(base))
    : z.preprocess(empty, base.nullable());
}

export function parseInput(resource: Resource, input: Record<string, unknown>) {
  const fields = resource.fields.filter((f) => f.type !== "file");
  // Fields with a column default must not be overwritten with null when absent.
  const shape = Object.fromEntries(fields.map((f) => [f.name, fieldSchema(f)]));
  const parsed = z.object(shape).safeParse(input);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]!.message);
  const data = parsed.data as Record<string, any>;
  for (const f of fields) if (data[f.name] === null && f.initial) data[f.name] = f.initial;
  return data;
}

const MAGIC: [string, number[], number][] = [
  ["application/pdf", [0x25, 0x50, 0x44, 0x46], 0],
  ["image/png", [0x89, 0x50, 0x4e, 0x47], 0],
  ["image/jpeg", [0xff, 0xd8, 0xff], 0],
  ["image/webp", [0x57, 0x45, 0x42, 0x50], 8],
];
export const MAX_FILE = 10 * 1024 * 1024;

/** The type comes from the file's bytes, never from what the browser declares. */
export function sniff(data: Buffer) {
  return MAGIC.find(([, bytes, at]) => bytes.every((b, i) => data[at + i] === b))?.[0] ?? null;
}

export type Upload = { name: string; data: Buffer };
type SaveOptions = { id?: string; settings?: s.Settings; upload?: Upload; link?: { type: string; id: string } | null };

/** Saves a record and, when an existing one is shared, the other accounts' copies too. */
export async function saveRecord(db: Db, userId: string, key: ResourceKey, input: Record<string, unknown>, opts: SaveOptions = {}) {
  const saved = await writeRecord(db, userId, key, input, opts);
  if (!opts.id) return saved.id;
  const next = saved.next ? [{ userId, recordId: saved.next }] : [];
  for (const peer of await peersOf(db, userId, key, opts.id)) {
    const copy = await writeRecord(db, peer.userId, key, input, { id: peer.recordId, settings: opts.settings });
    if (copy.next) next.push({ userId: peer.userId, recordId: copy.next });
    await audit(db, peer.userId, "registo alterado por outra conta", key);
  }
  await link(db, key, next); // the next occurrence of a repeating task stays shared
  return saved.id;
}

async function writeRecord(db: Db, userId: string, key: ResourceKey, input: Record<string, unknown>, opts: SaveOptions) {
  const resource = RESOURCES[key]!;
  const current = opts.id ? await getRecord(db, userId, key, opts.id) : null;
  if (opts.id && !current) throw new UserError("Registo não encontrado.");
  const data = parseInput(resource, input);

  if (key === "medidas") {
    const kind = data.kind as MeasureKind;
    const u = unitFor(kind, opts.settings ?? {});
    data.value = u.from(data.value);
    const m = MEASURES[kind];
    if (data.value < m.min || data.value > m.max) throw new UserError(`${m.label}: valor fora do intervalo possível.`);
    if (kind === "tensao" && !data.value2) throw new UserError("Indica também a diastólica.");
    if (kind !== "tensao") data.value2 = null;
  }
  if (data.endTime && data.startTime && data.endTime < data.startTime) throw new UserError("A hora de fim é anterior à de início.");
  const from = data.startDate ?? (data.endDate ? data.date : null);
  if (data.endDate && from && data.endDate < from) throw new UserError("A data de fim é anterior à de início.");
  if (data.times) data.times = [...new Set((data.times as string).split(",").map((t) => t.trim()))].sort().join(", ");

  for (const f of resource.fields) if (f.secret && data[f.name]) data[f.name] = encryptText(data[f.name]);

  let file: Buffer | undefined;
  if (key === "documentos") {
    if (opts.upload) {
      const mime = sniff(opts.upload.data);
      if (!mime) throw new UserError("Só são aceites ficheiros PDF, PNG, JPEG ou WebP.");
      if (opts.upload.data.length > MAX_FILE) throw new UserError("O ficheiro tem mais de 10 MB.");
      Object.assign(data, { fileName: opts.upload.name.slice(0, 200), mimeType: mime, size: opts.upload.data.length });
      file = encryptBytes(opts.upload.data);
    } else if (!current) throw new UserError("Escolhe um ficheiro.");
    // null removes the association; undefined leaves it as it is.
    if (opts.link === null) Object.assign(data, { linkedType: null, linkedId: null });
    if (opts.link) {
      const type = opts.link.type as ResourceKey;
      if (!RESOURCES[type]?.attachments || !(await getRecord(db, userId, type, opts.link.id)))
        throw new UserError("Associação inválida.");
      Object.assign(data, { linkedType: type, linkedId: opts.link.id });
    }
  }

  const t = table(key);
  return db.transaction(async (tx) => {
    let row: any;
    if (current) {
      [row] = await tx.update(t).set({ ...data, demo: false, updatedAt: new Date() }).where(scoped(key, userId, current.id)).returning();
    } else {
      [row] = (await tx.insert(t).values({ ...data, userId }).returning()) as any[];
    }
    if (file) {
      await tx.insert(s.documentBlobs).values({ documentId: row.id, data: file })
        .onConflictDoUpdate({ target: s.documentBlobs.documentId, set: { data: file } });
    }
    if (key === "medicacao") {
      await tx.delete(s.medicationSchedules).where(and(eq(s.medicationSchedules.medicationId, row.id), eq(s.medicationSchedules.userId, userId)));
      const times = row.times ? (row.times as string).split(", ") : [];
      if (times.length) await tx.insert(s.medicationSchedules).values(times.map((time) => ({ userId, medicationId: row.id, time })));
    }
    // Completing a repeating task creates the next one.
    let next: string | undefined;
    if (key === "tarefas" && row.status === "concluída" && current?.status !== "concluída" && row.recurrence !== "nunca" && row.dueDate) {
      const { id: _id, createdAt: _c, updatedAt: _u, ...copy } = row;
      [{ id: next }] = await tx.insert(s.tasks).values({ ...copy, status: "por fazer", dueDate: nextDate(row.dueDate, row.recurrence) }).returning({ id: s.tasks.id });
      const who = await peopleIds(tx as unknown as Db, userId, key, row.id);
      if (who.length) await tx.insert(s.recordPeople).values(who.map((memberId) => ({ userId, key, recordId: next!, memberId })));
      await tx.update(s.tasks).set({ recurrence: "nunca" }).where(scoped(key, userId, row.id));
    }
    return { id: row.id as string, next };
  });
}

export const nextDate = (date: string, recurrence: string, n = 1) =>
  recurrence === "diária" ? addDays(date, n)
    : recurrence === "semanal" ? addDays(date, 7 * n)
      : recurrence === "mensal" ? addMonths(date, n)
        : addMonths(date, 12 * n);

/** Deleting a shared record deletes it everywhere. */
export async function deleteRecord(db: Db, userId: string, key: ResourceKey, id: string) {
  const peers = await peersOf(db, userId, key, id);
  await removeRecord(db, userId, key, id);
  for (const peer of peers) {
    await removeRecord(db, peer.userId, key, peer.recordId);
    await audit(db, peer.userId, "registo eliminado por outra conta", key);
  }
}

async function removeRecord(db: Db, userId: string, key: ResourceKey, id: string) {
  if (!(await getRecord(db, userId, key, id))) throw new UserError("Registo não encontrado.");
  await db.delete(table(key)).where(scoped(key, userId, id));
  await db.delete(s.sharedRecords).where(shared(userId, key, id));
  await setPeople(db, userId, key, id, []);
  if (RESOURCES[key]!.attachments)
    // Documents outlive what they were filed under: they just become unassociated.
    await db.update(s.documents).set({ linkedType: null, linkedId: null })
      .where(and(eq(s.documents.userId, userId), eq(s.documents.linkedType, key), eq(s.documents.linkedId, id)));
}

export async function readFile(db: Db, userId: string, id: string) {
  const doc = await getRecord(db, userId, "documentos", id);
  if (!doc) return null;
  const [blob] = await db.select().from(s.documentBlobs).where(eq(s.documentBlobs.documentId, id));
  return blob ? { doc, data: blob.data } : null;
}

export async function logDose(db: Db, userId: string, medicationId: string, date: string, time: string, status: "tomada" | "falhada" | null) {
  const peers = await peersOf(db, userId, "medicacao", medicationId);
  await writeDose(db, userId, medicationId, date, time, status);
  for (const peer of peers) await writeDose(db, peer.userId, peer.recordId, date, time, status);
}

async function writeDose(db: Db, userId: string, medicationId: string, date: string, time: string, status: "tomada" | "falhada" | null) {
  const med = await getRecord(db, userId, "medicacao", medicationId);
  if (!med || !DATE.test(date) || !TIME.test(time)) throw new UserError("Toma inválida.");
  const where = and(eq(s.medicationLogs.userId, userId), eq(s.medicationLogs.medicationId, medicationId),
    eq(s.medicationLogs.date, date), eq(s.medicationLogs.time, time));
  const [previous] = await db.select().from(s.medicationLogs).where(where);
  await db.delete(s.medicationLogs).where(where);
  if (status) await db.insert(s.medicationLogs).values({ userId, medicationId, date, time, status });
  const delta = (previous?.status === "tomada" ? 1 : 0) - (status === "tomada" ? 1 : 0);
  if (med.stock !== null && delta)
    await db.update(s.medications).set({ stock: Math.max(0, med.stock + delta) }).where(scoped("medicacao", userId, medicationId));
}

export async function setHabitValue(db: Db, userId: string, habitId: string, date: string, delta: number) {
  if (!(await getRecord(db, userId, "habitos", habitId)) || !DATE.test(date) || !Number.isFinite(delta))
    throw new UserError("Hábito inválido.");
  const where = and(eq(s.habitLogs.userId, userId), eq(s.habitLogs.habitId, habitId), eq(s.habitLogs.date, date));
  const [log] = await db.select().from(s.habitLogs).where(where);
  const value = Math.max(0, (log?.value ?? 0) + delta);
  if (log) await db.update(s.habitLogs).set({ value }).where(where);
  else await db.insert(s.habitLogs).values({ userId, habitId, date, value });
}

/** Health happenings a document can be filed under, newest first. */
export async function happenings(db: Db, userId: string) {
  const [appointments, exams, vaccines, meds, conditions, events, women, pregnancy] = await Promise.all([
    listRecords(db, userId, "consultas"), listRecords(db, userId, "exames"), listRecords(db, userId, "vacinacao"),
    listRecords(db, userId, "medicacao"), listRecords(db, userId, "condicoes"), listRecords(db, userId, "eventos"),
    listRecords(db, userId, "feminina"), listRecords(db, userId, "gravidez"),
  ]);
  const item = (type: ResourceKey, group: string, id: string, title: string, date: string | null) =>
    ({ value: `${type}:${id}`, type, id, group, title, date });
  return [
    ...appointments.map((a) => item("consultas", "Consultas", a.id, `Consulta de ${a.specialty}`, a.date)),
    ...exams.map((x) => item("exames", "Exames", x.id, x.name, x.date)),
    ...vaccines.map((v) => item("vacinacao", "Vacinação", v.id, v.name, v.date)),
    ...meds.map((m) => item("medicacao", "Medicação", m.id, m.name, m.startDate)),
    ...conditions.map((c) => item("condicoes", "Histórico clínico", c.id, c.name, c.date)),
    ...events.map((e) => item("eventos", "Eventos", e.id, e.title, e.date)),
    ...women.map((w) => item("feminina", "Saúde feminina", w.id, w.title, w.date)),
    ...pregnancy.map((g) => item("gravidez", "Gravidez", g.id, g.title, g.date)),
  ].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
}

/** The other accounts of this app. It is a private, household app: no invitation is needed. */
export const otherPeople = (db: Db, userId: string) =>
  db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(ne(s.users.id, userId)).orderBy(s.users.name);

const shared = (userId: string, key: ResourceKey, recordId: string) =>
  and(eq(s.sharedRecords.userId, userId), eq(s.sharedRecords.key, key), eq(s.sharedRecords.recordId, recordId));

/** The other accounts' copies of a record. Empty unless the caller's own record is in a group. */
async function peersOf(db: Db, userId: string, key: ResourceKey, recordId: string) {
  const [own] = await db.select().from(s.sharedRecords).where(shared(userId, key, recordId));
  if (!own) return [];
  const peers = await db.select().from(s.sharedRecords).where(and(eq(s.sharedRecords.groupId, own.groupId), ne(s.sharedRecords.userId, userId)));
  const alive = await Promise.all(peers.map((p) => getRecord(db, p.userId, key, p.recordId)));
  return peers.filter((_, i) => alive[i]);
}

async function link(db: Db, key: ResourceKey, members: { userId: string; recordId: string }[]) {
  if (members.length < 2) return;
  const groupId = randomUUID();
  await db.insert(s.sharedRecords).values(members.map((m) => ({ ...m, key, groupId })));
}

/** Says who a record is about, in every account that shares it. */
export async function assignPeople(db: Db, userId: string, key: ResourceKey, recordId: string, memberIds: string[]) {
  if (!(await getRecord(db, userId, key, recordId))) throw new UserError("Registo não encontrado.");
  await setPeople(db, userId, key, recordId, memberIds);
  for (const peer of await peersOf(db, userId, key, recordId)) await setPeople(db, peer.userId, key, peer.recordId, memberIds);
}

/** The other accounts, split by whether they already have this record. */
export async function sharing(db: Db, userId: string, key: ResourceKey, recordId: string) {
  const ids = (await peersOf(db, userId, key, recordId)).map((p) => p.userId);
  const people = await otherPeople(db, userId);
  return { with: people.filter((p) => ids.includes(p.id)), others: people.filter((p) => !ids.includes(p.id)) };
}

/**
 * Creates the record the caller has just saved, new or old, in each chosen account that does not
 * have it yet, and links the copies so that from then on they change together. Returns who received it.
 */
export async function createForOthers(db: Db, userId: string, key: ResourceKey, sourceId: string, input: Record<string, unknown>, chosen: string[], settings?: s.Settings) {
  if (!SHAREABLE.includes(key) || !chosen.length || !(await getRecord(db, userId, key, sourceId))) return [];
  const people = (await sharing(db, userId, key, sourceId)).others.filter((p) => chosen.includes(p.id));
  if (!people.length) return [];
  const members: { userId: string; recordId: string }[] = [];
  for (const p of people) members.push({ userId: p.id, recordId: (await writeRecord(db, p.id, key, input, { settings })).id });
  const [own] = await db.select().from(s.sharedRecords).where(shared(userId, key, sourceId));
  if (own) await db.insert(s.sharedRecords).values(members.map((m) => ({ ...m, key, groupId: own.groupId })));
  else await link(db, key, [{ userId, recordId: sourceId }, ...members]);
  return people;
}
