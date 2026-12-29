import Link from "next/link";
import { Plus } from "lucide-react";
import { deleteCategoryAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { CategoryForm } from "@/components/expense-forms";
import { Hero, MonthSwitch, Split, monthName, shiftMonth, tint } from "@/components/expense-ui";
import { family } from "@/lib/family";
import { between, categories, euros, repeatDue, shares } from "@/lib/expenses";
import { today } from "@/lib/format";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Despesas" };

export default async function Expenses({ searchParams }: { searchParams: Promise<{ mes?: string; categoria?: string }> }) {
  const { mes, categoria } = await searchParams;
  const { db } = await requireUser();
  await repeatDue(db);
  const month = /^(19|20)\d\d-(0[1-9]|1[0-2])$/.test(mes ?? "") ? mes! : today().slice(0, 7);
  const cats = await categories(db);
  const rows = await between(db, shiftMonth(month, -5), month);
  const members = await family(db);
  const now = rows.filter((r) => r.date.startsWith(month));
  const sum = (list: typeof rows) => list.reduce((n, r) => n + r.cents, 0);
  const adults = members.filter((m) => m.userId);
  const names = Object.fromEntries(adults.map((m) => [m.id, m.name.split(" ")[0]!]));
  const split = (items: typeof rows) => adults.length > 1 && <Split {...shares(items, adults.map((m) => m.id))} names={names} />;
  const current = cats.find((c) => c.id === categoria);
  const href = (m: string, c = current?.id) => `/despesas?mes=${m}${c ? `&categoria=${c}` : ""}`;

  const list = (items: typeof rows) => (
    <ul className="divide-y divide-line">
      {items.map((r) => {
        const cat = cats.find((c) => c.id === r.categoryId)!;
        const payer = members.find((m) => m.id === r.paidBy)?.name.split(" ")[0];
        return (
          <li key={r.id}>
            <Link href={`/despesas/nova?id=${r.id}`} className="flex items-center gap-3 py-2.5">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{r.detail || cat.name}</span>
                <span className="block truncate text-xs text-muted">{[`${Number(r.date.slice(8))} ${monthName(month, "short")}`, !current && cat.name, r.paidBoth ? "pago por ambos" : payer && `pago por ${payer}`, r.split && adults.length > 1 && "a dividir", r.note, r.repeatDay && "todos os meses"].filter(Boolean).join(" · ")}</span>
              </span>
              <span className="font-semibold whitespace-nowrap">{euros(r.cents)}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );

  if (current) {
    const own = rows.filter((r) => r.categoryId === current.id);
    const mine = own.filter((r) => r.date.startsWith(month));
    const total = sum(mine);
    const before = sum(own.filter((r) => r.date.startsWith(shiftMonth(month, -1))));
    const months = [-5, -4, -3, -2, -1, 0].map((n) => shiftMonth(month, n)).map((m) => ({ m, total: sum(own.filter((r) => r.date.startsWith(m))) }));
    const top = Math.max(1, ...months.map((m) => m.total));
    const byDetail = [...new Set(mine.map((r) => r.detail ?? "Sem indicação"))]
      .map((d) => ({ d, total: sum(mine.filter((r) => (r.detail ?? "Sem indicação") === d)) })).sort((a, b) => b.total - a.total);
    const change = before ? Math.round(((total - before) / before) * 100) : null;
    return (
      <div className="mx-auto max-w-xl space-y-4">
        <div className="flex items-center justify-between gap-2">
          <Link href={`/despesas?mes=${month}`} className="btn btn-sm">Voltar</Link>
          <MonthSwitch month={month} href={(m) => href(m)} />
        </div>
        <h1 className="font-serif text-3xl font-semibold">{current.name}</h1>
        <Hero label={`Total de ${monthName(month)}`} value={euros(total)} share={current.budget ? total / current.budget : null}>
          {[current.budget && `orçamento ${euros(current.budget)}`, change !== null && `${Math.abs(change)}% ${change > 0 ? "mais" : "menos"} que no mês anterior`].filter(Boolean).join(" · ")}
        </Hero>
        {split(mine)}
        <div className="card">
          <p className="mb-2 text-xs uppercase tracking-wider text-muted">Últimos 6 meses</p>
          <ul className="flex h-32 items-end gap-2">
            {months.map(({ m, total: t }) => (
              <li key={m} className="flex h-full flex-1 flex-col justify-end text-center" title={`${monthName(m)}: ${euros(t)}`}>
                <span className="text-[10px] text-muted">{t ? Math.round(t / 100) : ""}</span>
                <span className={`mx-auto w-full rounded-t-md ${m === month ? "bg-sage-deep" : "bg-sage-soft"}`} style={{ height: `${(t / top) * 70}%` }} />
                <span className="text-[11px] text-muted">{monthName(m, "short")}</span>
              </li>
            ))}
          </ul>
        </div>
        {byDetail.length > 0 && (
          <div className="card">
            <p className="mb-1 text-xs uppercase tracking-wider text-muted">{current.detailLabel}</p>
            <ul className="divide-y divide-line">{byDetail.map(({ d, total: t }) => <li key={d} className="flex justify-between py-2"><span>{d}</span><strong>{euros(t)}</strong></li>)}</ul>
          </div>
        )}
        <div className="card">{mine.length ? list(mine) : <p className="text-sm text-muted">Sem despesas neste mês.</p>}</div>
        <Link href={`/despesas/nova?categoria=${current.id}`} className="btn btn-primary w-full justify-center"><Plus size={15} />Nova despesa</Link>
        <details className="card">
          <summary className="cursor-pointer font-semibold">Editar categoria</summary>
          <CategoryForm key={current.id} category={current} />
          <ActionButton className="btn btn-danger mt-3" confirm={`Eliminar a categoria ${current.name}?`} action={deleteCategoryAction.bind(null, current.id)}>Eliminar categoria</ActionButton>
        </details>
      </div>
    );
  }

  const total = sum(now);
  const planned = cats.reduce((n, c) => n + (c.budget ?? 0), 0);
  // Against the budget, only the categories that have one count.
  const budgeted = sum(now.filter((r) => cats.find((c) => c.id === r.categoryId)?.budget));
  const spent = cats.map((c, i) => ({ c, i, total: sum(now.filter((r) => r.categoryId === c.id)) })).sort((a, b) => b.total - a.total);
  const top = Math.max(1, ...spent.map((x) => x.total));
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <div className="flex items-center justify-between gap-2">
        <h1 className="font-serif text-3xl font-semibold">Despesas</h1>
        <MonthSwitch month={month} href={(m) => href(m)} />
      </div>
      <Hero label={`Total de ${monthName(month)}`} value={euros(total)} share={planned ? budgeted / planned : null}>
        {planned ? `orçamento ${euros(planned)} · ${budgeted <= planned ? `sobram ${euros(planned - budgeted)}` : `passou ${euros(budgeted - planned)}`}` : null}
      </Hero>
      {split(now)}
      <Link href="/despesas/nova" className="btn btn-primary w-full justify-center"><Plus size={15} />Nova despesa</Link>
      <ul className="card divide-y divide-line !py-1">
        {spent.map(({ c, i, total: t }) => (
          <li key={c.id}>
            <Link href={href(month, c.id)} className="flex items-center gap-3 py-2.5">
              <span className="grid size-10 shrink-0 place-items-center rounded-xl text-sm font-bold" style={{ background: tint(i)[0], color: tint(i)[1] }}>{c.name.slice(0, 2)}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{c.name}</span>
                <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-line"><span className="block h-full rounded-full" style={{ width: `${(t / (c.budget || top)) * 100}%`, maxWidth: "100%", background: c.budget && t > c.budget ? "var(--rose-deep)" : tint(i)[1] }} /></span>
              </span>
              <span className={`whitespace-nowrap font-semibold ${t ? "" : "text-muted"}`}>{euros(t)}</span>
            </Link>
          </li>
        ))}
      </ul>
      {now.length > 0 && <div className="card"><p className="mb-1 text-xs uppercase tracking-wider text-muted">Movimentos</p>{list(now)}</div>}
      <details className="card">
        <summary className="cursor-pointer font-semibold">Nova categoria</summary>
        <CategoryForm />
      </details>
    </div>
  );
}
