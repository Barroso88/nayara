import { PushSync } from "@/components/push";
import { Shell } from "@/components/shell";
import { firstName, today } from "@/lib/format";
import { RecordModal } from "@/components/record-modal";
import { RefreshOnReturn } from "@/components/refresh";
import { activeReminders } from "@/lib/reminders";
import { requireUser } from "@/lib/session";

export async function generateMetadata() {
  const name = firstName((await requireUser()).user.name);
  return { title: { default: name, template: `%s · ${name}` } };
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const { db, user, settings, profile } = await requireUser();
  const reminders = await activeReminders(db, user.id, today(), settings);
  return <><PushSync userId={user.id} /><RecordModal /><RefreshOnReturn /><Shell prefs={{ navOrder: settings.navOrder, hiddenNav: settings.hiddenNav, shortcuts: settings.shortcuts }} male={profile.sex === "masculino"} name={user.name} reminders={reminders.length} photo={profile.photo ? `/api/ficheiros/foto?v=${profile.updatedAt.getTime()}` : null}>{children}</Shell></>;
}
