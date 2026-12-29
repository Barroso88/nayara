import Link from "next/link";
import { notFound } from "next/navigation";
import { deleteExpenseAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { ExpenseForm } from "@/components/expense-forms";
import { categories, getExpense } from "@/lib/expenses";
import { family } from "@/lib/family";
import { today } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Despesa" };

export default async function EditExpense({ searchParams }: { searchParams: Promise<{ id?: string; categoria?: string }> }) {
  const { id, categoria } = await searchParams;
  const { db, user } = await requireUser();
  const row = id ? await getExpense(db, id) : null;
  if (id && !row) notFound();
  const cats = await categories(db);
  const payers = (await family(db)).filter((m) => m.userId);
  const back = row ? `/despesas?mes=${row.date.slice(0, 7)}` : "/despesas";
  return (
    <div className="mx-auto max-w-md">
      <div className="mb-3 flex items-center justify-between">
        <h1 className="font-serif text-2xl font-semibold">{row ? "Editar despesa" : "Nova despesa"}</h1>
        <Link href={back} className="btn btn-sm">Voltar</Link>
      </div>
      <ExpenseForm
        key={row?.id ?? "nova"}
        categories={cats.map((c) => ({ id: c.id, name: c.name, detailLabel: c.detailLabel, options: c.options, split: c.split }))}
        payers={payers.map((m) => ({ id: m.id, name: m.name.split(" ")[0]! }))}
        initial={{
          id: row?.id ?? "",
          categoryId: row?.categoryId ?? cats.find((c) => c.id === categoria)?.id ?? cats[0]!.id,
          amount: row ? (row.cents / 100).toFixed(2).replace(".", ",") : "",
          detail: row?.detail ?? "",
          note: row?.note ?? "",
          date: row?.date ?? today(),
          paidBy: row ? (row.paidBoth ? "ambos" : row.paidBy ?? "") : payers.find((m) => m.userId === user.id)!.id,
          monthly: !!row?.repeatDay,
          split: row ? row.split : (cats.find((c) => c.id === categoria) ?? cats[0]!).split,
        }}
      />
      {row && <ActionButton className="btn btn-danger mt-3" confirm="Eliminar esta despesa? Não é possível anular." action={deleteExpenseAction.bind(null, row.id)}>Eliminar despesa</ActionButton>}
    </div>
  );
}
