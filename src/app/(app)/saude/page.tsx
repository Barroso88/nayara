import Link from "next/link";
import { profileAction } from "@/app/actions";
import { ActionForm } from "@/components/client";
import { Heart, Ruler, Scale } from "lucide-react";
import { Bubble, Leaves, Range, Sparkline, type Tint } from "@/components/art";
import { TrendChart } from "@/components/charts";
import { Card, Empty, Fact, NewButton, PageHeader, Row, Tabs } from "@/components/ui";
import { bmi, fmtDate, fmtMeasure, fmtNumber, today, unitFor } from "@/lib/format";
import { tags } from "@/lib/family";
import { listRecords } from "@/lib/records";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Saúde" };

const FIELDS = [
  ["bloodType", "Grupo sanguíneo"], ["emergencyName", "Contacto de emergência"], ["emergencyPhone", "Telefone de emergência"],
  ["familyDoctor", "Médico de família"], ["healthCenter", "Centro de saúde"], ["insurer", "Seguradora"],
  ["insuranceNumber", "Apólice / n.º de beneficiário"], ["notes", "Notas de saúde"],
] as const;

export default async function Health({ searchParams }: { searchParams: Promise<{ sep?: string; editar?: string; tipo?: string; de?: string; ate?: string }> }) {
  const { db, user, settings, profile } = await requireUser();
  const p = await searchParams;
  const date = (d: string | null) => fmtDate(d, settings.dateFormat);
  const who = await tags(db, user.id);
  const mine = <T extends { id: string }>(key: string, rows: T[]) => rows.filter((r) => who.concerns(key, r.id, who.me.id));
  const [allergies, conditions, appointments, exams, vaccines] = await Promise.all([
    listRecords(db, user.id, "alergias").then((r) => mine("alergias", r)), listRecords(db, user.id, "condicoes").then((r) => mine("condicoes", r)),
    listRecords(db, user.id, "consultas").then((r) => mine("consultas", r)),
    listRecords(db, user.id, "exames").then((r) => mine("exames", r)), listRecords(db, user.id, "vacinacao").then((r) => mine("vacinacao", r)),
  ]);
  const measures = mine("medidas", await listRecords(db, user.id, "medidas")).sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
  const now = today();
  const cycleLink = profile.sex !== "masculino" && <Link href="/ciclo" className="card cycle-hero mb-3 flex items-center justify-between gap-3 !py-3 text-sm"><span><strong className="block font-serif text-xl font-normal">Ciclo &amp; Saúde Feminina</strong><span className="text-muted">{settings.cycleEnabled ? "Calendário, sintomas e registos ginecológicos" : "Opcional: ativa quando quiseres"}</span></span><span aria-hidden>→</span></Link>;
  const timeline = [
    ...conditions.map((c) => ({ date: c.date, type: c.kind, title: c.name, href: `/condicoes/${c.id}` })),
    ...appointments.filter((a) => a.date <= now && a.status !== "cancelado").map((a) => ({ date: a.date, type: "Consulta", title: a.specialty, href: `/consultas/${a.id}` })),
    ...exams.filter((x) => x.date && x.date <= now).map((x) => ({ date: x.date, type: "Exame", title: x.name, href: `/exames/${x.id}` })),
    ...vaccines.filter((v) => v.date).map((v) => ({ date: v.date, type: "Vacina", title: v.name, href: `/vacinacao/${v.id}` })),
  ].sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const types = [...new Set(timeline.map((t) => t.type))].sort();
  const shown = timeline.filter((t) => (!p.tipo || t.type === p.tipo) && (!p.de || (t.date ?? "") >= p.de) && (!p.ate || (t.date ?? "") <= p.ate));
  const editing = p.editar === "1";
  const sep = p.sep === "perfil" || editing ? "perfil" : p.sep === "historico" || p.tipo || p.de || p.ate ? "historico" : "geral";

  const of = (kind: string) => measures.filter((m) => m.kind === kind);
  const weights = of("peso"), fat = of("gordura"), pressure = of("tensao"), height = of("altura").at(-1)?.value;
  const unit = unitFor("peso", settings);
  const metric = (href: string, tint: Tint, icon: React.ReactNode, label: string, value: string, detail: string, values: number[], color: string) => (
    <Link href={href} className="card flex items-start gap-3 !p-4 hover:!border-sage">
      <Bubble tint={tint}>{icon}</Bubble>
      <span className="min-w-0 flex-1">
        <span className="block text-xs text-muted">{label}</span>
        <span className="stat-value block font-serif">{value}</span>
        <span className="block text-xs text-muted">{detail}</span>
        <Sparkline values={values.slice(-12)} color={color} className="mt-2 h-9 w-full" />
      </span>
    </Link>
  );
  const change = weights.length > 1 ? unit.to(weights.at(-1)!.value) - unit.to(weights.at(-2)!.value) : 0;

  const overview = !measures.length ? <Card><Empty text="Regista apenas o que fizer sentido para ti." href="/medidas/novo" label="Primeira medição" /></Card> : (
    <div className="space-y-3">
      <div className="grid gap-3 sm:grid-cols-3">
        {metric("/medicoes?ind=peso", "sage", <Scale size={18} />, "Peso", weights.length ? fmtMeasure(weights.at(-1)!, settings) : "—",
          change ? `${change < 0 ? "↓" : "↑"} ${fmtNumber(Math.abs(change))} ${unit.unit}` : "Último registo", weights.map((m) => m.value), "var(--sage)")}
        {metric("/medicoes?ind=imc", "blue", <Ruler size={18} />, "IMC", weights.length && height ? fmtNumber(bmi(weights.at(-1)!.value, height)) : "—",
          "Calculado", height ? weights.map((m) => bmi(m.value, height)) : [], "#6c8fd1")}
        {metric("/medicoes?ind=composicao", "gold", <Heart size={18} />, "Gordura corporal", fat.length ? fmtMeasure(fat.at(-1)!, settings) : "—",
          fat.length ? date(fat.at(-1)!.measuredAt.slice(0, 10)) : "Sem registos", fat.map((m) => m.value), "#dd7f6c")}
      </div>
      <div className="grid gap-3 lg:grid-cols-3">
        <Card title="Evolução do Peso" className="lg:col-span-2">
          <TrendChart data={weights.map((m) => ({ at: m.measuredAt, v: Math.round(unit.to(m.value) * 10) / 10 }))} series={[{ key: "v", label: "Peso", color: "var(--sage-deep)" }]} unit={unit.unit} initial={1} />
        </Card>
        <Card title="Tensão Arterial" href="/medicoes?ind=tensao" linkLabel="Ver">
          {pressure.length ? (
            <>
              <p className="font-serif text-4xl tracking-tight">{fmtMeasure(pressure.at(-1)!, settings)}</p>
              <p className="text-xs text-muted">{date(pressure.at(-1)!.measuredAt.slice(0, 10))}</p>
              <Sparkline values={pressure.slice(-12).map((m) => m.value)} className="mt-4 h-24 w-full" />
            </>
          ) : <Empty text="Sem registos." href="/medidas/novo?kind=tensao" />}
        </Card>
      </div>
      <div className="relative flex items-center gap-3 overflow-hidden rounded-2xl bg-gold-soft p-4 text-sm">
        <Heart size={20} className="shrink-0 text-gold" />
        <span className="relative z-10 max-w-[75%]">Acompanhamento pessoal. A leitura destes valores cabe a um profissional de saúde.</span>
        <Leaves className="only-f absolute -bottom-2 right-2 h-20 text-sage opacity-70" />
        <Range className="only-m absolute bottom-0 right-0 h-16 w-32" />
      </div>
    </div>
  );

  return (
    <>
      <PageHeader title="Saúde">
        {sep === "perfil" ? (
          <>
            <Link href="/condicoes/novo" className="btn">Novo registo clínico</Link>
            <Link href={editing ? "/saude?sep=perfil" : "/saude?editar=1"} className="btn btn-primary">{editing ? "Cancelar" : "Editar dados"}</Link>
          </>
        ) : sep === "historico" ? <NewButton href="/condicoes/novo" label="Novo registo clínico" /> : <NewButton href="/medidas/novo" label="Registar medição" />}
      </PageHeader>
      <Tabs section="saude" active={sep === "geral" ? "/saude" : `/saude?sep=${sep}`} />
      {sep === "geral" ? <>{cycleLink}{overview}</> : (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {sep === "perfil" ? (
            <>
        <Card title="Informação essencial" className="lg:col-span-2">
          {editing ? (
            <ActionForm action={profileAction} className="grid gap-3 sm:grid-cols-2">
              {FIELDS.map(([name, label]) => (
                <div key={name} className={name === "notes" ? "sm:col-span-2" : ""}>
                  <label className="label" htmlFor={name}>{label}</label>
                  {name === "notes" ? <textarea id={name} name={name} rows={3} className="input" defaultValue={profile[name] ?? ""} />
                    : <input id={name} name={name} className="input" defaultValue={profile[name] ?? ""} />}
                </div>
              ))}
            </ActionForm>
          ) : (
            <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              {FIELDS.map(([name, label]) => <Fact key={name} label={label} value={profile[name]} />)}
            </dl>
          )}
        </Card>
        <Card title="Alergias e intolerâncias" href="/alergias">
          {allergies.length ? <ul>{allergies.map((a) => <Row key={a.id} href={`/alergias/${a.id}`} title={a.name} detail={a.kind} aside={a.severity && <span className="chip !bg-rose-soft">{a.severity}</span>} />)}</ul>
            : <Empty text="Nenhuma alergia registada." href="/alergias/novo" />}
        </Card>
        <Card title="Condições e antecedentes" href="/condicoes">
          {conditions.length ? <ul>{conditions.slice(0, 6).map((c) => <Row key={c.id} href={`/condicoes/${c.id}`} title={c.name} detail={`${c.kind} · ${date(c.date)}`} />)}</ul>
            : <Empty text="Sem condições registadas." href="/condicoes/novo" />}
        </Card>
            </>
          ) : (
            <>
        <Card title="Histórico clínico" className="lg:col-span-2">
          <form action="/saude" className="mb-3 flex flex-wrap gap-2">
            <input type="hidden" name="sep" value="historico" />
            <select name="tipo" defaultValue={p.tipo ?? ""} className="input !w-auto" aria-label="Categoria">
              <option value="">Todas as categorias</option>{types.map((t) => <option key={t}>{t}</option>)}
            </select>
            <input type="date" name="de" defaultValue={p.de} className="input !w-auto" aria-label="Desde" />
            <input type="date" name="ate" defaultValue={p.ate} className="input !w-auto" aria-label="Até" />
            <button className="btn">Filtrar</button>
          </form>
          {shown.length ? (
            <ol className="ml-2 border-l border-line">
              {shown.map((t) => (
                <li key={t.href} className="relative pl-5">
                  <span aria-hidden className="absolute -left-[5px] top-4 size-2.5 rounded-full bg-sage" />
                  <Link href={t.href} className="block py-2 hover:text-sage-deep">
                    <span className="block text-xs text-muted">{date(t.date)} · {t.type}</span>
                    <span className="text-sm font-medium">{t.title}</span>
                  </Link>
                </li>
              ))}
            </ol>
          ) : <Empty text="Nada neste intervalo." />}
        </Card>
            </>
          )}
        </div>
      )}
    </>
  );
}
