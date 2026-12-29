import Link from "next/link";
import { TrendChart, type Point } from "@/components/charts";
import { Card, Empty, NewButton, PageHeader, Row, Tabs } from "@/components/ui";
import { bmi, fmtDate, fmtMeasure, fmtNumber, MEASURES, unitFor, type MeasureKind } from "@/lib/format";
import { tags } from "@/lib/family";
import { listRecords } from "@/lib/records";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Medições e evolução" };

export default async function Measurements({ searchParams }: { searchParams: Promise<{ ind?: string; quem?: string }> }) {
  const { db, user, settings } = await requireUser();
  const { ind: wanted, quem } = await searchParams;
  const who = await tags(db, user.id);
  const person = who.members.find((m) => m.id === quem) ?? who.me;
  const all = await listRecords(db, user.id, "medidas");
  // One person at a time: two people's values must never share a chart.
  const rows = all.filter((r) => who.concerns("medidas", r.id, person.id)).sort((a, b) => a.measuredAt.localeCompare(b.measuredAt));
  const of = (kind: string) => rows.filter((r) => r.kind === kind);
  const height = of("altura").at(-1)?.value;
  const bmiSeries: Point[] = height ? of("peso").map((w) => ({ at: w.measuredAt, v: bmi(w.value, height) })) : [];

  const kinds = (Object.keys(MEASURES) as MeasureKind[]).filter((k) => of(k).length);
  const options: [string, string][] = kinds.map((k) => [k, MEASURES[k].label]);
  if (bmiSeries.length) options.push(["imc", "IMC"]);
  if (of("gordura").length || of("musculo").length) options.push(["composicao", "Composição corporal"]);
  const ind = options.find(([k]) => k === wanted)?.[0] ?? (options.find(([k]) => k === "peso") ?? options[0])?.[0];

  let data: Point[] = [], unit = "", series = [{ key: "v", label: "", color: "var(--sage-deep)" }];
  let history = of(ind ?? "");
  if (ind === "imc") {
    data = bmiSeries; unit = "kg/m²"; series[0]!.label = "IMC"; history = of("peso");
  } else if (ind === "composicao") {
    const muscle = unitFor("musculo", settings);
    history = rows.filter((r) => r.kind === "gordura" || r.kind === "musculo");
    data = history.map((r) => ({ at: r.measuredAt, fat: r.kind === "gordura" ? r.value : null, muscle: r.kind === "musculo" ? muscle.to(r.value) : null }));
    series = [{ key: "fat", label: "Gordura (%)", color: "#c9968f" }, { key: "muscle", label: `Massa muscular (${muscle.unit})`, color: "var(--sage-deep)" }];
  } else if (ind === "tensao") {
    data = history.map((r) => ({ at: r.measuredAt, v: r.value, d: r.value2 }));
    unit = "mmHg";
    series = [{ key: "v", label: "Sistólica", color: "var(--sage-deep)" }, { key: "d", label: "Diastólica", color: "#c9968f" }];
  } else if (ind) {
    const u = unitFor(ind, settings);
    data = history.map((r) => ({ at: r.measuredAt, v: Math.round(u.to(r.value) * 10) / 10 }));
    unit = u.unit; series[0]!.label = MEASURES[ind as MeasureKind].label;
  }

  return (
    <>
      <PageHeader title="Saúde" intro="Uma ferramenta de acompanhamento. Não substitui a avaliação de um profissional de saúde.">
        <NewButton href={`/medidas/novo${ind && ind in MEASURES ? `?kind=${ind}` : ""}`} label="Registar medição" />
      </PageHeader>
      <Tabs section="saude" active="/medicoes" />
      {who.members.length > 1 && all.length > 0 && (
        <nav aria-label="De quem" className="mb-3 flex flex-wrap gap-1">
          {who.members.map((m) => <Link key={m.id} href={`/medicoes?quem=${m.id}`} className={`btn btn-sm ${m.id === person.id ? "btn-primary" : ""}`}>{m.name.split(" ")[0]}</Link>)}
        </nav>
      )}
      {!rows.length ? <Card><Empty text="Regista apenas o que fizer sentido para ti." href="/medidas/novo" label="Primeira medição" /></Card> : (
        <>
          <div className="mb-4 grid grid-cols-2 gap-3 md:grid-cols-4">
            {kinds.map((k) => (
              <Link key={k} href={`/medicoes?ind=${k}&quem=${person.id}`} className={`card !p-4 hover:!border-sage ${k === ind ? "!border-sage" : ""}`}>
                <span className="label !mb-0">{MEASURES[k].label}</span>
                <span className="block font-serif text-xl">{fmtMeasure(of(k).at(-1)!, settings)}</span>
                <span className="text-xs text-muted">{fmtDate(of(k).at(-1)!.measuredAt, settings.dateFormat)}</span>
              </Link>
            ))}
            {bmiSeries.length > 0 && (
              <Link href={`/medicoes?ind=imc&quem=${person.id}`} className={`card !p-4 hover:!border-sage ${ind === "imc" ? "!border-sage" : ""}`}>
                <span className="label !mb-0">IMC (calculado)</span>
                <span className="block font-serif text-xl">{fmtNumber(bmiSeries.at(-1)!.v as number)}</span>
                <span className="text-xs text-muted">peso e altura mais recentes</span>
              </Link>
            )}
          </div>
          <Card className="mb-4">
            <nav aria-label="Indicador" className="mb-3 flex flex-wrap gap-1">
              {options.map(([k, label]) => <Link key={k} href={`/medicoes?ind=${k}&quem=${person.id}`} className={`btn btn-sm ${k === ind ? "btn-primary" : ""}`}>{label}</Link>)}
            </nav>
            <TrendChart key={ind} data={data} series={series} unit={unit} initial={3} />
          </Card>
          <Card title="Histórico">
            <ul className="max-h-96 overflow-y-auto">
              {[...history].reverse().map((r) => (
                <Row key={r.id} href={`/medidas/${r.id}`} title={fmtMeasure(r, settings)}
                  detail={[`${fmtDate(r.measuredAt, settings.dateFormat)} ${r.measuredAt.slice(11)}`, ind === "composicao" ? MEASURES[r.kind as MeasureKind].label : "", r.source].filter(Boolean).join(" · ")} />
              ))}
            </ul>
          </Card>
        </>
      )}
    </>
  );
}
