import Link from "next/link";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import { Card, Empty, NewButton, PageHeader, Row } from "@/components/ui";
import { analyze, cycleData, dayMarks } from "@/lib/cycle";
import { CATEGORY_COLOR, conflicts, occKey, occurrences, type Occurrence } from "@/lib/agenda";
import { addDays, addMonths, fmtDate, fmtLongDay, parseDay, today, daysBetween } from "@/lib/format";
import { listRecords } from "@/lib/records";
import { EVENT_CATEGORIES } from "@/lib/resources";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Agenda" };

const VIEWS = { mes: "Mês", semana: "Semana", dia: "Dia", lista: "Lista" } as const;
const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const monday = (d: string) => addDays(d, -((parseDay(d).getDay() + 6) % 7));

export default async function Agenda({ searchParams }: {
  searchParams: Promise<{ vista?: string; data?: string; categoria?: string; q?: string; passados?: string }>;
}) {
  const { db, user, settings } = await requireUser();
  const p = await searchParams;
  const vista = (p.vista && Object.hasOwn(VIEWS, p.vista) ? p.vista : "mes") as keyof typeof VIEWS;
  const now = today();
  const date = /^\d{4}-\d{2}-\d{2}$/.test(p.data ?? "") ? p.data! : now;
  const past = p.passados === "1";

  let from = date, to = date, step = (n: number) => addDays(date, n);
  if (vista === "mes") {
    from = monday(`${date.slice(0, 8)}01`);
    to = addDays(from, 41);
    step = (n) => addMonths(`${date.slice(0, 8)}01`, n);
  } else if (vista === "semana") {
    from = monday(date);
    to = addDays(from, 6);
    step = (n) => addDays(date, 7 * n);
  } else if (vista === "lista") {
    from = past ? addMonths(now, -36) : now;
    to = past ? addDays(now, -1) : addMonths(now, 12);
  }

  const all = await occurrences(db, user.id, from, to);
  const clash = conflicts(all);
  // Shown only on this screen: cycle data is never part of the calendar export.
  const cycle = settings.cycleEnabled && settings.cycleInAgenda ? await cycleData(db, user.id) : null;
  const paused = !!cycle && !!settings.cyclePregnancy && (await listRecords(db, user.id, "gravidez")).some((g) => !g.endDate);
  const period = cycle && analyze(cycle.periods, now, { paused });
  const cycleMark = (d: string) => {
    if (!cycle || !period) return null;
    const m = dayMarks(d, cycle.periods, period, now);
    const label = m.recorded ? "Período" : m.predicted ? "Período previsto" : m.ovulation ? "Ovulação prevista" : null;
    return label && (
      <Link href={`/ciclo?dia=${d}`} className={`mt-0.5 block truncate rounded-lg px-1.5 py-0.5 text-[11px] ${m.recorded ? "bg-cycle text-white" : m.predicted ? "border border-dashed border-cycle" : "bg-calm-soft"}`}>{label}</Link>
    );
  };
  const q = (p.q ?? "").toLowerCase();
  const items = all.filter((o) => (!p.categoria || o.category === p.categoria) && (!q || `${o.title} ${o.location ?? ""}`.toLowerCase().includes(q)));
  if (past) items.reverse();
  const on = (d: string) => items.filter((o) => o.date === d);
  const agendaNext = items.find((o) => o.date >= now && o.status !== "cancelado" && o.status !== "concluído");
  const url = (patch: Record<string, string>) =>
    `/agenda?${new URLSearchParams({ vista, data: date, ...(p.categoria ? { categoria: p.categoria } : {}), ...(p.q ? { q: p.q } : {}), ...patch })}`;

  const heading = vista === "mes" ? parseDay(date).toLocaleDateString("pt-PT", { month: "long", year: "numeric" })
    : vista === "semana" ? `${fmtDate(from)} – ${fmtDate(to)}`
      : vista === "dia" ? fmtLongDay(date) : past ? "Eventos anteriores" : "Próximos eventos";

  const chip = (o: Occurrence) => (
    <Link key={occKey(o)} href={`/${o.source}/${o.id}`} title={o.title}
      className={`line-clamp-2 rounded-lg px-1.5 py-1 text-[11px] font-medium leading-tight ${o.status === "cancelado" ? "line-through opacity-50" : ""}`}
      style={{ background: `color-mix(in srgb, ${CATEGORY_COLOR[o.category]} 24%, var(--card))` }}>
      {clash.has(occKey(o)) && "⚠ "}{o.start && <span className="text-muted">{o.start} </span>}{o.title}
    </Link>
  );
  const row = (o: Occurrence) => (
    <Row key={occKey(o)} href={`/${o.source}/${o.id}`}
      title={<span className={o.status === "cancelado" ? "line-through opacity-60" : ""}>{o.title}</span>}
      detail={[o.start ? `${o.start}${o.end ? `–${o.end}` : ""}` : "Todo o dia", o.category, o.location].filter(Boolean).join(" · ")}
      lead={<span aria-hidden className="h-9 w-1 rounded-full" style={{ background: CATEGORY_COLOR[o.category] }} />}
      aside={clash.has(occKey(o)) ? <span className="chip !bg-rose-soft">conflito</span> : o.status !== "agendado" ? <span className="chip">{o.status}</span> : null} />
  );

  return (
    <>
      <div className="rise mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="page-title">Agenda</h1>
        <NewButton href={`/eventos/novo?date=${vista === "lista" ? now : date}`} label="Novo evento" />
        <nav aria-label="Vista" className="seg max-sm:order-3 max-sm:grid max-sm:w-full max-sm:grid-cols-4 max-sm:text-center">
          {Object.entries(VIEWS).map(([key, label]) => <Link key={key} href={url({ vista: key })} aria-current={vista === key ? "page" : undefined}>{label}</Link>)}
        </nav>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        {vista !== "lista" ? (
          <>
            <Link href={url({ data: step(-1) })} className="btn btn-sm !px-2" aria-label="Anterior"><ChevronLeft size={16} /></Link>
            <Link href={url({ data: step(1) })} className="btn btn-sm !px-2" aria-label="Seguinte"><ChevronRight size={16} /></Link>
          </>
        ) : <Link href={url(past ? {} : { passados: "1" })} className="btn btn-sm">{past ? "Ver próximos" : "Ver histórico"}</Link>}
        <h2 className="text-xl first-letter:uppercase max-sm:-order-1 max-sm:mr-auto">{heading}</h2>
        {vista !== "lista" && date !== now && <Link href={url({ data: now })} className="btn btn-sm">Hoje</Link>}
      </div>

      {vista === "mes" && (
        <div className="card overflow-hidden !p-0">
          <div className="grid grid-cols-7 border-b border-line">{WEEKDAYS.map((d) => <div key={d} className="p-2 text-center text-xs text-muted">{d}</div>)}</div>
          <div className="grid grid-cols-7">
            {Array.from({ length: 42 }, (_, i) => addDays(from, i)).map((d) => (
              <div key={d} className={`min-h-16 min-w-0 border-b border-r border-line p-1 sm:min-h-[5.5rem] ${d.slice(0, 7) !== date.slice(0, 7) ? "opacity-40" : ""}`}>
                <Link href={url({ vista: "dia", data: d })} aria-label={fmtLongDay(d)}
                  className={`mb-1 grid size-7 place-items-center rounded-full text-xs ${d === now ? "bg-sage-deep text-white" : "hover:bg-sage-soft"}`}>{Number(d.slice(8))}</Link>
                <div className="hidden sm:block">{cycleMark(d)}</div>
                <div className="hidden space-y-1 sm:block">{on(d).slice(0, 3).map(chip)}{on(d).length > 3 && <Link className="block text-[11px] text-muted" href={url({ vista: "dia", data: d })}>+{on(d).length - 3} mais</Link>}</div>
                <div className="flex flex-wrap gap-0.5 sm:hidden">{cycleMark(d) && <span aria-label="Ciclo" className="size-1.5 rounded-full ring-1 ring-cycle" />}{on(d).slice(0, 4).map((o) => <span key={occKey(o)} className="size-1.5 rounded-full" style={{ background: CATEGORY_COLOR[o.category] }} />)}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {vista === "semana" && (
        <div className="grid gap-2 md:grid-cols-7">
          {Array.from({ length: 7 }, (_, i) => addDays(from, i)).map((d, i) => (
            <div key={d} className={`card !p-2 ${d === now ? "!border-sage" : ""}`}>
              <Link href={url({ vista: "dia", data: d })} className="mb-2 block text-xs text-muted">{WEEKDAYS[i]} <strong className="text-ink">{Number(d.slice(8))}</strong></Link>
              <div className="space-y-1">{cycleMark(d)}{on(d).map(chip)}{!on(d).length && !cycleMark(d) && <span className="text-xs text-muted">—</span>}</div>
            </div>
          ))}
        </div>
      )}

      {(vista === "dia" || vista === "lista") && (
        <Card>
          {vista === "dia" && cycleMark(date) && <div className="mb-2 w-fit">{cycleMark(date)}</div>}
          {items.length === 0 ? <Empty text="Sem eventos para mostrar." href={`/eventos/novo?date=${date}`} label="Novo evento" />
            : vista === "dia" ? <ul>{items.map(row)}</ul>
              : [...new Set(items.map((o) => o.date))].map((d) => (
                <div key={d} className="mb-6 last:mb-0">
                  <p className="day-head font-serif first-letter:uppercase">{d === now ? "Hoje" : fmtLongDay(d)}{Math.abs(daysBetween(now, d)) > 300 && <span className="font-sans text-xs font-normal text-muted"> {d.slice(0, 4)}</span>}</p>
                  <ul>{on(d).map(row)}</ul>
                </div>
              ))}
        </Card>
      )}

      {(vista === "mes" || vista === "semana") && (
        <div className="card mt-3 flex items-center gap-3 !py-3">
          {agendaNext ? (
            <>
              <span className="w-24 shrink-0 text-sm font-bold">{agendaNext.date === now ? "Hoje" : fmtDate(agendaNext.date, "curto").slice(0, 5)}<span className="block text-xs font-medium text-muted">{agendaNext.start ?? "Todo o dia"}</span></span>
              <span aria-hidden className="size-3 shrink-0 rounded-full" style={{ background: CATEGORY_COLOR[agendaNext.category] }} />
              <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{agendaNext.title}</span><span className="block truncate text-xs text-muted">{agendaNext.location ?? agendaNext.category}</span></span>
              <Link href={`/${agendaNext.source}/${agendaNext.id}`} className="btn btn-sm shrink-0">Ver detalhes</Link>
            </>
          ) : <p className="text-sm text-muted">Sem próximos eventos neste período.</p>}
        </div>
      )}

      <details className="mt-4">
        <summary className="cursor-pointer text-sm font-medium text-muted">Pesquisar, filtrar e exportar</summary>
        <form action="/agenda" className="mt-3 flex flex-wrap gap-2">
          <input type="hidden" name="vista" value={vista} />
          <input type="hidden" name="data" value={date} />
          <input className="input !w-48 flex-1" name="q" defaultValue={p.q} placeholder="Pesquisar na agenda" aria-label="Pesquisar na agenda" />
          <select className="input !w-auto" name="categoria" defaultValue={p.categoria ?? ""} aria-label="Categoria">
            <option value="">Todas as categorias</option>
            {EVENT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
          </select>
          <button className="btn">Filtrar</button>
          <a className="btn" href="/api/exportar?formato=ics"><Download size={15} />Exportar (.ics)</a>
        </form>
      </details>

      <ul className="mt-4 flex flex-wrap gap-3 text-xs text-muted">
        {Object.entries(CATEGORY_COLOR).map(([c, color]) => <li key={c} className="flex items-center gap-1.5"><span className="size-2 rounded-full" style={{ background: color }} />{c}</li>)}
      </ul>
    </>
  );
}
