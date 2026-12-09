import { getCurrentUser } from "@/server/auth/session";
import { rateLimit } from "@/server/rate-limit";
import { AppError } from "@/server/errors";
import { MAX_BYTES, newKey, sniff, storage, type UploadKind } from "@/lib/integrations/storage";

const FOLDERS = ["products", "stores", "reviews", "chat", "pod", "posts", "returns", "docs", "avatars", "live"] as const;

/**
 * Authenticated multipart upload: field "file", field "folder".
 * Validates size and real content type (magic bytes); returns { url }.
 */
export async function POST(req: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: "Please sign in." }, { status: 401 });
  const origin = req.headers.get("origin");
  if (origin && process.env.APP_URL && new URL(origin).host !== new URL(process.env.APP_URL).host && new URL(origin).host !== req.headers.get("host"))
    return Response.json({ error: "Bad origin" }, { status: 403 });

  try {
    await rateLimit("upload", user.id, 60, 600);
  } catch (e) {
    if (e instanceof AppError) return Response.json({ error: e.message }, { status: 429 });
    throw e;
  }

  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  const folder = String(form?.get("folder") ?? "");
  const accept = String(form?.get("accept") ?? "image") as UploadKind | "media";
  if (!(file instanceof File)) return Response.json({ error: "No file uploaded." }, { status: 400 });
  if (!FOLDERS.includes(folder as (typeof FOLDERS)[number])) return Response.json({ error: "Invalid folder." }, { status: 400 });

  const buf = Buffer.from(await file.arrayBuffer());
  const sig = sniff(buf);
  if (!sig) return Response.json({ error: "Unsupported file type. Use JPG, PNG, WebP, GIF, MP4/WebM or PDF." }, { status: 415 });
  // "document" fields also take photos (people often photograph IDs & permits).
  const allowed = accept === "media" ? ["image", "video"] : accept === "document" ? ["document", "image"] : [accept];
  if (!allowed.includes(sig.kind)) return Response.json({ error: `Please upload ${allowed.join(" or ")} files.` }, { status: 415 });
  if (buf.length > MAX_BYTES[sig.kind]) return Response.json({ error: `File too large (max ${MAX_BYTES[sig.kind] / 1024 / 1024} MB).` }, { status: 413 });

  const url = await storage().put(newKey(`${folder}/${user.id}`, sig.ext), buf, sig.mime);
  return Response.json({ url, kind: sig.kind });
}
