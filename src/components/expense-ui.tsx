import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { euros } from "@/lib/expenses";
import { addMonths, today } from "@/lib/format";

const TINTS = [["#e6ebf7", "#3d5391"], ["#e7f0e4", "#4f7444"], ["#f8ecdc", "#8f5f1d"], ["#f8e5ea", "#9e4860"], ["#ece7f6", "#63509a"], ["#e0eef0", "#2f6a72"], ["#eeeae2", "#6e6553"]];
export const tint = (i: number) => TINTS[i % TINTS.length] as [string, string];

export const monthName = (month: string, style: "long" | "short" = "long") =>
  new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)) - 1, 1).toLocaleDateString("pt-PT", { month: style });
export const shiftMonth = (month: string, n: number) => addMonths(`${month}-01`, n).slice(0, 7);

export function MonthSwitch({ month, href }: { month: string; href: (month: string) => string }) {
  return (
    <div className="flex items-center gap-1">
      <Link className="btn btn-sm" href={href(shiftMonth(month, -1))} aria-label="Mês anterior"><ChevronLeft size={15} /></Link>
      <span className="min-w-[7.5rem] text-center text-sm font-semibold capitalize">{monthName(month)}{month.slice(0, 4) !== today().slice(0, 4) && ` ${month.slice(0, 4)}`}</span>
      <Link className="btn btn-sm" href={href(shiftMonth(month, 1))} aria-label="Mês seguinte"><ChevronRight size={15} /></Link>
    </div>
  );
}

/** The month's shared expenses: each person's part and who owes whom. */
export function Split({ total, each, balance, names }: { total: number; each: number; balance: { id: string; cents: number }[]; names: Record<string, string> }) {
  if (!total) return null;
  const owed = balance.filter((b) => b.cents > 0);
  const owes = balance.filter((b) => b.cents < 0);
  return (
    <div className="card !border-[#c9a15f]/50">
      <p className="text-xs uppercase tracking-wider text-muted">A dividir por {balance.length}</p>
      <div className="mt-1 flex items-baseline justify-between gap-2">
        <span>{euros(total)}</span>
        <strong className="font-serif text-2xl">{euros(each)} <span className="text-sm font-normal text-muted">cada um</span></strong>
      </div>
      <p className="mt-2 border-t border-line pt-2 text-sm font-semibold">
        {!owed.length ? "Contas certas, não há nada a acertar."
          : balance.length === 2 ? `${names[owes[0]!.id]} deve ${euros(-owes[0]!.cents)} a ${names[owed[0]!.id]}`
          : balance.filter((b) => b.cents).map((b) => `${names[b.id]} ${b.cents > 0 ? "recebe" : "deve"} ${euros(Math.abs(b.cents))}`).join(" · ")}
      </p>
    </div>
  );
}

export function Hero({ label, value, children, share }: { label: string; value: string; children?: React.ReactNode; share?: number | null }) {
  return (
    <div className="rounded-[1.5rem] border border-[#c9a15f] bg-gradient-to-br from-[#1d2740] to-[#35466e] p-5 text-white">
      <p className="text-[11px] uppercase tracking-[0.1em] opacity-75">{label}</p>
      <p className="font-serif text-4xl">{value}</p>
      {children && <p className="text-sm opacity-85">{children}</p>}
      {share != null && <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-white/20"><div className="h-full rounded-full bg-[#d8b26e]" style={{ width: `${Math.min(100, share * 100)}%` }} /></div>}
    </div>
  );
}
