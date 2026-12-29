import { notFound } from "next/navigation";
import { RecordForm } from "@/components/record-form";
import { PageHeader } from "@/components/ui";
import { family, forPeople } from "@/lib/family";
import { nowLocal, today } from "@/lib/format";
import { happenings, otherPeople } from "@/lib/records";
import { RESOURCES, SHAREABLE } from "@/lib/resources";
import { requireUser } from "@/lib/session";

export default async function New({ params, searchParams }: {
  params: Promise<{ recurso: string }>; searchParams: Promise<Record<string, string | undefined>>;
}) {
  const { db, user } = await requireUser();
  const key = (await params).recurso;
  if (!Object.hasOwn(RESOURCES, key)) notFound();
  const r = RESOURCES[key]!;
  const query = await searchParams;
  const values: Record<string, string> = {};
  for (const f of r.fields) {
    if (query[f.name]) values[f.name] = query[f.name]!;
    else if (f.type === "datetime") values[f.name] = nowLocal();
    else if (key === "diario" && f.name === "date") values[f.name] = today();
  }
  const link = query.ligarTipo && query.ligarId ? { type: query.ligarTipo, id: query.ligarId } : null;
  const links = key === "documentos" ? await happenings(db, user.id) : undefined;
  const people = SHAREABLE.includes(key) ? await otherPeople(db, user.id) : [];
  const members = forPeople(key) ? await family(db) : [];
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title={`${r.female ? "Nova" : "Novo"} ${r.singular.toLowerCase()}`} intro="Os campos com * são obrigatórios." />
      <RecordForm resource={key} values={values} link={link} links={links} people={people} family={members} />
    </div>
  );
}
