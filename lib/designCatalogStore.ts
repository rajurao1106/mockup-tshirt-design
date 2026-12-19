import { get, put } from "@vercel/blob";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { DESIGN_GROUPS, type CatalogDesign, type StyleLists } from "./designCatalog";

const CATALOG_BLOB_PATH = "catalog/designs.json";

function usesBlobStorage() {
  return process.env.VERCEL === "1"
    || Boolean(process.env.BLOB_READ_WRITE_TOKEN);
}

function ensureBlobCredentials() {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    throw new Error("Set BLOB_READ_WRITE_TOKEN after connecting a Vercel Blob store to this project");
  }
}

function parseCatalog(content: string): CatalogDesign[] {
  const designs: unknown = JSON.parse(content);
  if (!Array.isArray(designs)) throw new Error("Design catalog must be a JSON array");
  return designs as CatalogDesign[];
}

async function readLocalCatalog() {
  const file = path.join(process.cwd(), "data", "designs.json");
  return parseCatalog(await readFile(file, "utf8"));
}

export async function readDesignCatalog(): Promise<CatalogDesign[]> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) return readLocalCatalog();

  const blob = await get(CATALOG_BLOB_PATH, { access: "public" });
  if (!blob || blob.statusCode !== 200 || !blob.stream) return readLocalCatalog();

  return parseCatalog(await new Response(blob.stream).text());
}

export async function writeDesignCatalog(designs: CatalogDesign[]): Promise<void> {
  const content = JSON.stringify(designs, null, 2);
  if (!usesBlobStorage()) {
    const file = path.join(process.cwd(), "data", "designs.json");
    await writeFile(file, content, "utf8");
    return;
  }

  ensureBlobCredentials();
  await put(CATALOG_BLOB_PATH, content, {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
    contentType: "application/json",
  });
}

// ---------------------------------------------------------------- design style lists
const STYLES_BLOB_PATH = "catalog/styles.json";

function parseStyleLists(content: string): StyleLists {
  const raw: unknown = JSON.parse(content);
  const lists: StyleLists = {};
  if (!raw || typeof raw !== "object") return lists;
  for (const group of DESIGN_GROUPS) {
    const value = (raw as Record<string, unknown>)[group];
    if (Array.isArray(value)) lists[group] = value.filter((item): item is string => typeof item === "string");
  }
  return lists;
}

export async function readStyleLists(): Promise<StyleLists> {
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    try {
      return parseStyleLists(await readFile(path.join(process.cwd(), "data", "styles.json"), "utf8"));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") return {};
      throw error;
    }
  }
  const blob = await get(STYLES_BLOB_PATH, { access: "public" });
  if (!blob || blob.statusCode !== 200 || !blob.stream) return {};
  return parseStyleLists(await new Response(blob.stream).text());
}

export async function writeStyleLists(lists: StyleLists): Promise<void> {
  const content = JSON.stringify(lists, null, 2);
  if (!usesBlobStorage()) {
    await writeFile(path.join(process.cwd(), "data", "styles.json"), content, "utf8");
    return;
  }
  ensureBlobCredentials();
  await put(STYLES_BLOB_PATH, content, {
    access: "public",
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
    contentType: "application/json",
  });
}