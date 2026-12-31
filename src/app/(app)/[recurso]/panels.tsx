/** Extra summaries shown above the list of some record types. */
import { and, eq, gte } from "drizzle-orm";
import Link from "next/link";
import { Bell, Check, Pill, Pin, Undo2, X } from "lucide-react";
import { doseAction, quickAction } from "@/app/actions";
import { Bubble } from "@/components/art";
import { ActionButton } from "@/components/client";
import { Card, Empty, Row } from "@/components/ui";
import type { Db } from "@/db";
import { medicationLogs, type Settings } from "@/db/schema";
import { addDays, daysBetween, fmtDate, today } from "@/lib/format";
import type { AnyRow } from "@/lib/records";

type Props = { db: Db; userId: string; settings: Settings; rows: AnyRow[] };

async function Medication({ db, userId, settings, rows }: Props) {
  const now = today();
  const logs = await db.select().from(medicationLogs).where(and(eq(medicationLogs.userId, userId), gte(medicationLogs.date, addDays(now, -14))));
  const slots = rows.filter((m) => m.status === "ativo" && (!m.startDate || m.startDate <= now) && (!m.endDate || m.endDate >= now))
    .flatMap((m) => (m.times ? (m.times as string).split(", ") : []).map((time) => ({ m, time })))
    .sort((a, b) => a.time.localeCompare(b.time));
  const name = (id: string) => rows.find((m) => m.id === id)?.name as string | undefined;
  const logOf = (id: string, time: string) => logs.find((l) => l.medicationId === id && l.date === now && l.time === time);
  const next = slots.find(({ m, time }) => !logOf(m.id, time));
  const ending = rows.filter((m) => m.status === "ativo" && m.endDate && m.endDate >= now && daysBetween(now, m.endDate) <= 14)
    .sort((a, b) => a.endDate.localeCompare(b.endDate));
  return (
    <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
      <div className="min-w-0 space-y-3">
        <Card>
          {next ? (
            <>
              <Link href={`/medicacao/${next.m.id}`} className="flex items-center gap-3">
                <Bubble tint="rose" className="size-12"><Pill size={22} /></Bubble>
                <span className="min-w-0 flex-1">
                  <span className="block font-bold">{next.m.name}</span>
                  <span className="block text-xs text-muted">{[next.m.dosage, next.m.frequency].filter(Boolean).join(" • ")}</span>
                </span>
                <span className="chip">Ativo</span>
              </Link>
              <p className="mb-2 mt-4 flex justify-between border-t border-line pt-3 text-sm font-bold">Tomar agora <span className="font-medium text-muted">{next.time}</span></p>
              <ActionButton className="btn btn-primary w-full !min-h-12" action={doseAction.bind(null, next.m.id, now, next.time, "tomada")}><Check size={16} />Registar Toma</ActionButton>
            </>
          ) : <Empty text={slots.length ? "Todas as tomas de hoje estão registadas." : "Sem tomas programadas para hoje."} />}
        </Card>
        {slots.length > 0 && (
          <Card title="Próximas tomas" className="!pb-2">
            <ol>{slots.map(({ m, time }) => {
              const log = logOf(m.id, time);
              return (
                <li key={m.id + time} className="flex items-center gap-3 border-t border-line py-2 first:border-0 first:pt-0">
                  <span aria-hidden className={`size-4 shrink-0 rounded-full border-2 ${log?.status === "tomada" ? "border-sage bg-sage" : log ? "border-rose bg-rose" : "border-muted"}`} />
                  <span className="w-12 shrink-0 text-sm font-semibold">{time}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm">{m.name}</span>
                    {log && <span className="text-xs text-muted">{log.status === "tomada" ? "Tomada" : "Não efetuada"}</span>}
                  </span>
                  {log ? <ActionButton label="Anular registo" className="btn btn-sm" action={doseAction.bind(null, m.id, now, time, null)}><Undo2 size={14} /></ActionButton> : (
                    <>
                      <ActionButton label={`Tomei ${m.name} das ${time}`} className="btn btn-sm" action={doseAction.bind(null, m.id, now, time, "tomada")}><Check size={14} /></ActionButton>
                      <ActionButton label="Toma não efetuada" className="btn btn-sm" action={doseAction.bind(null, m.id, now, time, "falhada")}><X size={14} /></ActionButton>
                    </>
                  )}
                </li>
              );
            })}</ol>
          </Card>
        )}
        {ending.map((m) => (
          <Link key={m.id} href={`/medicacao/${m.id}`} className="flex items-center gap-3 rounded-2xl bg-gold-soft p-4 text-sm">
            <Bell size={20} className="shrink-0 text-gold" /><span><strong>{m.name}</strong> termina {daysBetween(now, m.endDate) === 0 ? "hoje" : `em ${daysBetween(now, m.endDate)} dias`}</span>
          </Link>
        ))}
      </div>
      <Card title="Últimos 14 dias">
        {logs.length ? <ul className="max-h-72 overflow-y-auto">{[...logs].sort((a, b) => (b.date + b.time).localeCompare(a.date + a.time)).map((l) => (
          <Row key={l.id} href={`/medicacao/${l.medicationId}`} title={name(l.medicationId) ?? "Medicamento"} detail={`${fmtDate(l.date, settings.dateFormat)} · ${l.time}`}
            aside={<span className={`chip ${l.status === "tomada" ? "" : "!bg-rose-soft"}`}>{l.status === "tomada" ? "tomada" : "não efetuada"}</span>} />
        ))}</ul> : <Empty text="Ainda não há tomas registadas." />}
      </Card>
    </div>
  );
}

function Vaccines({ settings, rows }: Props) {
  const now = today();
  const planned = rows.filter((v) => v.nextDoseDate && !rows.some((o) => o.name === v.name && o.date && v.date && o.date > v.date))
    .sort((a, b) => a.nextDoseDate.localeCompare(b.nextDoseDate));
  const group = (title: string, items: AnyRow[], empty: string) => (
    <Card title={title}>
      {items.length ? <ul>{items.map((v) => <Row key={v.id} href={`/vacinacao/${v.id}`} title={v.name} detail={fmtDate(v.nextDoseDate, settings.dateFormat)} />)}</ul>
        : <p className="text-sm text-muted">{empty}</p>}
    </Card>
  );
  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      {group("Próximas doses", planned.filter((v) => v.nextDoseDate >= now), "Sem doses previstas.")}
      {group("Pendentes", planned.filter((v) => v.nextDoseDate < now), "Nenhuma data prevista foi ultrapassada.")}
    </div>
  );
}

/** Lines of "name: value unit", grouped by name and unit so only compatible values meet. */
function Exams({ settings, rows }: Props) {
  const table = new Map<string, { date: string; value: string; id: string }[]>();
  for (const x of rows)
    for (const line of String(x.results ?? "").split("\n")) {
      const m = line.match(/^\s*(.+?)\s*:\s*(-?\d+(?:[.,]\d+)?)\s*(.*?)\s*$/);
      if (!m || !x.date) continue;
      const key = m[3] ? `${m[1]} (${m[3]})` : m[1]!;
      table.set(key, [...(table.get(key) ?? []), { date: x.date, value: m[2]!, id: x.id }]);
    }
  const comparable = [...table].filter(([, v]) => v.length > 1);
  if (!comparable.length) return null;
  return (
    <Card title="Comparar resultados">
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <tbody>{comparable.map(([name, values]) => (
            <tr key={name} className="border-b border-line last:border-0">
              <th scope="row" className="py-2 pr-4 text-left font-medium">{name}</th>
              {values.sort((a, b) => a.date.localeCompare(b.date)).slice(-5).map((v) => (
                <td key={v.id} className="whitespace-nowrap px-3"><a href={`/exames/${v.id}`} className="hover:underline">{v.value}</a><span className="block text-xs text-muted">{fmtDate(v.date, settings.dateFormat)}</span></td>
              ))}
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="mt-2 text-xs text-muted">Apenas os valores como foram registados. A interpretação cabe a um profissional de saúde.</p>
    </Card>
  );
}

export const PANELS: Record<string, (p: Props) => React.ReactNode> = {
  medicacao: (p) => <Medication {...p} />,
  vacinacao: Vaccines,
  exames: Exams,
};

/** One-tap control at the start of a list row. */
export function rowControl(key: string, r: AnyRow) {
  if (key !== "tarefas" && key !== "listas" && key !== "notas") return null;
  if (key === "notas")
    return <ActionButton label={r.pinned ? "Desafixar" : "Fixar"} className={`btn btn-sm ${r.pinned ? "btn-primary" : ""}`} action={quickAction.bind(null, "nota", r.id, !r.pinned)}><Pin size={13} /></ActionButton>;
  const done = key === "tarefas" ? r.status === "concluída" : r.done;
  return (
    <ActionButton label={done ? `Reabrir ${r.title}` : `Concluir ${r.title}`} className={`btn btn-sm ${done ? "btn-primary" : ""}`}
      action={quickAction.bind(null, key === "tarefas" ? "tarefa" : "item", r.id, !done)}>
      <Check size={13} className={done ? "" : "opacity-20"} />
    </ActionButton>
  );
}
