import { createHash } from "node:crypto";

export function cloudinaryConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME && process.env.CLOUDINARY_API_KEY && process.env.CLOUDINARY_API_SECRET);
}

// signed upload: API secret sirf server par rehta hai
export async function uploadDesignImage(file: File) {
  const folder = "mockwear/designs";
  const timestamp = String(Math.floor(Date.now() / 1000));
  const signature = createHash("sha1")
    .update(`folder=${folder}&timestamp=${timestamp}${process.env.CLOUDINARY_API_SECRET}`)
    .digest("hex");
  const form = new FormData();
  form.append("file", file, file.name);
  form.append("folder", folder);
  form.append("timestamp", timestamp);
  form.append("api_key", process.env.CLOUDINARY_API_KEY!);
  form.append("signature", signature);
  const cloud = encodeURIComponent(process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME!);
  const res = await fetch(`https://api.cloudinary.com/v1_1/${cloud}/image/upload`, { method: "POST", body: form, cache: "no-store" });
  const result = (await res.json()) as { secure_url?: string; error?: { message?: string } };
  return res.ok && result.secure_url
    ? { url: result.secure_url }
    : { error: result.error?.message ?? "Cloudinary image upload failed" };
}