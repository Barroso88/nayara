/**
 * "A dois": a private space for two accounts that both agreed to it. What one person says no to,
 * or answers alone, is never shown to the other.
 */
import { randomInt } from "node:crypto";
import { and, asc, desc, eq, gte, inArray, isNull, ne, or } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import * as s from "@/db/schema";
import { decryptBytes, decryptText, encryptBytes, encryptText } from "./crypto";
import { family } from "./family";
import { today } from "./format";
import { sniff, UserError } from "./records";

export const ANSWERS = ["quero", "talvez", "não"] as const;
type Answer = (typeof ANSWERS)[number];

const IDEAS = [
  "Massagem com óleo, sem pressa", "Banho juntos à luz das velas", "Noite de olhos vendados", "Dançar na sala, só os dois",
  "Um beijo demorado antes de sair", "Dormir sem roupa", "Uma manhã na cama sem pressa", "Dizer um ao outro o que nos apetece",
];

const PLACES = ["Quarto", "Sala", "Casa de banho", "Cozinha", "Escritório", "Sofá"];
const POSITIONS: [string, string][] = [
  ["De colher", "Deitados de lado, virados para o mesmo lado, um abraçado às costas do outro. Calma e confortável."],
  ["De lado, frente a frente", "Deitados de lado, virados um para o outro, com as pernas entrelaçadas."],
  ["Missionário", "Frente a frente, um deitado de costas e o outro por cima."],
  ["Por cima", "Um deita-se de costas e o outro senta-se por cima, marcando o ritmo."],
  ["Sentados, frente a frente", "Um sentado e o outro ao colo, de frente, abraçados."],
  ["À beira da cama", "Um deitado de costas junto à borda e o outro à frente, de joelhos ou de pé."],
];
export const REPLIES = ["aceito", "mimos", "amanha"] as const;

const mine = (userId: string) => or(eq(s.couples.inviterId, userId), eq(s.couples.invitedId, userId));
const rowOf = async (db: Db, userId: string) => (await db.select().from(s.couples).where(mine(userId)))[0];

/** Where this account stands: no space yet, an invitation waiting, or in one. */
export async function status(db: Db, userId: string) {
  await openForParents(db);
  const row = await rowOf(db, userId);
  const others = await db.select({ id: s.users.id, name: s.users.name }).from(s.users).where(ne(s.users.id, userId));
  if (!row) return { state: "none" as const, others };
  const partnerId = row.inviterId === userId ? row.invitedId : row.inviterId;
  const partner = others.find((u) => u.id === partnerId)!;
  const state = row.acceptedAt ? "open" as const : row.inviterId === userId ? "sent" as const : "received" as const;
  return { state, others, id: row.id, partner: { id: partner.id, name: partner.name.split(" ")[0]! } };
}

/** Every read and write goes through this: only the two of an accepted space get in. */
async function space(db: Db, userId: string) {
  const found = await status(db, userId);
  if (found.state !== "open") throw new UserError("Este espaço não está disponível.");
  return { id: found.id!, partner: found.partner! };
}

export async function invite(db: Db, userId: string, partnerId: string) {
  if (partnerId === userId || !z.uuid().safeParse(partnerId).success) throw new UserError("Escolhe a outra pessoa.");
  if (await rowOf(db, userId) || await rowOf(db, partnerId)) throw new UserError("Não é possível enviar este convite.");
  if (!(await db.select({ id: s.users.id }).from(s.users).where(eq(s.users.id, partnerId))).length) throw new UserError("Conta não encontrada.");
  await db.insert(s.couples).values({ inviterId: userId, invitedId: partnerId });
}

/**
 * With only two accounts, the father's and the mother's, the space is open without an invitation,
 * until one of them closes it.
 */
async function openForParents(db: Db) {
  const adults = (await family(db)).filter((m) => m.userId);
  if (adults.length !== 2 || adults.map((m) => m.role).sort().join() !== "Mãe,Pai") return;
  const [a, b] = adults.map((m) => m.userId!).sort() as [string, string];
  if ((await db.select().from(s.profiles).where(inArray(s.profiles.userId, [a, b]))).some((p) => p.settings.coupleClosed)) return;
  const pending = await rowOf(db, a);
  if (pending?.acceptedAt) return;
  if (pending) return accept(db, pending.invitedId);
  const [row] = await db.insert(s.couples).values({ inviterId: a, invitedId: b, acceptedAt: new Date() }).onConflictDoNothing().returning({ id: s.couples.id });
  if (row) await seed(db, row.id);
}

export async function accept(db: Db, userId: string) {
  const [row] = await db.update(s.couples).set({ acceptedAt: new Date() })
    .where(and(eq(s.couples.invitedId, userId), isNull(s.couples.acceptedAt))).returning({ id: s.couples.id });
  if (!row) throw new UserError("Não há nenhum convite para aceitar.");
  await seed(db, row.id);
}

/** The ideas and lists a new space starts with. */
async function seed(db: Db, coupleId: string) {
  await db.insert(s.coupleWishes).values(IDEAS.map((t, i) => ({ coupleId, text: encryptText(t), createdAt: new Date(Date.now() + i) })));
  const picks = [...PLACES.map((n) => ["local", n, ""] as const), ...POSITIONS.map(([n, t]) => ["posicao", n, t] as const)];
  await db.insert(s.couplePicks).values(picks.map(([kind, name, note], i) => ({ coupleId, kind, name: encryptText(name), note: note ? encryptText(note) : null, createdAt: new Date(Date.now() + i) })));
}

/** Declines, cancels or closes. Either person can, and everything in the space goes with it. */
export async function leave(db: Db, userId: string) {
  const [row] = await db.delete(s.couples).where(mine(userId)).returning();
  if (!row) return;
  for (const p of await db.select().from(s.profiles).where(inArray(s.profiles.userId, [row.inviterId, row.invitedId])))
    await db.update(s.profiles).set({ settings: { ...p.settings, coupleClosed: true } }).where(eq(s.profiles.userId, p.userId));
}

const todays = async (db: Db, coupleId: string, date: string) =>
  (await db.select().from(s.coupleInvites).where(and(eq(s.coupleInvites.coupleId, coupleId), eq(s.coupleInvites.date, date))))[0];
const onDay = (coupleId: string, date: string) => and(eq(s.coupleInvites.coupleId, coupleId), eq(s.coupleInvites.date, date));

/** Tells the other person. Returns who to notify, or nothing when today's request already exists. */
export async function ask(db: Db, userId: string, positionId = "", date = today()) {
  const { id, partner } = await space(db, userId);
  if (positionId) {
    const row = await pickOf(db, userId, positionId);
    if (row.kind !== "posicao" || row.off.length) throw new UserError("Essa posição não está no sorteio.");
  }
  const made = await db.insert(s.coupleInvites).values({ coupleId: id, fromId: userId, date, positionId: positionId || null, fromBox: !!positionId }).onConflictDoNothing().returning();
  return made.length ? { userId: partner.id, key: `adois:ask-${id}:${date}` } : null;
}

/** What comes out of the surprise box. Nothing is saved or sent until the person proposes it. */
export async function surprise(db: Db, userId: string, previous = "") {
  const { id } = await space(db, userId);
  const drawn = await drawOne(db, id, "posicao", previous || null);
  if (!drawn) throw new UserError("Não há posições no sorteio. Repõe alguma nas vossas listas.");
  return (await picks(db, id, userId)).find((x) => x.id === drawn)!;
}

/** Only while it has no answer. */
export async function withdraw(db: Db, userId: string, date = today()) {
  const { id } = await space(db, userId);
  await db.delete(s.coupleInvites).where(and(onDay(id, date), eq(s.coupleInvites.fromId, userId), isNull(s.coupleInvites.answer)));
}

/** One of the entries neither person took out, avoiding the one that just came out. */
async function drawOne(db: Db, coupleId: string, kind: string, previous: string | null) {
  const rows = (await db.select({ id: s.couplePicks.id, off: s.couplePicks.off }).from(s.couplePicks)
    .where(and(eq(s.couplePicks.coupleId, coupleId), eq(s.couplePicks.kind, kind)))).filter((r) => !r.off.length);
  const other = rows.filter((r) => r.id !== previous);
  const list = other.length ? other : rows;
  return list.length ? list[randomInt(list.length)]!.id : null;
}

export async function reply(db: Db, userId: string, answer: string, date = today()) {
  const { id, partner } = await space(db, userId);
  if (!REPLIES.includes(answer as (typeof REPLIES)[number])) throw new UserError("Resposta inválida.");
  const row = await todays(db, id, date);
  if (!row || row.fromId === userId || row.answer) throw new UserError("Não há nenhum pedido à tua espera.");
  const yes = answer === "aceito";
  await db.update(s.coupleInvites).set({ answer, placeId: yes && !row.fromBox ? await drawOne(db, id, "local", null) : null, positionId: yes ? row.positionId ?? await drawOne(db, id, "posicao", null) : row.positionId }).where(onDay(id, date));
  return { userId: partner.id, key: `adois:answer-${id}:${date}` };
}

export async function redraw(db: Db, userId: string, date = today()) {
  const { id } = await space(db, userId);
  const row = await todays(db, id, date);
  if (row?.answer !== "aceito") throw new UserError("Ainda não há nada para sortear.");
  await db.update(s.coupleInvites).set({ placeId: row.fromBox ? null : await drawOne(db, id, "local", row.placeId), positionId: await drawOne(db, id, "posicao", row.positionId) }).where(onDay(id, date));
}

async function picks(db: Db, coupleId: string, userId: string) {
  const rows = await db.select({
    id: s.couplePicks.id, kind: s.couplePicks.kind, name: s.couplePicks.name, note: s.couplePicks.note, off: s.couplePicks.off,
    imageType: s.couplePicks.imageType, createdBy: s.couplePicks.createdBy,
  }).from(s.couplePicks).where(eq(s.couplePicks.coupleId, coupleId)).orderBy(asc(s.couplePicks.createdAt));
  return rows.map((r) => ({
    id: r.id, kind: r.kind, name: decryptText(r.name), note: r.note ? decryptText(r.note) : "",
    off: r.off.length > 0, offByMe: r.off.includes(userId), own: r.createdBy === userId, image: !!r.imageType,
  }));
}

/** A pick of the reader's own space, or an error. */
async function pickOf(db: Db, userId: string, pickId: string) {
  const { id } = await space(db, userId);
  if (!z.uuid().safeParse(pickId).success) throw new UserError("Não encontrado.");
  const [row] = await db.select().from(s.couplePicks).where(and(eq(s.couplePicks.id, pickId), eq(s.couplePicks.coupleId, id)));
  if (!row) throw new UserError("Não encontrado.");
  return row;
}

export async function addPick(db: Db, userId: string, kind: string, name: string, note: string) {
  const { id } = await space(db, userId);
  if (kind !== "local" && kind !== "posicao") throw new UserError("Lista desconhecida.");
  const about = note.trim().slice(0, 300);
  await db.insert(s.couplePicks).values({ coupleId: id, kind, name: encryptText(parse(Text(60), name)), note: about ? encryptText(about) : null, createdBy: userId });
}

/** Takes an entry out of the draw, or puts back what this person took out. */
export async function togglePick(db: Db, userId: string, pickId: string) {
  const row = await pickOf(db, userId, pickId);
  const off = row.off.includes(userId) ? row.off.filter((u) => u !== userId) : [...row.off, userId];
  await db.update(s.couplePicks).set({ off }).where(eq(s.couplePicks.id, row.id));
}

/** Both may change or delete any entry, including the ones the space started with. */
export async function editPick(db: Db, userId: string, pickId: string, name: string, note: string) {
  const row = await pickOf(db, userId, pickId);
  const about = note.trim().slice(0, 300);
  await db.update(s.couplePicks).set({ name: encryptText(parse(Text(60), name)), note: about ? encryptText(about) : null }).where(eq(s.couplePicks.id, row.id));
}

export async function removePick(db: Db, userId: string, pickId: string) {
  const row = await pickOf(db, userId, pickId);
  await db.delete(s.couplePicks).where(eq(s.couplePicks.id, row.id));
}

const MAX_IMAGE = 5 * 1024 * 1024;

/** Keeps the image the couple chose for an entry, encrypted; without one, removes it. */
export async function setImage(db: Db, userId: string, pickId: string, data: Buffer | null) {
  const row = await pickOf(db, userId, pickId);
  // GIF is only taken here, for animations; documents and profile photos stay as they were.
  const type = data && (/^GIF8[79]a/.test(data.toString("latin1", 0, 6)) ? "image/gif" : sniff(data));
  if (data && !type?.startsWith("image/")) throw new UserError("Só são aceites imagens PNG, JPEG, WebP ou GIF.");
  if (data && data.length > MAX_IMAGE) throw new UserError("A imagem tem mais de 5 MB.");
  await db.update(s.couplePicks).set({ image: data ? encryptBytes(data) : null, imageType: type }).where(eq(s.couplePicks.id, row.id));
}

export async function readImage(db: Db, userId: string, pickId: string) {
  const row = await pickOf(db, userId, pickId);
  return row.image ? { data: decryptBytes(row.image), type: row.imageType! } : null;
}

export async function answerWish(db: Db, userId: string, wishId: string, answer: string) {
  const { id } = await space(db, userId);
  if (!ANSWERS.includes(answer as Answer) || !z.uuid().safeParse(wishId).success) throw new UserError("Resposta inválida.");
  const [wish] = await db.select().from(s.coupleWishes).where(and(eq(s.coupleWishes.id, wishId), eq(s.coupleWishes.coupleId, id)));
  if (!wish) throw new UserError("Ideia não encontrada.");
  await db.insert(s.coupleAnswers).values({ wishId, userId, answer: encryptText(answer) })
    .onConflictDoUpdate({ target: [s.coupleAnswers.wishId, s.coupleAnswers.userId], set: { answer: encryptText(answer) } });
}

const Text = (max: number) => z.string().trim().min(1, "Escreve alguma coisa.").max(max, "O texto é demasiado longo.");
const parse = <T>(schema: z.ZodType<T>, value: unknown) => {
  const out = schema.safeParse(value);
  if (!out.success) throw new UserError(out.error.issues[0]!.message);
  return out.data;
};

export async function addWish(db: Db, userId: string, text: string) {
  const { id } = await space(db, userId);
  const value = parse(Text(120), text);
  const [wish] = await db.insert(s.coupleWishes).values({ coupleId: id, text: encryptText(value), createdBy: userId }).returning({ id: s.coupleWishes.id });
  await answerWish(db, userId, wish!.id, "quero"); // whoever suggests it wants it
}

export async function removeWish(db: Db, userId: string, wishId: string) {
  const { id } = await space(db, userId);
  await db.delete(s.coupleWishes).where(and(eq(s.coupleWishes.id, z.uuid().parse(wishId)), eq(s.coupleWishes.coupleId, id), eq(s.coupleWishes.createdBy, userId)));
}

/** The ideas with the reader's own answer, and whether both accept it. The other's answer never leaves here. */
async function wishes(db: Db, coupleId: string, userId: string) {
  const rows = await db.select().from(s.coupleWishes).where(eq(s.coupleWishes.coupleId, coupleId)).orderBy(asc(s.coupleWishes.createdAt));
  const answers = rows.length ? await db.select().from(s.coupleAnswers).where(inArray(s.coupleAnswers.wishId, rows.map((r) => r.id))) : [];
  return rows.map((r) => {
    const said = answers.filter((a) => a.wishId === r.id).map((a) => ({ me: a.userId === userId, answer: decryptText(a.answer) as Answer }));
    const both = said.length === 2 && said.every((a) => a.answer !== "não");
    return {
      id: r.id, text: decryptText(r.text), own: r.createdBy === userId,
      answer: said.find((a) => a.me)?.answer ?? null,
      match: both ? (said.every((a) => a.answer === "quero") ? "quero" as const : "talvez" as const) : null,
    };
  });
}

const Night = z.object({
  date: z.iso.date("Indica o dia."),
  time: z.union([z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/), z.literal("")]),
  note: z.string().trim().max(300),
});

export async function addNight(db: Db, userId: string, input: unknown) {
  const { id } = await space(db, userId);
  const { date, time, note } = parse(Night, input);
  if (date < today()) throw new UserError("Esse dia já passou.");
  await db.insert(s.coupleNights).values({ coupleId: id, date, time: time || null, note: note ? encryptText(note) : null });
}

export async function removeNight(db: Db, userId: string, nightId: string) {
  const { id } = await space(db, userId);
  await db.delete(s.coupleNights).where(and(eq(s.coupleNights.id, z.uuid().parse(nightId)), eq(s.coupleNights.coupleId, id)));
}

export async function sendMessage(db: Db, userId: string, text: string) {
  const { id } = await space(db, userId);
  await db.insert(s.coupleMessages).values({ coupleId: id, fromId: userId, text: encryptText(parse(Text(500), text)) });
}

/** Everything the page shows. Reading it marks the messages received as seen. */
export async function view(db: Db, userId: string, date = today()) {
  const { id, partner } = await space(db, userId);
  const nights = await db.select().from(s.coupleNights).where(and(eq(s.coupleNights.coupleId, id), gte(s.coupleNights.date, date))).orderBy(asc(s.coupleNights.date), asc(s.coupleNights.time));
  const messages = await db.select().from(s.coupleMessages).where(eq(s.coupleMessages.coupleId, id)).orderBy(desc(s.coupleMessages.createdAt));
  const received = messages.filter((m) => m.fromId !== userId).slice(0, 5);
  await db.update(s.coupleMessages).set({ readAt: new Date() }).where(and(eq(s.coupleMessages.coupleId, id), ne(s.coupleMessages.fromId, userId), isNull(s.coupleMessages.readAt)));
  const open = (m: (typeof messages)[number]) => ({ id: m.id, text: decryptText(m.text), at: m.createdAt, fresh: !m.readAt });
  const sent = messages.find((m) => m.fromId === userId);
  const all = await picks(db, id, userId);
  const row = await todays(db, id, date);
  const invite = row ? {
    mine: row.fromId === userId, box: row.fromBox, answer: row.answer as (typeof REPLIES)[number] | null,
    place: all.find((x) => x.id === row.placeId) ?? null, position: all.find((x) => x.id === row.positionId) ?? null,
  } : null;
  return {
    partner,
    invite,
    picks: all,
    wishes: await wishes(db, id, userId),
    nights: nights.map((n) => ({ id: n.id, date: n.date, time: n.time, note: n.note ? decryptText(n.note) : "" })),
    received: received.map(open),
    sent: sent ? open(sent) : null,
  };
}

/** Reminders that say nothing about what is inside, since they can show on a locked screen. */
export async function coupleReminders(db: Db, userId: string, date: string) {
  const row = await rowOf(db, userId);
  if (!row) return [];
  if (!row.acceptedAt) return row.invitedId === userId ? [{ id: `invite-${row.id}`, title: "Tens um convite", date }] : [];
  const out: { id: string; title: string; date: string }[] = [];
  const invite = await todays(db, row.id, date);
  if (invite && !invite.answer && invite.fromId !== userId) out.push({ id: `ask-${row.id}`, title: "Tens uma novidade", date });
  if (invite?.answer && invite.fromId === userId) out.push({ id: `answer-${row.id}`, title: "Tens uma novidade", date });
  const unread = await db.select({ id: s.coupleMessages.id }).from(s.coupleMessages)
    .where(and(eq(s.coupleMessages.coupleId, row.id), ne(s.coupleMessages.fromId, userId), isNull(s.coupleMessages.readAt)));
  for (const m of unread) out.push({ id: `msg-${m.id}`, title: "Tens um recado", date });
  const nights = await db.select({ id: s.coupleNights.id }).from(s.coupleNights).where(and(eq(s.coupleNights.coupleId, row.id), eq(s.coupleNights.date, date)));
  for (const n of nights) out.push({ id: `night-${n.id}`, title: "Tens um plano para hoje", date });
  return out;
}

/** For the personal data export: what this account wrote or answered. */
export async function exportOwn(db: Db, userId: string) {
  const row = await rowOf(db, userId);
  if (!row?.acceptedAt) return null;
  const all = await wishes(db, row.id, userId);
  const invites = await db.select().from(s.coupleInvites).where(eq(s.coupleInvites.coupleId, row.id));
  const lists = await picks(db, row.id, userId);
  const messages = await db.select().from(s.coupleMessages).where(eq(s.coupleMessages.coupleId, row.id));
  const nights = await db.select().from(s.coupleNights).where(eq(s.coupleNights.coupleId, row.id));
  return {
    requests: invites.map((i) => ({ date: i.date, sentByMe: i.fromId === userId, answer: i.answer })),
    addedByMe: lists.filter((x) => x.own).map((x) => ({ list: x.kind, name: x.name, note: x.note })),
    ideas: all.filter((w) => w.answer || w.own).map((w) => ({ text: w.text, answer: w.answer, suggestedByMe: w.own })),
    messages: messages.map((m) => ({ text: decryptText(m.text), sentByMe: m.fromId === userId, at: m.createdAt })),
    nights: nights.map((n) => ({ date: n.date, time: n.time, note: n.note ? decryptText(n.note) : "" })),
  };
}
