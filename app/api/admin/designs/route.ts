import { randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_COOKIE, isValidAdminSession } from "@/lib/adminAuth";
import {
  MAX_STYLE_LENGTH,
  MAX_TITLE_LENGTH,
  canonicalStyle,
  DEFAULT_STYLES,
  designGroupOf,
  isValidStyleName,
  nextDesignTitle,
  normalizeStyleName,
  stylesFor,
  type CatalogDesign,
  type DesignGroup,
  type StyleLists,
} from "@/lib/designCatalog";
import { readDesignCatalog, readStyleLists, writeDesignCatalog, writeStyleLists } from "@/lib/designCatalogStore";

// Admin ki saved style lists; padh na paye to khali maano (defaults chalenge)
const loadStyles = () => readStyleLists().catch((): StyleLists => ({}));

// Naya style design ke saath save hota hai, taaki design delete hone par bhi list me rahe
async function rememberStyle(group: DesignGroup, designs: CatalogDesign[]) {
  try {
    const stored = await readStyleLists();
    const base = stored[group] ?? DEFAULT_STYLES[group];
    const next = stylesFor(group, designs, stored);
    if (next.length === base.length && next.every((style, index) => style === base[index])) return;
    await writeStyleLists({ ...stored, [group]: next });
  } catch (error) {
    console.error("Could not remember the design style", error);
  }
}
import { cloudinaryConfigured, uploadDesignImage } from "@/lib/cloudinary";

export async function POST(request: Request) {
  const cookieStore = await cookies();
  if (!isValidAdminSession(cookieStore.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  }

  if (!cloudinaryConfigured()) {
    return NextResponse.json({ error: "Cloudinary cloud name, API key and API secret must be configured" }, { status: 503 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid upload form" }, { status: 400 });
  }
  const file = form.get("file");
  const title = String(form.get("title") ?? "").trim();
  const titleBase = String(form.get("titleBase") ?? "").trim().slice(0, 50);
  const category = normalizeStyleName(String(form.get("category") ?? ""));
  const product = String(form.get("product") ?? "");
  if (!/^(idcard|lanyard|(tshirt|flex)-[a-z0-9-]+)$/.test(product)) {
    return NextResponse.json({ error: "Choose a product" }, { status: 400 });
  }
  const popular = form.get("popular") === "true";

  if (!(file instanceof File) || !["image/png", "image/jpeg", "image/webp"].includes(file.type)) {
    return NextResponse.json({ error: "Upload a PNG, JPG, or WebP image" }, { status: 400 });
  }
  if (file.size < 1 || file.size > 5 * 1024 * 1024) {
    return NextResponse.json({ error: "Image size must be under 5 MB" }, { status: 400 });
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return NextResponse.json({ error: `Design name can be at most ${MAX_TITLE_LENGTH} characters` }, { status: 400 });
  }
  if (!title && !titleBase) {
    return NextResponse.json({ error: "Enter a design name" }, { status: 400 });
  }
  if (!isValidStyleName(category)) {
    return NextResponse.json({ error: `Design style must be 1-${MAX_STYLE_LENGTH} characters (letters, numbers, spaces, - & ' .)` }, { status: 400 });
  }

  let current: CatalogDesign[];
  try {
    current = await readDesignCatalog();
  } catch (error) {
    console.error("Could not read the design catalog before upload", error);
    const message = error instanceof Error ? error.message : "Design catalog is unavailable";
    return NextResponse.json({ error: message }, { status: 503 });
  }

  const uploaded = await uploadDesignImage(file);
  if (!uploaded.url) {
    return NextResponse.json({ error: uploaded.error }, { status: 502 });
  }

  const design: CatalogDesign = {
    id: randomUUID(),
    title: title || nextDesignTitle(titleBase, product, current),
    category: canonicalStyle(designGroupOf(product), category, current, await loadStyles()),
    product,
    imageUrl: uploaded.url,
    popular,
    createdAt: new Date().toISOString(),
  };

  try {
    await writeDesignCatalog([design, ...current]);
    await rememberStyle(designGroupOf(product), [design, ...current]);
  } catch (error) {
    console.error("Could not save uploaded design metadata", error);
    const message = error instanceof Error ? error.message : "catalog could not be saved";
    return NextResponse.json({ error: `Image uploaded, but ${message}` }, { status: 500 });
  }

  return NextResponse.json({ design }, { status: 201 });
}

export async function PATCH(request: Request) {
  const cookieStore = await cookies();
  if (!isValidAdminSession(cookieStore.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid edit form" }, { status: 400 });
  }

  const id = String(form.get("id") ?? "");
  const title = String(form.get("title") ?? "").trim();
  const titleBase = String(form.get("titleBase") ?? "").trim().slice(0, 50);
  const category = normalizeStyleName(String(form.get("category") ?? ""));
  const product = String(form.get("product") ?? "");
  if (!/^(idcard|lanyard|(tshirt|flex)-[a-z0-9-]+)$/.test(product)) {
    return NextResponse.json({ error: "Choose a product" }, { status: 400 });
  }
  const popular = form.get("popular");
  const file = form.get("file");

  if (!id) {
    return NextResponse.json({ error: "Design ID is required" }, { status: 400 });
  }
  if (title.length > MAX_TITLE_LENGTH) {
    return NextResponse.json({ error: `Design name can be at most ${MAX_TITLE_LENGTH} characters` }, { status: 400 });
  }
  if (!isValidStyleName(category)) {
    return NextResponse.json({ error: `Design style must be 1-${MAX_STYLE_LENGTH} characters (letters, numbers, spaces, - & ' .)` }, { status: 400 });
  }
  if (popular !== "true" && popular !== "false") {
    return NextResponse.json({ error: "Choose whether the design is popular" }, { status: 400 });
  }
  if (file !== null && (!(file instanceof File) || !["image/png", "image/jpeg", "image/webp"].includes(file.type))) {
    return NextResponse.json({ error: "Upload a PNG, JPG, or WebP image" }, { status: 400 });
  }
  if (file instanceof File && (file.size < 1 || file.size > 5 * 1024 * 1024)) {
    return NextResponse.json({ error: "Image size must be under 5 MB" }, { status: 400 });
  }

  let current: CatalogDesign[];
  try {
    current = await readDesignCatalog();
  } catch (error) {
    console.error("Could not read the design catalog for editing", error);
    const message = error instanceof Error ? error.message : "Design catalog is unavailable";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  const index = current.findIndex((design) => design.id === id);
  if (index < 0) {
    return NextResponse.json({ error: "Design not found" }, { status: 404 });
  }

  let imageUrl: string | undefined;
  if (file instanceof File) {
    if (!cloudinaryConfigured()) {
      return NextResponse.json({ error: "Cloudinary cloud name, API key and API secret must be configured" }, { status: 503 });
    }

    const uploaded = await uploadDesignImage(file);
    if (!uploaded.url) {
      return NextResponse.json({ error: uploaded.error }, { status: 502 });
    }
    imageUrl = uploaded.url;
  }

  // naam khali ho: product wahi hai to purana naam rakho, nahi to naye product ke naam + serial se banao
  const existing = current[index];
  const finalTitle = title || (existing.product === product ? existing.title : (titleBase ? nextDesignTitle(titleBase, product, current, existing.id) : existing.title));

  const design: CatalogDesign = {
    ...existing,
    title: finalTitle,
    category: canonicalStyle(designGroupOf(product), category, current, await loadStyles()),
    product,
    popular: popular === "true",
    ...(imageUrl ? { imageUrl } : {}),
  };
  current[index] = design;

  try {
    await writeDesignCatalog(current);
    await rememberStyle(designGroupOf(product), current);
  } catch (error) {
    console.error("Could not save edited design metadata", error);
    const message = error instanceof Error ? error.message : "Design details could not be saved";
    return NextResponse.json(
      { error: file instanceof File ? `Image uploaded, but ${message}` : message },
      { status: 500 },
    );
  }

  return NextResponse.json({ design });
}

export async function DELETE(request: Request) {
  const cookieStore = await cookies();
  if (!isValidAdminSession(cookieStore.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  }

  let payload: { id?: unknown };
  try {
    payload = await request.json() as { id?: unknown };
  } catch {
    return NextResponse.json({ error: "Invalid delete request" }, { status: 400 });
  }
  const id = typeof payload?.id === "string" ? payload.id.trim() : "";
  if (!id) {
    return NextResponse.json({ error: "Design ID is required" }, { status: 400 });
  }

  let current: CatalogDesign[];
  try {
    current = await readDesignCatalog();
  } catch (error) {
    console.error("Could not read the design catalog for deletion", error);
    const message = error instanceof Error ? error.message : "Design catalog is unavailable";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  if (!current.some((design) => design.id === id)) {
    return NextResponse.json({ error: "Design not found" }, { status: 404 });
  }

  try {
    await writeDesignCatalog(current.filter((design) => design.id !== id));
  } catch (error) {
    console.error("Could not delete design metadata", error);
    const message = error instanceof Error ? error.message : "Design could not be removed from the customer library";
    return NextResponse.json({ error: message }, { status: 500 });
  }

  return NextResponse.json({ deletedId: id });
}