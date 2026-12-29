import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Pencil, Trash2 } from "lucide-react";
import { deleteAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { RecordCard } from "@/components/record-card";
import { Card, Fact, PageHeader } from "@/components/ui";
import { tags } from "@/lib/family";
import { fmtDate } from "@/lib/format";
import { getRecord, type AnyRow, type ResourceKey } from "@/lib/records";
import { recordView } from "@/lib/record-view";
import { optionLabel, RESOURCES, type Field } from "@/lib/resources";
import { requireUser } from "@/lib/session";

export default async function Detail({ params }: { params: Promise<{ recurso: string; id: string }> }) {
  const { recurso: key, id } = await params;
  if (!Object.hasOwn(RESOURCES, key)) notFound();
  const r = RESOURCES[key]!;
  const { db, user, settings } = await requireUser();
  const row: AnyRow | null = await getRecord(db, user.id, key as ResourceKey, id);
  if (!row) notFound();

  // Records open as a card (also shown as a modal over lists); documents show the file itself.
  if (key !== "documentos") {
    const view = (await recordView(db, user.id, settings, key, id))!;
    const parent = key === "eventos" ? "/agenda" : key === "medidas" ? `/medicoes?ind=${row.kind}` : key === "habitos" || key === "diario" ? "/bem-estar" : `/${key}`;
    return (
      <div className="mx-auto max-w-md">
        <Link href={parent} className="btn btn-sm mb-3">Voltar</Link>
        <div className="card !rounded-[1.75rem] !border-[#c9a15f]/40 !p-0"><RecordCard view={view} deleteTo={parent} /></div>
      </div>
    );
  }

  const show = (f: Field) => {
    const v = row[f.name];
    if (v === null || v === "") return "";
    return f.type === "date" ? fmtDate(v, settings.dateFormat) : optionLabel(f, v);
  };
  const about = (await tags(db, user.id)).names(key, id);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={String(row[r.title])} intro={r.singular}>
        <Link href="/documentos" className="btn">Voltar</Link>
        <Link href={`/${key}/${id}/editar`} className="btn btn-primary"><Pencil size={14} />Editar</Link>
        <ActionButton className="btn btn-danger" confirm="Eliminar este documento? Não é possível anular." action={deleteAction.bind(null, key, id, "/documentos")}>
          <Trash2 size={14} />Eliminar
        </ActionButton>
      </PageHeader>

      <Card className="mb-4">
        {String(row.mimeType).startsWith("image/")
          // eslint-disable-next-line @next/next/no-img-element
          ? <img src={`/api/ficheiros/${id}`} alt={row.title} className="max-h-[70vh] w-full rounded-xl object-contain" />
          : <iframe src={`/api/ficheiros/${id}`} title={row.title} className="h-[70vh] w-full rounded-xl border border-line" />}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
          <span className="text-muted">{row.fileName} · {Math.ceil(row.size / 1024)} KB</span>
          <a className="btn" href={`/api/ficheiros/${id}?descarregar=1`}><Download size={14} />Descarregar</a>
        </div>
        {row.linkedType && RESOURCES[row.linkedType] && <Link className="mt-2 inline-block text-sm text-sage-deep hover:underline" href={`/${row.linkedType}/${row.linkedId}`}>Ver registo associado ({RESOURCES[row.linkedType]!.singular.toLowerCase()})</Link>}
      </Card>

      <Card>
        <dl className="grid gap-4 sm:grid-cols-2">
          {about && <div className="sm:col-span-2"><Fact label="Para quem" value={about} /></div>}
          {r.fields.filter((f) => f.name !== "file" && f.name !== r.title && show(f)).map((f) => (
            <div key={f.name} className={f.wide ? "sm:col-span-2" : ""}><Fact label={f.label} value={show(f)} /></div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-muted">{row.demo && "Registo de demonstração. "}Atualizado em {(row.updatedAt as Date).toLocaleString("pt-PT")}</p>
      </Card>
    </div>
  );
}
