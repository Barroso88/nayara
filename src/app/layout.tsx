import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import "@fontsource-variable/dm-sans";
import "@fontsource-variable/fraunces";
import "@fontsource-variable/caveat";
import "./globals.css";
import { Toaster } from "@/components/client";
import { APP_NAME } from "@/lib/format";
import { isMale } from "@/lib/session";

/** The icons live in public/ so that each account can get its own. */
export async function generateMetadata(): Promise<Metadata> {
  const male = await isMale();
  const file = (name: string) => (male ? `/m-${name}` : `/${name}`);
  return {
    title: { default: APP_NAME, template: `%s · ${APP_NAME}` },
    description: "A tua companheira de vida pessoal.",
    robots: { index: false, follow: false },
    icons: { icon: file("icon.png"), apple: file("apple-icon.png") },
    manifest: file("manifest.webmanifest"),
    appleWebApp: { title: male ? APP_NAME : "Nayara" },
  };
}
export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const theme = (await cookies()).get("tema")?.value ?? "claro";
  return (
    <html lang="pt-PT" data-theme={theme}>
      <body>
        {children}
        <Toaster />
      </body>
    </html>
  );
}
