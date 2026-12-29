import { readImage } from "@/lib/couple";
import { currentUser, requireUser } from "@/lib/session";

/** An image the couple added, only for the two of them. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new Response("Não autorizado", { status: 401 });
  const { db, user } = await requireUser();
  const image = await readImage(db, user.id, (await params).id).catch(() => null);
  if (!image) return new Response("Não encontrado", { status: 404 });
  return new Response(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.type, "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff",
      "Content-Security-Policy": "default-src 'none'; img-src 'self'",
    },
  });
}
