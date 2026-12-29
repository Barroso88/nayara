import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordForm } from "@/components/record-form";
import { PageHeader } from "@/components/ui";
import { family, forPeople, peopleIds } from "@/lib/family";
import { unitFor } from "@/lib/format";
import { getRecord, happenings, type AnyRow, type ResourceKey, sharing } from "@/lib/records";
import { RESOURCES, SHAREABLE } from "@/lib/resources";
import { requireUser } from "@/lib/session";

export default async function Edit({ params }: { params: Promise<{ recurso: string; id: string }> }) {
  const { recurso: key, id } = await params;
  if (!Object.hasOwn(RESOURCES, key)) notFound();
  const r = RESOURCES[key]!;
  const { db, user, settings } = await requireUser();
  const row: AnyRow | null = await getRecord(db, user.id, key as ResourceKey, id);
  if (!row) notFound();
  const values: Record<string, string> = {};
  for (const f of r.fields) {
    const v = row[f.name];
    values[f.name] = v === null || v === undefined ? "" : typeof v === "boolean" ? (v ? "on" : "") : String(v);
  }
  // Measurements are stored in canonical units; edit them in the chosen ones.
  if (key === "medidas") values.value = String(Math.round(unitFor(row.kind, settings).to(row.value) * 100) / 100);
  if (row.linkedType) values.associado = `${row.linkedType}:${row.linkedId}`;
  const links = key === "documentos" ? await happenings(db, user.id) : undefined;
  const people = SHAREABLE.includes(key) ? (await sharing(db, user.id, key as ResourceKey, id)).others : [];
  const members = forPeople(key) ? await family(db) : [];
  const about = await peopleIds(db, user.id, key, id);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={`Editar ${r.singular.toLowerCase()}`}>
        <Link href={`/${key}/${id}`} className="btn">Cancelar</Link>
      </PageHeader>
      <RecordForm resource={key} id={id} values={values} links={links} people={people} family={members} about={about} />
    </div>
  );
}
