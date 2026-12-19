import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

// Chhota key-value store: Upstash Redis (production) ya local file (sirf development).
// Production mein Upstash na ho to saaf error deta hai, taaki orders chupchaap gum na ho jayein.
type Cmd = (string | number)[];
type LocalDb = { kv: Record<string, string>; h: Record<string, Record<string, string>>; s: Record<string, string[]> };

const FILE = path.join(process.cwd(), ".data", "store.json");
let queue: Promise<unknown> = Promise.resolve();

// Vercel ka Upstash integration KV_REST_API_* naam se variables banata hai; dono naam chalte hain
const REDIS_URL = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
const REDIS_TOKEN = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
const redisConfigured = () => Boolean(REDIS_URL && REDIS_TOKEN);

async function redis(commands: Cmd[]) {
  const res = await fetch(`${REDIS_URL}/pipeline`, {
    method: "POST",
    headers: { Authorization: `Bearer ${REDIS_TOKEN}` },
    body: JSON.stringify(commands),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Upstash ${res.status}`);
  const out = (await res.json()) as { result?: unknown; error?: string }[];
  const failed = out.find((o) => o.error);
  if (failed) throw new Error(`Upstash: ${failed.error}`);
  return out.map((o) => o.result);
}

function assertStorage() {
  if (!redisConfigured() && process.env.NODE_ENV === "production") {
    throw new Error("Storage is not configured: set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN (or KV_REST_API_URL and KV_REST_API_TOKEN).");
  }
}

async function withLocal<T>(fn: (db: LocalDb) => T | Promise<T>, write = false): Promise<T> {
  const run = async () => {
    let db: LocalDb = { kv: {}, h: {}, s: {} };
    try { db = JSON.parse(await readFile(FILE, "utf8")) as LocalDb; } catch {}
    const result = await fn(db);
    if (write) {
      await mkdir(path.dirname(FILE), { recursive: true });
      await writeFile(FILE, JSON.stringify(db), "utf8");
    }
    return result;
  };
  const next = queue.then(run, run);
  queue = next.catch(() => undefined);
  return next;
}

const parse = <T,>(value: unknown) => (typeof value === "string" ? (JSON.parse(value) as T) : null);

export async function getMany<T>(keys: string[]): Promise<(T | null)[]> {
  assertStorage();
  if (!keys.length) return [];
  if (redisConfigured()) return (await redis(keys.map((k) => ["GET", k]))).map((v) => parse<T>(v));
  return withLocal((db) => keys.map((k) => parse<T>(db.kv[k])));
}
export const getJSON = async <T,>(key: string) => (await getMany<T>([key]))[0];

export async function setJSON(key: string, value: unknown) {
  assertStorage();
  const json = JSON.stringify(value);
  if (redisConfigured()) { await redis([["SET", key, json]]); return; }
  await withLocal((db) => { db.kv[key] = json; }, true);
}

export async function hSet(key: string, field: string, value: unknown) {
  assertStorage();
  const json = JSON.stringify(value);
  if (redisConfigured()) { await redis([["HSET", key, field, json]]); return; }
  await withLocal((db) => { (db.h[key] ??= {})[field] = json; }, true);
}

export async function hDel(key: string, field: string) {
  assertStorage();
  if (redisConfigured()) { await redis([["HDEL", key, field]]); return; }
  await withLocal((db) => { delete db.h[key]?.[field]; }, true);
}

export async function hGet<T>(key: string, field: string): Promise<T | null> {
  assertStorage();
  if (redisConfigured()) return parse<T>((await redis([["HGET", key, field]]))[0]);
  return withLocal((db) => parse<T>(db.h[key]?.[field]));
}

export async function hGetAll<T>(key: string): Promise<T[]> {
  assertStorage();
  if (redisConfigured()) {
    const flat = ((await redis([["HGETALL", key]]))[0] as string[] | null) ?? [];
    const out: T[] = [];
    for (let i = 1; i < flat.length; i += 2) out.push(JSON.parse(flat[i]) as T);
    return out;
  }
  return withLocal((db) => Object.values(db.h[key] ?? {}).map((v) => JSON.parse(v) as T));
}

export async function sAdd(key: string, member: string) {
  assertStorage();
  if (redisConfigured()) { await redis([["SADD", key, member]]); return; }
  await withLocal((db) => { const set = (db.s[key] ??= []); if (!set.includes(member)) set.push(member); }, true);
}

export async function sMembers(key: string): Promise<string[]> {
  assertStorage();
  if (redisConfigured()) return ((await redis([["SMEMBERS", key]]))[0] as string[] | null) ?? [];
  return withLocal((db) => [...(db.s[key] ?? [])]);
}