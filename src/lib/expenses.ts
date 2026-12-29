/** Household expenses: categories, their options and the spending. Shared by every account. */
import { and, asc, desc, eq, gte, isNotNull, lt } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { decryptText, encryptText } from "./crypto";
import { addMonths, today } from "./format";
import { UserError } from "./records";

const DEFAULTS: [string, string, string[]][] = [
  ["Casa", "Refere-se a", ["Renda", "Condomínio", "Luz", "Água", "Gás", "Internet"]],
  ["Supermercado", "Qual supermercado", ["Continente", "Pingo Doce", "Lidl", "Aldi", "Mercadona", "Intermarché", "Auchan"]],
  ["Carro", "Refere-se a", ["Combustível", "Seguro", "Revisão", "Portagens", "Estacionamento"]],
  ["Saúde", "Refere-se a", ["Farmácia", "Consulta", "Exames", "Seguro"]],
  ["Filhos", "Refere-se a", ["Escola", "Roupa", "Atividades", "Brinquedos"]],
  ["Animais", "Refere-se a", ["Alimentação", "Veterinário", "Higiene"]],
  ["Outros", "Refere-se a", []],
];

export async function categories(db: Db) {
  const load = () => db.select().from(s.expenseCategories).orderBy(asc(s.expenseCategories.createdAt), asc(s.expenseCategories.name));
  const rows = await load();
  if (rows.length) return rows;
  const now = Date.now();
  await db.insert(s.expenseCategories)
    .values(DEFAULTS.map(([name, detailLabel, options], i) => ({ name, detailLabel, options, split: name === "Casa", createdAt: new Date(now + i) })))
    .onConflictDoNothing();
  return load();
}

/** "1.482,60 €" or "86.35" to cents. */
export function toCents(value: string) {
  const text = value.replace(/[\s€]/g, "");
  const plain = text.includes(",") ? text.replace(/\./g, "").replace(",", ".") : text;
  if (!/^\d{1,7}(\.\d{1,2})?$/.test(plain)) throw new UserError("Indica um valor válido, por exemplo 86,35.");
  return Math.round(Number(plain) * 100);
}
export const euros = (cents: number) => (cents / 100).toLocaleString("pt-PT", { style: "currency", currency: "EUR" });

const Expense = z.object({
  categoryId: z.uuid("Escolhe a categoria."),
  amount: z.string(),
  detail: z.string().trim().max(60),
  note: z.string().trim().max(500),
  date: z.iso.date("Indica a data."),
  paidBy: z.union([z.uuid(), z.literal(""), z.literal("ambos")]),
  split: z.boolean(),
  monthly: z.boolean(),
});

export async function saveExpense(db: Db, input: unknown, id?: string) {
  const parsed = Expense.safeParse(input);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]!.message);
  const { amount, note, detail, monthly, paidBy, ...rest } = parsed.data;
  const category = (await categories(db)).find((c) => c.id === rest.categoryId);
  if (!category) throw new UserError("Categoria não encontrada.");
  const cents = toCents(amount);
  if (!cents) throw new UserError("O valor tem de ser maior que zero.");
  // A new shop or item is remembered for next time.
  const known = category.options.find((o) => o.toLowerCase() === detail.toLowerCase());
  if (detail && !known && category.options.length < 40)
    await db.update(s.expenseCategories).set({ options: [...category.options, detail] }).where(eq(s.expenseCategories.id, category.id));
  const values = {
    ...rest, cents, detail: known ?? (detail || null), note: note ? encryptText(note) : null,
    paidBy: paidBy && paidBy !== "ambos" ? paidBy : null, paidBoth: paidBy === "ambos", repeatDay: monthly ? Number(rest.date.slice(8)) : null,
  };
  if (!id) return (await db.insert(s.expenses).values(values).returning({ id: s.expenses.id }))[0]!.id;
  const [row] = await db.update(s.expenses).set(values).where(eq(s.expenses.id, id)).returning({ id: s.expenses.id });
  if (!row) throw new UserError("Despesa não encontrada.");
  return row.id;
}

export async function getExpense(db: Db, id: string) {
  if (!z.uuid().safeParse(id).success) return null;
  const [row] = await db.select().from(s.expenses).where(eq(s.expenses.id, id));
  return row ? { ...row, note: row.note ? decryptText(row.note) : "" } : null;
}

export async function deleteExpense(db: Db, id: string) {
  const [row] = await db.delete(s.expenses).where(eq(s.expenses.id, id)).returning({ id: s.expenses.id });
  if (!row) throw new UserError("Despesa não encontrada.");
}

const nextMonth = (date: string, repeatDay: number) => {
  const first = addMonths(`${date.slice(0, 7)}-01`, 1);
  const last = new Date(Number(first.slice(0, 4)), Number(first.slice(5, 7)), 0).getDate();
  return `${first.slice(0, 7)}-${String(Math.min(repeatDay, last)).padStart(2, "0")}`;
};

/** Creates the monthly expenses that have come due, up to the current month. */
export async function repeatDue(db: Db, now = today()) {
  const due = await db.select().from(s.expenses).where(and(isNotNull(s.expenses.repeatDay), lt(s.expenses.date, `${now.slice(0, 7)}-01`)));
  for (const first of due) {
    let row = first;
    while (row.date.slice(0, 7) < now.slice(0, 7)) {
      // Taking the flag off first means two pages opened at once cannot both create the next one.
      const [claimed] = await db.update(s.expenses).set({ repeatDay: null })
        .where(and(eq(s.expenses.id, row.id), isNotNull(s.expenses.repeatDay))).returning({ id: s.expenses.id });
      if (!claimed) break;
      const { id: _id, createdAt: _c, ...copy } = row;
      [row] = await db.insert(s.expenses).values({ ...copy, date: nextMonth(row.date, row.repeatDay!), repeatDay: row.repeatDay }).returning() as [typeof row];
    }
  }
}

/** Expenses from the first day of one month up to the end of another, newest first. */
export async function between(db: Db, fromMonth: string, toMonth: string) {
  const rows = await db.select().from(s.expenses)
    .where(and(gte(s.expenses.date, `${fromMonth}-01`), lt(s.expenses.date, addMonths(`${toMonth}-01`, 1))))
    .orderBy(desc(s.expenses.date), desc(s.expenses.createdAt));
  return rows.map((r) => ({ ...r, note: r.note ? decryptText(r.note) : "" }));
}

/**
 * What the shared expenses mean for each person. An expense paid by one person leaves the others
 * owing their part; one paid by all, or with no payer, leaves nothing to settle.
 */
export function shares(rows: { cents: number; split: boolean; paidBy: string | null }[], people: string[]) {
  const split = rows.filter((r) => r.split);
  const total = split.reduce((n, r) => n + r.cents, 0);
  const single = split.filter((r) => r.paidBy && people.includes(r.paidBy));
  const due = single.reduce((n, r) => n + r.cents, 0) / Math.max(1, people.length);
  // Positive: is owed money. Negative: owes.
  const balance = people.map((id) => ({ id, cents: Math.round(single.filter((r) => r.paidBy === id).reduce((n, r) => n + r.cents, 0) - due) }));
  return { total, each: Math.round(total / Math.max(1, people.length)), balance };
}

const Category = z.object({
  name: z.string().trim().min(1, "Indica o nome da categoria.").max(40),
  detailLabel: z.string().trim().max(40),
  options: z.string().max(2000),
  budget: z.string(),
  split: z.boolean(),
});

export async function saveCategory(db: Db, input: unknown, id?: string) {
  const parsed = Category.safeParse(input);
  if (!parsed.success) throw new UserError(parsed.error.issues[0]!.message);
  const { name, detailLabel, budget } = parsed.data;
  const all = await categories(db);
  if (all.some((c) => c.id !== id && c.name.toLowerCase() === name.toLowerCase())) throw new UserError("Já existe uma categoria com esse nome.");
  const values = {
    name, detailLabel: detailLabel || "Refere-se a",
    options: [...new Set(parsed.data.options.split("\n").map((o) => o.trim().slice(0, 60)).filter(Boolean))].slice(0, 40),
    budget: budget.trim() ? toCents(budget) || null : null,
    split: parsed.data.split,
  };
  if (!id) return (await db.insert(s.expenseCategories).values(values).returning({ id: s.expenseCategories.id }))[0]!.id;
  if (!all.some((c) => c.id === id)) throw new UserError("Categoria não encontrada.");
  await db.update(s.expenseCategories).set(values).where(eq(s.expenseCategories.id, id));
  return id;
}

/** Only empty categories go, so no spending disappears with them. */
export async function deleteCategory(db: Db, id: string) {
  if ((await db.select({ id: s.expenses.id }).from(s.expenses).where(eq(s.expenses.categoryId, id)).limit(1)).length)
    throw new UserError("Esta categoria tem despesas. Elimina-as ou muda-as de categoria primeiro.");
  await db.delete(s.expenseCategories).where(eq(s.expenseCategories.id, id));
}

export async function exportExpenses(db: Db) {
  const members = await db.select().from(s.familyMembers);
  const rows = await db.select().from(s.expenses).orderBy(asc(s.expenses.date));
  return {
    categories: await db.select().from(s.expenseCategories),
    expenses: rows.map(({ paidBy, note, createdAt: _c, ...r }) => ({ ...r, note: note ? decryptText(note) : "", paidBy: members.find((m) => m.id === paidBy)?.name ?? "" })),
  };
}

/** Puts back what is missing from a backup. What is there now is never changed, being common to everyone. */
export async function importExpenses(db: Db, backup: Awaited<ReturnType<typeof exportExpenses>>) {
  const members = await db.select().from(s.familyMembers);
  const ids = new Map<string, string>();
  for (const c of backup.categories ?? []) {
    const [found] = await db.select().from(s.expenseCategories).where(eq(s.expenseCategories.name, String(c.name)));
    if (!found) await db.insert(s.expenseCategories).values({ id: c.id, name: String(c.name), detailLabel: String(c.detailLabel), options: c.options, budget: c.budget, split: !!c.split }).onConflictDoNothing();
    ids.set(c.id, found?.id ?? c.id);
  }
  for (const e of backup.expenses ?? []) {
    const categoryId = ids.get(e.categoryId);
    if (!categoryId) continue;
    await db.insert(s.expenses).values({
      id: e.id, categoryId, cents: e.cents, detail: e.detail, date: e.date, repeatDay: e.repeatDay, split: !!e.split, paidBoth: !!e.paidBoth,
      note: e.note ? encryptText(e.note) : null, paidBy: members.find((m) => m.name === e.paidBy)?.id ?? null,
    }).onConflictDoNothing();
  }
}
