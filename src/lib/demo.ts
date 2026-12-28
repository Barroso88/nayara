/** Fictitious data, always flagged `demo` so it can be removed in one step. */
import { and, eq } from "drizzle-orm";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { encryptBytes, encryptText } from "./crypto";
import { cycleData, saveDay, savePeriod } from "./cycle";
import { addDays, addMonths, today } from "./format";
import { TABLES } from "./records";

/** A one-page PDF saying what it stands for, so the vault can be previewed. */
function demoPdf(title: string) {
  const text = `BT /F1 18 Tf 60 760 Td (${title.normalize("NFD").replace(/[^\x20-\x7e]|[()\\]/g, "")}) Tj 0 -28 Td /F1 12 Tf (Documento ficticio de demonstracao.) Tj ET`;
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
    `<</Length ${text.length}>>stream\n${text}\nendstream`, "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
  ];
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((body, i) => { const at = pdf.length; pdf += `${i + 1} 0 obj\n${body}\nendobj\n`; return at; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets.map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}`;
  return Buffer.from(`${pdf}trailer\n<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${xref}\n%%EOF`);
}

export async function removeDemo(db: Db, userId: string) {
  for (const t of Object.values(TABLES) as any[]) await db.delete(t).where(and(eq(t.userId, userId), eq(t.demo, true)));
  await db.delete(s.cycleEntries).where(and(eq(s.cycleEntries.userId, userId), eq(s.cycleEntries.demo, true)));
}

export async function loadDemo(db: Db, userId: string) {
  await removeDemo(db, userId);
  const now = today();
  const d = (n: number) => addDays(now, n);
  const base = { userId, demo: true };
  const put = async (table: any, rows: object[]) => db.insert(table).values(rows.map((r) => ({ ...base, ...r }))).returning() as Promise<any[]>;

  await put(s.events, [
    { title: "Aula de pilates", category: "Pessoal", date: d(-14), startTime: "18:30", endTime: "19:30", location: "Estúdio Alecrim", recurrence: "semanal" },
    { title: "Jantar de família", category: "Família", date: d(2), startTime: "20:00", endTime: "22:30", location: "Casa dos avós", reminderDays: 1 },
    { title: "Fim de semana no Douro", category: "Viagem", date: d(12), location: "Peso da Régua", reminderDays: 7 },
    { title: "Fisioterapia", category: "Tratamento", date: d(0), startTime: "17:00", endTime: "17:45", location: "Clínica Exemplo" },
  ]);
  const male = (await db.select().from(s.profiles).where(eq(s.profiles.userId, userId)))[0]?.sex === "masculino";
  const appointments = await put(s.appointments, [
    { specialty: male ? "Urologia" : "Ginecologia", doctor: "Dra. Exemplo Martins", clinic: "Clínica Exemplo", date: d(5), startTime: "10:30", endTime: "11:00", reason: encryptText("Consulta anual de rotina (dados fictícios)") },
    { specialty: "Medicina Dentária", doctor: "Dr. Exemplo Costa", clinic: "Sorriso Exemplo", date: d(19), startTime: "15:00" },
    { specialty: "Medicina Geral e Familiar", doctor: "Dr. Exemplo Silva", clinic: "USF Exemplo", date: d(-40), startTime: "09:15", status: "concluído", notesAfter: encryptText("Repetir análises dentro de um ano (texto fictício).") },
  ]);
  const exams = await put(s.examinations, [
    { name: "Hemograma e bioquímica", category: "Análises clínicas", date: d(-35), entity: "Laboratório Exemplo", status: "resultado disponível", results: encryptText("Hemoglobina: 13.4 g/dL\nColesterol total: 182 mg/dL\nGlicose: 88 mg/dL") },
    { name: "Hemograma e bioquímica", category: "Análises clínicas", date: addMonths(now, -13), entity: "Laboratório Exemplo", status: "resultado disponível", results: encryptText("Hemoglobina: 12.9 g/dL\nColesterol total: 194 mg/dL\nGlicose: 91 mg/dL") },
    { name: male ? "Ecografia abdominal" : "Ecografia mamária", category: "Ecografia", date: d(9), startTime: "08:45", entity: "Imagiologia Exemplo", status: "agendado" },
  ]);

  const measures: object[] = [];
  for (let i = 26; i >= 0; i--) {
    const measuredAt = `${d(-i * 7)}T08:${String(10 + (i % 40)).padStart(2, "0")}`;
    const wave = Math.sin(i / 3);
    measures.push(
      { kind: "peso", value: 63 + i * 0.11 + wave * 0.5, measuredAt, source: "Em casa" },
      { kind: "tensao", value: Math.round(115 + wave * 5), value2: Math.round(74 + wave * 3), measuredAt, source: "Em casa" },
      { kind: "fc", value: Math.round(68 + wave * 4), measuredAt, source: "Relógio" },
    );
    if (i % 4 === 0) measures.push(
      { kind: "gordura", value: 27 + i * 0.07, measuredAt }, { kind: "musculo", value: 25 - i * 0.04, measuredAt },
    );
  }
  measures.push({ kind: "altura", value: 166, measuredAt: `${d(-200)}T09:00` });
  await put(s.healthMeasurements, measures);

  const meds = await put(s.medications, [
    { name: "Vitamina D (exemplo)", ingredient: "Colecalciferol", dosage: "1000 UI", form: "Cápsula", quantity: "1", frequency: "Diária", times: "09:00", startDate: d(-60), stock: 24 },
    { name: "Ferro (exemplo)", dosage: "80 mg", form: "Comprimido", quantity: "1", frequency: "2 vezes por dia", times: "08:00, 20:00", startDate: d(-20), endDate: d(10), stock: 12 },
  ]);
  await put(s.medicationSchedules, [
    { medicationId: meds[0].id, time: "09:00" }, { medicationId: meds[1].id, time: "08:00" }, { medicationId: meds[1].id, time: "20:00" },
  ]);
  await put(s.medicationLogs, [1, 2, 3, 4, 5].flatMap((i) => [
    { medicationId: meds[0].id, date: d(-i), time: "09:00", status: "tomada" },
    { medicationId: meds[1].id, date: d(-i), time: "08:00", status: i === 3 ? "falhada" : "tomada" },
  ]));

  const vaccines = await put(s.vaccinations, [
    { name: "Tétano e difteria (Td)", type: "Reforço", date: addMonths(now, -100), dose: "0,5 ml", place: "Centro de Saúde Exemplo", nextDoseDate: addMonths(now, 20) },
    { name: "Gripe sazonal", type: "Anual", date: addMonths(now, -11), place: "Farmácia Exemplo", nextDoseDate: d(25) },
  ]);
  await put(s.allergies, [
    { name: encryptText("Penicilina (exemplo)"), kind: "Alergia", severity: "moderada" },
    { name: encryptText("Lactose (exemplo)"), kind: "Intolerância", severity: "ligeira" },
  ]);
  await put(s.medicalConditions, [
    { name: encryptText("Enxaqueca ocasional (exemplo)"), kind: "Condição de saúde", date: addMonths(now, -48) },
    { name: encryptText("Apendicectomia (exemplo)"), kind: "Cirurgia", date: addMonths(now, -130) },
  ]);
  await put(s.tasks, [
    { title: "Renovar cartão de cidadão", priority: "alta", dueDate: d(6), category: "Casa" },
    { title: "Marcar revisão do carro", priority: "média", dueDate: d(0), category: "Casa" },
    { title: "Enviar despesas ao seguro", priority: "média", dueDate: d(-2), category: "Saúde" },
    { title: "Regar as plantas", priority: "baixa", dueDate: d(1), recurrence: "semanal", category: "Casa" },
  ]);
  await put(s.listItems, [
    { title: "Iogurte sem lactose", list: "Compras", quantity: "4" }, { title: "Legumes para sopa", list: "Compras" },
    { title: "Protetor solar", list: "Farmácia" }, { title: "Ligar ao eletricista", list: "A tratar" },
  ]);
  await put(s.importantDates, [
    { title: "Aniversário da mãe (exemplo)", category: "Aniversário", date: addMonths(d(8), -12 * 30), yearly: true },
    { title: "Renovação do seguro de saúde", category: "Seguro", date: d(45), yearly: true, reminderDays: 30 },
  ]);
  await put(s.notes, [
    { title: "Ideias para o jardim", body: encryptText("Alfazema junto à entrada e um limoeiro no canto."), tags: "casa", pinned: true },
    { title: "Perguntas para a próxima consulta", body: encryptText("Sono e cansaço à tarde (nota fictícia)."), tags: "saúde" },
  ]);
  await put(s.wellnessEntries, Array.from({ length: 30 }, (_, i) => ({
    date: d(-i - 1), mood: 3 + Math.round(Math.sin(i / 2)), energy: 3 + Math.round(Math.cos(i / 3)),
    sleepQuality: 3 + Math.round(Math.sin(i / 4)), sleepHours: Math.round((7.2 + Math.sin(i / 2) * 0.8) * 2) / 2, stress: 2 + (i % 3 === 0 ? 1 : 0),
  })));

  const files: [string, string, string | null, string | null, string | null][] = [
    ["Resultados do hemograma", "Análises clínicas", d(-33), "exames", exams[0].id],
    ["Relatório da consulta", "Relatórios médicos", d(-40), "consultas", appointments[2].id],
    ["Receita de Ferro", "Receitas médicas", d(-20), "medicacao", meds[1].id],
    ["Certificado de vacinação da gripe", "Certificados de vacinação", addMonths(now, -11), "vacinacao", vaccines[1].id],
    ["Requisição de ecografia", "Exames", d(-10), "exames", exams[2].id],
    ["Declaração médica", "Atestados", d(-90), null, null],
  ];
  for (const [title, category, date, linkedType, linkedId] of files) {
    const data = demoPdf(title);
    const [doc] = await put(s.documents, [{ title, category, date, linkedType, linkedId, fileName: "documento-demonstracao.pdf", mimeType: "application/pdf", size: data.length }]);
    await db.insert(s.documentBlobs).values({ documentId: doc.id, data: encryptBytes(data) });
  }

  if (!male) {
    await put(s.womenRecords, [
      { kind: "Citologia (Papanicolau)", title: encryptText("Citologia (exemplo)"), date: addMonths(now, -10), place: "USF Exemplo", result: encryptText("Texto de relatório fictício.") },
      { kind: "Ecografia ginecológica", title: encryptText("Ecografia pélvica (exemplo)"), date: addMonths(now, -5), place: "Clínica Exemplo" },
      { kind: "Contraceção", title: encryptText("Preservativo (exemplo)"), date: addMonths(now, -30) },
    ]);
    // Never mix invented periods with real ones.
    if (!(await cycleData(db, userId)).periods.length) {
      // Six complete cycles; the current one started nine days ago.
      const starts = [-180, -151, -123, -93, -65, -37, -9];
      for (const [i, n] of starts.entries()) await savePeriod(db, userId, { start: d(n), end: d(n + 4 + (i % 2)) });
      for (const n of [...starts.slice(-3).flatMap((x) => [x, x + 1, x + 2]), -30, -20, -16, -4, -2, -1]) {
        const bleeding = starts.some((x) => n >= x && n < x + 3);
        await saveDay(db, userId, {
          date: d(n), flow: bleeding ? (n % 2 ? "moderado" : "leve") : "", pain: bleeding ? 2 : "",
          mood: 3 + (Math.abs(n) % 3) - 1, energy: bleeding ? 2 : 4, sleep: 3 + (Math.abs(n) % 2),
          symptoms: bleeding ? ["colicas", "inchaco"] : n % 4 === 0 ? ["cabeca"] : ["acne"],
        });
      }
      await db.update(s.cycleEntries).set({ demo: true }).where(eq(s.cycleEntries.userId, userId));
    }
    const [profile] = await db.select().from(s.profiles).where(eq(s.profiles.userId, userId));
    await db.update(s.profiles).set({ settings: { ...profile!.settings, cycleEnabled: true, cycleInAgenda: true } }).where(eq(s.profiles.userId, userId));
  }

  const habits = await db.select().from(s.habits).where(eq(s.habits.userId, userId));
  const logs = habits.flatMap((h, k) => Array.from({ length: 14 }, (_, i) => ({
    habitId: h.id, date: d(-i), value: Math.max(0, Math.round(h.target * (0.5 + ((i + k) % 4) * 0.2))),
  })));
  if (logs.length) await db.insert(s.habitLogs).values(logs.map((l) => ({ ...base, ...l }))).onConflictDoNothing();
}
