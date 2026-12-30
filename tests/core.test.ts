import { arrange, shortcuts } from "@/lib/nav";
import * as couple from "@/lib/couple";
import { between, categories, deleteCategory, exportExpenses, importExpenses, repeatDue, saveExpense, toCents, deleteExpense, shares } from "@/lib/expenses";
import { parseBulletin } from "@/lib/bulletin";
import { alreadyThere, importVaccines } from "@/lib/vaccine-import";
import { allReminders } from "@/lib/reminders";
import { accountsFor, family, own, removeMember, saveMember, tags } from "@/lib/family";
import { createECDH, createHash, generateKeyPairSync, randomBytes, sign } from "node:crypto";
import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import webpush from "web-push";
import { memoryDb, type Db } from "@/db";
import * as s from "@/db/schema";
import { conflicts, expand, occurrences } from "@/lib/agenda";
import { changeCredentials, createSession, deleteAccount, login, register, resetPassword, sessionUser } from "@/lib/auth";
import { exportData, importData } from "@/lib/backup";
import { decryptBytes, decryptText, encryptText, hashPassword, verifyPassword } from "@/lib/crypto";
import { analyze, cycleData, dayMarks, deleteAllCycleData, deleteEntry, saveDay, savePeriod, type Period } from "@/lib/cycle";
import { loadDemo, removeDemo } from "@/lib/demo";
import { addDays, addMonths, today } from "@/lib/format";
import { addPasskey, authenticationOptions, passkeyLogin, registrationOptions, removePasskey } from "@/lib/passkeys";
import { describe as describeReminder, due, pushEndpoint, pushNow, sendDue, sendTo, vapidKeys } from "@/lib/push";
import { createForOthers, deleteRecord, getRecord, listRecords, logDose, readFile, saveRecord, setHabitValue, sharing, assignPeople } from "@/lib/records";
import { activeReminders, setReminderState } from "@/lib/reminders";

process.env.APP_KEY = Buffer.alloc(32, 7).toString("base64");
const PDF = Buffer.from("%PDF-1.4 documento ficticio");

let db: Db, ana: string, rita: string;

beforeAll(async () => {
  db = await memoryDb();
  process.env.ALLOW_REGISTRATION = "true";
  ana = (await register(db, { name: "Ana Teste", email: "ana@example.test", password: "palavra-passe-1" })).id;
  rita = (await register(db, { name: "Rita Teste", email: "rita@example.test", password: "palavra-passe-2" })).id;
});

describe("cifra", () => {
  it("cifra e decifra, sem guardar o texto em claro", () => {
    const c = encryptText("nota privada");
    expect(c).not.toContain("privada");
    expect(decryptText(c)).toBe("nota privada");
  });
  it("rejeita dados adulterados", () => {
    const raw = Buffer.from(encryptText("segredo").slice(5), "base64");
    raw[raw.length - 1]! ^= 1;
    expect(() => decryptText("enc1:" + raw.toString("base64"))).toThrow();
  });
  it("verifica palavras-passe", async () => {
    const hash = await hashPassword("abcdefghij");
    expect(await verifyPassword("abcdefghij", hash)).toBe(true);
    expect(await verifyPassword("abcdefghik", hash)).toBe(false);
  });
});

describe("autenticação", () => {
  it("fecha o registo quando é configurado, depois da primeira conta", async () => {
    process.env.ALLOW_REGISTRATION = "false";
    await expect(register(db, { name: "X", email: "x@example.test", password: "palavra-passe-3" })).rejects.toThrow("fechado");
  });
  it("cria e valida sessões; o token não é guardado em claro", async () => {
    const user = await login(db, "ANA@example.test", "palavra-passe-1");
    const { token } = await createSession(db, user.id, "teste");
    expect((await sessionUser(db, token))?.id).toBe(ana);
    expect(await sessionUser(db, "token-inventado")).toBeNull();
    const [row] = await db.select().from(s.sessions).where(eq(s.sessions.userId, ana));
    expect(row!.id).not.toBe(token);
  });
  it("não distingue email desconhecido de palavra-passe errada e limita tentativas", async () => {
    await expect(login(db, "ninguem@example.test", "x")).rejects.toThrow("incorretos");
    for (let i = 0; i < 8; i++) await expect(login(db, "rita@example.test", "errada")).rejects.toThrow("incorretos");
    await expect(login(db, "rita@example.test", "palavra-passe-2")).rejects.toThrow("Demasiadas");
  });
  it("exige a palavra-passe atual para alterar credenciais", async () => {
    await expect(changeCredentials(db, ana, "x", { current: "errada", email: "a@b.pt", next: "" })).rejects.toThrow("atual");
  });
});

describe("isolamento entre utilizadoras", () => {
  let consulta: string, doc: string, med: string, habito: string;
  beforeAll(async () => {
    consulta = await saveRecord(db, ana, "consultas", { specialty: "Dermatologia", date: today(), reason: "motivo reservado" });
    doc = await saveRecord(db, ana, "documentos", { title: "Receita", category: "Receitas médicas" }, { upload: { name: "r.pdf", data: PDF } });
    med = await saveRecord(db, ana, "medicacao", { name: "Exemplo", times: "20:00, 08:00", stock: "10" });
    habito = await saveRecord(db, ana, "habitos", { name: "Caminhar", unit: "min", target: "30", step: "10" });
  });
  it("outra utilizadora não lê, altera, elimina nem anexa", async () => {
    expect(await getRecord(db, rita, "consultas", consulta)).toBeNull();
    expect(await listRecords(db, rita, "consultas")).toHaveLength(0);
    expect(await readFile(db, rita, doc)).toBeNull();
    await expect(saveRecord(db, rita, "consultas", { specialty: "X", date: today() }, { id: consulta })).rejects.toThrow("não encontrado");
    await expect(deleteRecord(db, rita, "consultas", consulta)).rejects.toThrow("não encontrado");
    await expect(logDose(db, rita, med, today(), "08:00", "tomada")).rejects.toThrow("inválida");
    await expect(setHabitValue(db, rita, habito, today(), 1)).rejects.toThrow("inválido");
    await expect(saveRecord(db, rita, "documentos", { title: "t", category: "Outros" }, {
      upload: { name: "a.pdf", data: PDF }, link: { type: "consultas", id: consulta },
    })).rejects.toThrow("Associação");
  });
  it("um documento pode mudar de acontecimento ou ficar sem associação, nunca para o registo de outra pessoa", async () => {
    const fields = { title: "Receita", category: "Receitas médicas" };
    await saveRecord(db, ana, "documentos", fields, { id: doc, link: { type: "medicacao", id: med } });
    expect((await getRecord(db, ana, "documentos", doc))!.linkedId).toBe(med);
    await saveRecord(db, ana, "documentos", fields, { id: doc });
    expect((await getRecord(db, ana, "documentos", doc))!.linkedId).toBe(med);
    await saveRecord(db, ana, "documentos", fields, { id: doc, link: null });
    expect((await getRecord(db, ana, "documentos", doc))!.linkedId).toBeNull();
    const other = await saveRecord(db, rita, "consultas", { specialty: "Outra", date: today() });
    await expect(saveRecord(db, ana, "documentos", fields, { id: doc, link: { type: "consultas", id: other } })).rejects.toThrow("Associação");
    await deleteRecord(db, rita, "consultas", other); // the next test expects this account to stay empty
  });

  it("os documentos ficam guardados quando se elimina o acontecimento", async () => {
    const visit = await saveRecord(db, ana, "consultas", { specialty: "Cardiologia", date: today() });
    const file = await saveRecord(db, ana, "documentos", { title: "Relatório", category: "Relatórios médicos" }, { upload: { name: "c.pdf", data: PDF }, link: { type: "consultas", id: visit } });
    await deleteRecord(db, ana, "consultas", visit);
    expect(await getRecord(db, ana, "documentos", file)).toMatchObject({ linkedType: null, linkedId: null });
    expect(await readFile(db, ana, file)).not.toBeNull();
    await deleteRecord(db, ana, "documentos", file);
  });

  it("os campos sensíveis e os ficheiros ficam cifrados na base de dados", async () => {
    const [row] = await db.select().from(s.appointments).where(eq(s.appointments.id, consulta));
    expect(row!.reason).toMatch(/^enc1:/);
    expect((await getRecord(db, ana, "consultas", consulta))!.reason).toBe("motivo reservado");
    const file = await readFile(db, ana, doc);
    expect(file!.data.toString("latin1")).not.toContain("ficticio");
    expect(decryptBytes(file!.data).equals(PDF)).toBe(true);
  });
  it("sincroniza horários e desconta o stock", async () => {
    const schedules = await db.select().from(s.medicationSchedules).where(eq(s.medicationSchedules.medicationId, med));
    expect(schedules.map((x) => x.time).sort()).toEqual(["08:00", "20:00"]);
    await logDose(db, ana, med, today(), "08:00", "tomada");
    await logDose(db, ana, med, today(), "08:00", "tomada");
    expect((await getRecord(db, ana, "medicacao", med))!.stock).toBe(9);
    await logDose(db, ana, med, today(), "08:00", null);
    expect((await getRecord(db, ana, "medicacao", med))!.stock).toBe(10);
  });
});

describe("validação", () => {
  it("recusa ficheiros que não são PDF nem imagem", async () => {
    await expect(saveRecord(db, ana, "documentos", { title: "x", category: "Outros" }, { upload: { name: "a.pdf", data: Buffer.from("<script>") } })).rejects.toThrow("aceites");
  });
  it("recusa campos em falta, opções e valores impossíveis", async () => {
    await expect(saveRecord(db, ana, "consultas", { date: today() })).rejects.toThrow("obrigatório");
    await expect(saveRecord(db, ana, "tarefas", { title: "t", priority: "urgentíssima" })).rejects.toThrow("opção");
    await expect(saveRecord(db, ana, "medidas", { kind: "peso", value: "9000", measuredAt: `${today()}T08:00` })).rejects.toThrow("fora");
    await expect(saveRecord(db, ana, "medidas", { kind: "tensao", value: "120", measuredAt: `${today()}T08:00` })).rejects.toThrow("diastólica");
  });
  it("converte libras para quilogramas", async () => {
    const id = await saveRecord(db, ana, "medidas", { kind: "peso", value: "132.277", measuredAt: `${today()}T08:00` }, { settings: { weightUnit: "lb" } });
    expect((await getRecord(db, ana, "medidas", id))!.value).toBeCloseTo(60, 1);
  });
  it("cria a tarefa seguinte ao concluir uma recorrente", async () => {
    const id = await saveRecord(db, ana, "tarefas", { title: "Regar", recurrence: "mensal", dueDate: "2027-01-31" });
    await saveRecord(db, ana, "tarefas", { title: "Regar", recurrence: "mensal", dueDate: "2027-01-31", status: "concluída" }, { id });
    const all = (await listRecords(db, ana, "tarefas")).filter((t) => t.title === "Regar");
    expect(all.map((t) => t.dueDate).sort()).toEqual(["2027-01-31", "2027-02-28"]);
  });
});

describe("agenda e lembretes", () => {
  it("expande recorrências sem perder o dia do mês", () => {
    expect(addMonths("2027-01-31", 1)).toBe("2027-02-28");
    const e = { date: "2027-01-31", recurrence: "mensal", recurrenceUntil: null };
    expect(expand(e, "2027-03-01", "2027-04-30")).toEqual(["2027-03-31", "2027-04-30"]);
    expect(expand({ date: "2020-01-01", recurrence: "diária", recurrenceUntil: "2027-01-02" }, "2027-01-01", "2027-01-10")).toEqual(["2027-01-01", "2027-01-02"]);
  });
  it("deteta sobreposições e ignora cancelados", async () => {
    const base = { category: "Pessoal", date: "2030-05-05" };
    await saveRecord(db, ana, "eventos", { ...base, title: "A", startTime: "10:00", endTime: "11:00" });
    await saveRecord(db, ana, "eventos", { ...base, title: "B", startTime: "10:30" });
    await saveRecord(db, ana, "eventos", { ...base, title: "C", startTime: "10:45", status: "cancelado" });
    await saveRecord(db, ana, "eventos", { ...base, title: "D", startTime: "12:00" });
    expect(conflicts(await occurrences(db, ana, "2030-05-05", "2030-05-05")).size).toBe(2);
  });
  it("gera lembretes e respeita concluídos e categorias desligadas", async () => {
    const id = await saveRecord(db, ana, "tarefas", { title: "Lembrar", dueDate: today() });
    const mine = async () => (await activeReminders(db, ana, today(), {})).filter((r) => r.href === `/tarefas/${id}`);
    const [r] = await mine();
    expect(r).toBeDefined();
    await setReminderState(db, ana, r!.key, { done: true });
    expect(await mine()).toHaveLength(0);
    expect((await activeReminders(db, ana, today(), { mutedReminders: ["consulta"] })).some((x) => x.type === "consulta")).toBe(false);
  });
});

describe("demonstração, cópia e eliminação", () => {
  it("remove só os dados de demonstração", async () => {
    const before = (await listRecords(db, ana, "consultas")).length;
    await loadDemo(db, ana);
    expect((await listRecords(db, ana, "consultas")).length).toBeGreaterThan(before);
    await removeDemo(db, ana);
    expect((await listRecords(db, ana, "consultas")).length).toBe(before);
  });
  it("exporta e restaura tudo, incluindo ficheiros", async () => {
    const backup = JSON.parse(JSON.stringify(await exportData(db, ana)));
    const count = (await listRecords(db, ana, "consultas")).length;
    await importData(db, ana, backup);
    expect((await listRecords(db, ana, "consultas")).length).toBe(count);
    const [doc] = await listRecords(db, ana, "documentos");
    expect(decryptBytes((await readFile(db, ana, doc!.id))!.data).equals(PDF)).toBe(true);
    await expect(importData(db, ana, { app: "outra" })).rejects.toThrow("cópia");
  });
  it("não deixa uma cópia alheia tocar nos dados da dona", async () => {
    const backup = JSON.parse(JSON.stringify(await exportData(db, ana)));
    await expect(importData(db, rita, backup)).rejects.toThrow(); // ids belong to Ana
    expect((await listRecords(db, ana, "consultas")).length).toBeGreaterThan(0);
    expect(await listRecords(db, rita, "consultas")).toHaveLength(0);
  });
  it("eliminar a conta apaga todos os registos", async () => {
    await deleteAccount(db, ana, "palavra-passe-1");
    expect(await db.select().from(s.appointments).where(eq(s.appointments.userId, ana))).toHaveLength(0);
    expect(await db.select().from(s.documentBlobs)).toHaveLength(0);
  });
});

const period = (start: string, days = 5): Period => ({ id: start, start, end: addDays(start, days - 1), notes: null, demo: false });
const regular = ["2030-01-01", "2030-01-29", "2030-02-26", "2030-03-26"].map((d) => period(d));

describe("estimativas do ciclo", () => {
  it("sem dados suficientes não inventa datas", () => {
    const a = analyze([period("2030-01-01")], "2030-01-10");
    expect(a.expected).toBeNull();
    expect(a.upcoming).toEqual([]);
    expect(a.day).toBe(10);
    expect(a.phase).toBeNull();
  });
  it("com um ciclo estima o próximo período, mas não a ovulação", () => {
    const a = analyze(regular.slice(0, 2), "2030-02-05");
    expect(a.expected).toBe("2030-02-26");
    expect(a.current!.ovulation).toBeNull();
  });
  it("com três ciclos estima ovulação, janela fértil e fases", () => {
    const a = analyze(regular, "2030-04-04");
    expect(a).toMatchObject({ avgCycle: 28, avgPeriod: 5, spread: 0, expected: "2030-04-23", phase: "folicular", day: 10 });
    expect(a.current).toMatchObject({ ovulation: "2030-04-09", fertileFrom: "2030-04-04", fertileTo: "2030-04-10" });
    expect(analyze(regular, "2030-03-27").phase).toBe("menstrual");
    expect(analyze(regular, "2030-04-09").phase).toBe("ovulatória");
    expect(analyze(regular, "2030-04-15").phase).toBe("lútea");
  });
  it("separa o registado do estimado no calendário", () => {
    const now = "2030-04-04";
    const a = analyze(regular, now);
    expect(dayMarks("2030-03-28", regular, a, now)).toMatchObject({ recorded: true, predicted: false });
    expect(dayMarks("2030-04-24", regular, a, now)).toMatchObject({ recorded: false, predicted: true });
    expect(dayMarks("2030-04-09", regular, a, now)).toMatchObject({ fertile: true, ovulation: true });
  });
  it("passada a data prevista, não desenha mais futuro", () => {
    const a = analyze(regular, "2030-05-02");
    expect(a.overdue).toBe(9);
    expect(a.upcoming).toEqual([]);
    expect(a.phase).toBeNull();
  });
  it("ignora falhas nos registos e assinala ciclos diferentes", () => {
    const gap = analyze([...regular, period("2030-09-01")], "2030-09-02");
    expect(gap.avgCycle).toBe(28);
    expect(gap.cycles.some((c) => c.gap)).toBe(true);
    const odd = analyze([...regular, period("2030-05-05")], "2030-05-06");
    expect(odd.cycles.filter((c) => c.different).map((c) => c.length)).toEqual([40]);
  });
  it("em pausa não há estimativas", () => {
    const a = analyze(regular, "2030-04-04", { paused: true });
    expect([a.expected, a.current, a.phase]).toEqual([null, null, null]);
  });
});

describe("dados do ciclo", () => {
  let ana: string, rita: string, first: string;
  const now = today();
  beforeAll(async () => {
    process.env.ALLOW_REGISTRATION = "true";
    ana = (await register(db, { name: "Ana", email: "ana.ciclo@example.test", password: "palavra-passe-1" })).id;
    rita = (await register(db, { name: "Rita", email: "rita.ciclo@example.test", password: "palavra-passe-2" })).id;
    await savePeriod(db, ana, { start: addDays(now, -40), end: addDays(now, -36), notes: "nota muito privada" });
    await saveDay(db, ana, { date: addDays(now, -1), mood: "4", symptoms: ["acne"], notes: "segredo do dia" });
    first = (await cycleData(db, ana)).periods[0]!.id;
  });

  it("valida datas e sobreposições", async () => {
    await expect(savePeriod(db, ana, { start: addDays(now, 1) })).rejects.toThrow("futuro");
    await expect(savePeriod(db, ana, { start: "2030-02-30" })).rejects.toThrow("início");
    await expect(savePeriod(db, ana, { start: addDays(now, -10), end: addDays(now, -12) })).rejects.toThrow("anterior");
    await expect(savePeriod(db, ana, { start: addDays(now, -38) })).rejects.toThrow("Já existe");
    await expect(saveDay(db, ana, { date: now, mood: "9" })).rejects.toThrow("inválido");
  });
  it("nada fica legível na base de dados, nem as datas", async () => {
    const stored = JSON.stringify(await db.select().from(s.cycleEntries));
    for (const secret of ["muito privada", "segredo do dia", "acne", addDays(now, -40), addDays(now, -1)])
      expect(stored.replaceAll(/"(createdAt|updatedAt)":"[^"]*"/g, "")).not.toContain(secret);
  });
  it("guarda um registo por dia e apaga o dia vazio", async () => {
    await saveDay(db, ana, { date: addDays(now, -1), mood: "2" });
    expect((await cycleData(db, ana)).days).toMatchObject([{ mood: 2, symptoms: [] }]);
    await saveDay(db, ana, { date: addDays(now, -2), mood: "3" });
    await saveDay(db, ana, { date: addDays(now, -2), mood: "", symptoms: [] });
    expect((await cycleData(db, ana)).days).toHaveLength(1);
  });
  it("permite corrigir datas", async () => {
    await savePeriod(db, ana, { start: addDays(now, -41), end: addDays(now, -37) }, first);
    expect((await cycleData(db, ana)).periods).toMatchObject([{ id: first, start: addDays(now, -41) }]);
  });
  it("outra utilizadora não vê, altera nem elimina", async () => {
    expect(await cycleData(db, rita)).toEqual({ periods: [], days: [] });
    await expect(savePeriod(db, rita, { start: addDays(now, -5) }, first)).rejects.toThrow("não encontrado");
    await expect(deleteEntry(db, rita, first)).rejects.toThrow("não encontrado");
    await deleteAllCycleData(db, rita);
    expect((await cycleData(db, ana)).periods).toHaveLength(1);
  });
  it("exporta, restaura e elimina tudo", async () => {
    await saveRecord(db, ana, "feminina", { kind: "Nota médica", title: "Nota", date: now, notes: "reservado" });
    const copy = JSON.parse(JSON.stringify(await exportData(db, ana)));
    await deleteAllCycleData(db, ana);
    expect(await cycleData(db, ana)).toEqual({ periods: [], days: [] });
    expect(await db.select().from(s.womenRecords).where(eq(s.womenRecords.userId, ana))).toHaveLength(0);
    await importData(db, ana, copy);
    const back = await cycleData(db, ana);
    expect([back.periods.length, back.days.length]).toEqual([1, 1]);
  });
});

describe("repor a palavra-passe", () => {
  it("troca a palavra-passe, termina as sessões e desbloqueia o login", async () => {
    const db = await memoryDb();
    process.env.ALLOW_REGISTRATION = "true";
    const { id } = await register(db, { name: "Eva", email: "eva@example.test", password: "palavra-antiga-1" });
    const { token } = await createSession(db, id, null);
    for (let i = 0; i < 9; i++) await login(db, "eva@example.test", "errada").catch(() => {});
    await expect(resetPassword(db, "eva@example.test", "curta")).rejects.toThrow("10 caracteres");
    await expect(resetPassword(db, "ninguem@example.test", "palavra-nova-123")).rejects.toThrow("Não existe");
    await resetPassword(db, " EVA@example.test ", "palavra-nova-123");
    expect(await sessionUser(db, token)).toBeNull();
    await expect(login(db, "eva@example.test", "palavra-antiga-1")).rejects.toThrow("incorretos");
    expect((await login(db, "eva@example.test", "palavra-nova-123")).id).toBe(id);
  });
});

/** Plays the part of the phone: makes a key and signs what the server asks. */
function fakePhone() {
  const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
  const jwk = publicKey.export({ format: "jwk" });
  const id = randomBytes(16);
  const sha = (v: string | Buffer) => createHash("sha256").update(v).digest();
  const b64 = (v: Buffer) => v.toString("base64url");
  const head = (major: number, n: number) => (n < 24 ? Buffer.from([(major << 5) | n]) : n < 256 ? Buffer.from([(major << 5) | 24, n]) : Buffer.from([(major << 5) | 25, n >> 8, n & 255]));
  const cbor = (v: unknown): Buffer => {
    if (typeof v === "number") return v >= 0 ? head(0, v) : head(1, -1 - v);
    if (typeof v === "string") return Buffer.concat([head(3, v.length), Buffer.from(v)]);
    if (Buffer.isBuffer(v)) return Buffer.concat([head(2, v.length), v]);
    const map = v as Map<unknown, unknown>;
    return Buffer.concat([head(5, map.size), ...[...map].flatMap(([k, x]) => [cbor(k), cbor(x)])]);
  };
  const client = (type: string, challenge: string, origin: string) => Buffer.from(JSON.stringify({ type, challenge, origin, crossOrigin: false }));
  // flags: user present (1) + verified by face (4), plus 64 when a new key is attached
  const authData = (rpId: string, flags: number, count: number, extra = Buffer.alloc(0)) =>
    Buffer.concat([sha(rpId), Buffer.from([flags, 0, 0, 0, count]), extra]);
  const base = { id: b64(id), rawId: b64(id), type: "public-key" as const, clientExtensionResults: {} };
  return {
    create(challenge: string, rpId: string, origin: string) {
      const cose = cbor(new Map<number, number | Buffer>([[1, 2], [3, -7], [-1, 1], [-2, Buffer.from(jwk.x!, "base64url")], [-3, Buffer.from(jwk.y!, "base64url")]]));
      const data = authData(rpId, 0x45, 0, Buffer.concat([Buffer.alloc(16), Buffer.from([0, id.length]), id, cose]));
      const attestation = cbor(new Map<string, unknown>([["fmt", "none"], ["attStmt", new Map()], ["authData", data]]));
      return { ...base, response: { clientDataJSON: b64(client("webauthn.create", challenge, origin)), attestationObject: b64(attestation) } };
    },
    get(challenge: string, rpId: string, origin: string) {
      const clientData = client("webauthn.get", challenge, origin);
      const data = authData(rpId, 0x05, 0);
      return { ...base, response: { clientDataJSON: b64(clientData), authenticatorData: b64(data), signature: b64(sign("sha256", Buffer.concat([data, sha(clientData)]), privateKey)) } };
    },
  };
}

describe("face id", () => {
  const site = { rpId: "vida.example.test", origin: "https://vida.example.test" };
  const phone = fakePhone();
  const user = async () => (await db.select().from(s.users).where(eq(s.users.email, "face@example.test")))[0]!;

  beforeAll(async () => {
    process.env.ALLOW_REGISTRATION = "true";
    await register(db, { name: "Face Teste", email: "face@example.test", password: "palavra-passe-4" });
  });

  it("só ativa com a palavra-passe certa", async () => {
    await expect(registrationOptions(db, await user(), "errada-errada", site)).rejects.toThrow("errada");
    const me = await user();
    const options = await registrationOptions(db, me, "palavra-passe-4", site);
    await addPasskey(db, me.id, phone.create(options.challenge, site.rpId, site.origin), "iPhone", site);
    expect(await db.select().from(s.passkeys)).toHaveLength(1);
  });

  it("entra, e a mesma resposta não serve duas vezes", async () => {
    const { challenge } = await authenticationOptions(db, site);
    const answer = phone.get(challenge, site.rpId, site.origin);
    expect((await passkeyLogin(db, answer, site)).id).toBe((await user()).id);
    await expect(passkeyLogin(db, answer, site)).rejects.toThrow("Face ID");
  });

  it("recusa outra chave, outro domínio e chaves removidas", async () => {
    const challenge = async () => (await authenticationOptions(db, site)).challenge;
    await expect(passkeyLogin(db, fakePhone().get(await challenge(), site.rpId, site.origin), site)).rejects.toThrow("Face ID");
    const other = { rpId: "outro.example.test", origin: "https://outro.example.test" };
    await expect(passkeyLogin(db, phone.get(await challenge(), other.rpId, other.origin), other)).rejects.toThrow("Face ID");
    await expect(passkeyLogin(db, phone.get(await challenge(), site.rpId, other.origin), site)).rejects.toThrow("Face ID");
    const [key] = await db.select().from(s.passkeys);
    await removePasskey(db, ana, key!.id); // another account cannot remove it
    expect(await db.select().from(s.passkeys)).toHaveLength(1);
    await removePasskey(db, (await user()).id, key!.id);
    await expect(passkeyLogin(db, phone.get(await challenge(), site.rpId, site.origin), site)).rejects.toThrow("Face ID");
  });
});

describe("conta masculina", () => {
  it("recebe dados de demonstração sem registos femininos nem ciclo", async () => {
    process.env.ALLOW_REGISTRATION = "true";
    const { id } = await register(db, { name: "Rui Teste", email: "rui@example.test", password: "palavra-passe-5" });
    await db.update(s.profiles).set({ sex: "masculino" }).where(eq(s.profiles.userId, id));
    await loadDemo(db, id);
    expect(await listRecords(db, id, "feminina")).toHaveLength(0);
    expect((await cycleData(db, id)).periods).toHaveLength(0);
    const [profile] = await db.select().from(s.profiles).where(eq(s.profiles.userId, id));
    expect(profile!.settings.cycleEnabled).toBeUndefined();
    const consultas = await listRecords(db, id, "consultas");
    expect(consultas.map((c) => c.specialty)).not.toContain("Ginecologia");
  });
});

describe("notificações", () => {
  const lembrete = (type: "toma" | "consulta", title: string, date: string) => ({ key: `${type}:1:${date}`, type, title, date, href: "/" });

  it("avisa a toma só na hora seguinte e o resto a partir das 09:00, sem repetir", () => {
    const list = [lembrete("toma", "14:00 · Exemplo", "2030-01-02"), lembrete("consulta", "Consulta", "2030-01-05")];
    expect(due(list, [], "2030-01-02", "08:00").fresh).toEqual([]);
    const manha = due(list, [], "2030-01-02", "09:00");
    expect(manha.fresh).toEqual(["consulta:1:2030-01-05"]);
    const tarde = due(list, manha.sent, "2030-01-02", "14:01");
    expect(tarde.fresh).toEqual(["toma:1:2030-01-02"]);
    expect(due(list, tarde.sent, "2030-01-02", "14:02").fresh).toEqual([]);
    expect(due(list, tarde.sent, "2030-01-05", "09:00").fresh).toEqual(["consulta:1:2030-01-05!"]);
  });

  it("descreve cada lembrete pelo tipo, sem repetir o que o título já diz", () => {
    const r = (type: "consulta" | "vacina", title: string, date: string, note?: string) => describeReminder({ key: `${type}:1:${date}`, type, title, date, href: "/", note }, "2030-01-02");
    expect(r("consulta", "Consulta de Urologia", "2030-01-03", "10:30 · Clínica Exemplo")).toMatchObject({ title: "Consulta amanhã", body: "Urologia · 10:30 · Clínica Exemplo" });
    expect(r("vacina", "Próxima dose prevista: Gripe", "2030-01-02")).toMatchObject({ title: "Vacina prevista hoje", body: "Gripe" });
  });

  it("só aceita endereços de serviços conhecidos", () => {
    expect(pushEndpoint("https://web.push.apple.com/abc")).toBe(true);
    expect(pushEndpoint("https://fcm.googleapis.com/fcm/send/abc")).toBe(true);
    for (const bad of ["http://web.push.apple.com/a", "https://192.168.1.1/a", "https://push.apple.com.example.test/a", "https://web.push.apple.com:8443/a", "lixo"])
      expect(pushEndpoint(bad)).toBe(false);
  });

  it("envia um texto sem dados de saúde, só a quem tem sessão, e esquece subscrições mortas", async () => {
    process.env.ALLOW_REGISTRATION = "true";
    const { id: eva } = await register(db, { name: "Eva Teste", email: "eva@example.test", password: "palavra-passe-6" });
    await saveRecord(db, eva, "tarefas", { title: "Assunto privado", dueDate: today() });
    const { token } = await createSession(db, eva, null);
    const { sessionId } = (await sessionUser(db, token))!;
    const browser = createECDH("prime256v1");
    const keys = { p256dh: browser.generateKeys().toString("base64url"), auth: randomBytes(16).toString("base64url") };
    const values = { userId: eva, sessionId, endpoint: "https://web.push.apple.com/x", ...keys, origin: "https://app.example.test" };
    await db.insert(s.pushSubscriptions).values(values);
    const got: { title: string; body: string }[] = [];
    await sendDue(db, { today: today(), time: "10:00" }, async (_, m) => got.push(m));
    await sendDue(db, { today: today(), time: "10:01" }, async (_, m) => got.push(m));
    expect(got).toEqual([expect.objectContaining({ title: "Tarefa para hoje", body: "Assunto privado" })]);

    // With details off nothing about the reminder leaves the server.
    await db.update(s.profiles).set({ settings: { pushDetails: false } }).where(eq(s.profiles.userId, eva));
    await db.update(s.pushSubscriptions).set({ sent: [] });
    got.length = 0;
    await sendDue(db, { today: today(), time: "10:02" }, async (_, m) => got.push(m));
    expect(JSON.stringify(got)).not.toContain("privado");
    expect(got[0]!.body).toBe("Tens um lembrete.");

    // The real library accepts the derived server keys and encrypts for the browser's keys.
    const request = webpush.generateRequestDetails({ endpoint: values.endpoint, keys }, "olá", { vapidDetails: { subject: values.origin, ...vapidKeys() } });
    expect(request.headers.Authorization).toMatch(/^vapid t=/);

    const [sub] = await db.select().from(s.pushSubscriptions);
    await sendTo(db, sub!, { title: "t", body: "x", tag: "x" }, false, async () => { throw { statusCode: 410 }; });
    expect(await db.select().from(s.pushSubscriptions)).toHaveLength(0);

    await db.insert(s.pushSubscriptions).values(values);
    await db.delete(s.sessions).where(eq(s.sessions.id, sessionId));
    expect(await db.select().from(s.pushSubscriptions)).toHaveLength(0);
  });
});

describe("criar também para outra conta", () => {
  it("liga as cópias: alterar, concluir, tomar e apagar valem para as duas", async () => {
    process.env.ALLOW_REGISTRATION = "true";
    const { id: pai } = await register(db, { name: "Pai Teste", email: "pai@example.test", password: "palavra-passe-7" });
    const { id: mae } = await register(db, { name: "Mãe Teste", email: "mae@example.test", password: "palavra-passe-8" });
    const make = async (key: "consultas" | "tarefas" | "medicacao", input: Record<string, unknown>) => {
      const id = await saveRecord(db, pai, key, input);
      await createForOthers(db, pai, key, id, input, [mae, pai, "00000000-0000-0000-0000-000000000000"]);
      return id;
    };

    const input = { specialty: "Pediatria", date: today() };
    const consulta = await make("consultas", input);
    const [dela] = await listRecords(db, mae, "consultas");
    expect(await listRecords(db, mae, "consultas")).toHaveLength(1);
    // Either side can change it.
    await saveRecord(db, mae, "consultas", { ...input, date: "2030-05-05" }, { id: dela!.id });
    expect((await getRecord(db, pai, "consultas", consulta))!.date).toBe("2030-05-05");
    await deleteRecord(db, pai, "consultas", consulta);
    expect(await listRecords(db, mae, "consultas")).toHaveLength(0);

    const task = { title: "Vitaminas", dueDate: "2030-01-31", recurrence: "mensal" };
    const tarefa = await make("tarefas", task);
    await saveRecord(db, pai, "tarefas", { ...task, status: "concluída" }, { id: tarefa });
    const hers = await listRecords(db, mae, "tarefas");
    expect(hers.map((t) => t.status).sort()).toEqual(["concluída", "por fazer"]);
    const nextHers = hers.find((t) => t.status === "por fazer")!;
    expect((await sharing(db, mae, "tarefas", nextHers.id)).with.map((p) => p.name)).toEqual(["Pai Teste"]);

    const med = await make("medicacao", { name: "Xarope", times: "08:00", stock: "10" });
    await logDose(db, pai, med, today(), "08:00", "tomada");
    const [logged] = await db.select().from(s.medicationLogs).where(eq(s.medicationLogs.userId, mae));
    expect(logged!.status).toBe("tomada");

    // Forgot to share when creating: it can be done later, once.
    const late = await saveRecord(db, pai, "consultas", { specialty: "Dentista", date: today() });
    for (let i = 0; i < 2; i++) await createForOthers(db, pai, "consultas", late, { specialty: "Dentista", date: today() }, [mae]);
    expect((await listRecords(db, mae, "consultas")).map((c) => c.specialty)).toEqual(["Dentista"]);
    await deleteRecord(db, pai, "consultas", late);
    expect(await listRecords(db, mae, "consultas")).toHaveLength(0);

    // A record that was not shared stays where it is, and nobody else can reach it.
    const mine = await saveRecord(db, pai, "consultas", input);
    await expect(deleteRecord(db, mae, "consultas", mine)).rejects.toThrow("não encontrado");
    expect(await createForOthers(db, mae, "consultas", mine, input, [pai])).toEqual([]);
  });
});

describe("família", () => {
  it("diz para quem é cada registo, em todas as contas que o partilham, sem misturar a saúde", async () => {
    process.env.ALLOW_REGISTRATION = "true";
    const { id: pai } = await register(db, { name: "Rui Familia", email: "familia1@example.test", password: "palavra-passe-9" });
    const { id: mae } = await register(db, { name: "Ana Familia", email: "familia2@example.test", password: "palavra-passe-10" });
    await saveMember(db, { name: "Bolinha", role: "Cadela" });
    const members = await family(db);
    const dog = members.find((m) => m.name === "Bolinha")!;
    await expect(removeMember(db, members.find((m) => m.userId === pai)!.id)).rejects.toThrow("tem conta");

    const input = { kind: "peso", value: "12", measuredAt: `${today()}T10:00` };
    const weight = await saveRecord(db, pai, "medidas", input);
    await assignPeople(db, pai, "medidas", weight, [dog.id, "00000000-0000-0000-0000-000000000000"]);
    expect(await own(db, pai, "medidas", await listRecords(db, pai, "medidas"))).toHaveLength(0);

    const vet = { specialty: "Veterinário", date: today() };
    const visit = await saveRecord(db, pai, "consultas", vet);
    await createForOthers(db, pai, "consultas", visit, vet, [mae]);
    await assignPeople(db, pai, "consultas", visit, [dog.id]);
    const [hers] = await listRecords(db, mae, "consultas");
    expect((await tags(db, mae)).names("consultas", hers!.id)).toBe("Bolinha");
    expect((await occurrences(db, mae, today(), today()))[0]!.title).toBe("Veterinário · Bolinha");
    await expect(assignPeople(db, mae, "consultas", visit, [dog.id])).rejects.toThrow("não encontrado");

    // About the dog: every account. About one adult: that adult's too. General: nobody else.
    const others = await accountsFor(db, pai, [dog.id]);
    expect(others).toContain(mae);
    expect(others).not.toContain(pai);
    expect(await accountsFor(db, pai, [members.find((m) => m.userId === mae)!.id])).toEqual([mae]);
    expect(await accountsFor(db, pai, [])).toEqual([]);

    await removeMember(db, dog.id);
    expect((await tags(db, mae)).names("consultas", hers!.id)).toBe("");
  });
});

describe("lembretes de eventos", () => {
  it("lembra um evento mesmo sem os dias preenchidos; numa repetição, só a próxima", async () => {
    process.env.ALLOW_REGISTRATION = "true";
    const { id } = await register(db, { name: "Eva Eventos", email: "eventos@example.test", password: "palavra-passe-11" });
    const tomorrow = addDays(today(), 1);
    await saveRecord(db, id, "eventos", { title: "Dentista", category: "Consulta dentária", date: tomorrow });
    await saveRecord(db, id, "eventos", { title: "Ginásio", category: "Pessoal", date: today(), recurrence: "diária" });
    const list = await allReminders(db, id, today(), {});
    expect(list.map((r) => [r.title, r.date])).toEqual([["Ginásio", today()], ["Dentista", tomorrow]]);
  });
});

describe("boletim de vacinas", () => {
  const lines = [
    "Boletim de Vacinas", "PESSOA INVENTADA", "Data de nascimento: N.º de utente:", "01/02/2000 000000000", "Data de nascimento: 01/02/2000",
    "Próxima inoculação: a partir de 10/10/2040", "Vacina contra a Hepatite B", "01/03/2000 01/04/2000",
    "Vacina contra o Tétano", "05/05/2015 De 10/10/2040 a 10/10/2041", "Vacina contra a Difteria", "De 10/10/2040 a 10/10/2041",
    "Legendas: Administrada Em atraso Futura", "1 de 2", "Este documento foi gerado pelo SNS 24, às 01:00 de 01/01/2026 (UTC)",
    "Vacina contra a Gripe", "Em atraso desde 01/10/2025",
  ];
  it("lê as doses, separa as futuras e não repete ao importar outra vez", async () => {
    const { person, doses } = parseBulletin(lines, "2026-01-01");
    expect(person).toBe("PESSOA INVENTADA");
    expect(doses.map((d) => [d.kind, d.date, d.doseNumber])).toEqual([
      ["given", "2000-03-01", 1], ["given", "2000-04-01", 2], ["planned", "2040-10-10", null], ["given", "2015-05-05", 1],
      ["planned", "2040-10-10", null], ["check", "2025-10-01", null],
    ]);
    expect(() => parseBulletin(["Outro documento"], "2026-01-01")).toThrow("boletim");
    const long = parseBulletin(["Boletim de Vacinas", "BEBÉ INVENTADO", "Data de nascimento: N.º de utente:", "01/01/2026 000000000",
      "Vacina contra a Difteria, o Tétano e a Hepatite", "B", "01/03/2026", "Vacina contra a Gripe", "01/04/2026"], "2026-12-01");
    expect(long.doses.map((d) => d.name)).toEqual(["Vacina contra a Difteria, o Tétano e a Hepatite B", "Vacina contra a Gripe"]);

    process.env.ALLOW_REGISTRATION = "true";
    const { id } = await register(db, { name: "Vera Vacinas", email: "vacinas@example.test", password: "palavra-passe-12" });
    await saveMember(db, { name: "Filha Inventada", role: "Filha" });
    const members = await family(db);
    const child = members.find((m) => m.name === "Filha Inventada")!;
    const chosen = doses.filter((d) => d.kind !== "check");
    expect(await importVaccines(db, id, child.id, chosen)).toBe(5);
    expect(await importVaccines(db, id, child.id, chosen)).toBe(0);
    const rows = await listRecords(db, id, "vacinacao");
    expect(rows).toHaveLength(4); // the planned tetanus goes on the existing administration
    expect(rows.find((v) => v.name === "Vacina contra o Tétano")!.nextDoseDate).toBe("2040-10-10");
    const me = members.find((m) => m.userId === id)!;
    expect(await alreadyThere(db, id, me.id, chosen)).not.toContain(true);
    await removeMember(db, child.id);
  });
});

describe("despesas", () => {
  it("lê valores, lembra a loja, repete por mês e repõe de uma cópia", async () => {
    expect([toCents("86,35"), toCents("1.482,60 €"), toCents("12.5")]).toEqual([8635, 148260, 1250]);
    expect(() => toCents("-3")).toThrow();
    const cats = await categories(db);
    const shop = cats.find((c) => c.name === "Supermercado")!;
    const base = { categoryId: shop.id, amount: "10", detail: "Mercearia Inventada", note: "teste", date: "2031-01-31", paidBy: "", monthly: true, split: false };
    expect(cats.find((c) => c.name === "Casa")!.split).toBe(true);
    const spent = [{ cents: 10000, split: true, paidBy: "a" }, { cents: 3000, split: true, paidBy: "b" }, { cents: 5000, split: true, paidBy: null }, { cents: 999, split: false, paidBy: "b" }];
    expect(shares(spent, ["a", "b"])).toEqual({ total: 18000, each: 9000, balance: [{ id: "a", cents: 3500 }, { id: "b", cents: -3500 }] });
    const id = await saveExpense(db, base);
    expect((await categories(db)).find((c) => c.id === shop.id)!.options).toContain("Mercearia Inventada");
    await repeatDue(db, "2031-03-15");
    await repeatDue(db, "2031-03-15");
    const rows = await between(db, "2031-01", "2031-03");
    expect(rows.map((r) => [r.date, r.repeatDay, r.note])).toEqual([["2031-03-31", 31, "teste"], ["2031-02-28", null, "teste"], ["2031-01-31", null, "teste"]]);
    await expect(deleteCategory(db, shop.id)).rejects.toThrow("despesas");
    const copy = await exportExpenses(db);
    await deleteExpense(db, id);
    await importExpenses(db, copy);
    await importExpenses(db, copy);
    expect(await between(db, "2031-01", "2031-03")).toHaveLength(3);
    for (const r of rows) await deleteExpense(db, r.id);
  });
});

describe("a dois", () => {
  it("só abre com convite aceite e não revela o que o outro não partilhou", async () => {
    process.env.ALLOW_REGISTRATION = "true";
    const make = (name: string) => register(db, { name, email: `${name.replace(" ", "-")}@example.test`, password: "palavra-passe-12" }).then((u) => u.id);
    const [a, b, c] = [await make("Par Um"), await make("Par Dois"), await make("Terceiro")];
    await couple.invite(db, a, b);
    await expect(couple.view(db, b)).rejects.toThrow("disponível");
    await expect(couple.accept(db, c)).rejects.toThrow("convite");
    await expect(couple.invite(db, c, a)).rejects.toThrow("convite");
    await couple.accept(db, b);
    await expect(couple.view(db, c)).rejects.toThrow("disponível");

    expect(await couple.ask(db, a, "", "2031-01-01")).toMatchObject({ userId: b });
    expect(await couple.ask(db, b, "", "2031-01-01")).toBeNull();
    expect((await couple.coupleReminders(db, b, "2031-01-01")).map((r) => r.title)).toEqual(["Tens uma novidade"]);
    await expect(couple.reply(db, a, "aceito", "2031-01-01")).rejects.toThrow("pedido");

    const [session] = await db.insert(s.sessions).values({ id: "sessao-de-teste", userId: b, expiresAt: new Date(Date.now() + 60_000) }).returning();
    await db.insert(s.pushSubscriptions).values({ userId: b, sessionId: session!.id, endpoint: "https://web.push.apple.com/teste", p256dh: "x", auth: "y", origin: "https://exemplo.test" });
    const told: string[] = [];
    await pushNow(db, b, "adois:pedido", async (_to, message) => { told.push(message.body); });
    expect(told).toEqual(["Tens uma novidade"]);

    const lists = (await couple.view(db, a, "2031-01-01")).picks;
    const places = lists.filter((x) => x.kind === "local");
    for (const x of places.slice(1)) await couple.togglePick(db, a, x.id);
    await couple.togglePick(db, b, places[1]!.id);
    await couple.togglePick(db, a, places[1]!.id); // one person putting it back does not override the other
    await couple.reply(db, b, "aceito", "2031-01-01");
    for (let i = 0; i < 5; i++) await couple.redraw(db, a, "2031-01-01");
    const drawn = (await couple.view(db, a, "2031-01-01")).invite!;
    expect(drawn.place!.id).toBe(places[0]!.id);
    expect(drawn.position).not.toBeNull();

    const position = drawn.position!.id;
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452", "hex");
    await couple.setImage(db, a, position, png);
    expect((await couple.readImage(db, b, position))!.data.equals(png)).toBe(true);
    await expect(couple.readImage(db, c, position)).rejects.toThrow("disponível");
    await expect(couple.setImage(db, a, position, Buffer.from("texto qualquer"))).rejects.toThrow("imagens");
    await couple.setImage(db, a, position, Buffer.from("GIF89a animacao inventada"));
    expect((await couple.readImage(db, b, position))!.type).toBe("image/gif");

    // Either person can change or delete any entry, the ready-made ones included.
    await couple.editPick(db, b, position, "Nome inventado", "Explicação inventada");
    expect((await couple.view(db, a)).picks.find((x) => x.id === position)).toMatchObject({ name: "Nome inventado", note: "Explicação inventada" });
    await expect(couple.editPick(db, c, position, "Outro", "")).rejects.toThrow("disponível");
    await expect(couple.editPick(db, a, position, " ", "")).rejects.toThrow("Escreve");
    await couple.removePick(db, b, places[2]!.id);
    await expect(couple.removePick(db, c, places[3]!.id)).rejects.toThrow("disponível");
    expect((await couple.view(db, a)).picks.filter((x) => x.kind === "local")).toHaveLength(places.length - 1);

    const [first, second] = (await couple.view(db, a)).wishes;
    await couple.answerWish(db, a, first!.id, "não");
    await couple.answerWish(db, b, first!.id, "quero");
    await couple.answerWish(db, a, second!.id, "quero");
    const seen = (await couple.view(db, b)).wishes;
    expect(seen.map((w) => [w.answer, w.match]).slice(0, 2)).toEqual([["quero", null], [null, null]]);
    await couple.answerWish(db, b, second!.id, "quero");
    expect((await couple.view(db, b)).wishes[1]!.match).toBe("quero");
    await expect(couple.answerWish(db, c, second!.id, "quero")).rejects.toThrow("disponível");

    // The surprise box: what comes out can be proposed, and accepting keeps it.
    const box = await couple.surprise(db, a);
    expect(box.kind).toBe("posicao");
    expect((await couple.surprise(db, a, box.id)).id).not.toBe(box.id);
    await expect(couple.surprise(db, c)).rejects.toThrow("disponível");
    await expect(couple.ask(db, a, places[0]!.id, "2031-01-05")).rejects.toThrow("sorteio");
    await couple.ask(db, a, box.id, "2031-01-05");
    expect((await couple.view(db, b, "2031-01-05")).invite).toMatchObject({ mine: false, answer: null, position: { id: box.id } });
    await couple.reply(db, b, "aceito", "2031-01-05");
    // A box proposal only sets the position: no place, not even when drawn again.
    expect((await couple.view(db, b, "2031-01-05")).invite).toMatchObject({ box: true, place: null, position: { id: box.id } });
    await couple.redraw(db, a, "2031-01-05");
    const again = (await couple.view(db, a, "2031-01-05")).invite!;
    expect([again.place, again.position!.id === box.id]).toEqual([null, false]);

    await couple.sendMessage(db, a, "Recado inventado");
    expect((await couple.coupleReminders(db, b, "2031-01-02")).map((r) => r.title)).toEqual(["Tens um recado"]);
    expect((await couple.view(db, b)).received[0]!.text).toBe("Recado inventado");
    expect(await couple.coupleReminders(db, b, "2031-01-02")).toEqual([]);

    await couple.leave(db, b);
    expect((await couple.status(db, a)).state).toBe("none");
    expect(await couple.exportOwn(db, a)).toBeNull();
  });
});

describe("a dois entre pai e mãe", () => {
  it("abre sem convite e, depois de fechado, não reabre sozinho", async () => {
    const other = await memoryDb();
    process.env.ALLOW_REGISTRATION = "true";
    const make = (email: string) => register(other, { name: "Conta", email, password: "palavra-passe-12" }).then((u) => u.id);
    const [a, b] = [await make("pai@example.test"), await make("mae@example.test")];
    expect((await couple.status(other, a)).state).toBe("none");
    for (const m of await family(other)) await saveMember(other, { name: m.name, role: m.userId === a ? "Pai" : "Mãe" }, m.id);
    expect((await couple.status(other, b)).state).toBe("open");
    expect((await couple.view(other, a)).wishes.length).toBeGreaterThan(0);
    await couple.leave(other, a);
    expect((await couple.status(other, b)).state).toBe("none");
  });
});

describe("menu personalizado", () => {
  it("ordena, oculta e nunca esconde o início nem as definições", () => {
    const prefs = { navOrder: ["/despesas", "/dashboard"], hiddenNav: ["/saude", "/dashboard", "/definicoes"] };
    const tabs = arrange(prefs, false);
    expect(tabs[0]!.href).toBe("/despesas");
    expect(tabs.filter((t) => t.hidden).map((t) => t.href)).toEqual(["/saude"]);
    expect(shortcuts(prefs, false).map((t) => t.href)).toEqual(["/agenda", "/despesas"]);
    expect(arrange({}, true).some((t) => t.href === "/ciclo")).toBe(false);
  });
});
