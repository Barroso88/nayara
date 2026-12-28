import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/caveat";
import "./globals.css";
import { Toaster } from "@/components/client";
import { APP_NAME, firstName } from "@/lib/format";
import { currentUser, isMale } from "@/lib/session";

/** The icons live in public/ so that each account can get its own. */
export async function generateMetadata(): Promise<Metadata> {
  const [user, male] = await Promise.all([currentUser(), isMale()]);
  const file = (name: string) => (male ? `/m-${name}` : `/${name}`);
  return {
    title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
    description: "A tua companheira de vida pessoal.",
    robots: { index: false, follow: false },
    icons: { icon: file("icon.png"), apple: file("apple-icon.png") },
    appleWebApp: { title: user ? firstName(user.name) : APP_NAME },
  };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get("tema")?.value ?? "claro";
  const male = await isMale();
  return (
    <html lang="pt-PT" data-theme={theme} data-male={male}>
      {/* By hand, to send the session cookie. The address changes with the account so Android reads it again after signing in. */}
      <head><link rel="manifest" href={`/manifest.webmanifest?v=${male ? "m" : "f"}`} crossOrigin="use-credentials" /></head>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
