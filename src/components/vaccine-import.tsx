"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { importVaccinesAction, readBulletinAction } from "@/app/actions";
import type { BulletinDose } from "@/lib/bulletin";
import { toast } from "./client";

type Review = { person: string; memberId: string; doses: BulletinDose[]; have: boolean[] };
const day = (d: string) => d.split("-").reverse().join("/");
// A tuberculin test is in the bulletin but is not a vaccine, and unknown lines need a human look.
const wanted = (d: BulletinDose, have: boolean) => !have && d.kind !== "check" && !d.name.startsWith("Prova ");

export function VaccineImport({ members, me }: { members: { id: string; name: string }[]; me: string }) {
  const [file, setFile] = useState<File | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [off, setOff] = useState<Set<number>>(new Set());
  const [keep, setKeep] = useState(true);
  const [pending, start] = useTransition();
  const router = useRouter();

  const read = (chosen: File, memberId?: string) => start(async () => {
    const form = new FormData();
    form.set("file", chosen);
    if (memberId) form.set("memberId", memberId);
    const result = await readBulletinAction(form);
    if (!result.ok || !result.review) return toast(result);
    setReview(result.review);
    setOff(new Set(result.review.doses.flatMap((d, i) => (wanted(d, result.review!.have[i]!) ? [] : [i]))));
  });

  const save = () => start(async () => {
    const form = new FormData();
    form.set("memberId", review!.memberId);
    form.set("doses", JSON.stringify(review!.doses.filter((_, i) => !off.has(i) && !review!.have[i])));
    if (keep && file) form.set("file", file);
    const result = await importVaccinesAction(form);
    toast(result);
    if (result.ok && result.to) router.push(result.to);
  });

  const count = review ? review.doses.filter((_, i) => !off.has(i) && !review.have[i]).length : 0;
  return (
    <div className="card grid gap-4">
      <div>
        <label className="label" htmlFor="bulletin">Boletim em PDF</label>
        <input id="bulletin" type="file" accept="application/pdf" className="input" disabled={pending}
          onChange={(e) => {
            const chosen = e.target.files?.[0];
            if (!chosen) return;
            setFile(chosen); setReview(null); read(chosen);
          }} />
      </div>
      {pending && !review && <p className="text-sm text-muted">A ler o boletim…</p>}
      {review && (
        <>
          <p className="text-sm">Boletim de <strong>{review.person}</strong></p>
          <div>
            <label className="label" htmlFor="bulletin-for">Para quem</label>
            <select id="bulletin-for" className="input" value={review.memberId} disabled={pending} onChange={(e) => read(file!, e.target.value)}>
              {members.map((m) => <option key={m.id} value={m.id}>{m.name}{m.id === me ? " (eu)" : ""}</option>)}
            </select>
          </div>
          <ul>
            {review.doses.map((d, i) => (
              <li key={i} className="border-b border-line last:border-0">
                <label className="flex items-center gap-3 py-2 text-sm">
                  <input type="checkbox" className="size-4 shrink-0 accent-[var(--sage-deep)]" checked={!off.has(i) && !review.have[i]} disabled={review.have[i]}
                    onChange={() => setOff((x) => { const next = new Set(x); if (!next.delete(i)) next.add(i); return next; })} />
                  <span className="min-w-0 flex-1">
                    <span className="block">{d.name}</span>
                    <span className="block text-xs text-muted">
                      {d.kind === "planned" ? `Por administrar: ${day(d.date)}${d.until ? ` a ${day(d.until)}` : ""}` : day(d.date)}
                      {d.doseNumber && ` · ${d.doseNumber}.ª dose`}
                    </span>
                  </span>
                  {review.have[i] ? <span className="chip">já existe</span> : d.kind === "check" ? <span className="chip !bg-rose-soft">confirmar</span> : null}
                </label>
              </li>
            ))}
          </ul>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--sage-deep)]" checked={keep} onChange={(e) => setKeep(e.target.checked)} />Guardar o PDF no Cofre de Saúde</label>
          <button type="button" className="btn btn-primary justify-self-end" disabled={pending || !count} onClick={save}>{pending ? "Um momento…" : `Importar ${count}`}</button>
        </>
      )}
    </div>
  );
}
