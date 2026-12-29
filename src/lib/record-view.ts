/** What a record shows when opened: only what was filled in. */
import type { Db } from "@/db";
import type { Settings } from "@/db/schema";
import { tags } from "./family";
import { daysBetween, fmtDate, fmtMeasure, parseDay, today } from "./format";
import { getRecord, listRecords, sharing, type AnyRow, type ResourceKey } from "./records";
import { optionLabel, RESOURCES } from "./resources";

export type RecordView = {
  resource: string; id: string; title: string; category: string; demo: boolean;
  date: { main: string; detail: string } | null;
  facts: { label: string; value: string }[];
  texts: { label: string; value: string }[];
  partners: string;
  attachable: boolean;
  attachments: { id: string; title: string }[];
};

const relative = (days: number) =>
  days === 0 ? "hoje" : days === 1 ? "amanhã" : days === -1 ? "ontem" : days > 0 ? `daqui a ${days} dias` : `há ${-days} dias`;

export async function recordView(db: Db, userId: string, settings: Settings, key: string, id: string): Promise<RecordView | null> {
  if (!Object.hasOwn(RESOURCES, key)) return null;
  const r = RESOURCES[key]!;
  const row: AnyRow | null = await getRecord(db, userId, key as ResourceKey, id);
  if (!row) return null;

  const used = new Set(["file", r.title, ...(r.date ? [r.date] : []), ...(key === "medidas" ? ["kind", "value2"] : [])]);
  let category = r.singular;
  if (key === "eventos" && row.category) { category = row.category; used.add("category"); }

  let date: RecordView["date"] = null;
  const when = r.date ? String(row[r.date] ?? "") : "";
  if (when) {
    const day = when.slice(0, 10);
    const d = parseDay(day);
    const times = [row.startTime ?? when.slice(11, 16), row.endTime].filter(Boolean).join(" – ");
    for (const n of ["startTime", "endTime"]) used.add(n);
    date = {
      main: d.toLocaleDateString("pt-PT", { day: "numeric", month: "long", ...(day.slice(0, 4) !== today().slice(0, 4) && { year: "numeric" }) }),
      detail: [d.toLocaleDateString("pt-PT", { weekday: "long" }), relative(daysBetween(today(), day)), times].filter(Boolean).join(" · "),
    };
  }

  const who = (await tags(db, userId)).names(key, id);
  const facts: RecordView["facts"] = who ? [{ label: "Para quem", value: who }] : [];
  const texts: RecordView["texts"] = [];
  for (const f of r.fields) {
    const v = row[f.name];
    if (used.has(f.name) || v === null || v === undefined || v === "" || v === false) continue;
    if (f.name === "recurrence" && v === "nunca") continue;
    const value = v === true ? "Sim"
      : f.name === "reminderDays" ? (v === 0 ? "No próprio dia" : `${v} ${v === 1 ? "dia" : "dias"} antes`)
        : f.type === "date" ? fmtDate(v, settings.dateFormat)
          : f.type === "datetime" ? `${fmtDate(v, settings.dateFormat)} ${String(v).slice(11)}`
            : key === "medidas" && f.name === "value" ? fmtMeasure(row as never, settings)
              : optionLabel(f, v);
    const label = f.name === "reminderDays" ? "Lembrete" : key === "medidas" && f.name === "value" ? "Valor" : f.label;
    (f.type === "textarea" ? texts : facts).push({ label, value });
  }

  const title = key === "medidas" ? optionLabel(r.fields[0], row.kind) : r.title === "date" ? r.singular : optionLabel(r.fields.find((f) => f.name === r.title), row[r.title]);
  const attachments = r.attachments
    ? (await listRecords(db, userId, "documentos")).filter((d) => d.linkedType === key && d.linkedId === id).map((d) => ({ id: d.id, title: d.title }))
    : [];
  return {
    resource: key, id, category, date, facts, texts, attachments, attachable: !!r.attachments, demo: !!row.demo,
    title: key === "consultas" ? `Consulta de ${title}` : title,
    partners: (await sharing(db, userId, key as ResourceKey, id)).with.map((p) => p.name).join(" e "),
  };
}
