import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";

// 2 din ka demo session. Cookie signed hoti hai, aur mobile number server par "used" mark hota hai,
// taaki cookie delete karke ya dobara naam daal kar demo baar baar na chalaya ja sake.
export const DEMO_COOKIE = "mockup_demo";
export const DEMO_DURATION_MS =
  (process.env.NODE_ENV === "production" ? 2 : 365) * 24 * 60 * 60 * 1000;
export const DEMO_COOKIE_MAX_AGE = 60 * 60 * 24 * 365; // expiry ke baad bhi cookie rakhte hain, taaki "already used" pata chale

export type DemoLead = { name: string; mobile: string; startedAt: number; expiresAt: number };
export type DemoState =
  | { status: "none" }
  | { status: "active"; name: string; mobile: string; expiresAt: number }
  | { status: "expired"; name: string; mobile: string; expiresAt: number };

/* ------------------------------------------------------------ signed cookie */
function secret() {
  const value = process.env.DEMO_SESSION_SECRET || process.env.ADMIN_SESSION_SECRET;
  if (value) return value;
  if (process.env.NODE_ENV !== "production") return "mockwear-local-demo-session-secret";
  throw new Error("DEMO_SESSION_SECRET (or ADMIN_SESSION_SECRET) must be configured in production");
}

function sign(payload: string) {
  return createHmac("sha256", secret()).update(`demo:${payload}`).digest("base64url");
}

export function createDemoCookie(lead: DemoLead) {
  const payload = Buffer.from(JSON.stringify({ n: lead.name, m: lead.mobile, s: lead.startedAt, e: lead.expiresAt })).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

export function readDemoCookie(value: string | undefined | null, now = Date.now()): DemoState {
  if (!value) return { status: "none" };
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra) return { status: "none" };
  try {
    const expected = Buffer.from(sign(payload));
    const given = Buffer.from(signature);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return { status: "none" };
    const data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as { n?: unknown; m?: unknown; e?: unknown };
    if (typeof data.n !== "string" || typeof data.m !== "string" || typeof data.e !== "number") return { status: "none" };
    const base = { name: data.n, mobile: data.m, expiresAt: data.e };
    return data.e > now ? { status: "active", ...base } : { status: "expired", ...base };
  } catch {
    return { status: "none" };
  }
}

export function demoFromCookieHeader(header: string | null) {
  const match = header?.split(";").map((part) => part.trim()).find((part) => part.startsWith(`${DEMO_COOKIE}=`));
  return readDemoCookie(match ? match.slice(DEMO_COOKIE.length + 1) : undefined);
}

/* ------------------------------------------------------------- input rules */
export function cleanName(input: unknown) {
  if (typeof input !== "string") return null;
  const name = input.replace(/\s+/g, " ").trim();
  return name.length >= 2 && name.length <= 60 ? name : null;
}

// Indian mobile: 10 digit, 6-9 se shuru. +91 / 91 / 0 prefix hata diya jaata hai.
export function cleanMobile(input: unknown) {
  if (typeof input !== "string") return null;
  let digits = input.replace(/\D/g, "");
  if (digits.length === 12 && digits.startsWith("91")) digits = digits.slice(2);
  else if (digits.length === 11 && digits.startsWith("0")) digits = digits.slice(1);
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

/* ------------------------------------------------------------- lead storage */
// Upstash Redis set ho to wahi (sab servers par ek jaisa); warna local file; warna memory.
const memory = new Map<string, DemoLead>();
let queue: Promise<unknown> = Promise.resolve();
const LOCAL_FILE = path.join(process.cwd(), ".data", "demo-leads.json");

async function upstash(commands: unknown[][]) {
  const url = process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN;
  if (!url || !token) return null;
  const res = await fetch(`${url}/pipeline`, { method: "POST", headers: { Authorization: `Bearer ${token}` }, body: JSON.stringify(commands), cache: "no-store" });
  if (!res.ok) throw new Error(`Upstash ${res.status}`);
  return (await res.json()) as { result: unknown }[];
}

async function readLocal(): Promise<Record<string, DemoLead>> {
  try {
    return JSON.parse(await readFile(LOCAL_FILE, "utf8")) as Record<string, DemoLead>;
  } catch {
    return Object.fromEntries(memory);
  }
}

async function writeLocal(leads: Record<string, DemoLead>) {
  for (const [k, v] of Object.entries(leads)) memory.set(k, v);
  try {
    await mkdir(path.dirname(LOCAL_FILE), { recursive: true });
    await writeFile(LOCAL_FILE, JSON.stringify(leads, null, 2), "utf8");
  } catch {
    if (process.env.VERCEL) console.warn("Demo leads are only kept in memory. Set UPSTASH_REDIS_REST_URL/TOKEN so used numbers persist.");
  }
}

// Sirf local testing: saved numbers (file + memory dono) saaf
export async function resetLocalDemoLeads() {
  memory.clear();
  await rm(LOCAL_FILE, { force: true });
}

// Naya mobile ho to lead bana deta hai (created: true); purana ho to pehle wali lead wapas deta hai.
export function claimDemoLead(name: string, mobile: string): Promise<{ lead: DemoLead; created: boolean }> {
  const run = async () => {
    const now = Date.now();
    const fresh: DemoLead = { name, mobile, startedAt: now, expiresAt: now + DEMO_DURATION_MS };
    const key = `demo:lead:${mobile}`;
    const remote = await upstash([["SET", key, JSON.stringify(fresh), "NX"], ["GET", key]]).catch((error) => {
      console.error("Demo lead store unavailable, using fallback", error);
      return null;
    });
    if (remote) {
      const created = remote[0]?.result === "OK";
      if (created) await upstash([["RPUSH", "demo:leads", JSON.stringify(fresh)]]).catch(() => undefined);
      const stored = typeof remote[1]?.result === "string" ? (JSON.parse(remote[1].result) as DemoLead) : fresh;
      return { lead: stored, created };
    }
    const leads = await readLocal();
    if (leads[mobile]) return { lead: leads[mobile], created: false };
    leads[mobile] = fresh;
    await writeLocal(leads);
    return { lead: fresh, created: true };
  };
  const result = queue.then(run, run);
  queue = result.catch(() => undefined);
  return result;
}