/** Turns the chosen lines of a bulletin into vaccination records, without repeating what is there. */
import type { Db } from "@/db";
import type { BulletinDose } from "./bulletin";
import { accountsFor, tags } from "./family";
import { assignPeople, createForOthers, listRecords, saveRecord } from "./records";

/** Which doses the person already has. */
export async function alreadyThere(db: Db, userId: string, memberId: string, doses: BulletinDose[]) {
  const who = await tags(db, userId);
  const theirs = (await listRecords(db, userId, "vacinacao")).filter((v) => who.concerns("vacinacao", v.id, memberId));
  return doses.map((d) => theirs.some((v) => v.name === d.name && (d.kind === "planned" ? v.nextDoseDate === d.date : v.date === d.date)));
}

export async function importVaccines(db: Db, userId: string, memberId: string, doses: BulletinDose[]) {
  const have = await alreadyThere(db, userId, memberId, doses);
  const fresh = doses.filter((_, i) => !have[i]);
  const accounts = await accountsFor(db, userId, [memberId]);
  const add = async (input: Record<string, unknown>) => {
    const id = await saveRecord(db, userId, "vacinacao", input);
    await createForOthers(db, userId, "vacinacao", id, input, accounts);
    await assignPeople(db, userId, "vacinacao", id, [memberId]);
  };
  const planned = fresh.filter((d) => d.kind === "planned");
  const note = (d: BulletinDose) => d.until ? `Prevista no boletim do SNS entre ${d.date.split("-").reverse().join("/")} e ${d.until.split("-").reverse().join("/")}.` : "";
  const given = fresh.filter((d) => d.kind !== "planned").sort((a, b) => a.date.localeCompare(b.date));
  // The next dose goes on the latest administration of the same vaccine, when there is one.
  const carried = new Set<BulletinDose>();
  for (const d of given) {
    const latest = !given.some((o) => o.name === d.name && o.date > d.date);
    const next = latest ? planned.find((p) => p.name === d.name && !carried.has(p)) : undefined;
    if (next) carried.add(next);
    await add({ name: d.name, date: d.date, doseNumber: d.doseNumber ? String(d.doseNumber) : "", nextDoseDate: next?.date ?? "", notes: next ? note(next) : "" });
  }
  for (const p of planned) if (!carried.has(p)) await add({ name: p.name, nextDoseDate: p.date, notes: note(p) });
  return fresh.length;
}
