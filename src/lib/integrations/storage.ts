import "server-only";
import { randomBytes } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";

/**
 * File storage abstraction. "local" (dev) writes under ./.data/uploads and is served by
 * /files/[...key]; "s3" works with any S3-compatible store (AWS S3, Cloudflare R2, DO Spaces).
 * Keys are always server-generated — user input never becomes a path.
 */
export interface StorageDriver {
  put(key: string, body: Buffer, contentType: string): Promise<string>; // returns public URL
  remove(key: string): Promise<void>;
}

const LOCAL_ROOT = path.resolve(process.cwd(), ".data/uploads");

const localDriver: StorageDriver = {
  async put(key, body) {
    const full = path.join(LOCAL_ROOT, key);
    if (!full.startsWith(LOCAL_ROOT)) throw new Error("Invalid key");
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, body);
    return `/files/${key}`;
  },
  async remove(key) {
    const full = path.join(LOCAL_ROOT, key);
    if (full.startsWith(LOCAL_ROOT)) await fs.rm(full, { force: true });
  },
};

let s3: S3Client | undefined;
const s3Driver: StorageDriver = {
  async put(key, body, contentType) {
    s3 ??= new S3Client({
      region: process.env.S3_REGION || "auto",
      endpoint: process.env.S3_ENDPOINT || undefined,
      credentials: { accessKeyId: process.env.S3_ACCESS_KEY_ID!, secretAccessKey: process.env.S3_SECRET_ACCESS_KEY! },
    });
    await s3.send(new PutObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: key, Body: body, ContentType: contentType, CacheControl: "public, max-age=31536000, immutable" }));
    return `${process.env.S3_PUBLIC_URL!.replace(/\/$/, "")}/${key}`;
  },
  async remove(key) {
    await s3?.send(new DeleteObjectCommand({ Bucket: process.env.S3_BUCKET!, Key: key }));
  },
};

export function storage(): StorageDriver {
  return process.env.STORAGE_DRIVER === "s3" ? s3Driver : localDriver;
}

export async function readLocalFile(key: string) {
  const full = path.join(LOCAL_ROOT, key);
  if (!full.startsWith(LOCAL_ROOT + path.sep)) return null;
  try {
    return await fs.readFile(full);
  } catch {
    return null;
  }
}

// ── Validation ─────────────────────────────────────────────────────

export type UploadKind = "image" | "video" | "document";

const SIGNATURES: { mime: string; ext: string; kind: UploadKind; test: (b: Buffer) => boolean }[] = [
  { mime: "image/jpeg", ext: "jpg", kind: "image", test: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
  { mime: "image/png", ext: "png", kind: "image", test: (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) },
  { mime: "image/webp", ext: "webp", kind: "image", test: (b) => b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP" },
  { mime: "image/gif", ext: "gif", kind: "image", test: (b) => b.subarray(0, 4).toString() === "GIF8" },
  { mime: "video/mp4", ext: "mp4", kind: "video", test: (b) => b.subarray(4, 8).toString() === "ftyp" },
  { mime: "video/webm", ext: "webm", kind: "video", test: (b) => b[0] === 0x1a && b[1] === 0x45 && b[2] === 0xdf && b[3] === 0xa3 },
  { mime: "application/pdf", ext: "pdf", kind: "document", test: (b) => b.subarray(0, 5).toString() === "%PDF-" },
];

export const MAX_BYTES: Record<UploadKind, number> = { image: 5 * 1024 * 1024, video: 50 * 1024 * 1024, document: 10 * 1024 * 1024 };

/** Sniff real content type from magic bytes (never trust the client's Content-Type). */
export function sniff(buf: Buffer) {
  return SIGNATURES.find((s) => s.test(buf)) ?? null;
}

export function newKey(folder: string, ext: string) {
  const d = new Date();
  return `${folder}/${d.getUTCFullYear()}/${String(d.getUTCMonth() + 1).padStart(2, "0")}/${randomBytes(16).toString("hex")}.${ext}`;
}

export const MIME_BY_EXT: Record<string, string> = Object.fromEntries(SIGNATURES.map((s) => [s.ext, s.mime]));
