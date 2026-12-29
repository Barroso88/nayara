import Link from "next/link";
import { VaccineImport } from "@/components/vaccine-import";
import { PageHeader } from "@/components/ui";
import { family } from "@/lib/family";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Importar boletim de vacinas" };

export default async function ImportVaccines() {
  const { db, user } = await requireUser();
  const members = await family(db);
  return (
    <div className="mx-auto max-w-2xl">
      <PageHeader title="Importar boletim" intro="O PDF do Boletim de Vacinas do SNS 24. É lido aqui, sem ser enviado para fora.">
        <Link href="/vacinacao" className="btn">Voltar</Link>
      </PageHeader>
      <VaccineImport members={members.map((m) => ({ id: m.id, name: m.name }))} me={members.find((m) => m.userId === user.id)!.id} />
    </div>
  );
}
