/** Export, restore and automatic encrypted backups of one user's data. */
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { and, eq, inArray, lt } from "drizzle-orm";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { decryptBytes, decryptText, encryptBytes, encryptText } from "./crypto";
import { exportEntries, importEntries } from "./cycle";
import { exportOwn } from "./couple";
import { exportExpenses, importExpenses } from "./expenses";
import { family, tags } from "./family";
import { addMonths, today } from "./format";
import { RESOURCES } from "./resources";
import { sniff, TABLES, UserError, type ResourceKey } from "./records";

const CHILDREN = { medicationSchedules: s.medicationSchedules, medicationLogs: s.medicationLogs, habitLogs: s.habitLogs, notifications: s.notifications };
const secrets = (key: string) => (RESOURCES[key]?.fields ?? []).filter((f) => f.secret).map((f) => f.name);

export async function exportData(db: Db, userId: string) {
  const [profile] = await db.select().from(s.profiles).where(eq(s.profiles.userId, userId));
  const data: Record<string, any[]> = {};
  for (const [key, table] of Object.entries({ ...TABLES, ...CHILDREN }) as [string, any][]) {
    const rows: any[] = await db.select().from(table).where(eq(table.userId, userId));
    data[key] = rows.map(({ userId: _u, ...row }) => {
      for (const n of secrets(key)) if (row[n]) row[n] = decryptText(row[n]);
      return row;
    });
  }
  data.ciclo = await exportEntries(db, userId);
  const despesas = await exportExpenses(db);
  const aDois = await exportOwn(db, userId);
  const who = await tags(db, userId);
  data.paraQuem = (await db.select().from(s.recordPeople).where(eq(s.recordPeople.userId, userId)))
    .map((r) => ({ key: r.key, recordId: r.recordId, name: who.members.find((m) => m.id === r.memberId)!.name }));
  const ids = data.documentos!.map((d) => d.id);
  const blobs = ids.length ? await db.select().from(s.documentBlobs).where(inArray(s.documentBlobs.documentId, ids)) : [];
  const { userId: _u, photo, ...rest } = profile!;
  return {
    app: "minha-vida", version: 1, exportedAt: new Date().toISOString(),
    profile: { ...rest, photo: photo ? photo.toString("base64") : null },
    data,
    despesas,
    aDois,
    files: blobs.map((b) => ({ documentId: b.documentId, data: decryptBytes(b.data).toString("base64") })),
  };
}

const revive = (row: any) => {
  const out = { ...row };
  for (const k of ["createdAt", "updatedAt"]) if (out[k]) out[k] = new Date(out[k]);
  return out;
};

/** Replaces the user's records with the ones in the backup, all or nothing. */
export async function importData(db: Db, userId: string, backup: any) {
  if (backup?.app !== "minha-vida" || backup?.version !== 1 || !backup.data || !Array.isArray(backup.files))
    throw new UserError("Este ficheiro não é uma cópia de segurança desta aplicação.");
  await db.transaction(async (tx) => {
    for (const t of [...Object.values(CHILDREN), ...Object.values(TABLES)] as any[]) await tx.delete(t).where(eq(t.userId, userId));
    for (const [key, table] of Object.entries(TABLES) as [ResourceKey, any][]) {
      for (const row of backup.data[key] ?? []) {
        const clean = revive(row);
        for (const n of secrets(key)) if (clean[n]) clean[n] = encryptText(String(clean[n]));
        await tx.insert(table).values({ ...clean, userId });
      }
    }
    // Child rows may only point at records that came in with this same backup.
    const meds = new Set((backup.data.medicacao ?? []).map((r: any) => r.id));
    const habits = new Set((backup.data.habitos ?? []).map((r: any) => r.id));
    for (const [key, table] of Object.entries(CHILDREN) as [string, any][]) {
      for (const row of backup.data[key] ?? []) {
        if (row.medicationId && !meds.has(row.medicationId)) continue;
        if (row.habitId && !habits.has(row.habitId)) continue;
        await tx.insert(table).values({ ...revive(row), userId });
      }
    }
    // Who each record is about is matched to the family by name.
    if (Array.isArray(backup.data.paraQuem)) {
      await tx.delete(s.recordPeople).where(eq(s.recordPeople.userId, userId));
      const members = await family(tx as unknown as Db);
      const came = new Set(Object.keys(TABLES).flatMap((key) => (backup.data[key] ?? []).map((r: any) => `${key}:${r.id}`)));
      for (const r of backup.data.paraQuem) {
        const member = members.find((m) => m.name === r.name);
        if (member && came.has(`${r.key}:${r.recordId}`))
          await tx.insert(s.recordPeople).values({ userId, key: r.key, recordId: r.recordId, memberId: member.id }).onConflictDoNothing();
      }
    }
    if (backup.despesas) await importExpenses(tx as unknown as Db, backup.despesas);
    // Copies made before the cycle module existed leave those entries untouched.
    if (Array.isArray(backup.data.ciclo)) await importEntries(tx as unknown as Db, userId, backup.data.ciclo);
    const docs = new Set((backup.data.documentos ?? []).map((r: any) => r.id));
    for (const f of backup.files) {
      const data = Buffer.from(String(f.data), "base64");
      if (docs.has(f.documentId) && sniff(data)) await tx.insert(s.documentBlobs).values({ documentId: f.documentId, data: encryptBytes(data) });
    }
    const p = backup.profile ?? {};
    const photo = p.photo ? Buffer.from(p.photo, "base64") : null;
    const { updatedAt: _t, photo: _p, userId: _u, photoType: _pt, ...fields } = p;
    await tx.update(s.profiles).set({ ...fields, photo, photoType: photo ? sniff(photo) : null, updatedAt: new Date() }).where(eq(s.profiles.userId, userId));
  });
}

const KEEP = 14;

/** One encrypted snapshot per user per day, plus the audit-log retention rule. */
export async function dailyMaintenance(db: Db, dir = "data/backups") {
  for (const user of await db.select().from(s.users)) {
    const folder = `${dir}/${user.id}`;
    mkdirSync(folder, { recursive: true });
    const file = `${folder}/${today()}.copia`;
    if (!readdirSync(folder).includes(`${today()}.copia`))
      writeFileSync(file, encryptBytes(Buffer.from(JSON.stringify(await exportData(db, user.id)))), { mode: 0o600 });
    for (const old of readdirSync(folder).sort().slice(0, -KEEP)) rmSync(`${folder}/${old}`);
    const [profile] = await db.select().from(s.profiles).where(eq(s.profiles.userId, user.id));
    const months = profile?.settings.auditMonths ?? 12;
    await db.delete(s.auditLogs).where(and(eq(s.auditLogs.userId, user.id), lt(s.auditLogs.createdAt, new Date(addMonths(today(), -months)))));
  }
}
