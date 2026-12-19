import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { ADMIN_COOKIE, isValidAdminSession } from "@/lib/adminAuth";
import {
  DESIGN_GROUPS,
  FALLBACK_STYLE,
  MAX_STYLE_LENGTH,
  designInGroup,
  isValidStyleName,
  normalizeStyleName,
  stylesFor,
  type DesignGroup,
} from "@/lib/designCatalog";
import { readDesignCatalog, readStyleLists, writeDesignCatalog, writeStyleLists } from "@/lib/designCatalogStore";

const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

async function requireAdmin() {
  const cookieStore = await cookies();
  if (!isValidAdminSession(cookieStore.get(ADMIN_COOKIE)?.value)) {
    return NextResponse.json({ error: "Admin login required" }, { status: 401 });
  }
  return null;
}

const parseGroup = (value: unknown): DesignGroup | null =>
  DESIGN_GROUPS.find((group) => group === value) ?? null;

const fail = (error: unknown, fallback: string) => {
  console.error(fallback, error);
  return NextResponse.json({ error: error instanceof Error ? error.message : fallback }, { status: 500 });
};

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    return NextResponse.json({ styles: await readStyleLists() }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return fail(error, "Design styles are unavailable");
  }
}

// Style ka naam badlo: us category ke sabhi designs ka style bhi badal jata hai
export async function PATCH(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let body: { group?: unknown; from?: unknown; to?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const group = parseGroup(body.group);
  const from = String(body.from ?? "");
  const to = normalizeStyleName(String(body.to ?? ""));
  if (!group) return NextResponse.json({ error: "Choose a valid category" }, { status: 400 });
  if (!isValidStyleName(to)) {
    return NextResponse.json({ error: `Design style must be 1-${MAX_STYLE_LENGTH} characters (letters, numbers, spaces, - & ' .)` }, { status: 400 });
  }

  try {
    const [designs, stored] = await Promise.all([readDesignCatalog(), readStyleLists()]);
    const list = stylesFor(group, designs, stored);
    const current = list.find((style) => same(style, from));
    if (!current) return NextResponse.json({ error: "Style not found" }, { status: 404 });
    if (!same(current, to) && list.some((style) => same(style, to))) {
      return NextResponse.json({ error: `"${to}" style already exists in this category` }, { status: 409 });
    }

    const nextDesigns = designs.map((design) =>
      designInGroup(design, group) && same(design.category, current) ? { ...design, category: to } : design,
    );
    const renamed = nextDesigns.filter((design, index) => design !== designs[index]).length;
    const nextStored = { ...stored, [group]: list.map((style) => (style === current ? to : style)) };

    if (renamed > 0) await writeDesignCatalog(nextDesigns);
    await writeStyleLists(nextStored);
    return NextResponse.json({ styles: nextStored, renamed });
  } catch (error) {
    return fail(error, "Style could not be renamed");
  }
}

// Style delete karo: us style ke designs "Custom" me chale jate hain
export async function DELETE(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let body: { group?: unknown; style?: unknown };
  try {
    body = await request.json() as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const group = parseGroup(body.group);
  const style = String(body.style ?? "");
  if (!group) return NextResponse.json({ error: "Choose a valid category" }, { status: 400 });
  if (same(style, FALLBACK_STYLE)) {
    return NextResponse.json({ error: `The "${FALLBACK_STYLE}" style is the fallback and cannot be deleted` }, { status: 400 });
  }

  try {
    const [designs, stored] = await Promise.all([readDesignCatalog(), readStyleLists()]);
    const list = stylesFor(group, designs, stored);
    const current = list.find((item) => same(item, style));
    if (!current) return NextResponse.json({ error: "Style not found" }, { status: 404 });

    const nextList = list.filter((item) => item !== current);
    const fallback = nextList.find((item) => same(item, FALLBACK_STYLE)) ?? FALLBACK_STYLE;
    if (!nextList.includes(fallback)) nextList.push(fallback);

    const nextDesigns = designs.map((design) =>
      designInGroup(design, group) && same(design.category, current) ? { ...design, category: fallback } : design,
    );
    const moved = nextDesigns.filter((design, index) => design !== designs[index]).length;
    const nextStored = { ...stored, [group]: nextList };

    if (moved > 0) await writeDesignCatalog(nextDesigns);
    await writeStyleLists(nextStored);
    return NextResponse.json({ styles: nextStored, moved, fallback });
  } catch (error) {
    return fail(error, "Style could not be deleted");
  }
}