import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Paperclip, Pencil, Trash2 } from "lucide-react";
import { deleteAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { Card, Fact, PageHeader, Row } from "@/components/ui";
import { tags } from "@/lib/family";
import { fmtDate, fmtMeasure } from "@/lib/format";
import { getRecord, listRecords, sharing, type AnyRow, type ResourceKey } from "@/lib/records";
import { optionLabel, RESOURCES, type Field } from "@/lib/resources";
import { requireUser } from "@/lib/session";

export default async function Detail({ params }: { params: Promise<{ recurso: string; id: string }> }) {
  const { recurso: key, id } = await params;
  if (!Object.hasOwn(RESOURCES, key)) notFound();
  const r = RESOURCES[key]!;
  const { db, user, settings } = await requireUser();
  const row: AnyRow | null = await getRecord(db, user.id, key as ResourceKey, id);
  if (!row) notFound();
  const show = (f: Field) => {
    const v = row[f.name];
    if (f.type === "checkbox") return v ? "Sim" : "Não";
    if (v === null || v === "") return "";
    if (f.type === "date") return fmtDate(v, settings.dateFormat);
    if (f.type === "datetime") return `${fmtDate(v, settings.dateFormat)} ${String(v).slice(11)}`;
    if (key === "medidas" && f.name === "value") return fmtMeasure(row as never, settings);
    return optionLabel(f, v);
  };
  const title = key === "medidas" ? optionLabel(r.fields[0], row.kind) : r.title === "date" ? fmtDate(row.date, settings.dateFormat) : String(row[r.title]);
  const attached = r.attachments ? (await listRecords(db, user.id, "documentos")).filter((d) => d.linkedType === key && d.linkedId === id) : [];
  const partners = (await sharing(db, user.id, key as ResourceKey, id)).with.map((p) => p.name).join(" e ");
  const about = (await tags(db, user.id)).names(key, id);
  const parent = key === "eventos" ? "/agenda" : key === "medidas" ? `/medicoes?ind=${row.kind}` : key === "habitos" || key === "diario" ? "/bem-estar" : `/${key}`;
  const skip = new Set(["file", r.title === "date" ? "" : r.title, ...(key === "medidas" ? ["kind", "value2"] : [])]);

  return (
    <div className="mx-auto max-w-3xl">
      <PageHeader title={title} intro={r.singular}>
        <Link href={parent} className="btn">Voltar</Link>
        <Link href={`/${key}/${id}/editar`} className="btn btn-primary"><Pencil size={14} />{key === "eventos" ? "Editar ou reagendar" : "Editar"}</Link>
        <ActionButton className="btn btn-danger" confirm={`Eliminar este registo${partners ? ` também da conta de ${partners}` : ""}? ${attached.length ? "Os documentos associados ficam guardados. " : ""}Não é possível anular.`} action={deleteAction.bind(null, key, id, parent)}>
          <Trash2 size={14} />Eliminar
        </ActionButton>
      </PageHeader>

      {partners && <p className="mb-4 rounded-2xl bg-sage-soft p-3 text-sm">Partilhado com {partners}: o que alterares ou eliminares aqui muda também lá.</p>}

      {key === "documentos" && (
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
      )}

      <Card>
        <dl className="grid gap-4 sm:grid-cols-2">
          {about && <div className="sm:col-span-2"><Fact label="Para quem" value={about} /></div>}
          {r.fields.filter((f) => !skip.has(f.name)).map((f) => (
            <div key={f.name} className={f.wide ? "sm:col-span-2" : ""}><Fact label={key === "medidas" && f.name === "value" ? "Valor" : f.label} value={show(f)} /></div>
          ))}
        </dl>
        <p className="mt-4 text-xs text-muted">{row.demo && "Registo de demonstração. "}Atualizado em {(row.updatedAt as Date).toLocaleString("pt-PT")}</p>
      </Card>

      {r.attachments && (
        <Card title="Anexos" className="mt-4">
          {attached.length > 0 && <ul className="mb-3">{attached.map((d) => <Row key={d.id} href={`/documentos/${d.id}`} title={d.title} detail={d.category} lead={<Paperclip size={15} className="text-muted" />} />)}</ul>}
          <Link className="btn btn-sm" href={`/documentos/novo?ligarTipo=${key}&ligarId=${id}`}><Paperclip size={13} />Anexar documento</Link>
        </Card>
      )}
    </div>
  );
}
