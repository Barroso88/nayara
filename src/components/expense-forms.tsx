"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { saveCategoryAction, saveExpenseAction, type Result } from "@/app/actions";
import { toast } from "./client";

function useSubmit(action: (form: FormData) => Promise<Result>, done?: () => void) {
  const [pending, start] = useTransition();
  const router = useRouter();
  const submit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    start(async () => {
      const result = await action(form);
      toast(result);
      if (!result.ok) return;
      done?.();
      if (result.to) router.push(result.to);
    });
  };
  return [pending, submit] as const;
}

const chip = (on: boolean) => `rounded-full border px-3 py-1.5 text-sm ${on ? "border-sage-deep bg-sage-deep text-white" : "border-line bg-card"}`;

type Cat = { id: string; name: string; detailLabel: string; options: string[]; split: boolean };
type Initial = { id: string; categoryId: string; amount: string; detail: string; note: string; date: string; paidBy: string; monthly: boolean; split: boolean };

export function ExpenseForm({ categories, payers, initial }: { categories: Cat[]; payers: { id: string; name: string }[]; initial: Initial }) {
  const [categoryId, setCategory] = useState(initial.categoryId);
  const [detail, setDetail] = useState(initial.detail);
  const [paidBy, setPaidBy] = useState(initial.paidBy);
  const [adding, setAdding] = useState(false);
  const [split, setSplit] = useState(initial.split);
  const [pending, submit] = useSubmit(saveExpenseAction);
  const category = categories.find((c) => c.id === categoryId)!;
  const options = detail && !adding && !category.options.includes(detail) ? [...category.options, detail] : category.options;

  return (
    <form onSubmit={submit} className="card grid gap-4">
      <input type="hidden" name="id" value={initial.id} />
      <input type="hidden" name="categoryId" value={categoryId} />
      <input type="hidden" name="detail" value={detail} />
      <input type="hidden" name="paidBy" value={paidBy} />
      <div className="flex items-baseline justify-center gap-2 border-y border-[#c9a15f]/50 py-3">
        <input name="amount" aria-label="Valor em euros" inputMode="decimal" required autoFocus={!initial.id} placeholder="0,00" defaultValue={initial.amount}
          className="w-44 bg-transparent text-right font-serif text-4xl outline-none" />
        <span className="font-serif text-2xl">€</span>
      </div>
      <fieldset>
        <legend className="label">Categoria</legend>
        <div className="flex flex-wrap gap-2">
          {categories.map((c) => <button key={c.id} type="button" aria-pressed={c.id === categoryId} className={chip(c.id === categoryId)}
            onClick={() => { if (c.id !== categoryId) { setCategory(c.id); setDetail(""); setAdding(false); setSplit(c.split); } }}>{c.name}</button>)}
        </div>
      </fieldset>
      <fieldset>
        <legend className="label">{category.detailLabel}</legend>
        <div className="flex flex-wrap gap-2">
          {options.map((o) => <button key={o} type="button" aria-pressed={!adding && o === detail} className={chip(!adding && o === detail)}
            onClick={() => { setAdding(false); setDetail(o === detail ? "" : o); }}>{o}</button>)}
          <button type="button" className={chip(adding)} onClick={() => { setAdding(true); setDetail(""); }}>+ Novo</button>
        </div>
        {adding && <input className="input mt-2" aria-label={`Novo: ${category.detailLabel}`} autoFocus maxLength={60} value={detail} onChange={(e) => setDetail(e.target.value)} />}
      </fieldset>
      <div><label className="label" htmlFor="note">Nota (opcional)</label><input id="note" name="note" className="input" maxLength={500} defaultValue={initial.note} /></div>
      <div><label className="label" htmlFor="date">Data</label><input id="date" name="date" type="date" className="input" required defaultValue={initial.date} /></div>
      <fieldset>
        <legend className="label">Pago por</legend>
        <div className="flex flex-wrap gap-2">
          {payers.map((p) => <button key={p.id} type="button" aria-pressed={p.id === paidBy} className={chip(p.id === paidBy)} onClick={() => setPaidBy(p.id === paidBy ? "" : p.id)}>{p.name}</button>)}
          {payers.length > 1 && <button type="button" aria-pressed={paidBy === "ambos"} className={chip(paidBy === "ambos")} onClick={() => setPaidBy(paidBy === "ambos" ? "" : "ambos")}>{payers.length === 2 ? "Ambos" : "Todos"}</button>}
        </div>
      </fieldset>
      {payers.length > 1 && <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="split" className="size-4 accent-[var(--sage-deep)]" checked={split} onChange={(e) => setSplit(e.target.checked)} />Dividir por {payers.length}</label>}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="monthly" className="size-4 accent-[var(--sage-deep)]" defaultChecked={initial.monthly} />Repetir todos os meses</label>
      <button className="btn btn-primary justify-center" disabled={pending}>{pending ? "Um momento…" : "Guardar"}</button>
    </form>
  );
}

export function CategoryForm({ category }: { category?: { id: string; name: string; detailLabel: string; options: string[]; budget: number | null; split: boolean } }) {
  const [round, setRound] = useState(0);
  const [pending, submit] = useSubmit(saveCategoryAction, category ? undefined : () => setRound((n) => n + 1));
  const field = (name: string, label: string, value: string, extra?: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="block"><span className="label">{label}</span><input name={name} className="input" defaultValue={value} {...extra} /></label>
  );
  return (
    <form key={round} onSubmit={submit} className="mt-3 grid gap-3">
      <input type="hidden" name="id" value={category?.id ?? ""} />
      {field("name", "Nome", category?.name ?? "", { required: true, maxLength: 40 })}
      {field("detailLabel", "Pergunta", category?.detailLabel ?? "", { maxLength: 40, placeholder: "Refere-se a" })}
      <label className="block"><span className="label">Opções (uma por linha)</span><textarea name="options" className="input" rows={4} defaultValue={category?.options.join("\n") ?? ""} /></label>
      {field("budget", "Orçamento mensal em € (opcional)", category?.budget ? (category.budget / 100).toFixed(2).replace(".", ",") : "", { inputMode: "decimal" })}
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="split" className="size-4 accent-[var(--sage-deep)]" defaultChecked={category?.split} />Despesas a dividir</label>
      <button className="btn btn-primary justify-self-start" disabled={pending}>Guardar categoria</button>
    </form>
  );
}
