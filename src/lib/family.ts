/** The household: its members and who each record is about. Common to every account of this app. */
import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { UserError } from "./records";

export const ROLES = ["Pai", "Mãe", "Filho", "Filha", "Avô", "Avó", "Cão", "Cadela", "Gato", "Gata"];

/** Gynaecological and pregnancy records are always about the account holder. */
export const forPeople = (key: string) => key !== "feminina" && key !== "gravidez";

/** Every member. Accounts are members too, added the first time the family is read. */
export async function family(db: Db) {
  const [members, users] = await Promise.all([
    db.select().from(s.familyMembers).orderBy(asc(s.familyMembers.createdAt)),
    db.select({ id: s.users.id, name: s.users.name }).from(s.users).orderBy(asc(s.users.createdAt)),
  ]);
  const missing = users.filter((u) => !members.some((m) => m.userId === u.id));
  if (!missing.length) return members;
  await db.insert(s.familyMembers).values(missing.map((u) => ({ userId: u.id, name: u.name }))).onConflictDoNothing();
  return db.select().from(s.familyMembers).orderBy(asc(s.familyMembers.createdAt));
}

const Member = z.object({
  name: z.string().trim().min(1, "Indica o nome.").max(80),
  role: z.string().trim().max(40),
});

export async function saveMember(db: Db, input: unknown, id?: string) {
  const data = Member.safeParse(input);
  if (!data.success) throw new UserError(data.error.issues[0]!.message);
  if (!id) return void (await db.insert(s.familyMembers).values(data.data));
  if (!(await family(db)).some((m) => m.id === id)) throw new UserError("Membro não encontrado.");
  await db.update(s.familyMembers).set(data.data).where(eq(s.familyMembers.id, id));
}

/** Members with an account stay for as long as the account does. */
export async function removeMember(db: Db, id: string) {
  const member = (await family(db)).find((m) => m.id === id);
  if (!member) throw new UserError("Membro não encontrado.");
  if (member.userId) throw new UserError("Este membro tem conta e não pode ser removido aqui.");
  await db.delete(s.familyMembers).where(eq(s.familyMembers.id, id));
}

/**
 * The other accounts that should get a record because of who it is about: all of them when it is
 * about someone without an account (a child, a pet), otherwise those of the adults chosen.
 */
export async function accountsFor(db: Db, userId: string, memberIds: string[]) {
  const members = await family(db);
  const chosen = members.filter((m) => memberIds.includes(m.id));
  const everyone = chosen.some((m) => !m.userId);
  return (everyone ? members : chosen).flatMap((m) => (m.userId && m.userId !== userId ? [m.userId] : []));
}

const about = (userId: string, key: string, recordId: string) =>
  and(eq(s.recordPeople.userId, userId), eq(s.recordPeople.key, key), eq(s.recordPeople.recordId, recordId));

export async function setPeople(db: Db, userId: string, key: string, recordId: string, memberIds: string[]) {
  const chosen = forPeople(key) ? (await family(db)).filter((m) => memberIds.includes(m.id)) : [];
  await db.delete(s.recordPeople).where(about(userId, key, recordId));
  if (chosen.length) await db.insert(s.recordPeople).values(chosen.map((m) => ({ userId, key, recordId, memberId: m.id })));
}

export const peopleIds = async (db: Db, userId: string, key: string, recordId: string) =>
  (await db.select().from(s.recordPeople).where(about(userId, key, recordId))).map((r) => r.memberId);

/** Which of the user's records are about whom, keyed by "resource:recordId". */
export async function tags(db: Db, userId: string) {
  const [members, rows] = await Promise.all([family(db), db.select().from(s.recordPeople).where(eq(s.recordPeople.userId, userId))]);
  const map = new Map<string, typeof members>();
  for (const member of members)
    for (const row of rows.filter((r) => r.memberId === member.id))
      map.set(`${row.key}:${row.recordId}`, [...(map.get(`${row.key}:${row.recordId}`) ?? []), member]);
  const of = (key: string, id: string) => map.get(`${key}:${id}`) ?? [];
  return {
    members,
    me: members.find((m) => m.userId === userId)!,
    of,
    /** "Sofia, Gucci", or nothing when the record is general. */
    names: (key: string, id: string) => of(key, id).map((m) => m.name.split(" ")[0]).join(", "),
    /** Whether a record concerns this member; untagged records count as the account holder's own. */
    concerns: (key: string, id: string, memberId: string) => {
      const who = of(key, id);
      return who.length ? who.some((m) => m.id === memberId) : members.find((m) => m.id === memberId)?.userId === userId;
    },
  };
}

/** Leaves out records that are only about other people, so health summaries never mix two people. */
export async function own<T extends { id: string }>(db: Db, userId: string, key: string, rows: T[]) {
  const t = await tags(db, userId);
  return rows.filter((r) => t.concerns(key, r.id, t.me.id));
}
