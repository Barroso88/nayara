import { occurrences, toIcs } from "@/lib/agenda";
import { audit } from "@/lib/auth";
import { exportData } from "@/lib/backup";
import { cycleData } from "@/lib/cycle";
import { addMonths, today } from "@/lib/format";
import { listRecords } from "@/lib/records";
import { currentUser, requireUser } from "@/lib/session";

export async function GET(request: Request) {
  if (!(await currentUser())) return new Response("Não autorizado", { status: 401 });
  const { db, user } = await requireUser();
  const format = new URL(request.url).searchParams.get("formato");
  const ics = format === "ics";
  if (format === "ciclo") {
    // A readable copy of only the cycle and women's health records.
    const data = { ...(await cycleData(db, user.id)), feminina: await listRecords(db, user.id, "feminina"), gravidez: await listRecords(db, user.id, "gravidez") };
    await audit(db, user.id, "dados de ciclo exportados");
    return new Response(JSON.stringify(data, (k, v) => (k === "userId" ? undefined : v), 2), {
      headers: { "Content-Type": "application/json; charset=utf-8", "Content-Disposition": `attachment; filename="ciclo-${today()}.json"`, "Cache-Control": "private, no-store" },
    });
  }
  const body = ics
    ? toIcs(await occurrences(db, user.id, addMonths(today(), -12), addMonths(today(), 12)))
    : JSON.stringify(await exportData(db, user.id), null, 2);
  await audit(db, user.id, ics ? "agenda exportada" : "dados exportados");
  return new Response(body, {
    headers: {
      "Content-Type": ics ? "text/calendar; charset=utf-8" : "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="minha-vida-${today()}.${ics ? "ics" : "json"}"`,
      "Cache-Control": "private, no-store",
    },
  });
}
