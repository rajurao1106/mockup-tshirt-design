import { readLocalFile } from "@/lib/files";

// Sirf local development ke liye (production mein images Vercel Blob se aati hain)
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  const file = await readLocalFile((await params).name);
  if (!file) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(file.bytes), { headers: { "Content-Type": file.type, "Cache-Control": "public, max-age=31536000, immutable" } });
}