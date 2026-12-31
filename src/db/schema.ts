import { boolean, customType, date, index, integer, jsonb, pgTable, real, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import type { COMMON_THEMES, FEMALE_THEMES, LOOKS, MALE_THEMES } from "../lib/format";

const bytea = customType<{ data: Buffer }>({
  dataType: () => "bytea",
  fromDriver: (v) => Buffer.from(v as Uint8Array),
});

const ts = (name: string) => timestamp(name, { withTimezone: true });
const day = (name: string) => date(name, { mode: "string" });

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  name: text("name").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
});

const owner = () => uuid("user_id").notNull().references(() => users.id, { onDelete: "cascade" });

/** Columns shared by every user-owned record. */
const base = () => ({
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
  demo: boolean("demo").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const sessions = pgTable("sessions", {
  id: text("id").primaryKey(), // sha-256 of the cookie token
  userId: owner(),
  userAgent: text("user_agent"),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastSeenAt: ts("last_seen_at").notNull().defaultNow(),
  expiresAt: ts("expires_at").notNull(),
});

/** Devices that asked for push notifications. Signing out or ending the session removes them. */
export const pushSubscriptions = pgTable("push_subscriptions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
  sessionId: text("session_id").notNull().references(() => sessions.id, { onDelete: "cascade" }),
  endpoint: text("endpoint").notNull().unique(),
  p256dh: text("p256dh").notNull(),
  auth: text("auth").notNull(),
  origin: text("origin").notNull(), // sent to the push service as the sender's contact
  sent: jsonb("sent").$type<string[]>().notNull().default([]), // reminder keys already announced
  createdAt: ts("created_at").notNull().defaultNow(),
});

/** The household. Members may or may not have an account (a child, a pet). */
export const familyMembers = pgTable("family_members", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull(),
  role: text("role").notNull().default(""),
  userId: uuid("user_id").unique().references(() => users.id, { onDelete: "cascade" }),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
});

/** Who each record is about. No rows means it is general. */
export const recordPeople = pgTable("record_people", {
  userId: owner(),
  key: text("key").notNull(),
  recordId: uuid("record_id").notNull(),
  memberId: uuid("member_id").notNull().references(() => familyMembers.id, { onDelete: "cascade" }),
}, (t) => [unique("record_people_once").on(t.userId, t.key, t.recordId, t.memberId)]);

/** Copies of one record kept in several accounts: rows with the same group change together. */
export const sharedRecords = pgTable("shared_records", {
  groupId: uuid("group_id").notNull(),
  userId: owner(),
  key: text("key").notNull(),
  recordId: uuid("record_id").notNull(),
}, (t) => [unique("shared_records_record").on(t.userId, t.key, t.recordId), index("shared_records_group").on(t.groupId)]);

/** Face ID / Touch ID sign-in (passkeys). Only the public key is stored. */
export const passkeys = pgTable("passkeys", {
  id: text("id").primaryKey(), // credential id, base64url
  userId: owner(),
  rpId: text("rp_id").notNull(), // the domain it was created on; it only works there
  publicKey: bytea("public_key").notNull(),
  counter: integer("counter").notNull(),
  name: text("name").notNull(),
  createdAt: ts("created_at").notNull().defaultNow(),
  lastUsedAt: ts("last_used_at"),
});

/** One-time values a passkey must sign, so a captured answer cannot be replayed. */
export const challenges = pgTable("challenges", {
  challenge: text("challenge").primaryKey(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }), // empty while signing in
  expiresAt: ts("expires_at").notNull(),
});

export const rateLimits = pgTable("rate_limits", {
  key: text("key").primaryKey(),
  count: integer("count").notNull(),
  resetAt: ts("reset_at").notNull(),
});

export const auditLogs = pgTable("audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: owner(),
  action: text("action").notNull(),
  detail: text("detail"),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export type Settings = {
  theme?: (typeof FEMALE_THEMES | typeof MALE_THEMES | typeof COMMON_THEMES)[number];
  look?: (typeof LOOKS)[number];
  dateFormat?: "longo" | "curto" | "iso";
  weightUnit?: "kg" | "lb";
  temperatureUnit?: "C" | "F";
  glucoseUnit?: "mg/dL" | "mmol/L";
  leadDays?: number;
  mutedReminders?: string[];
  widgetOrder?: string[];
  hiddenWidgets?: string[];
  navOrder?: string[];
  hiddenNav?: string[];
  shortcuts?: string[];
  auditMonths?: number;
  pushDetails?: boolean; // undefined means yes
  coupleClosed?: boolean; // closed by one of the two: from then on it takes an invitation
  cycleEnabled?: boolean;
  cyclePregnancy?: boolean;
  cycleInAgenda?: boolean;
};

export const profiles = pgTable("profiles", {
  userId: uuid("user_id").primaryKey().references(() => users.id, { onDelete: "cascade" }),
  birthDate: day("birth_date"),
  sex: text("sex"), // "feminino" | "masculino"
  phone: text("phone"),
  bloodType: text("blood_type"),
  emergencyName: text("emergency_name"),
  emergencyPhone: text("emergency_phone"),
  familyDoctor: text("family_doctor"),
  healthCenter: text("health_center"),
  insurer: text("insurer"),
  insuranceNumber: text("insurance_number"),
  notes: text("notes"),
  photo: bytea("photo"),
  photoType: text("photo_type"),
  settings: jsonb("settings").$type<Settings>().notNull().default({}),
  updatedAt: ts("updated_at").notNull().defaultNow(),
});

export const events = pgTable("events", {
  ...base(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  date: day("date").notNull(),
  startTime: text("start_time"),
  endTime: text("end_time"),
  location: text("location"),
  professional: text("professional"),
  address: text("address"),
  contact: text("contact"),
  notes: text("notes"),
  status: text("status").notNull().default("agendado"),
  recurrence: text("recurrence").notNull().default("nunca"),
  recurrenceUntil: day("recurrence_until"),
  reminderDays: integer("reminder_days"),
}, (t) => [index("events_user_date").on(t.userId, t.date)]);

export const appointments = pgTable("appointments", {
  ...base(),
  specialty: text("specialty").notNull(),
  doctor: text("doctor"),
  clinic: text("clinic"),
  date: day("date").notNull(),
  startTime: text("start_time"),
  endTime: text("end_time"),
  address: text("address"),
  contact: text("contact"),
  reason: text("reason"),
  preparation: text("preparation"),
  notesBefore: text("notes_before"),
  notesAfter: text("notes_after"),
  recommendations: text("recommendations"),
  followUpDate: day("follow_up_date"),
  status: text("status").notNull().default("agendado"),
}, (t) => [index("appointments_user_date").on(t.userId, t.date)]);

export const examinations = pgTable("examinations", {
  ...base(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  date: day("date"),
  startTime: text("start_time"),
  entity: text("entity"),
  requestedBy: text("requested_by"),
  reason: text("reason"),
  status: text("status").notNull().default("solicitado"),
  /** One "name: value unit" per line, used to compare results. */
  results: text("results"),
  notes: text("notes"),
});

export const healthMeasurements = pgTable("health_measurements", {
  ...base(),
  kind: text("kind").notNull(),
  value: real("value").notNull(),
  value2: real("value2"),
  measuredAt: text("measured_at").notNull(), // local "YYYY-MM-DDTHH:mm"
  source: text("source"),
  notes: text("notes"),
}, (t) => [index("measurements_user_kind").on(t.userId, t.kind, t.measuredAt)]);

export const medications = pgTable("medications", {
  ...base(),
  name: text("name").notNull(),
  ingredient: text("ingredient"),
  dosage: text("dosage"),
  form: text("form"),
  quantity: text("quantity"),
  frequency: text("frequency"),
  times: text("times"),
  startDate: day("start_date"),
  endDate: day("end_date"),
  stock: integer("stock"),
  reason: text("reason"),
  prescriber: text("prescriber"),
  pharmacy: text("pharmacy"),
  notes: text("notes"),
  status: text("status").notNull().default("ativo"),
});

export const medicationSchedules = pgTable("medication_schedules", {
  ...base(),
  medicationId: uuid("medication_id").notNull().references(() => medications.id, { onDelete: "cascade" }),
  time: text("time").notNull(),
});

export const medicationLogs = pgTable("medication_logs", {
  ...base(),
  medicationId: uuid("medication_id").notNull().references(() => medications.id, { onDelete: "cascade" }),
  date: day("date").notNull(),
  time: text("time").notNull(),
  status: text("status").notNull(), // tomada | falhada
}, (t) => [unique("medication_log_slot").on(t.medicationId, t.date, t.time)]);

export const vaccinations = pgTable("vaccinations", {
  ...base(),
  name: text("name").notNull(),
  type: text("type"),
  date: day("date"),
  dose: text("dose"),
  doseNumber: integer("dose_number"),
  batch: text("batch"),
  place: text("place"),
  professional: text("professional"),
  nextDoseDate: day("next_dose_date"),
  notes: text("notes"),
});

export const medicalConditions = pgTable("medical_conditions", {
  ...base(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  date: day("date"),
  notes: text("notes"),
});

export const allergies = pgTable("allergies", {
  ...base(),
  name: text("name").notNull(),
  kind: text("kind").notNull(),
  severity: text("severity"),
  reaction: text("reaction"),
  date: day("date"),
  notes: text("notes"),
});

export const documents = pgTable("documents", {
  ...base(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  date: day("date"),
  expiresOn: day("expires_on"),
  tags: text("tags"),
  notes: text("notes"),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  linkedType: text("linked_type"),
  linkedId: uuid("linked_id"),
});

export const documentBlobs = pgTable("document_blobs", {
  documentId: uuid("document_id").primaryKey().references(() => documents.id, { onDelete: "cascade" }),
  data: bytea("data").notNull(), // AES-256-GCM
});

export const wellnessEntries = pgTable("wellness_entries", {
  ...base(),
  date: day("date").notNull(),
  mood: integer("mood"),
  energy: integer("energy"),
  sleepQuality: integer("sleep_quality"),
  sleepHours: real("sleep_hours"),
  stress: integer("stress"),
  notes: text("notes"),
});

export const habits = pgTable("habits", {
  ...base(),
  name: text("name").notNull(),
  unit: text("unit").notNull(),
  target: real("target").notNull(),
  step: real("step").notNull().default(1),
});

export const habitLogs = pgTable("habit_logs", {
  ...base(),
  habitId: uuid("habit_id").notNull().references(() => habits.id, { onDelete: "cascade" }),
  date: day("date").notNull(),
  value: real("value").notNull(),
}, (t) => [unique("habit_log_day").on(t.habitId, t.date)]);

export const tasks = pgTable("tasks", {
  ...base(),
  title: text("title").notNull(),
  priority: text("priority").notNull().default("média"),
  dueDate: day("due_date"),
  category: text("category"),
  status: text("status").notNull().default("por fazer"),
  recurrence: text("recurrence").notNull().default("nunca"),
  reminderDays: integer("reminder_days"),
  notes: text("notes"),
});

export const listItems = pgTable("list_items", {
  ...base(),
  title: text("title").notNull(),
  list: text("list").notNull(),
  quantity: text("quantity"),
  done: boolean("done").notNull().default(false),
});

export const importantDates = pgTable("important_dates", {
  ...base(),
  title: text("title").notNull(),
  category: text("category").notNull(),
  date: day("date").notNull(),
  yearly: boolean("yearly").notNull().default(true),
  reminderDays: integer("reminder_days"),
  notes: text("notes"),
});

export const notes = pgTable("notes", {
  ...base(),
  title: text("title").notNull(),
  body: text("body"),
  tags: text("tags"),
  pinned: boolean("pinned").notNull().default(false),
});

/** State of computed reminders (done / snoozed). */
export const notifications = pgTable("notifications", {
  ...base(),
  key: text("key").notNull(),
  snoozedUntil: day("snoozed_until"),
  done: boolean("done").notNull().default(false),
}, (t) => [unique("notification_key").on(t.userId, t.key)]);

/** Periods and daily cycle logs: the whole content, dates included, is one encrypted value. */
export const cycleEntries = pgTable("cycle_entries", {
  ...base(),
  kind: text("kind").notNull(), // "period" | "day"
  key: text("key").notNull().unique(), // keyed hash of owner, kind and date
  data: text("data").notNull(),
});

export const womenRecords = pgTable("women_records", {
  ...base(),
  kind: text("kind").notNull(),
  title: text("title").notNull(),
  date: day("date").notNull(),
  endDate: day("end_date"),
  place: text("place"),
  nextDate: day("next_date"),
  result: text("result"),
  notes: text("notes"),
});

export const pregnancies = pgTable("pregnancies", {
  ...base(),
  title: text("title").notNull(),
  date: day("date").notNull(),
  dueDate: day("due_date"),
  endDate: day("end_date"),
  professional: text("professional"),
  notes: text("notes"),
});

/** Household spending, common to every account of this app. Amounts are in cents. */
export const expenseCategories = pgTable("expense_categories", {
  id: uuid("id").primaryKey().defaultRandom(),
  name: text("name").notNull().unique(),
  detailLabel: text("detail_label").notNull(),
  options: jsonb("options").$type<string[]>().notNull().default([]),
  budget: integer("budget"),
  split: boolean("split").notNull().default(false), // new expenses start as shared between everyone
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const expenses = pgTable("expenses", {
  id: uuid("id").primaryKey().defaultRandom(),
  categoryId: uuid("category_id").notNull().references(() => expenseCategories.id, { onDelete: "cascade" }),
  cents: integer("cents").notNull(),
  detail: text("detail"),
  note: text("note"), // encrypted
  date: day("date").notNull(),
  paidBy: uuid("paid_by").references(() => familyMembers.id, { onDelete: "set null" }),
  repeatDay: integer("repeat_day"), // set while this is the latest of a monthly expense
  paidBoth: boolean("paid_both").notNull().default(false),
  split: boolean("split").notNull().default(false),
  createdAt: ts("created_at").notNull().defaultNow(),
}, (t) => [index("expenses_date").on(t.date)]);

/** The private space of two accounts. Nothing in it is readable until the second one accepts. */
export const couples = pgTable("couples", {
  id: uuid("id").primaryKey().defaultRandom(),
  inviterId: uuid("inviter_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  invitedId: uuid("invited_id").notNull().unique().references(() => users.id, { onDelete: "cascade" }),
  acceptedAt: ts("accepted_at"),
});

const coupleId = () => uuid("couple_id").notNull().references(() => couples.id, { onDelete: "cascade" });

/** "Hoje apetece-me": one request a day, its answer and what was drawn. */
export const coupleInvites = pgTable("couple_invites", {
  coupleId: coupleId(),
  fromId: uuid("from_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  date: day("date").notNull(),
  answer: text("answer"), // "aceito" | "mimos" | "amanha"
  placeId: uuid("place_id"),
  positionId: uuid("position_id"),
  fromBox: boolean("from_box").notNull().default(false), // proposed out of the surprise box
}, (t) => [unique("couple_invites_once").on(t.coupleId, t.date)]);

/** The two lists the draw picks from. Either person can take an entry out of it. */
export const couplePicks = pgTable("couple_picks", {
  id: uuid("id").primaryKey().defaultRandom(),
  coupleId: coupleId(),
  kind: text("kind").notNull(), // "local" | "posicao"
  name: text("name").notNull(), // encrypted
  note: text("note"), // encrypted
  off: jsonb("off").$type<string[]>().notNull().default([]), // who took it out
  image: bytea("image"), // encrypted, added by the couple
  imageType: text("image_type"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const coupleWishes = pgTable("couple_wishes", {
  id: uuid("id").primaryKey().defaultRandom(),
  coupleId: coupleId(),
  text: text("text").notNull(), // encrypted
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: ts("created_at").notNull().defaultNow(),
});

export const coupleAnswers = pgTable("couple_answers", {
  wishId: uuid("wish_id").notNull().references(() => coupleWishes.id, { onDelete: "cascade" }),
  userId: owner(),
  answer: text("answer").notNull(), // encrypted
}, (t) => [unique("couple_answers_once").on(t.wishId, t.userId)]);

export const coupleNights = pgTable("couple_nights", {
  id: uuid("id").primaryKey().defaultRandom(),
  coupleId: coupleId(),
  date: day("date").notNull(),
  time: text("time"),
  note: text("note"), // encrypted
});

export const coupleMessages = pgTable("couple_messages", {
  id: uuid("id").primaryKey().defaultRandom(),
  coupleId: coupleId(),
  fromId: uuid("from_id").notNull().references(() => users.id, { onDelete: "cascade" }),
  text: text("text").notNull(), // encrypted
  readAt: ts("read_at"),
  createdAt: ts("created_at").notNull().defaultNow(),
});
