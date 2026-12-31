"use server";

import { revalidatePath } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import * as s from "@/db/schema";
import { conflicts, occKey, occurrences } from "@/lib/agenda";
import * as auth from "@/lib/auth";
import { importData } from "@/lib/backup";
import { pushEndpoint, pushNow, sendTo } from "@/lib/push";
import { loadDemo, removeDemo } from "@/lib/demo";
import { cycleData, deleteAllCycleData, deleteEntry, saveDay, savePeriod } from "@/lib/cycle";
import { APP_NAME, addDays, COMMON_THEMES, FEMALE_THEMES, fmtDate, LOOKS, MALE_THEMES, today, firstName } from "@/lib/format";
import * as passkey from "@/lib/passkeys";
import type { AuthenticationResponseJSON, RegistrationResponseJSON } from "@simplewebauthn/server";
import { parseBulletin, pdfLines, type BulletinDose } from "@/lib/bulletin";
import { alreadyThere, importVaccines } from "@/lib/vaccine-import";
import { deleteCategory, deleteExpense, saveCategory, saveExpense } from "@/lib/expenses";
import * as couple from "@/lib/couple";
import { recordView } from "@/lib/record-view";
import { family } from "@/lib/family";
import { accountsFor, removeMember, saveMember } from "@/lib/family";
import { assignPeople, createForOthers, deleteRecord, getRecord, listRecords, logDose, saveRecord, setHabitValue, sniff, TABLES, UserError, type ResourceKey } from "@/lib/records";
import { REMINDER_TYPES, setReminderState } from "@/lib/reminders";
import { optionLabel, RESOURCES } from "@/lib/resources";
import { requireUser, SESSION_COOKIE, SEX_COOKIE } from "@/lib/session";

export type Result = { ok: boolean; message: string; to?: string };

async function run(fn: () => Promise<Partial<Result> | void>): Promise<Result> {
  try {
    const out = await fn();
    revalidatePath("/", "layout");
    return { ok: true, message: "Guardado", ...out };
  } catch (e) {
    if (e instanceof UserError) return { ok: false, message: e.message };
    if ((e as { digest?: string }).digest?.startsWith("NEXT_")) throw e;
    console.error("Ação falhou:", e instanceof Error ? e.message : e);
    return { ok: false, message: "Não foi possível concluir. Tenta novamente." };
  }
}

const str = (f: FormData, k: string) => String(f.get(k) ?? "");
const resourceKey = (k: string): ResourceKey => {
  if (!Object.hasOwn(TABLES, k)) throw new UserError("Tipo de registo desconhecido.");
  return k as ResourceKey;
};

const rememberSex = async (sex: string | null | undefined) =>
  (await cookies()).set(SEX_COOKIE, sex ?? "", { sameSite: "lax", path: "/", maxAge: 31536000 });

async function startSession(userId: string) {
  const db = await getDb();
  await rememberSex((await db.select({ sex: s.profiles.sex }).from(s.profiles).where(eq(s.profiles.userId, userId)))[0]?.sex);
  const h = await headers();
  const { token, expiresAt } = await auth.createSession(db, userId, h.get("user-agent"));
  // ALLOW_HTTP is for a home network without a proxy: browsers drop a Secure cookie over plain HTTP.
  const secure = h.get("x-forwarded-proto") === "https" ||
    (process.env.NODE_ENV === "production" && process.env.ALLOW_HTTP !== "true" && !/^(localhost|127\.)/.test(h.get("host") ?? ""));
  (await cookies()).set(SESSION_COOKIE, token, { httpOnly: true, sameSite: "lax", secure, path: "/", expires: expiresAt });
}

export async function loginAction(_: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const user = await auth.login(await getDb(), str(form, "email"), str(form, "password"));
    await startSession(user.id);
    return { message: "Olá novamente", to: "/dashboard" };
  });
}

/** Browsers only do Face ID over HTTPS on a domain name (or on localhost). */
async function site(): Promise<passkey.Site> {
  const origin = (await headers()).get("origin") ?? "";
  const url = URL.canParse(origin) ? new URL(origin) : null;
  const local = url?.hostname === "localhost";
  if (!url || (url.protocol !== "https:" && !local) || /^[\d.]+$|^\[/.test(url.hostname))
    throw new UserError("O Face ID só funciona através do teu domínio, com HTTPS.");
  return { rpId: url.hostname, origin };
}

export async function passkeyLoginOptionsAction() {
  let options: Awaited<ReturnType<typeof passkey.authenticationOptions>> | undefined;
  const result = await run(async () => { options = await passkey.authenticationOptions(await getDb(), await site()); });
  return { ...result, options };
}

export async function passkeyLoginAction(response: AuthenticationResponseJSON): Promise<Result> {
  return run(async () => {
    const user = await passkey.passkeyLogin(await getDb(), response, await site());
    await startSession(user.id);
    return { message: "Olá novamente", to: "/dashboard" };
  });
}

export async function passkeyRegisterOptionsAction(password: string) {
  let options: Awaited<ReturnType<typeof passkey.registrationOptions>> | undefined;
  const result = await run(async () => {
    const { db, user } = await requireUser();
    options = await passkey.registrationOptions(db, user, String(password), await site());
  });
  return { ...result, options };
}

export async function passkeyRegisterAction(response: RegistrationResponseJSON): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    const agent = (await headers()).get("user-agent") ?? "";
    const device = /iPhone|iPad|Macintosh|Android|Windows/.exec(agent)?.[0] ?? "Dispositivo";
    await passkey.addPasskey(db, user.id, response, device, await site());
    return { message: "Face ID ativado" };
  });
}

export async function passkeyRemoveAction(id: string): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await passkey.removePasskey(db, user.id, String(id));
    return { message: "Face ID removido" };
  });
}

async function readPhoto(form: FormData) {
  const file = form.get("photo");
  if (!(file instanceof File) || !file.size) return null;
  const data = Buffer.from(await file.arrayBuffer());
  const mime = sniff(data);
  if (!mime?.startsWith("image/") || data.length > 10 * 1024 * 1024) throw new UserError("A fotografia tem de ser PNG, JPEG ou WebP até 10 MB.");
  return { photo: data, photoType: mime };
}

export async function registerAction(_: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const db = await getDb();
    await auth.rateLimit(db, "register", 10, 15);
    const photo = await readPhoto(form); // checked first, so a bad file creates no account
    const about = z.object({
      sex: z.enum(["feminino", "masculino"], "Indica o sexo."),
      birthDate: z.iso.date("Indica a data de nascimento.").refine((v) => v >= "1900-01-01" && v <= today(), "A data de nascimento não é válida."),
    }).safeParse({ sex: str(form, "sex"), birthDate: str(form, "birthDate") });
    if (!about.success) throw new UserError(about.error.issues[0]!.message);
    const user = await auth.register(db, { name: str(form, "name"), email: str(form, "email"), password: str(form, "password") });
    const theme = about.data.sex === "masculino" ? "azul" : "claro";
    await db.update(s.profiles).set({ ...about.data, ...photo, settings: { theme } }).where(eq(s.profiles.userId, user.id));
    await rememberTheme(theme);
    if (form.get("demo") === "on") await loadDemo(db, user.id);
    await startSession(user.id);
    return { message: "Conta criada", to: "/dashboard" };
  });
}

export async function logoutAction() {
  const { db, user } = await requireUser();
  await auth.endSession(db, user.id, user.sessionId);
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

export async function saveAction(key: string, id: string | null, link: { type: string; id: string } | null, _: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user, settings, profile } = await requireUser();
    const k = resourceKey(key);
    if ((k === "gravidez" || k === "feminina") && profile.sex === "masculino") throw new UserError("Este registo não está disponível nesta conta.");
    if (k === "gravidez" && !settings.cyclePregnancy) throw new UserError("Ativa primeiro o registo de gravidez em Ciclo & Saúde Feminina.");
    const file = form.get("file");
    const upload = file instanceof File && file.size > 0 ? { name: file.name, data: Buffer.from(await file.arrayBuffer()) } : undefined;
    const input = Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string"));
    if (upload && !String(input.title ?? "").trim()) input.title = upload.name.replace(/\.\w+$/, "");
    // The document form has an "Associado a" list; an empty choice removes the association.
    const chosen = form.get("associado");
    const [type, linkedId] = typeof chosen === "string" ? chosen.split(":") : [];
    const target = typeof chosen !== "string" ? link ?? undefined : type && linkedId ? { type, id: linkedId } : null;
    const saved = await saveRecord(db, user.id, k, input, { id: id ?? undefined, settings, upload, link: target });
    await auth.audit(db, user.id, id ? "registo alterado" : "registo criado", k);

    let message = id ? "Alterações guardadas" : "Registo criado";
    const about = form.getAll("paraQuem").map(String);
    const accounts = [...form.getAll("tambem").map(String), ...(await accountsFor(db, user.id, about))];
    const people = await createForOthers(db, user.id, k, saved, input, accounts);
    for (const p of people) await auth.audit(db, p.id, "registo criado por outra conta", k);
    if (people.length) message += `${id ? " e partilhadas com" : " para ti e para"} ${people.map((p) => firstName(p.name)).join(" e ")}`;
    if (form.has("comPessoas")) await assignPeople(db, user.id, k, saved, about);
    // Warn about overlapping times without blocking the save.
    const date = String(input.date ?? "");
    if ((k === "eventos" || k === "consultas" || k === "exames") && date && input.startTime) {
      const day = await occurrences(db, user.id, date, date);
      const mine = day.find((o) => o.source === k && o.id === saved);
      if (mine && conflicts(day).has(occKey(mine))) message += " — atenção: há um conflito de horário";
    }
    const to = link ? `/${link.type}/${link.id}`
      : k === "habitos" || k === "diario" ? "/bem-estar"
        : k === "medidas" ? `/medicoes?ind=${input.kind}` : `/${k}/${saved}`;
    return { message, to };
  });
}

async function uploadedPdf(form: FormData) {
  const file = form.get("file");
  if (!(file instanceof File) || !file.size) throw new UserError("Escolhe o PDF do boletim.");
  if (file.size > 5 * 1024 * 1024) throw new UserError("O ficheiro tem mais de 5 MB.");
  const data = Buffer.from(await file.arrayBuffer());
  if (sniff(data) !== "application/pdf") throw new UserError("O boletim tem de ser um PDF.");
  return { name: file.name, data };
}

const Doses = z.array(z.object({
  name: z.string().min(1).max(200),
  kind: z.enum(["given", "planned", "check"]),
  date: z.iso.date(),
  until: z.iso.date().nullable(),
  doseNumber: z.number().int().min(1).max(50).nullable(),
})).min(1).max(200);

/** Reads the bulletin for review. Nothing is stored. */
export async function readBulletinAction(form: FormData) {
  let review;
  const result = await run(async () => {
    const { db, user } = await requireUser();
    const { person, doses } = parseBulletin(await pdfLines((await uploadedPdf(form)).data), today());
    const members = await family(db);
    const plain = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().split(" ")[0];
    const member = members.find((m) => m.id === str(form, "memberId"))
      ?? members.find((m) => plain(m.name) === plain(person)) ?? members.find((m) => m.userId === user.id)!;
    review = { person, memberId: member.id, doses, have: await alreadyThere(db, user.id, member.id, doses) };
  });
  return { ...result, review: review as { person: string; memberId: string; doses: BulletinDose[]; have: boolean[] } | undefined };
}

export async function importVaccinesAction(form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    const member = (await family(db)).find((m) => m.id === str(form, "memberId"));
    const doses = Doses.safeParse(JSON.parse(str(form, "doses") || "[]"));
    if (!member || !doses.success) throw new UserError("Não há nada válido para importar.");
    const pdf = form.has("file") ? await uploadedPdf(form) : null;
    const count = await importVaccines(db, user.id, member.id, doses.data);
    if (pdf) {
      const id = await saveRecord(db, user.id, "documentos",
        { title: `Boletim de vacinas · ${member.name.split(" ")[0]}`, category: "Certificados de vacinação", date: today() }, { upload: pdf });
      await assignPeople(db, user.id, "documentos", id, [member.id]);
    }
    await auth.audit(db, user.id, "boletim de vacinas importado", `${count} registos`);
    return { message: `${count} ${count === 1 ? "dose importada" : "doses importadas"}`, to: "/vacinacao" };
  });
}

export async function saveExpenseAction(form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    const id = str(form, "id");
    await saveExpense(db, {
      categoryId: str(form, "categoryId"), amount: str(form, "amount"), detail: str(form, "detail"), note: str(form, "note"),
      date: str(form, "date"), paidBy: str(form, "paidBy"), monthly: form.has("monthly"), split: form.has("split"),
    }, id ? z.uuid().parse(id) : undefined);
    await auth.audit(db, user.id, id ? "despesa alterada" : "despesa registada");
    return { to: `/despesas?mes=${str(form, "date").slice(0, 7)}` };
  });
}

export async function deleteExpenseAction(id: string): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await deleteExpense(db, z.uuid().parse(id));
    await auth.audit(db, user.id, "despesa eliminada");
    return { message: "Despesa eliminada", to: "/despesas" };
  });
}

export async function saveCategoryAction(form: FormData): Promise<Result> {
  return run(async () => {
    const { db } = await requireUser();
    const id = str(form, "id");
    await saveCategory(db, { name: str(form, "name"), detailLabel: str(form, "detailLabel"), options: str(form, "options"), budget: str(form, "budget"), split: form.has("split") }, id ? z.uuid().parse(id) : undefined);
  });
}

export async function deleteCategoryAction(id: string): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await deleteCategory(db, z.uuid().parse(id));
    await auth.audit(db, user.id, "categoria de despesas eliminada");
    return { message: "Categoria eliminada", to: "/despesas" };
  });
}

/** The private space: nothing about what is done in it goes to the audit log, beyond opening and closing it. */
export async function coupleAction(what: string, value: string): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    if (what === "invite") await couple.invite(db, user.id, value);
    else if (what === "accept") await couple.accept(db, user.id);
    else if (what === "leave") await couple.leave(db, user.id);
    else if (what === "ask" || what === "reply") {
      const tell = what === "ask" ? await couple.ask(db, user.id, value) : await couple.reply(db, user.id, value);
      if (tell) await pushNow(db, tell.userId, tell.key);
    }
    else if (what === "withdraw") await couple.withdraw(db, user.id);
    else if (what === "redraw") await couple.redraw(db, user.id);
    else if (what === "togglePick") await couple.togglePick(db, user.id, value);
    else if (what === "removePick") await couple.removePick(db, user.id, value);
    else if (what === "removeImage") await couple.setImage(db, user.id, value, null);
    else if (what === "removeNight") await couple.removeNight(db, user.id, value);
    else if (what === "message") await couple.sendMessage(db, user.id, value);
    else throw new UserError("Ação desconhecida.");
    if (what === "accept" || what === "leave") await auth.audit(db, user.id, what === "accept" ? "espaço a dois aberto" : "espaço a dois fechado");
  });
}

export async function surpriseAction(previous: string) {
  let pick: Awaited<ReturnType<typeof couple.surprise>> | null = null;
  const result = await run(async () => {
    const { db, user } = await requireUser();
    pick = await couple.surprise(db, user.id, previous);
  });
  return { result, pick: pick as Awaited<ReturnType<typeof couple.surprise>> | null };
}

export async function coupleForm(form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    if (str(form, "what") === "pick") return void (await couple.addPick(db, user.id, str(form, "kind"), str(form, "name"), str(form, "note")));
    if (str(form, "what") === "editPick") return void (await couple.editPick(db, user.id, str(form, "pickId"), str(form, "name"), str(form, "note")));
    if (str(form, "what") === "image") {
      const file = form.get("file");
      if (!(file instanceof File) || !file.size) throw new UserError("Escolhe uma imagem.");
      if (file.size > 5 * 1024 * 1024) throw new UserError("A imagem tem mais de 5 MB.");
      return void (await couple.setImage(db, user.id, str(form, "pickId"), Buffer.from(await file.arrayBuffer())));
    }
    await couple.addNight(db, user.id, { date: str(form, "date"), time: str(form, "time"), note: str(form, "note") });
  });
}

export async function viewRecordAction(key: string, id: string) {
  const { db, user, settings } = await requireUser();
  return recordView(db, user.id, settings, key, id);
}

export async function memberAction(id: string | null, _: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await saveMember(db, Object.fromEntries(form), id ?? undefined);
    await auth.audit(db, user.id, id ? "membro da família alterado" : "membro da família adicionado");
    return { message: id ? "Alterações guardadas" : "Membro adicionado" };
  });
}

export async function removeMemberAction(id: string): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await removeMember(db, id);
    await auth.audit(db, user.id, "membro da família removido");
    return { message: "Removido" };
  });
}

export async function deleteAction(key: string, id: string, to: string | null): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await deleteRecord(db, user.id, resourceKey(key), id);
    await auth.audit(db, user.id, "registo eliminado", key);
    return { message: "Eliminado", to: to ?? undefined };
  });
}

/** One-tap changes from lists. Only these columns can be set this way. */
export async function quickAction(change: "tarefa" | "item" | "nota", id: string, value: boolean): Promise<Result> {
  return run(async () => {
    const { db, user, settings } = await requireUser();
    const key = ({ tarefa: "tarefas", item: "listas", nota: "notas" } as const)[change];
    const current = await getRecord(db, user.id, key, id);
    if (!current) throw new UserError("Registo não encontrado.");
    const input: Record<string, unknown> = {};
    for (const f of RESOURCES[key]!.fields) {
      const v = (current as Record<string, unknown>)[f.name];
      input[f.name] = f.type === "checkbox" ? (v ? "on" : undefined) : v === null ? "" : String(v);
    }
    if (change === "tarefa") input.status = value ? "concluída" : "por fazer";
    if (change === "item") input.done = value ? "on" : undefined;
    if (change === "nota") input.pinned = value ? "on" : undefined;
    await saveRecord(db, user.id, key, input, { id, settings });
    return { message: change === "nota" ? "Atualizado" : value ? "Feito" : "Reaberto" };
  });
}

export async function doseAction(medicationId: string, date: string, time: string, status: "tomada" | "falhada" | null): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    if (status !== null && status !== "tomada" && status !== "falhada") throw new UserError("Estado inválido.");
    await logDose(db, user.id, medicationId, date, time, status);
    return { message: status === "tomada" ? "Toma registada" : status ? "Registada como não efetuada" : "Registo anulado" };
  });
}

export async function habitAction(habitId: string, delta: number): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await setHabitValue(db, user.id, habitId, today(), delta);
    return { message: "Atualizado" };
  });
}

export async function reminderAction(key: string, how: "done" | "day" | "week"): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await setReminderState(db, user.id, key, how === "done" ? { done: true } : { snoozedUntil: addDays(today(), how === "day" ? 1 : 7) });
    return { message: how === "done" ? "Concluído" : "Adiado" };
  });
}

const subscriptionSchema = z.object({
  endpoint: z.string().max(1000).refine(pushEndpoint, "Este serviço de notificações não é reconhecido."),
  keys: z.object({ p256dh: z.string().regex(/^[\w-]{80,100}=?$/), auth: z.string().regex(/^[\w-]{16,40}=*$/) }),
});

export async function pushSubscribeAction(input: unknown): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    const sub = subscriptionSchema.safeParse(input);
    if (!sub.success) throw new UserError("Este serviço de notificações não é reconhecido.");
    const h = await headers();
    const origin = h.get("origin") ?? `https://${h.get("host")}`;
    const values = { userId: user.id, sessionId: user.sessionId, endpoint: sub.data.endpoint, ...sub.data.keys, origin };
    await db.insert(s.pushSubscriptions).values(values).onConflictDoUpdate({ target: s.pushSubscriptions.endpoint, set: values });
    return { message: "Notificações ligadas" };
  });
}

/** The user's own subscription for this address, or nothing. */
const mine = (userId: string, endpoint: string) => and(eq(s.pushSubscriptions.userId, userId), eq(s.pushSubscriptions.endpoint, endpoint.slice(0, 1000)));

export async function pushUnsubscribeAction(endpoint: string): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await db.delete(s.pushSubscriptions).where(mine(user.id, String(endpoint)));
    return { message: "Notificações desligadas" };
  });
}

export async function pushTestAction(endpoint: string): Promise<Result> {
  return run(async () => {
    const { db, user, profile } = await requireUser();
    const [to] = await db.select().from(s.pushSubscriptions).where(mine(user.id, String(endpoint)));
    if (!to) throw new UserError("Desliga e volta a ligar as notificações neste dispositivo.");
    if (!(await sendTo(db, to, { title: APP_NAME, body: "As notificações estão a funcionar.", tag: "teste" }, profile.sex === "masculino")))
      throw new UserError("O serviço de notificações recusou o envio. Desliga, volta a ligar e tenta outra vez.");
    return { message: "Enviada. Deve aparecer dentro de instantes." };
  });
}

export async function pushDetailsAction(show: boolean): Promise<Result> {
  return run(async () => {
    await patchSettings({ pushDetails: show === true });
    return { message: "Guardado" };
  });
}

const text = z.string().trim().max(300).transform((v) => v || null);
const profileSchema = z.object({
  birthDate: z.union([z.literal(""), z.iso.date()]).transform((v) => v || null),
  sex: z.enum(["", "feminino", "masculino"]).transform((v) => v || null),
  phone: text, bloodType: text, emergencyName: text, emergencyPhone: text,
  familyDoctor: text, healthCenter: text, insurer: text, insuranceNumber: text,
  notes: z.string().trim().max(5000).transform((v) => v || null),
}).partial();

export async function profileAction(_: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user, settings } = await requireUser();
    const parsed = profileSchema.safeParse(Object.fromEntries([...form.entries()].filter(([, v]) => typeof v === "string")));
    if (!parsed.success) throw new UserError("Há um campo inválido.");
    const patch: Partial<typeof s.profiles.$inferInsert> = { ...parsed.data, updatedAt: new Date() };
    if (form.get("removePhoto") === "on") Object.assign(patch, { photo: null, photoType: null });
    Object.assign(patch, await readPhoto(form)); // a newly chosen file wins
    const hidden: readonly string[] = patch.sex === "masculino" ? FEMALE_THEMES : patch.sex === "feminino" ? MALE_THEMES : [];
    if (hidden.includes(settings.theme ?? "claro")) {
      const theme = patch.sex === "masculino" ? "azul" : "claro";
      patch.settings = { ...settings, theme };
      await rememberTheme(theme);
    }
    const name = str(form, "name").trim().slice(0, 80);
    if (name) await db.update(s.users).set({ name }).where(eq(s.users.id, user.id));
    await db.update(s.profiles).set(patch).where(eq(s.profiles.userId, user.id));
    if (patch.sex !== undefined) await rememberSex(patch.sex);
    await auth.audit(db, user.id, "perfil alterado");
    return { message: "Perfil guardado", to: name ? "/definicoes" : "/saude?sep=perfil" };
  });
}

const settingsSchema = z.object({
  theme: z.enum([...FEMALE_THEMES, ...MALE_THEMES, ...COMMON_THEMES]),
  dateFormat: z.enum(["longo", "curto", "iso"]),
  weightUnit: z.enum(["kg", "lb"]),
  temperatureUnit: z.enum(["C", "F"]),
  glucoseUnit: z.enum(["mg/dL", "mmol/L"]),
  leadDays: z.coerce.number().int().min(0).max(90),
  auditMonths: z.coerce.number().int().min(1).max(120),
});

async function patchSettings(patch: s.Settings) {
  const { db, user, settings } = await requireUser();
  await db.update(s.profiles).set({ settings: { ...settings, ...patch } }).where(eq(s.profiles.userId, user.id));
}

const rememberTheme = async (theme: string) =>
  (await cookies()).set("tema", theme, { sameSite: "lax", path: "/", maxAge: 31536000 });

/** Saved as soon as a theme is picked, without waiting for the preferences form. */
export async function themeAction(value: string): Promise<Result> {
  return run(async () => {
    const theme = settingsSchema.shape.theme.parse(value);
    await patchSettings({ theme });
    await rememberTheme(theme);
    return { message: "Tema alterado" };
  });
}

/** The overall style, also saved on the tap itself. */
export async function lookAction(value: string): Promise<Result> {
  return run(async () => {
    const look = z.enum(LOOKS).parse(value);
    await patchSettings({ look });
    (await cookies()).set("visual", look, { sameSite: "lax", path: "/", maxAge: 31536000 });
    return { message: "Estilo alterado" };
  });
}

export async function settingsAction(_: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const parsed = settingsSchema.safeParse(Object.fromEntries(form));
    if (!parsed.success) throw new UserError("Há uma preferência inválida.");
    // Checked boxes are the categories that stay on.
    const mutedReminders = Object.keys(REMINDER_TYPES).filter((t) => form.get(`notify-${t}`) !== "on");
    await patchSettings({ ...parsed.data, mutedReminders });
    await rememberTheme(parsed.data.theme);
    return { message: "Preferências guardadas" };
  });
}

export async function widgetsAction(widgetOrder: string[], hiddenWidgets: string[]): Promise<Result> {
  return run(async () => {
    const list = z.array(z.string().max(20)).max(20);
    await patchSettings({ widgetOrder: list.parse(widgetOrder), hiddenWidgets: list.parse(hiddenWidgets) });
    return { message: "Painel atualizado" };
  });
}

export async function navAction(navOrder: string[], hiddenNav: string[]): Promise<Result> {
  return run(async () => {
    const list = z.array(z.string().max(30)).max(30);
    await patchSettings({ navOrder: list.parse(navOrder), hiddenNav: list.parse(hiddenNav) });
    return { message: "Menu atualizado" };
  });
}

export async function shortcutsAction(_: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const chosen = z.array(z.string().max(30)).length(2).parse([str(form, "first"), str(form, "second")]);
    if (chosen[0] === chosen[1]) throw new UserError("Escolhe dois separadores diferentes.");
    await patchSettings({ shortcuts: chosen });
    return { message: "Atalhos guardados" };
  });
}

export async function credentialsAction(_: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await auth.changeCredentials(db, user.id, user.sessionId, { current: str(form, "current"), email: str(form, "email"), next: str(form, "next") });
    return { message: "Credenciais atualizadas" };
  });
}

export async function revokeSessionAction(sessionId: string): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await auth.endSession(db, user.id, sessionId);
    await auth.audit(db, user.id, "sessão terminada");
    return { message: "Sessão terminada" };
  });
}

export async function demoAction(load: boolean): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await (load ? loadDemo : removeDemo)(db, user.id);
    return { message: load ? "Dados de demonstração carregados" : "Dados de demonstração removidos" };
  });
}

export async function restoreAction(_: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    const file = form.get("backup");
    if (!(file instanceof File) || !file.size) throw new UserError("Escolhe o ficheiro da cópia de segurança.");
    let parsed: unknown;
    try { parsed = JSON.parse(await file.text()); } catch { throw new UserError("O ficheiro não é um JSON válido."); }
    await importData(db, user.id, parsed); // transactional: a bad file changes nothing
    await auth.audit(db, user.id, "cópia de segurança restaurada");
    return { message: "Dados restaurados" };
  });
}

export async function deleteAccountAction(_: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await auth.deleteAccount(db, user.id, str(form, "password"));
    (await cookies()).delete(SESSION_COOKIE);
    return { message: "Conta eliminada", to: "/login" };
  });
}

export type Hit = { group: string; title: string; detail: string; href: string };

export async function searchAction(query: string): Promise<Hit[]> {
  const { db, user, settings } = await requireUser();
  const norm = (v: string) => v.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
  const q = norm(String(query).trim().slice(0, 100));
  if (q.length < 2) return [];
  const groups = await Promise.all(Object.values(RESOURCES).map(async (r) => {
    const rows = await listRecords(db, user.id, r.key as ResourceKey);
    const label = (row: Record<string, any>, name: string) => optionLabel(r.fields.find((f) => f.name === name), row[name]);
    return rows.filter((row) => norm(r.fields.map((f) => label(row, f.name)).join(" ")).includes(q)).slice(0, 5).map((row) => ({
      group: r.plural,
      title: r.title === "date" ? fmtDate(row[r.title], settings.dateFormat) : label(row, r.title),
      detail: [r.date && r.date !== r.title ? fmtDate(row[r.date], settings.dateFormat) : "", ...r.subtitle.map((n) => label(row, n))].filter((x) => x && x !== "—").join(" · "),
      href: `/${r.key}/${row.id}`,
    }));
  }));
  return groups.flat();
}

/* ---------- cycle & women's health ---------- */

async function cycleUser() {
  const ctx = await requireUser();
  if (!ctx.settings.cycleEnabled) throw new UserError("O acompanhamento do ciclo não está ativo.");
  return ctx;
}

export async function cycleSettingsAction(_: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const on = (name: string) => form.get(name) === "on";
    if ((await requireUser()).profile.sex === "masculino") throw new UserError("O ciclo não está disponível nesta conta.");
    await patchSettings({ cycleEnabled: on("cycleEnabled"), cyclePregnancy: on("cyclePregnancy"), cycleInAgenda: on("cycleInAgenda") });
    return { message: "Preferências do ciclo guardadas" };
  });
}

export async function periodAction(id: string | null, _: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user } = await cycleUser();
    await savePeriod(db, user.id, { start: str(form, "start"), end: str(form, "end"), notes: str(form, "notes") }, id ?? undefined);
    return { message: "Período guardado" };
  });
}

/** One-tap "started on" / "ended on" for the chosen day. */
export async function markPeriodAction(date: string, id: string | null): Promise<Result> {
  return run(async () => {
    const { db, user } = await cycleUser();
    if (!id) await savePeriod(db, user.id, { start: date });
    else {
      const current = (await cycleData(db, user.id)).periods.find((p) => p.id === id);
      if (!current) throw new UserError("Período não encontrado.");
      await savePeriod(db, user.id, { ...current, end: date }, id);
    }
    return { message: id ? "Fim do período registado" : "Início do período registado" };
  });
}

export async function dayLogAction(_: Result | null, form: FormData): Promise<Result> {
  return run(async () => {
    const { db, user } = await cycleUser();
    const kept = await saveDay(db, user.id, { ...Object.fromEntries(form), symptoms: form.getAll("symptoms") });
    return { message: kept ? "Dia registado" : "Registo do dia removido" };
  });
}

export async function deleteCycleEntryAction(id: string): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await deleteEntry(db, user.id, id);
    return { message: "Eliminado" };
  });
}

export async function deleteCycleDataAction(): Promise<Result> {
  return run(async () => {
    const { db, user } = await requireUser();
    await deleteAllCycleData(db, user.id);
    await auth.audit(db, user.id, "dados de ciclo e saúde feminina eliminados");
    return { message: "Dados eliminados" };
  });
}
