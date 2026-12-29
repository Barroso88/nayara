/**
 * Reads the SNS 24 "Boletim de Vacinas" PDF, inside the app: the file is never sent anywhere.
 * Each vaccine is a heading followed by one row of dates; a "De … a …" range is a dose still to come.
 */
import { UserError } from "./records";

export type BulletinDose = {
  name: string;
  /** given: administered. planned: still to come. check: written in a way this reader does not know. */
  kind: "given" | "planned" | "check";
  date: string;
  until: string | null;
  doseNumber: number | null;
};
export type Bulletin = { person: string; doses: BulletinDose[] };

const DATE = String.raw`(\d{2})\/(\d{2})\/(\d{4})`;
const iso = (d: string, m: string, y: string) => `${y}-${m}-${d}`;
/** Page furniture, which may also carry dates. */
const SKIP = /^(Legendas|Este documento|Próxima inoculação|\d+ de \d+$)/i;

export function parseBulletin(lines: string[], today: string): Bulletin {
  const clean = lines.map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean);
  const title = clean.findIndex((l) => l.startsWith("Boletim de Vacinas"));
  if (title < 0) throw new UserError("Este PDF não parece ser um boletim de vacinas do SNS 24.");
  const doses: BulletinDose[] = [];
  let heading = "";
  let open = false; // a heading still waiting for its dates
  for (const line of clean) {
    if (SKIP.test(line) || (/nascimento/i.test(line) && new RegExp(DATE).test(line))) continue;
    if (!new RegExp(DATE).test(line)) {
      // Every heading is followed by its dates, so a second line of words is the rest of a long name.
      heading = open ? `${heading} ${line}` : line;
      open = true;
      continue;
    }
    open = false;
    if (!heading || /nascimento|utente/i.test(heading)) continue;
    let rest = line.replace(new RegExp(`De ${DATE} a ${DATE}`, "g"), (_, d, m, y, d2, m2, y2) => {
      doses.push({ name: heading, kind: "planned", date: iso(d, m, y), until: iso(d2, m2, y2), doseNumber: null });
      return " ";
    });
    const unknownWords = !!rest.replace(new RegExp(DATE, "g"), "").trim();
    rest = rest.trim();
    for (const [, d, m, y] of rest.matchAll(new RegExp(DATE, "g"))) {
      const date = iso(d!, m!, y!);
      doses.push({ name: heading, kind: unknownWords ? "check" : date > today ? "planned" : "given", date, until: null, doseNumber: null });
    }
  }
  if (!doses.length) throw new UserError("Não foi encontrada nenhuma vacina neste boletim.");
  const counts = new Map<string, number>();
  for (const d of [...doses].sort((a, b) => a.date.localeCompare(b.date)))
    if (d.kind === "given") counts.set(d.name, (d.doseNumber = (counts.get(d.name) ?? 0) + 1));
  return { person: clean[title + 1] ?? "", doses };
}

/** The PDF's text as visual lines, top to bottom. */
export async function pdfLines(data: Buffer) {
  const { getDocumentProxy } = await import("unpdf");
  const lines: string[] = [];
  try {
    const pdf = await getDocumentProxy(new Uint8Array(data));
    if (pdf.numPages > 20) throw new Error("too long");
    for (let n = 1; n <= pdf.numPages; n++) {
      const { items } = await (await pdf.getPage(n)).getTextContent();
      const rows: { y: number; parts: { x: number; text: string }[] }[] = [];
      for (const item of items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const x = item.transform[4]!, y = item.transform[5]!;
        let row = rows.find((r) => Math.abs(r.y - y) < 4);
        if (!row) rows.push((row = { y, parts: [] }));
        row.parts.push({ x, text: item.str });
      }
      for (const row of rows.sort((a, b) => b.y - a.y)) lines.push(row.parts.sort((a, b) => a.x - b.x).map((p) => p.text).join(" "));
    }
  } catch {
    throw new UserError("Não foi possível ler este PDF.");
  }
  return lines;
}
