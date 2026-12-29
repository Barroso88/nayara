"use client";

import Link from "next/link";
import { CalendarDays, CheckSquare, FileText, Gift, Paperclip, Pencil, Pill, Stethoscope, Syringe, TestTube, Trash2 } from "lucide-react";
import { deleteAction } from "@/app/actions";
import type { RecordView } from "@/lib/record-view";
import { ActionButton } from "./client";

const ICONS: Record<string, typeof FileText> = { eventos: CalendarDays, consultas: Stethoscope, exames: TestTube, medicacao: Pill, vacinacao: Syringe, tarefas: CheckSquare, datas: Gift };

export function RecordCard({ view: v, deleteTo, onDeleted }: { view: RecordView; deleteTo: string | null; onDeleted?: () => void }) {
  const Icon = ICONS[v.resource] ?? FileText;
  const row = (label: string, value: React.ReactNode) => (
    <div key={label} className="flex justify-between gap-4 py-1.5 text-sm">
      <dt className="shrink-0 text-muted">{label}</dt>
      <dd className="min-w-0 break-words text-right font-semibold">{value}</dd>
    </div>
  );
  return (
    <div className="px-5 pb-5 pt-6">
      <div className="text-center">
        <span aria-hidden className="mx-auto grid size-14 place-items-center rounded-full border-[1.5px] border-[#c9a15f] text-[#a27c38]"><Icon size={24} strokeWidth={1.6} /></span>
        <h2 className="mt-3 break-words font-serif text-2xl">{v.title}</h2>
        <p className="text-xs text-muted">{v.category}{v.demo && " · demonstração"}</p>
        {v.date && (
          <div className="mt-4 border-y border-[#c9a15f]/35 py-3">
            <p className="font-serif text-xl">{v.date.main}</p>
            <p className="text-xs text-muted">{v.date.detail}</p>
          </div>
        )}
      </div>
      <dl className="mt-3">
        {v.facts.map((f) => row(f.label, f.value))}
        {v.partners && row("Partilhado com", v.partners)}
      </dl>
      {v.texts.map((t) => (
        <div key={t.label} className="mt-2 rounded-2xl bg-sage-soft p-3 text-sm">
          <p className="text-xs text-muted">{t.label}</p>
          <p className="whitespace-pre-wrap break-words">{t.value}</p>
        </div>
      ))}
      {v.attachable && (
        <div className="mt-3 text-sm">
          {v.attachments.map((d) => <Link key={d.id} href={`/documentos/${d.id}`} className="flex items-center gap-2 py-1 hover:underline"><Paperclip size={14} className="text-muted" />{d.title}</Link>)}
          <Link href={`/documentos/novo?ligarTipo=${v.resource}&ligarId=${v.id}`} className="inline-flex items-center gap-1.5 py-1 text-xs text-muted hover:underline"><Paperclip size={13} />Anexar documento</Link>
        </div>
      )}
      <div className="mt-4 flex gap-2">
        <Link href={`/${v.resource}/${v.id}/editar`} className="btn btn-primary flex-1 !min-h-11"><Pencil size={14} />{v.resource === "eventos" ? "Editar ou reagendar" : "Editar"}</Link>
        <ActionButton label="Eliminar" className="btn btn-danger !min-h-11 !px-3.5"
          confirm={`Eliminar este registo${v.partners ? ` também da conta de ${v.partners}` : ""}? ${v.attachments.length ? "Os documentos associados ficam guardados. " : ""}Não é possível anular.`}
          action={async () => {
            const result = await deleteAction(v.resource, v.id, deleteTo);
            if (result.ok) onDeleted?.();
            return result;
          }}>
          <Trash2 size={16} />
        </ActionButton>
      </div>
    </div>
  );
}
