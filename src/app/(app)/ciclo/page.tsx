import { redirect } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Download, Lock, Pencil, Trash2 } from "lucide-react";
import { cycleSettingsAction, dayLogAction, deleteCycleDataAction, deleteCycleEntryAction, markPeriodAction, periodAction } from "@/app/actions";
import { TrendChart } from "@/components/charts";
import { ActionButton, ActionForm } from "@/components/client";
import { CycleBars } from "@/components/cycle-charts";
import { Card, Empty, NewButton, PageHeader, Row } from "@/components/ui";
import { analyze, cycleData, dayMarks, FLOWS, MUCUS, PAIN, recordedEnd, SYMPTOMS, type DayLog, type Symptom } from "@/lib/cycle";
import { addDays, addMonths, daysBetween, fmtDate, fmtLongDay, parseDay, today } from "@/lib/format";
import { listRecords } from "@/lib/records";
import { MOODS, WOMEN_KINDS } from "@/lib/resources";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Ciclo & Saúde Feminina" };

const TABS = { calendario: "Calendário", registo: "Registo diário", analise: "Análise", historico: "Histórico", saude: "Saúde feminina" } as const;
const WEEKDAYS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];
const PHASES = [["menstrual", "Menstrual", "phase-menstrual"], ["folicular", "Folicular", "phase-folicular"], ["ovulatória", "Ovulatória", "phase-ovulatoria"], ["lútea", "Lútea", "phase-lutea"]] as const;
const SCALE = ["1", "2", "3", "4", "5"];

/** Pill-shaped radio or checkbox, sized for thumbs. */
function Chip({ name, value, label, checked, type = "radio" }: { name: string; value: string; label: string; checked: boolean; type?: "radio" | "checkbox" }) {
  return (
    <label className="chip-toggle">
      <input type={type} name={name} value={value} defaultChecked={checked} className="sr-only" />
      {label}
    </label>
  );
}

function Choice({ name, legend, options, value }: { name: string; legend: string; options: [string, string][]; value: string | number | null | undefined }) {
  return (
    <fieldset>
      <legend className="label">{legend}</legend>
      <div className="flex flex-wrap gap-1.5">
        {[["", "—"] as [string, string], ...options].map(([v, l]) => <Chip key={v} name={name} value={v} label={l} checked={String(value ?? "") === v} />)}
      </div>
    </fieldset>
  );
}

export default async function Cycle({ searchParams }: { searchParams: Promise<{ sep?: string; mes?: string; dia?: string }> }) {
  const { db, user, settings, profile } = await requireUser();
  if (profile.sex === "masculino") redirect("/dashboard");
  const p = await searchParams;
  const now = today();

  const preferences = (submit: string) => (
    <ActionForm key={`${settings.cycleEnabled}-${settings.cyclePregnancy}-${settings.cycleInAgenda}`} action={cycleSettingsAction} submit={submit} className="space-y-2 text-sm">
      {([
        ["cycleEnabled", "Acompanhar o meu ciclo", settings.cycleEnabled],
        ["cycleInAgenda", "Mostrar o ciclo na minha agenda", settings.cycleInAgenda ?? true],
        ["cyclePregnancy", "Ativar o registo de gravidez (opcional)", settings.cyclePregnancy],
      ] as const).map(([name, label, on]) => (
        <label key={name} className="flex items-center gap-2">
          <input type="checkbox" name={name} defaultChecked={!!on} className="size-4 accent-[var(--cycle)]" />{label}
        </label>
      ))}
    </ActionForm>
  );
  const eraseAll = (
    <ActionButton action={deleteCycleDataAction} className="btn btn-sm btn-danger" confirmLabel="Eliminar tudo"
      confirm="Eliminar todos os períodos, registos diários, registos de saúde feminina e gravidez? Os documentos do cofre mantêm-se. Não é possível anular.">
      <Trash2 size={13} />Eliminar todos os dados do ciclo
    </ActionButton>
  );
  const exportLink = <a className="btn btn-sm" href="/api/exportar?formato=ciclo"><Download size={13} />Exportar estes dados</a>;

  if (!settings.cycleEnabled) {
    return (
      <div className="mx-auto max-w-xl">
        <PageHeader title="Ciclo & Saúde Feminina" intro="Um espaço só teu, e totalmente opcional." />
        <Card className="cycle-hero">
          <p className="mb-3 flex items-center gap-2 text-sm font-semibold"><Lock size={15} />Antes de começares</p>
          <ul className="mb-4 list-disc space-y-1 pl-5 text-sm">
            <li>Os períodos e registos diários são cifrados, incluindo as datas.</li>
            <li>Nada é partilhado com terceiros.</li>
            <li>Podes exportar ou eliminar tudo quando quiseres.</li>
            <li>As previsões são estimativas: não servem como método contracetivo nem fazem diagnósticos.</li>
          </ul>
          {preferences("Guardar escolha")}
        </Card>
        <div className="mt-4 flex flex-wrap gap-2">{exportLink}{eraseAll}</div>
      </div>
    );
  }

  const [{ periods, days }, appointments, women, pregnancy, diary] = await Promise.all([
    cycleData(db, user.id), listRecords(db, user.id, "consultas"), listRecords(db, user.id, "feminina"),
    listRecords(db, user.id, "gravidez"), listRecords(db, user.id, "diario"),
  ]);
  const paused = !!settings.cyclePregnancy && pregnancy.some((g) => !g.endDate);
  const contraception = women.some((w) => w.kind === "Contraceção" && !w.endDate);
  const a = analyze(periods, now, { paused });
  const date = (d: string | null) => fmtDate(d, settings.dateFormat);
  const short = (d: string) => fmtDate(d, "curto").slice(0, 5);
  const sep = (p.sep && Object.hasOwn(TABS, p.sep) ? p.sep : "calendario") as keyof typeof TABS;
  const dia = /^\d{4}-\d{2}-\d{2}$/.test(p.dia ?? "") && !Number.isNaN(Date.parse(p.dia!)) ? p.dia! : now;
  const month = /^\d{4}-\d{2}$/.test(p.mes ?? "") && !Number.isNaN(Date.parse(`${p.mes}-01`)) ? `${p.mes}-01` : `${dia.slice(0, 7)}-01`;
  const logOn = (d: string) => days.find((x) => x.date === d);

  const summary = (log: DayLog) => [
    log.flow && `Fluxo ${log.flow}`, log.pain !== null && `Dor: ${PAIN[log.pain]!.toLowerCase()}`, log.mood && `Humor: ${MOODS[log.mood - 1]!.toLowerCase()}`,
    log.energy && `Energia ${log.energy}/5`, log.sleep && `Sono ${log.sleep}/5`, ...log.symptoms.map((x) => SYMPTOMS[x]), log.other,
  ].filter(Boolean).join(" · ") || "Registo com notas.";

  /* ---- calendar ---- */
  function calendar() {
    const from = addDays(month, -((parseDay(month).getDay() + 6) % 7));
    const marks = dayMarks(dia, periods, a, now);
    const covering = periods.find((x) => dia >= x.start && dia <= recordedEnd(x, now));
    const open = periods.find((x) => !x.end && x.start <= dia && daysBetween(x.start, dia) < 15);
    const log = logOn(dia);
    const go = (mes: string) => `/ciclo?mes=${mes.slice(0, 7)}&dia=${dia}`;
    const estimates = a.current && !a.overdue ? a.current : null;
    return (
      <div className="grid gap-3 lg:grid-cols-3">
        <div className="space-y-3">
          <Card className="cycle-hero">
            {a.last ? (
              <>
                <p className="text-xs text-muted">Dia do ciclo</p>
                <p className="font-serif text-5xl text-cycle">{a.day}</p>
                <p className="mt-1 text-sm">{a.phase ? <>Fase <strong>{a.phase}</strong> <span className="chip">estimativa</span></> : "Fase sem estimativa"}</p>
                {estimates?.ovulation && (
                  <div className="mt-3">
                    <div className="flex gap-0.5" aria-hidden>
                      {PHASES.map(([id, , color]) => <span key={id} className={`h-2 flex-1 rounded-full ${color} ${a.phase === id ? "ring-2 ring-ink" : ""}`} />)}
                    </div>
                    <div className="mt-1 grid grid-cols-4 gap-0.5 text-center text-[10px] text-muted">{PHASES.map(([id, label]) => <span key={id} className={a.phase === id ? "font-bold text-ink" : ""}>{label}</span>)}</div>
                  </div>
                )}
                <dl className="mt-3 space-y-1 border-t border-line pt-3 text-sm">
                  <div className="flex justify-between gap-2"><dt className="text-muted">Último início (registado)</dt><dd className="font-semibold">{date(a.last.start)}</dd></div>
                  <div className="flex justify-between gap-2"><dt className="text-muted">Próximo período (estimativa)</dt><dd className="font-semibold">{a.expected ? date(a.expected) : "—"}</dd></div>
                  {estimates?.fertileFrom && <div className="flex justify-between gap-2"><dt className="text-muted">Janela fértil (estimativa)</dt><dd className="font-semibold">{short(estimates.fertileFrom)} – {short(estimates.fertileTo!)}</dd></div>}
                  {estimates?.ovulation && <div className="flex justify-between gap-2"><dt className="text-muted">Ovulação (estimativa)</dt><dd className="font-semibold">{date(estimates.ovulation)}</dd></div>}
                </dl>
                {paused ? <p className="mt-2 text-xs text-muted">Estimativas em pausa: há uma gravidez em curso nos teus registos.</p>
                  : a.overdue ? <p className="mt-2 text-xs text-muted">A data estimada passou há {a.overdue} {a.overdue === 1 ? "dia" : "dias"}.</p>
                    : !a.expected ? <p className="mt-2 text-xs text-muted">Com dois períodos registados já é possível estimar o próximo.</p>
                      : !a.enough ? <p className="mt-2 text-xs text-muted">Ovulação e janela fértil só são estimadas a partir de 3 ciclos completos.</p>
                        : a.spread! > 7 ? <p className="mt-2 text-xs text-muted">Os teus ciclos variam {a.spread} dias, por isso estas estimativas são pouco precisas.</p> : null}
                {contraception && estimates?.ovulation && <p className="mt-2 text-xs text-muted">Tens contraceção registada: com alguns métodos, a ovulação não segue estas estimativas.</p>}
              </>
            ) : <Empty text="Toca no dia em que começou o último período e escolhe “Começou neste dia”." />}
          </Card>

          <Card title={fmtLongDay(dia)}>
            <p className="mb-3 text-sm text-muted">
              {marks.recorded ? "Período registado." : marks.predicted ? "Período previsto (estimativa)." : marks.ovulation ? "Ovulação prevista (estimativa)." : marks.fertile ? "Janela fértil (estimativa)." : "Sem marcações."}
            </p>
            {log && <p className="mb-3 text-sm">{summary(log)}</p>}
            {dia <= now ? (
              <div className="flex flex-wrap gap-2">
                <Link href={`/ciclo?sep=registo&dia=${dia}`} className="btn btn-primary btn-sm"><Pencil size={13} />{log ? "Editar registo" : "Registar sintomas"}</Link>
                {!covering && <ActionButton key={`s${dia}`} className="btn btn-sm" action={markPeriodAction.bind(null, dia, null)}>Começou neste dia</ActionButton>}
                {open && <ActionButton key={`e${dia}`} className="btn btn-sm" action={markPeriodAction.bind(null, dia, open.id)}>Terminou neste dia</ActionButton>}
                {covering && <Link href={`/ciclo?sep=historico#p-${covering.id}`} className="btn btn-sm">Corrigir datas</Link>}
              </div>
            ) : <p className="text-xs text-muted">Só é possível registar até hoje.</p>}
          </Card>
        </div>

        <div className="card cycle-calendar !p-3 lg:col-span-2 lg:self-start">
          <div className="mb-3 flex items-center justify-between gap-2">
            <Link href={go(addMonths(month, -1))} className="btn btn-sm !px-2" aria-label="Mês anterior"><ChevronLeft size={16} /></Link>
            <h2 className="text-base first-letter:uppercase">{parseDay(month).toLocaleDateString("pt-PT", { month: "long", year: "numeric" })}</h2>
            <Link href={go(addMonths(month, 1))} className="btn btn-sm !px-2" aria-label="Mês seguinte"><ChevronRight size={16} /></Link>
          </div>
          <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-muted">{WEEKDAYS.map((d) => <span key={d}>{d}</span>)}</div>
          <div className="mt-1 grid grid-cols-7 gap-1">
            {Array.from({ length: 42 }, (_, i) => addDays(from, i)).map((d) => {
              const m = dayMarks(d, periods, a, now);
              const what = [m.recorded && "período registado", m.predicted && "período previsto", m.ovulation && "ovulação prevista", !m.ovulation && m.fertile && "janela fértil estimada", logOn(d) && "com registo"].filter(Boolean).join(", ");
              return (
                <Link key={d} href={`/ciclo?mes=${month.slice(0, 7)}&dia=${d}`} scroll={false} aria-label={`${fmtLongDay(d)}${what ? `: ${what}` : ""}`} aria-current={d === dia ? "date" : undefined}
                  className={`cycle-day ${m.recorded ? "is-period" : m.predicted ? "is-predicted" : m.fertile ? "is-fertile" : ""} ${m.ovulation ? "is-ovulation" : ""} ${d.slice(0, 7) !== month.slice(0, 7) ? "opacity-35" : ""}`}>
                  <span className={d === now ? "font-bold underline underline-offset-4" : ""}>{Number(d.slice(8))}</span>
                  <span aria-hidden className={`size-1 rounded-full ${logOn(d) ? "bg-current" : ""}`} />
                </Link>
              );
            })}
          </div>
          <ul className="mt-4 flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted">
            {[["is-period", "Período registado"], ["is-predicted", "Período previsto"], ["is-fertile", "Janela fértil estimada"], ["is-ovulation", "Ovulação prevista"]].map(([c, l]) => (
              <li key={c} className="flex items-center gap-1.5"><span className={`cycle-day cycle-key ${c}`} />{l}</li>
            ))}
            <li>• Dia com registo</li>
          </ul>
        </div>
      </div>
    );
  }

  /* ---- daily log ---- */
  function daily() {
    const day = dia > now ? now : dia;
    const log = logOn(day);
    const journal = diary.find((x) => x.date === day);
    const scale = SCALE.map((n) => [n, n] as [string, string]);
    return (
      <div className="mx-auto max-w-xl">
        <div className="mb-3 flex items-center justify-between gap-2">
          <Link href={`/ciclo?sep=registo&dia=${addDays(day, -1)}`} className="btn btn-sm !px-2" aria-label="Dia anterior"><ChevronLeft size={16} /></Link>
          <h2 className="text-center text-base first-letter:uppercase">{day === now ? "Hoje" : fmtLongDay(day)} <span className="text-sm font-normal text-muted">{date(day)}</span></h2>
          {day < now ? <Link href={`/ciclo?sep=registo&dia=${addDays(day, 1)}`} className="btn btn-sm !px-2" aria-label="Dia seguinte"><ChevronRight size={16} /></Link> : <span className="w-9" />}
        </div>
        <Card>
          <ActionForm key={`${day}-${JSON.stringify(log ?? null)}`} action={dayLogAction} submit="Guardar o dia" className="space-y-4">
            <input type="hidden" name="date" value={day} />
            <Choice name="flow" legend="Fluxo menstrual" options={FLOWS.map((f) => [f, f])} value={log?.flow} />
            <Choice name="pain" legend="Cólicas e dor" options={PAIN.map((l, i) => [String(i), l])} value={log?.pain} />
            <Choice name="mood" legend="Humor" options={MOODS.map((l, i) => [String(i + 1), l])} value={log ? log.mood : journal?.mood} />
            <Choice name="energy" legend="Energia (1 baixa, 5 alta)" options={scale} value={log ? log.energy : journal?.energy} />
            <Choice name="sleep" legend="Qualidade do sono" options={scale} value={log ? log.sleep : journal?.sleepQuality} />
            {!log && journal && <p className="text-xs text-muted">Humor, energia e sono vêm do teu diário de bem-estar.</p>}
            <fieldset>
              <legend className="label">Sintomas</legend>
              <div className="flex flex-wrap gap-1.5">
                {(Object.entries(SYMPTOMS) as [Symptom, string][]).map(([v, l]) => <Chip key={v} type="checkbox" name="symptoms" value={v} label={l} checked={!!log?.symptoms.includes(v)} />)}
              </div>
            </fieldset>
            <div><label className="label" htmlFor="other">Outros sintomas</label><input id="other" name="other" defaultValue={log?.other ?? ""} maxLength={300} className="input" /></div>
            <details open={!!log?.mucus}>
              <summary className="cursor-pointer text-sm text-muted">Muco cervical (opcional)</summary>
              <div className="mt-2"><Choice name="mucus" legend="Aspeto" options={MUCUS.map((m) => [m, m])} value={log?.mucus} /></div>
            </details>
            <div><label className="label" htmlFor="notes">Notas pessoais</label><textarea id="notes" name="notes" rows={3} defaultValue={log?.notes ?? ""} className="input" /></div>
          </ActionForm>
        </Card>
      </div>
    );
  }

  /* ---- analytics ---- */
  function analytics() {
    const lengths = a.cycles.filter((c) => c.length !== null && !c.gap).slice(-8).map((c) => ({ start: c.start, days: c.length! }));
    const durations = a.cycles.filter((c) => c.periodDays !== null).slice(-8).map((c) => ({ start: c.start, days: c.periodDays! }));
    const since = addMonths(now, -6);
    const recent = days.filter((d) => d.date >= since);
    const counts = [
      ...(Object.entries(SYMPTOMS) as [Symptom, string][]).map(([id, label]) => [label, recent.filter((d) => d.symptoms.includes(id)).length] as const),
      ["Dor moderada ou forte", recent.filter((d) => (d.pain ?? 0) >= 2).length] as const,
    ].filter(([, n]) => n > 0).sort((x, y) => y[1] - x[1]);
    const trend = new Map<string, { mood: number | null; energy: number | null }>();
    for (const x of diary) trend.set(x.date, { mood: x.mood, energy: x.energy });
    for (const x of days) trend.set(x.date, { mood: x.mood ?? trend.get(x.date)?.mood ?? null, energy: x.energy ?? trend.get(x.date)?.energy ?? null });
    const stat = (label: string, value: string, note: string) => (
      <div className="card !p-4"><p className="text-xs text-muted">{label}</p><p className="text-2xl font-bold">{value}</p><p className="text-xs text-muted">{note}</p></div>
    );
    return (
      <div className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-3">
          {stat("Duração média do ciclo", a.avgCycle ? `${a.avgCycle} dias` : "—", `${a.completed} ${a.completed === 1 ? "ciclo considerado" : "ciclos considerados"}`)}
          {stat("Duração média do período", a.avgPeriod ? `${a.avgPeriod} dias` : "—", "Dos períodos com data de fim")}
          {stat("Variação entre ciclos", a.spread !== null ? `${a.spread} dias` : "—", a.spread !== null ? `Entre ${a.shortest} e ${a.longest} dias` : "São precisos 2 ciclos")}
        </div>
        <Card title="Comparação entre ciclos">
          {lengths.length ? (
            <div className="grid grid-cols-1 gap-5 md:grid-cols-2">
              <CycleBars title="Duração do ciclo" data={lengths} average={a.avgCycle} />
              <CycleBars title="Duração do período" data={durations} average={a.avgPeriod} />
            </div>
          ) : <Empty text="Os gráficos aparecem depois do primeiro ciclo completo." />}
          {a.cycles.some((c) => c.different) && <p className="mt-3 text-xs text-muted">Há ciclos com mais de 7 dias de diferença do teu habitual; estão assinalados no Histórico.</p>}
        </Card>
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <Card title="Frequência de sintomas">
            {counts.length ? (
              <ul className="space-y-2">
                {counts.map(([label, n]) => (
                  <li key={label} className="text-sm">
                    <span className="flex justify-between"><span>{label}</span><span className="text-muted">{n} {n === 1 ? "dia" : "dias"}</span></span>
                    <span className="mt-1 block h-2 rounded-full bg-side"><span className="block h-2 rounded-full bg-cycle" style={{ width: `${(n / counts[0]![1]) * 100}%` }} /></span>
                  </li>
                ))}
              </ul>
            ) : <Empty text="Ainda não há sintomas registados nos últimos 6 meses." />}
            <p className="mt-3 text-xs text-muted">Últimos 6 meses.</p>
          </Card>
          <Card title="Humor e energia">
            <TrendChart unit="de 5" series={[{ key: "mood", label: "Humor", color: "var(--cycle)" }, { key: "energy", label: "Energia", color: "var(--calm)" }]}
              data={[...trend].sort(([x], [y]) => x.localeCompare(y)).map(([at, v]) => ({ at, ...v }))} initial={1} />
            <p className="mt-2 text-xs text-muted">Junta o registo diário do ciclo e o diário de bem-estar.</p>
          </Card>
        </div>
      </div>
    );
  }

  /* ---- history ---- */
  function history() {
    const periodForm = (id: string | null, start = "", end = "", notes = "") => (
      <ActionForm key={`${id}-${start}-${end}-${notes}-${periods.length}`} action={periodAction.bind(null, id)} submit={id ? "Guardar correção" : "Adicionar período"} className="grid gap-3 sm:grid-cols-2">
        <div><label className="label" htmlFor={`start-${id}`}>Início *</label><input id={`start-${id}`} type="date" name="start" required max={now} defaultValue={start} className="input" /></div>
        <div><label className="label" htmlFor={`end-${id}`}>Fim</label><input id={`end-${id}`} type="date" name="end" max={now} defaultValue={end} className="input" /></div>
        <div className="sm:col-span-2"><label className="label" htmlFor={`notes-${id}`}>Notas</label><input id={`notes-${id}`} name="notes" maxLength={2000} defaultValue={notes} className="input" /></div>
      </ActionForm>
    );
    return (
      <div className="mx-auto max-w-2xl space-y-3">
        <Card title="Adicionar um período anterior">{periodForm(null)}</Card>
        <Card title="Ciclos registados">
          {a.cycles.length ? (
            <ul>
              {[...a.cycles].reverse().map((c) => (
                <li key={c.id} id={`p-${c.id}`} className="border-b border-line py-2 last:border-0">
                  <details>
                    <summary className="flex cursor-pointer flex-wrap items-center gap-2 text-sm">
                      <span className="font-semibold">{date(c.start)}{c.end ? ` – ${date(c.end)}` : " · sem data de fim"}</span>
                      <span className="text-xs text-muted">{[c.periodDays && `período de ${c.periodDays} dias`, c.length !== null ? `ciclo de ${c.length} dias` : "ciclo em curso"].filter(Boolean).join(" · ")}</span>
                      {c.different && <span className="chip !bg-cycle-soft">diferente do habitual</span>}
                      {c.gap && <span className="chip">falta um registo?</span>}
                    </summary>
                    <div className="mt-3 space-y-3">
                      {periodForm(c.id, c.start, c.end ?? "", periods.find((x) => x.id === c.id)?.notes ?? "")}
                      <ActionButton className="btn btn-sm btn-danger" action={deleteCycleEntryAction.bind(null, c.id)} confirm="Eliminar este período?"><Trash2 size={13} />Eliminar período</ActionButton>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          ) : <Empty text="Ainda não há períodos registados." />}
        </Card>
        <Card title="Registos diários">
          {days.length ? <ul>{days.slice(0, 30).map((d) => <Row key={d.id} href={`/ciclo?sep=registo&dia=${d.date}`} title={date(d.date)} detail={summary(d)} />)}</ul> : <Empty text="Ainda não há registos diários." />}
          {days.length > 30 && <p className="mt-2 text-xs text-muted">São mostrados os 30 mais recentes. Os anteriores abrem-se pelo calendário.</p>}
        </Card>
      </div>
    );
  }

  /* ---- women's health records ---- */
  function health() {
    const gyn = appointments.filter((x) => /ginec|obstet/i.test(x.specialty)).sort((x, y) => y.date.localeCompare(x.date));
    const records = [...women].sort((x, y) => y.date.localeCompare(x.date));
    const record = (kinds: readonly string[], title: string, kind: string) => {
      const rows = records.filter((r) => kinds.includes(r.kind));
      return (
        <Card title={title}>
          {rows.length ? <ul>{rows.map((r) => <Row key={r.id} href={`/feminina/${r.id}`} title={r.title}
            detail={[date(r.date), r.endDate && `até ${date(r.endDate)}`, r.nextDate && `próxima: ${date(r.nextDate)}`].filter(Boolean).join(" · ")} />)}</ul>
            : <p className="text-sm text-muted">Sem registos.</p>}
          <div className="mt-3"><NewButton href={`/feminina/novo?kind=${encodeURIComponent(kind)}`} label="Adicionar" /></div>
        </Card>
      );
    };
    return (
      <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
        <Card title="Consultas de ginecologia">
          {gyn.length ? <ul>{gyn.map((x) => <Row key={x.id} href={`/consultas/${x.id}`} title={`${x.specialty}${x.doctor ? ` · ${x.doctor}` : ""}`} detail={`${date(x.date)}${x.date >= now ? " · marcada" : ""}`} />)}</ul>
            : <p className="text-sm text-muted">Sem consultas registadas.</p>}
          <div className="mt-3"><NewButton href="/consultas/novo?specialty=Ginecologia" label="Marcar consulta" /></div>
        </Card>
        {record([WOMEN_KINDS[0], WOMEN_KINDS[1]], "Rastreio do colo do útero e citologias", WOMEN_KINDS[1])}
        {record([WOMEN_KINDS[2]], "Ecografias ginecológicas", WOMEN_KINDS[2])}
        {record([WOMEN_KINDS[3]], "Contraceção", WOMEN_KINDS[3])}
        {record([WOMEN_KINDS[4]], "Notas médicas", WOMEN_KINDS[4])}
        {settings.cyclePregnancy && (
          <Card title="Gravidez">
            {pregnancy.length ? <ul>{pregnancy.map((g) => <Row key={g.id} href={`/gravidez/${g.id}`} title={g.title} detail={`Desde ${date(g.date)}${g.endDate ? ` até ${date(g.endDate)}` : " · em curso"}`} />)}</ul>
              : <p className="text-sm text-muted">Sem registos.</p>}
            <div className="mt-3"><NewButton href="/gravidez/novo" label="Adicionar" /></div>
          </Card>
        )}
        <Card title="Privacidade e preferências">
          {preferences("Guardar preferências")}
          <div className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">{exportLink}{eraseAll}</div>
          <p className="mt-2 text-xs text-muted">Relatórios e exames em ficheiro guardam-se no <Link href="/cofre" className="underline">Cofre de Saúde</Link>.</p>
        </Card>
      </div>
    );
  }

  return (
    <>
      <PageHeader title="Ciclo & Saúde Feminina" intro="Os dados registados são teus. As previsões são sempre estimativas." />
      <nav aria-label="Secções" className="tabs">
        {Object.entries(TABS).map(([key, label]) => <Link key={key} href={`/ciclo?sep=${key}${key === "registo" ? `&dia=${dia > now ? now : dia}` : ""}`} aria-current={sep === key ? "page" : undefined}>{label}</Link>)}
      </nav>
      {{ calendario: calendar, registo: daily, analise: analytics, historico: history, saude: health }[sep]()}
      <p className="mt-4 flex items-start gap-2 text-xs text-muted"><Lock size={13} className="mt-0.5 shrink-0" />As datas previstas, a ovulação, a janela fértil e as fases são cálculos a partir do que registaste. Não servem como método contracetivo, não fazem diagnósticos nem substituem aconselhamento médico.</p>
    </>
  );
}
