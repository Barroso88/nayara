import Link from "next/link";
import { eq } from "drizzle-orm";
import { ArrowDown, ArrowUp, CalendarDays, ChevronRight, Droplet, Dumbbell, Eye, EyeOff, FileText, Footprints, Heart, Lightbulb, Moon, Pill, SlidersHorizontal, Smile, Stethoscope, Syringe, TestTube } from "lucide-react";
import { demoAction, widgetsAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { Blossom, Bubble, Leaves, Range, Ring, Sparkline, type Tint } from "@/components/art";
import { Card, Empty, Row } from "@/components/ui";
import { habitLogs } from "@/db/schema";
import { analyze, cycleData, SYMPTOMS } from "@/lib/cycle";
import { CATEGORY_COLOR, occKey, occurrences, type Occurrence } from "@/lib/agenda";
import { addDays, daysBetween, fmtDate, fmtLongDay, fmtMeasure, fmtNumber, today, unitFor } from "@/lib/format";
import { own } from "@/lib/family";
import { listRecords } from "@/lib/records";
import { activeReminders } from "@/lib/reminders";
import { MOODS } from "@/lib/resources";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Dashboard" };

const WIDGETS = { saude: "Destaques", ciclo: "Ciclo & Saúde Feminina", semana: "Próximos eventos", bemestar: "Resumo de bem-estar", alertas: "Alertas importantes", agenda: "Agenda de hoje", tarefas: "Tarefas pendentes" } as const;
type Id = keyof typeof WIDGETS;
const SPAN: Record<Id, string> = { saude: "md:col-span-2 xl:col-span-12", ciclo: "md:col-span-2 xl:col-span-12", semana: "xl:col-span-4", bemestar: "xl:col-span-5", alertas: "xl:col-span-3", agenda: "xl:col-span-6", tarefas: "xl:col-span-6" };

export default async function Dashboard({ searchParams }: { searchParams: Promise<{ editar?: string }> }) {
  const { db, user, settings } = await requireUser();
  const editing = (await searchParams).editar === "1";
  const now = today();
  const [year, tasks, measures, meds, vaccines, diary, habits, logs, reminders] = await Promise.all([
    occurrences(db, user.id, now, addDays(now, 365)),
    listRecords(db, user.id, "tarefas"),
    listRecords(db, user.id, "medidas").then((r) => own(db, user.id, "medidas", r)),
    listRecords(db, user.id, "medicacao").then((r) => own(db, user.id, "medicacao", r)),
    listRecords(db, user.id, "vacinacao").then((r) => own(db, user.id, "vacinacao", r)),
    listRecords(db, user.id, "diario").then((r) => own(db, user.id, "diario", r)),
    listRecords(db, user.id, "habitos").then((r) => own(db, user.id, "habitos", r)),
    db.select().from(habitLogs).where(eq(habitLogs.userId, user.id)),
    activeReminders(db, user.id, now, settings),
  ]);
  const date = (d: string) => fmtDate(d, settings.dateFormat);
  const todays = year.filter((o) => o.date === now && o.status !== "cancelado");
  const pending = tasks.filter((t) => t.status !== "concluída").sort((a, b) => (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9"));
  const latest = (kind: string) => measures.filter((m) => m.kind === kind).sort((a, b) => b.measuredAt.localeCompare(a.measuredAt))[0];
  const weight = latest("peso"), pressure = latest("tensao");
  const appointment = year.find((o) => o.source === "consultas" && o.status !== "cancelado" && o.status !== "concluído");
  const vaccine = vaccines.filter((v) => v.nextDoseDate && v.nextDoseDate >= now).sort((a, b) => a.nextDoseDate!.localeCompare(b.nextDoseDate!))[0];
  const activeMeds = meds.filter((m) => m.status === "ativo");
  const last = [...diary].sort((a, b) => b.date.localeCompare(a.date))[0];

  // Only read at all when the person has turned the module on.
  const cycle = settings.cycleEnabled ? await cycleData(db, user.id) : null;
  const paused = !!settings.cyclePregnancy && !!cycle && (await listRecords(db, user.id, "gravidez")).some((g) => !g.endDate);
  const period = cycle ? analyze(cycle.periods, now, { paused }) : null;
  const symptoms = [...new Set((cycle?.days ?? []).filter((d) => d.date >= addDays(now, -7)).flatMap((d) => d.symptoms.map((x) => SYMPTOMS[x])))];
  const gynaecology = year.find((o) => o.source === "consultas" && /ginec|obstet/i.test(o.title) && o.status !== "cancelado" && o.status !== "concluído");

  const hour = new Date().getHours();
  const greeting = hour < 12 ? "Bom dia" : hour < 20 ? "Boa tarde" : "Boa noite";

  const look = (o: Occurrence): [Tint, React.ReactNode] =>
    o.source === "exames" ? ["rose", <TestTube key="i" size={18} />] : o.source === "consultas" ? ["blue", <Stethoscope key="i" size={18} />]
      : o.category === "Tratamento" || o.category === "Pessoal" ? ["gold", <Dumbbell key="i" size={18} />] : ["sage", <CalendarDays key="i" size={18} />];
  const when = (d: string) => (d === now ? "Hoje" : daysBetween(now, d) === 1 ? "Amanhã" : fmtLongDay(d));
  const stat = (href: string, tint: Tint, icon: React.ReactNode, title: string, value: React.ReactNode, detail: React.ReactNode, link: string, extra?: React.ReactNode) => (
    <Link href={href} aria-label={`${title}: ${link}`} className="stat flex min-w-0 flex-col">
      <span className="mb-5 flex items-center justify-between"><Bubble tint={tint} className="size-9">{icon}</Bubble>{extra ?? <ChevronRight size={17} className="mt-0.5 text-muted" />}</span>
      <span className="truncate text-xs text-muted">{title}</span>
      <span className="stat-value truncate font-serif">{value}</span>
      <span className="truncate text-xs text-muted">{detail}</span>
    </Link>
  );
  const weights = measures.filter((m) => m.kind === "peso").sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
  const unit = unitFor("peso", settings);
  const delta = weights.length > 1 ? unit.to(weights.at(-1)!.value) - unit.to(weights.at(-2)!.value) : 0;
  const upcoming = year.filter((o) => o.status !== "cancelado" && o.status !== "concluído").slice(0, 3);
  const habitToday = (match: (h: (typeof habits)[number]) => boolean) => {
    const h = habits.find(match);
    if (!h) return { value: 0, ratio: 0, unit: "" };
    const value = logs.find((l) => l.habitId === h.id && l.date === now)?.value ?? 0;
    return { value, ratio: value / (h.target || 1), unit: h.unit };
  };
  const water = habitToday((h) => h.unit === "copos");
  const move_ = habitToday((h) => h.name.startsWith("Atividade"));
  const ring = (label: string, value: string, ratio: number, color: string, icon: React.ReactNode) => (
    <div className="flex flex-col items-center gap-1 text-center">
      <Ring ratio={ratio} color={color}>{icon}</Ring>
      <span className="mt-1 whitespace-nowrap font-serif text-[1.05rem]">{value}</span>
      <span className="text-xs text-muted">{label}</span>
    </div>
  );
  const alertLook: Record<string, [Tint, React.ReactNode]> = {
    vacina: ["rose", <Syringe key="i" size={16} />], stock: ["rose", <Pill key="i" size={16} />], toma: ["rose", <Pill key="i" size={16} />],
    documento: ["sage", <FileText key="i" size={16} />], exame: ["sage", <FileText key="i" size={16} />],
  };
  const event = (o: Occurrence) => (
    <Row key={occKey(o)} href={`/${o.source}/${o.id}`} title={o.title} detail={[o.start ?? "Todo o dia", o.location].filter(Boolean).join(" · ")}
      lead={<span aria-hidden className="h-8 w-1 rounded-full" style={{ background: CATEGORY_COLOR[o.category] }} />} />
  );

  const body: Record<Id, React.ReactNode> = {
    saude: (
      <div className="stats rise grid grid-cols-2 xl:grid-cols-4">
        {stat("/agenda?vista=dia", "sage", <CalendarDays size={18} />, "Agenda de hoje", <>{todays.length} <span className="text-lg">{todays.length === 1 ? "evento" : "eventos"}</span></>, todays[0]?.title ?? "Dia livre", "Ver agenda")}
        {stat("/medicoes?ind=peso", "rose", <Heart size={18} />, "Último peso", weight ? fmtMeasure(weight, settings) : "—",
          delta ? `${delta < 0 ? "↓" : "↑"} ${fmtNumber(Math.abs(delta))} ${unit.unit}` : weight ? date(weight.measuredAt) : "Sem registos", "Ver evolução",
          <Sparkline values={weights.slice(-10).map((w) => w.value)} className="h-9 w-16" />)}
        {stat(appointment ? `/consultas/${appointment.id}` : "/consultas", "blue", <Stethoscope size={18} />, "Próxima consulta", appointment ? date(appointment.date) : "—", appointment?.title ?? "Nada marcado", "Ver detalhes")}
        {stat("/vacinacao", "blue", <Syringe size={18} />, "Próxima vacina", vaccine ? date(vaccine.nextDoseDate!) : "—", vaccine?.name ?? "Sem doses previstas", "Ver calendário")}
      </div>
    ),
    ciclo: period && (
      <Card title={WIDGETS.ciclo} href="/ciclo" linkLabel="Abrir" className="cycle-hero">
        <dl className="grid grid-cols-2 gap-3 text-sm lg:grid-cols-5">
          {([
            ["Dia do ciclo", period.day ?? "—"],
            ["Fase (estimativa)", period.phase ?? "—"],
            ["Próximo período (estimativa)", period.expected ? date(period.expected) : "—"],
            ["Sintomas recentes", symptoms.slice(0, 3).join(", ") || "—"],
            ["Próxima consulta", gynaecology ? date(gynaecology.date) : "—"],
          ] as const).map(([label, value]) => <div key={label}><dt className="text-xs text-muted">{label}</dt><dd className="text-base font-medium first-letter:uppercase">{value}</dd></div>)}
        </dl>
        <Link href={`/ciclo?sep=registo&dia=${now}`} className="btn btn-sm mt-3">Registar hoje</Link>
      </Card>
    ),
    semana: (
      <Card title={WIDGETS.semana} href="/agenda?vista=lista" linkLabel="Ver todos" className="h-full">
        {upcoming.length ? (
          <ol className="divide-y divide-line">
            {upcoming.map((o) => (
              <li key={occKey(o)}>
                <Link href={`/${o.source}/${o.id}`} className="flex items-center gap-4 py-3 hover:text-sage-deep">
                  <span className="when-icon"><Bubble tint={look(o)[0]}>{look(o)[1]}</Bubble></span>
                  <span className="when-day w-11 shrink-0 text-center">
                    <span className="block font-serif text-[1.75rem] leading-none text-gold-deep">{Number(o.date.slice(8))}</span>
                    <span className="mt-1 block text-xs text-muted">{new Date(`${o.date}T12:00`).toLocaleDateString("pt-PT", { month: "short" }).replace(".", "")}</span>
                  </span>
                  <span aria-hidden className="when-day h-10 w-px bg-gold/40" />
                  <span className="min-w-0">
                    <span className="block truncate text-base font-medium leading-snug">{o.title}</span>
                    <span className="block truncate text-xs text-muted first-letter:uppercase">{[when(o.date).split(",")[0], o.start].filter(Boolean).join(", ")}</span>
                    {o.location && <span className="block truncate text-xs text-muted">{o.location}</span>}
                  </span>
                </Link>
              </li>
            ))}
          </ol>
        ) : <Empty text="Sem eventos marcados." href="/eventos/novo" label="Novo evento" />}
      </Card>
    ),
    bemestar: (
      <Card title={WIDGETS.bemestar} href="/bem-estar" linkLabel="Ver detalhes" className="h-full">
        <div className="grid grid-cols-4 gap-1">
          {ring("Sono", last?.sleepHours != null ? `${fmtNumber(last.sleepHours)} h` : "—", (last?.sleepHours ?? 0) / 8, "#4f7d76", <Moon size={18} />)}
          {ring("Atividade", `${move_.value} min`, move_.ratio, "#6f9355", <Footprints size={18} />)}
          {ring("Água", `${water.value} ${water.value === 1 ? "copo" : "copos"}`, water.ratio, "#5b86c9", <Droplet size={18} />)}
          {ring("Humor", last?.mood ? MOODS[last.mood - 1]! : "—", (last?.mood ?? 0) / 5, "#d49b45", <Smile size={18} />)}
        </div>
        <Link href="/bem-estar" className="relative mt-4 flex items-center gap-3 overflow-hidden rounded-2xl bg-gold-soft p-3">
          <Lightbulb size={20} className="shrink-0 text-gold" />
          <span className="relative z-10 text-xs"><strong className="block font-serif text-lg font-normal leading-tight">Cada dia conta</strong>Regista como te sentes hoje.</span>
          <Leaves className="only-f absolute -bottom-1 right-0 h-16 text-sage opacity-70" />
          <Range className="only-m absolute bottom-0 right-0 h-14 w-28" />
        </Link>
      </Card>
    ),
    alertas: (
      <Card className="h-full">
        <div className="card-head mb-2 flex items-center justify-between gap-2">
          <h2 className="card-title">{WIDGETS.alertas}</h2>
          {reminders.length > 0 && <Link href="/notificacoes" className="grid min-w-6 place-items-center rounded-full bg-rose-soft px-2 py-0.5 text-xs font-semibold text-rose-deep">{reminders.length}</Link>}
        </div>
        {reminders.length ? <ul>{reminders.slice(0, 3).map((r) => {
          const [tint, icon] = alertLook[r.type] ?? ["gold", <CalendarDays key="i" size={16} />];
          return <Row key={r.key} href={r.href} title={r.title} detail={r.date < now ? <span className="font-medium text-danger">Desde {date(r.date)}</span> : r.date === now ? "Hoje" : date(r.date)} lead={<Bubble tint={tint} className="size-9">{icon}</Bubble>} />;
        })}</ul> : <Empty text="Sem alertas. Está tudo em dia." />}
      </Card>
    ),
    agenda: (
      <Card title={WIDGETS.agenda} href="/agenda?vista=dia" className="h-full">
        {todays.length ? <ul>{todays.map(event)}</ul> : <Empty text="Um dia livre na agenda." href="/eventos/novo" label="Novo evento" />}
      </Card>
    ),
    tarefas: (
      <Card title={WIDGETS.tarefas} href="/tarefas" className="h-full">
        {pending.length ? <ul>{pending.slice(0, 5).map((t) => (
          <Row key={t.id} href={`/tarefas/${t.id}`} title={t.title}
            detail={t.dueDate ? (t.dueDate < now ? <span className="font-medium text-danger">Em atraso desde {date(t.dueDate)}</span> : t.dueDate === now ? "Hoje" : date(t.dueDate)) : "Sem data"}
            aside={t.priority === "alta" ? <span className="chip !bg-rose-soft">alta</span> : null} />
        ))}</ul> : <Empty text="Nada pendente." href="/tarefas/novo" label="Nova tarefa" />}
      </Card>
    ),
  };

  const order = (settings.widgetOrder ?? []).filter((x): x is Id => x in WIDGETS);
  // A widget added later appears next to its neighbour in the default order, not at the bottom.
  (Object.keys(WIDGETS) as Id[]).forEach((id, i) => { if (!order.includes(id)) order.splice(Math.min(i, order.length), 0, id); });
  if (!period) order.splice(order.indexOf("ciclo"), 1);
  const hidden = new Set(settings.hiddenWidgets ?? []);
  const move = (id: Id, by: number) => {
    const next = [...order];
    const i = next.indexOf(id);
    [next[i], next[i + by]] = [next[i + by]!, next[i]!];
    return next;
  };
  const demo = [tasks, measures, meds].some((list) => list.some((r) => r.demo));

  return (
    <>
      <section className="hero rise relative -mx-4 mb-4 overflow-hidden px-4 sm:mx-0 sm:rounded-3xl sm:px-6">
        <Range className="hero-range only-m pointer-events-none absolute inset-y-0 right-0 h-full w-3/5" />
        <Blossom className="hero-art only-f pointer-events-none absolute inset-y-0 right-0 h-full" />
        <p className="only-f pointer-events-none absolute left-[46%] top-1/2 hidden -translate-y-1/2 -rotate-6 text-center font-script text-2xl leading-tight xl:block">Pequenos cuidados,<br />grandes diferenças. ♡</p>
        <div className="relative">
          <p className="text-sm text-muted first-letter:uppercase">{fmtLongDay(now)}</p>
          <h1 className="hero-title">{greeting},<br className="sm:hidden" /> {user.name.split(" ")[0]}</h1>
          <span aria-hidden className="hero-rule" />
          <p className="mt-3 text-sm text-muted">Vamos organizar o teu dia.</p>
        </div>
      </section>
      {demo && (
        <div className="card mb-4 flex flex-wrap items-center justify-between gap-3 !bg-gold-soft !py-3 text-sm">
          <span>Estás a ver <strong>dados de demonstração fictícios</strong>.</span>
          <ActionButton action={demoAction.bind(null, false)} className="btn btn-sm" confirm="Remover todos os dados de demonstração? Os teus registos mantêm-se." confirmLabel="Remover">Remover</ActionButton>
        </div>
      )}
      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-12">
        {order.map((id, i) => (!editing && hidden.has(id) ? null : (
          <div key={id} className={`flex min-w-0 flex-col ${SPAN[id]} ${hidden.has(id) ? "opacity-50" : ""}`}>
            {editing && (
              <div className="relative z-10 mb-1 flex shrink-0 justify-end gap-1">
                {i > 0 && <ActionButton label={`Subir ${WIDGETS[id]}`} className="btn btn-sm" action={widgetsAction.bind(null, move(id, -1), [...hidden])}><ArrowUp size={14} /></ActionButton>}
                {i < order.length - 1 && <ActionButton label={`Descer ${WIDGETS[id]}`} className="btn btn-sm" action={widgetsAction.bind(null, move(id, 1), [...hidden])}><ArrowDown size={14} /></ActionButton>}
                <ActionButton label={`${hidden.has(id) ? "Mostrar" : "Ocultar"} ${WIDGETS[id]}`} className="btn btn-sm"
                  action={widgetsAction.bind(null, order, hidden.has(id) ? [...hidden].filter((x) => x !== id) : [...hidden, id])}>
                  {hidden.has(id) ? <Eye size={14} /> : <EyeOff size={14} />}
                </ActionButton>
              </div>
            )}
            {body[id]}
          </div>
        )))}
      </div>
      <div className="mt-4 flex justify-end">
        <Link href={editing ? "/dashboard" : "/dashboard?editar=1"} className="btn btn-sm"><SlidersHorizontal size={14} />{editing ? "Concluir" : "Personalizar"}</Link>
      </div>
    </>
  );
}
