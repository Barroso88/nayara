import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { MoreVertical, Stethoscope, Smile, TestTube, Upload } from "lucide-react";
import { Bubble } from "@/components/art";
import { Card, Empty, NewButton, PageHeader, Row, Tabs, type Section } from "@/components/ui";
import { forPeople, tags } from "@/lib/family";
import { fmtDate, fmtMeasure } from "@/lib/format";
import { listRecords, type AnyRow, type ResourceKey } from "@/lib/records";
import { optionLabel, RESOURCES, type Resource } from "@/lib/resources";
import { requireUser } from "@/lib/session";
import { PANELS, rowControl } from "./panels";

export async function generateMetadata({ params }: { params: Promise<{ recurso: string }> }) {
  return { title: RESOURCES[(await params).recurso]?.plural };
}

const SECTION: Record<string, Section> = { consultas: "cuidados", exames: "cuidados", tarefas: "pessoal", listas: "pessoal", datas: "pessoal", notas: "pessoal" };
const TITLE: Record<Section, string> = { saude: "Saúde", cuidados: "Consultas e Exames", pessoal: "Gestão Pessoal" };

const norm = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();

export default async function List({ params, searchParams }: {
  params: Promise<{ recurso: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const key = (await params).recurso;
  if (!Object.hasOwn(RESOURCES, key)) notFound();
  const r: Resource = RESOURCES[key]!;
  const { db, user, settings, profile } = await requireUser();
  if ((key === "feminina" || key === "gravidez") && profile.sex === "masculino") redirect("/dashboard");
  const p = await searchParams;
  const rows: AnyRow[] = await listRecords(db, user.id, key as ResourceKey);
  const field = (name: string) => r.fields.find((f) => f.name === name)!;
  const label = (row: AnyRow, name: string) => optionLabel(field(name), row[name]);
  const date = (v: string) => fmtDate(v, settings.dateFormat);

  const q = norm(p.q ?? "");
  const who = await tags(db, user.id);
  // A vaccination record belongs to one person, so that list is never mixed: it opens on your own.
  const onePerson = key === "vacinacao";
  const chosen = forPeople(key) ? who.members.find((m) => m.id === p.quem) ?? (onePerson ? who.me : undefined) : undefined;
  const shown = rows
    .filter((row) => !chosen || who.concerns(key, row.id, chosen.id))
    .filter((row) => r.filters.every((f) => !p[f] || String(row[f]) === p[f]))
    .filter((row) => !q || norm(r.fields.map((f) => label(row, f.name)).join(" ")).includes(q))
    .sort((a, b) => {
      if (key === "tarefas") return Number(a.status === "concluída") - Number(b.status === "concluída") || (a.dueDate ?? "9").localeCompare(b.dueDate ?? "9");
      if (key === "listas") return String(a.list).localeCompare(b.list) || Number(a.done) - Number(b.done);
      if (key === "notas") return Number(b.pinned) - Number(a.pinned) || b.updatedAt.getTime() - a.updatedAt.getTime();
      return r.date ? String(b[r.date] ?? "").localeCompare(String(a[r.date] ?? "")) : String(a[r.title]).localeCompare(String(b[r.title]));
    });

  const item = (row: AnyRow) => (
    <Row key={row.id} href={`/${key}/${row.id}`} lead={rowControl(key, row)}
      title={
        <span className={row.status === "concluída" || row.done ? "text-muted line-through" : ""}>
          {key === "medidas" ? `${label(row, "kind")}: ${fmtMeasure(row as never, settings)}` : r.title === "date" ? date(row.date) : label(row, r.title)}
        </span>
      }
      detail={[
        who.names(key, row.id),
        r.date && r.date !== r.title && row[r.date] ? date(row[r.date]) : "",
        ...r.subtitle.filter((n) => !(key === "listas" && n === "list")).map((n) => label(row, n)),
      ].filter(Boolean).join(" · ")}
      aside={<>{row.demo && <span className="chip !bg-gold-soft">demo</span>}{r.fields.some((f) => f.name === "status") && <span className="chip">{row.status}</span>}</>} />
  );

  const care = (row: AnyRow) => {
    const exam = key === "exames";
    const title = exam ? row.name : `Consulta de ${row.specialty}`;
    const Icon = exam ? TestTube : /dent/i.test(row.specialty) ? Smile : Stethoscope;
    return (
      <li key={row.id} className="flex items-start gap-3 border-b border-line py-3 last:border-0">
        <Bubble tint={exam ? "rose" : "blue"} className="size-12"><Icon size={22} strokeWidth={1.7} /></Bubble>
        <Link href={`/${key}/${row.id}`} className="min-w-0 flex-1 hover:text-sage-deep">
          <span className="block text-sm font-bold">{title}</span>
          <span className="block text-xs">{row.date ? `${date(row.date)}${row.startTime ? ` • ${row.startTime}` : ""}` : "Sem data"}</span>
          <span className="block truncate text-xs text-muted">{[who.names(key, row.id), exam ? row.entity : row.clinic].filter(Boolean).join(" · ")}</span>
        </Link>
        <span className="chip mt-1 first-letter:uppercase">{row.status}</span>
        <Link href={`/${key}/${row.id}/editar`} aria-label={`Editar ${title}`} className="grid size-7 place-items-center"><MoreVertical size={16} /></Link>
      </li>
    );
  };
  const section = SECTION[key];
  const isCare = section === "cuidados";
  const results = key === "exames" && p.status === "resultado disponível";

  const groups = key === "listas" ? [...new Set(shown.map((x) => x.list as string))] : null;
  const panel = PANELS[key];

  return (
    <>
      <PageHeader title={section ? TITLE[section] : r.plural} intro={section ? undefined : r.intro}>
        {key === "vacinacao" && <Link href="/importar-vacinas" className="btn"><Upload size={14} />Importar boletim</Link>}
        <NewButton href={`/${key}/novo`} label={`${r.female ? "Nova" : "Novo"} ${r.singular.toLowerCase()}`} />
      </PageHeader>
      {section && <Tabs section={section} active={results ? "/exames?status=resultado+disponível" : `/${key}`} />}
      {panel && <div className="mb-4">{panel({ db, userId: user.id, settings, rows: key === "medicacao" ? shown.map((m) => ({ ...m, name: [m.name, who.names(key, m.id)].filter(Boolean).join(" · ") })) : rows.filter((row) => who.concerns(key, row.id, chosen?.id ?? who.me.id)) })}</div>}
      {forPeople(key) && who.members.length > 1 && rows.length > 0 && (
        <nav aria-label="Para quem" className="mb-3 flex flex-wrap gap-1">
          {!onePerson && <Link href={`/${key}`} className={`btn btn-sm ${chosen ? "" : "btn-primary"}`}>Todos</Link>}
          {who.members.map((m) => <Link key={m.id} href={`/${key}?quem=${m.id}`} className={`btn btn-sm ${chosen?.id === m.id ? "btn-primary" : ""}`}>{m.name.split(" ")[0]}</Link>)}
        </nav>
      )}
      {groups && groups.length > 0 ? (
        <div className="grid items-start gap-4 md:grid-cols-2">
          {groups.map((g) => <Card key={g} title={g}><ul>{shown.filter((x) => x.list === g).map(item)}</ul></Card>)}
        </div>
      ) : (
        <Card>
          {shown.length ? <ul>{shown.map(isCare ? care : item)}</ul>
            : rows.length ? <Empty text={onePerson && !p.q && !p.type ? `Ainda não há vacinas de ${chosen!.name.split(" ")[0]}.` : "Nada corresponde à pesquisa."} />
              : <Empty text={`Ainda não há registos em ${r.plural.toLowerCase()}.`} href={`/${key}/novo`} />}
        </Card>
      )}
      <details className="mt-3" open={!!(p.q || r.filters.some((f) => p[f] && !results))}>
        <summary className="cursor-pointer text-sm font-medium text-muted">Pesquisar e filtrar</summary>
        <div className="mt-2">
      <form action={`/${key}`} className="mb-3 flex flex-wrap gap-2">
        {p.quem && <input type="hidden" name="quem" value={p.quem} />}
        <input className="input !w-48 flex-1" name="q" defaultValue={p.q} placeholder="Pesquisar" aria-label="Pesquisar" />
        {r.filters.map((name) => {
          const f = field(name);
          const values = [...new Set(rows.map((x) => x[name]).filter((v) => v !== null && v !== ""))].map(String).sort();
          return (
            <select key={name} name={name} defaultValue={p[name] ?? ""} className="input !w-auto" aria-label={f.label}>
              <option value="">{f.label}: todos</option>
              {values.map((v) => <option key={v} value={v}>{optionLabel(f, v)}</option>)}
            </select>
          );
        })}
        <button className="btn">Filtrar</button>
      </form>
        </div>
      </details>
      {isCare && <Link href="/saude?sep=historico" className="mt-3 flex justify-center rounded-2xl bg-sage-soft p-3 text-sm font-semibold">Ver histórico completo →</Link>}
    </>
  );
}
