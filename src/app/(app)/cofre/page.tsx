import Link from "next/link";
import { ClipboardList, FileText, Lock, Pill, ShieldPlus, Stethoscope, Syringe, TestTube } from "lucide-react";
import { Bubble, type Tint } from "@/components/art";
import { Card, Empty, NewButton, PageHeader } from "@/components/ui";
import { fmtDate } from "@/lib/format";
import { happenings, listRecords } from "@/lib/records";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Cofre de Saúde" };

/** The health side of the documents; bills and personal papers stay in Documentos. */
const KINDS = [
  ["Análises clínicas", "Análises", <TestTube key="i" size={18} />, "rose"],
  ["Receitas médicas", "Receitas", <Pill key="i" size={18} />, "gold"],
  ["Relatórios médicos", "Relatórios", <ClipboardList key="i" size={18} />, "blue"],
  ["Exames", "Exames", <Stethoscope key="i" size={18} />, "lilac"],
  ["Certificados de vacinação", "Vacinas", <Syringe key="i" size={18} />, "sage"],
  ["Atestados", "Atestados", <ShieldPlus key="i" size={18} />, "blue"],
] as const;

export default async function Vault({ searchParams }: { searchParams: Promise<{ tipo?: string; q?: string }> }) {
  const { db, user, settings } = await requireUser();
  const p = await searchParams;
  const [documents, events] = await Promise.all([listRecords(db, user.id, "documentos"), happenings(db, user.id)]);
  const look = new Map<string, readonly [React.ReactNode, Tint]>(KINDS.map(([category, , icon, tint]) => [category, [icon, tint]]));
  const at = new Map(events.map((e) => [e.value, e]));
  const key = (d: (typeof documents)[number]) => `${d.linkedType}:${d.linkedId}`;
  // A health document is one of the health kinds, or any file attached to a health happening.
  const health = documents.filter((d) => look.has(d.category) || at.has(key(d)));
  const norm = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const q = norm(p.q ?? "");
  const shown = health
    .filter((d) => (!p.tipo || d.category === p.tipo) && (!q || norm(`${d.title} ${d.tags ?? ""} ${at.get(key(d))?.title ?? ""}`).includes(q)))
    .sort((a, b) => (b.date ?? "").localeCompare(a.date ?? ""));
  const groups = events.filter((e) => shown.some((d) => key(d) === e.value));
  const loose = shown.filter((d) => !at.has(key(d)));

  const file = (d: (typeof documents)[number]) => {
    const [icon, tint] = look.get(d.category) ?? [<FileText key="i" size={18} />, "sage" as Tint];
    return (
      <li key={d.id} className="flex items-center gap-3 border-t border-line py-2">
        <Bubble tint={tint} className="size-9">{icon}</Bubble>
        <Link href={`/documentos/${d.id}`} className="min-w-0 flex-1 hover:text-sage-deep">
          <span className="block truncate text-sm font-semibold">{d.title}</span>
          <span className="block truncate text-xs text-muted">{d.category}{d.date && ` · ${fmtDate(d.date, settings.dateFormat)}`}</span>
        </Link>
        {!at.has(key(d)) && <Link href={`/documentos/${d.id}/editar`} className="btn btn-sm">Associar</Link>}
      </li>
    );
  };

  return (
    <>
      <PageHeader title="Cofre de Saúde" intro="Os teus documentos de saúde, cifrados e arrumados por acontecimento.">
        <NewButton href="/documentos/novo" label="Guardar documento" />
      </PageHeader>

      <nav aria-label="Tipo de documento" className="mb-4 grid grid-cols-3 gap-2 lg:grid-cols-6">
        {KINDS.map(([category, label, icon, tint]) => {
          const on = p.tipo === category;
          return (
            <Link key={category} href={on ? "/cofre" : `/cofre?tipo=${encodeURIComponent(category)}`} aria-current={on ? "true" : undefined}
              className={`card flex flex-col items-center gap-1 !p-3 text-center hover:!border-sage ${on ? "!border-sage-deep" : ""}`}>
              <Bubble tint={tint} className="size-9">{icon}</Bubble>
              <span className="text-xs font-semibold">{label}</span>
              <span className="text-lg font-bold">{health.filter((d) => d.category === category).length}</span>
            </Link>
          );
        })}
      </nav>

      <form action="/cofre" className="mb-4 flex gap-2">
        {p.tipo && <input type="hidden" name="tipo" value={p.tipo} />}
        <input className="input" name="q" defaultValue={p.q} placeholder="Procurar no cofre" aria-label="Procurar no cofre" />
        <button className="btn">Procurar</button>
      </form>

      {!shown.length ? (
        <Card>
          {health.length ? <Empty text="Nada corresponde a esta escolha." />
            : <Empty text="O teu cofre está vazio. Guarda o primeiro documento." href="/documentos/novo" label="Guardar documento" />}
        </Card>
      ) : (
        <div className="grid grid-cols-1 items-start gap-3 lg:grid-cols-2">
          {loose.length > 0 && (
            <Card title="Por associar"><ul>{loose.map(file)}</ul></Card>
          )}
          {groups.map((e) => (
            <Card key={e.value}>
              <Link href={`/${e.type}/${e.id}`} className="mb-2 block hover:text-sage-deep">
                <span className="block text-xs text-muted">{e.group}{e.date && ` · ${fmtDate(e.date, settings.dateFormat)}`}</span>
                <h2 className="text-base">{e.title}</h2>
              </Link>
              <ul>{shown.filter((d) => key(d) === e.value).map(file)}</ul>
            </Card>
          ))}
        </div>
      )}

      <p className="mt-4 flex items-center gap-2 text-xs text-muted"><Lock size={13} />Os ficheiros são cifrados no servidor. Se eliminares um acontecimento, os documentos ficam guardados em "Por associar".</p>
    </>
  );
}
