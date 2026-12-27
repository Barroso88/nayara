import { decryptBytes } from "@/lib/crypto";
import { readFile } from "@/lib/records";
import { currentUser, requireUser } from "@/lib/session";

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await currentUser())) return new Response("Não autorizado", { status: 401 });
  const { db, user, profile } = await requireUser();
  const { id } = await params;
  const headers = {
    "Cache-Control": "private, no-store",
    "X-Content-Type-Options": "nosniff",
    // Stored files are only ever PDF or raster images; nothing in them may run.
    "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'self'",
  };
  if (id === "foto") {
    if (!profile.photo || !profile.photoType) return new Response("Não encontrado", { status: 404 });
    return new Response(new Uint8Array(profile.photo), { headers: { ...headers, "Content-Type": profile.photoType } });
  }
  const file = await readFile(db, user.id, id);
  if (!file) return new Response("Não encontrado", { status: 404 });
  const mode = new URL(request.url).searchParams.has("descarregar") ? "attachment" : "inline";
  return new Response(new Uint8Array(decryptBytes(file.data)), {
    headers: {
      ...headers,
      "Content-Type": file.doc.mimeType,
      "Content-Disposition": `${mode}; filename*=UTF-8''${encodeURIComponent(file.doc.fileName)}`,
    },
  });
}
