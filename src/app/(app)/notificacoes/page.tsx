import Link from "next/link";
import { reminderAction } from "@/app/actions";
import { ActionButton } from "@/components/client";
import { Card, Empty, PageHeader, Row } from "@/components/ui";
import { fmtDate, today } from "@/lib/format";
import { activeReminders, REMINDER_TYPES } from "@/lib/reminders";
import { requireUser } from "@/lib/session";

export const metadata = { title: "Notificações" };

export default async function Notifications() {
  const { db, user, settings } = await requireUser();
  const now = today();
  const reminders = await activeReminders(db, user.id, now, settings);
  return (
    <>
      <PageHeader title="Notificações" intro="Lembretes de organização. Não substituem o acompanhamento profissional.">
        <Link href="/definicoes#notificacoes" className="btn">Preferências</Link>
      </PageHeader>
      <Card>
        {reminders.length ? <ul>{reminders.map((r) => (
          <Row key={r.key} href={r.href} title={r.title}
            detail={`${REMINDER_TYPES[r.type]} · ${r.date === now ? "Hoje" : fmtDate(r.date, settings.dateFormat)}${r.date < now ? " (passou)" : ""}`}
            aside={
              <span className="flex shrink-0 gap-1">
                <ActionButton className="btn btn-sm" action={reminderAction.bind(null, r.key, "done")}>Concluir</ActionButton>
                <ActionButton className="btn btn-sm" label="Adiar um dia" action={reminderAction.bind(null, r.key, "day")}>+1 dia</ActionButton>
                <span className="hidden sm:block"><ActionButton className="btn btn-sm" label="Adiar uma semana" action={reminderAction.bind(null, r.key, "week")}>+1 sem.</ActionButton></span>
              </span>
            } />
        ))}</ul> : <Empty text="Não há nada a pedir a tua atenção." />}
      </Card>
    </>
  );
}
