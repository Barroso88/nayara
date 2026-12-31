import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { profiles } from "@/db/schema";
import { sessionUser } from "./auth";
import { LOOKS } from "./format";

export const SESSION_COOKIE = "sessao_privada";

export const currentUser = cache(async () => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  return token ? sessionUser(await getDb(), token) : null;
});

export const SEX_COOKIE = "sexo";

/** Picks the symbol and app icon. Signed out, it is the last account used on this device. */
export const isMale = cache(async () => {
  const user = await currentUser();
  if (!user) return (await cookies()).get(SEX_COOKIE)?.value === "masculino";
  const [profile] = await (await getDb()).select({ sex: profiles.sex }).from(profiles).where(eq(profiles.userId, user.id));
  return profile?.sex === "masculino";
});

/** Style and colours of the account; signed out, the last ones used on this device. */
export const appearance = cache(async () => {
  const [user, jar] = [await currentUser(), await cookies()];
  const [profile] = user ? await (await getDb()).select({ settings: profiles.settings }).from(profiles).where(eq(profiles.userId, user.id)) : [];
  const look = profile ? profile.settings.look : jar.get("visual")?.value;
  return {
    theme: profile?.settings.theme ?? jar.get("tema")?.value ?? "claro",
    look: LOOKS.find((l) => l === look) ?? LOOKS[0],
  };
});

/** The single authorization gate used by every page, action and route. */
export const requireUser = cache(async () => {
  const user = await currentUser();
  if (!user) redirect("/login");
  const db = await getDb();
  const [profile] = await db.select().from(profiles).where(eq(profiles.userId, user.id));
  // Male accounts have no cycle module anywhere, whatever was saved before.
  const settings = profile!.sex === "masculino" ? { ...profile!.settings, cycleEnabled: false, cyclePregnancy: false, cycleInAgenda: false } : profile!.settings;
  return { db, user, profile: profile!, settings };
});
