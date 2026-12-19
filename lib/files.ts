import { put } from "@vercel/blob";
import { randomBytes } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Images: Vercel Blob (production) ya local .data/uploads (sirf development).
// URL mein random suffix hota hai, isliye link kisi ko anumaan se nahi mil sakta.
const MAX_BYTES = 1_500_000;
const TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };
const UPLOADS = path.join(process.cwd(), ".data", "uploads");

export async function saveDataUrl(dataUrl: unknown, folder: string): Promise<string> {
  if (typeof dataUrl !== "string") throw new Error("Invalid image.");
  const match = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
  if (!match) throw new Error("Only JPG, PNG or WebP images are allowed.");
  const bytes = Buffer.from(match[2], "base64");
  if (bytes.length < 1 || bytes.length > MAX_BYTES) throw new Error("Image is too large (max 1.5 MB).");
  const ext = TYPES[match[1]];

  if (process.env.BLOB_READ_WRITE_TOKEN) {
    const blob = await put(`idcard/${folder}/file.${ext}`, bytes, { access: "public", addRandomSuffix: true, contentType: match[1] });
    return blob.url;
  }
  if (process.env.NODE_ENV === "production") throw new Error("Storage is not configured: set BLOB_READ_WRITE_TOKEN.");
  const name = `${randomBytes(12).toString("hex")}.${ext}`;
  await mkdir(UPLOADS, { recursive: true });
  await writeFile(path.join(UPLOADS, name), bytes);
  return `/api/files/${name}`;
}

export async function readLocalFile(name: string) {
  if (!/^[a-f0-9]{24}\.(jpg|png|webp)$/.test(name)) return null;
  try {
    const type = name.endsWith("png") ? "image/png" : name.endsWith("webp") ? "image/webp" : "image/jpeg";
    return { bytes: await readFile(path.join(UPLOADS, name)), type };
  } catch {
    return null;
  }
}