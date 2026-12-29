import Link from "next/link";
import { eq } from "drizzle-orm";
import { ChevronLeft, ChevronRight, Lock, Minus, Plus } from "lucide-react";
import { habitAction } from "@/app/actions";
import { TrendChart } from "@/components/charts";
import { ActionButton } from "@/components/client";
import { RecordForm } from "@/components/record-form";
import { Card, Empty, PageHeader } from "@/components/ui";
import { habitLogs } from "@/db/schema";
import { addDays, addMonths, fmtLongDay, parseDay, today } from "@/lib/format";
import { own } from "@/lib/family";
import { listRecords } from "@/lib/records";
import { MOODS } from "@/lib/resources";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Bem-estar" };

const FACES = ["😞", "🙁", "😐", "🙂", "😊"];

export default async function Wellness({ searchParams }: { searchParams: Promise<{ mes?: string }> }) {
  const { db, user } = await requireUser();
  const now = today();
  const { mes } = await searchParams;
  const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(mes ?? "") ? mes! : now.slice(0, 7);
  const [entries, habits, logs] = await Promise.all([
    listRecords(db, user.id, "diario").then((r) => own(db, user.id, "diario", r)), listRecords(db, user.id, "habitos").then((r) => own(db, user.id, "habitos", r)),
    db.select().from(habitLogs).where(eq(habitLogs.userId, user.id)),
  ]);
  const todays = entries.find((e) => e.date === now);
  const values = Object.fromEntries(Object.entries(todays ?? {}).map(([k, v]) => [k, v === null ? "" : String(v)]));
  const first = `${month}-01`;
  const offset = (parseDay(first).getDay() + 6) % 7;
  const days = Array.from({ length: Number(addDays(addMonths(first, 1), -1).slice(8)) }, (_, i) => addDays(first, i));
  const week = Array.from({ length: 7 }, (_, i) => addDays(now, i - 6));
  const chart = [...entries].sort((a, b) => a.date.localeCompare(b.date));

  return (
    <>
      <PageHeader title="Bem-estar" intro="Um momento para ti.">
        <span className="chip !py-1"><Lock size={12} className="mr-1" />Privado · notas cifradas</span>
        <Link href="/habitos/novo" className="btn">Novo hábito</Link>
        <Link href="/diario" className="btn">Histórico do diário</Link>
      </PageHeader>
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <div className="min-w-0">
          <h2 className="mb-2 text-xl">{todays ? "O teu dia de hoje" : "Como estás hoje?"}</h2>
          <RecordForm key={todays?.id ?? "novo"} resource="diario" id={todays?.id} values={todays ? values : { date: now }} submit={todays ? "Atualizar" : "Guardar o dia"} />
          {todays && <Link href={`/diario/${todays.id}`} className="mt-2 inline-block text-xs text-sage-deep hover:underline">Adicionar fotografia a este dia</Link>}
        </div>
        <div className="min-w-0 space-y-4">
          <Card title="Hábitos de hoje" href="/habitos" linkLabel="Gerir">
            {habits.length ? <ul className="space-y-4">{habits.map((h) => {
              const mine = new Map(logs.filter((l) => l.habitId === h.id).map((l) => [l.date, l.value]));
              const value = mine.get(now) ?? 0;
              const hit = (d: string) => (mine.get(d) ?? 0) >= h.target;
              return (
                <li key={h.id}>
                  <div className="flex items-center gap-2">
                    <Link href={`/habitos/${h.id}`} className="min-w-0 flex-1">
                      <span className="block text-sm font-medium">{h.name}</span>
                      <span className="text-xs text-muted">{value} de {h.target} {h.unit} · {week.filter(hit).length}/7 dias cumpridos</span>
                    </Link>
                    <ActionButton label={`Diminuir ${h.name}`} className="btn btn-sm" action={habitAction.bind(null, h.id, -h.step)}><Minus size={14} /></ActionButton>
                    <ActionButton label={`Aumentar ${h.name}`} className="btn btn-sm btn-primary" action={habitAction.bind(null, h.id, h.step)}><Plus size={14} /></ActionButton>
                  </div>
                  <div aria-hidden className="mt-2 flex gap-1">{week.map((d) => <span key={d} title={fmtLongDay(d)} className={`h-1.5 flex-1 rounded-full ${hit(d) ? "bg-sage" : mine.get(d) ? "bg-rose" : "bg-line"}`} />)}</div>
                </li>
              );
            })}</ul> : <Empty text="Cria o teu primeiro hábito." href="/habitos/novo" />}
          </Card>
          <Card>
            <div className="mb-3 flex items-center justify-between">
              <Link className="btn btn-sm" aria-label="Mês anterior" href={`/bem-estar?mes=${addMonths(first, -1).slice(0, 7)}`}><ChevronLeft size={14} /></Link>
              <h2 className="text-lg first-letter:uppercase">{parseDay(first).toLocaleDateString("pt-PT", { month: "long", year: "numeric" })}</h2>
              <Link className="btn btn-sm" aria-label="Mês seguinte" href={`/bem-estar?mes=${addMonths(first, 1).slice(0, 7)}`}><ChevronRight size={14} /></Link>
            </div>
            <div className="grid grid-cols-7 gap-1 text-center text-xs">
              {Array.from({ length: offset }, (_, i) => <span key={i} />)}
              {days.map((d) => {
                const e = entries.find((x) => x.date === d);
                const cell = <><span className="block text-muted">{Number(d.slice(8))}</span><span className="block h-5">{e?.mood ? FACES[e.mood - 1] : e ? "•" : ""}</span></>;
                const cls = `rounded-lg py-1 ${d === now ? "bg-gold-soft" : ""}`;
                return e ? <Link key={d} href={`/diario/${e.id}`} className={`${cls} hover:bg-sage-soft`} title={e.mood ? MOODS[e.mood - 1] : "Registo"}>{cell}</Link> : <span key={d} className={cls}>{cell}</span>;
              })}
            </div>
          </Card>
        </div>
        <Card title="Humor, energia e stress">
          <TrendChart unit="de 5" initial={1} data={chart.map((e) => ({ at: e.date, mood: e.mood, energy: e.energy, stress: e.stress }))}
            series={[{ key: "mood", label: "Humor", color: "var(--sage-deep)" }, { key: "energy", label: "Energia", color: "#c5a77d" }, { key: "stress", label: "Stress", color: "#c9968f" }]} />
        </Card>
        <Card title="Sono">
          <TrendChart unit="h" initial={1} data={chart.map((e) => ({ at: e.date, h: e.sleepHours }))} series={[{ key: "h", label: "Horas de sono", color: "#8a9bb8" }]} />
        </Card>
      </div>
    </>
  );
}
