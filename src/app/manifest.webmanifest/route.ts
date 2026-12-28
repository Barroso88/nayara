import { APP_NAME, firstName } from "@/lib/format";
import { currentUser, isMale } from "@/lib/session";

/** Built per request: the label under the home screen icon is the name in the profile. */
export async function GET() {
  const [user, male] = await Promise.all([currentUser(), isMale()]);
  const name = user ? firstName(user.name) : APP_NAME;
  return new Response(JSON.stringify({
    name, short_name: name, lang: "pt-PT", start_url: "/", display: "standalone",
    background_color: "#f7f2e9", theme_color: male ? "#35609c" : "#d4838f",
    icons: [{ src: male ? "/m-icon-512.png" : "/icon-512.png", sizes: "512x512", type: "image/png" }],
  }), { headers: { "Content-Type": "application/manifest+json", "Cache-Control": "private, no-store" } });
}
