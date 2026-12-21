import { isSector } from "./sectorFields";
import { randomBytes } from "node:crypto";
import { getJSON, getMany, hDel, hGetAll, hSet, sAdd, sMembers, setJSON } from "./store";
import { saveDataUrl } from "./files";
import type { Extra } from "./orgRender";
import {
  BG_KINDS, DEFAULT_LAYOUT, DEFAULT_STYLE, FONT_STACKS, LAYOUT_LIMITS, PART_KEYS, PART_SCALE, STATUSES, type BgKind, type PartAdj, type PartKey, type CardStyle, type FontKey, type LogoLayout, type Order, type OrderStatus, type OrderSummary,
  type OrderWithStudents, type PublicOrder, type Shared, type StoredStudent,
} from "./idcardTypes";

const INDEX = "idcard:orders";
const orderKey = (id: string) => `idcard:order:${id}`;
const studentsKey = (id: string) => `idcard:order:${id}:students`;
const MAX_STUDENTS = 1000;

export class OrderError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

const text = (value: unknown, max: number) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const clamp = (value: unknown, [min, max]: readonly [number, number], fallback: number) => {
  const n = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  return Math.min(max, Math.max(min, Math.round(n)));
};

export const isOrderId = (id: unknown): id is string => typeof id === "string" && /^[A-Za-z0-9_-]{16,32}$/.test(id);

export function cleanLayout(input: unknown): LogoLayout {
  const v = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  return {
    x: clamp(v.x, v.o === "h" ? [80, 1505] : LAYOUT_LIMITS.x, DEFAULT_LAYOUT.x),
    y: clamp(v.y, LAYOUT_LIMITS.y, DEFAULT_LAYOUT.y),
    r: clamp(v.r, LAYOUT_LIMITS.r, DEFAULT_LAYOUT.r),
    ...cleanParts(v.parts),
    ...(v.o === "h" ? { o: "h" as const } : {}),
    ...(v.square === true ? { square: true } : {}),
    ...(v.noLogo === true ? { noLogo: true } : {}),
    ...(v.fixedSchool === true ? { fixedSchool: true } : {}),
    ...(isSector(v.sector) ? { sector: v.sector } : {}),
  };
}

function cleanParts(input: unknown): { parts?: Partial<Record<PartKey, PartAdj>> } {
  if (!input || typeof input !== "object") return {};
  const src = input as Record<string, unknown>;
  const parts: Partial<Record<PartKey, PartAdj>> = {};
  for (const key of PART_KEYS) {
    const p = src[key];
    if (!p || typeof p !== "object") continue;
    const v = p as Record<string, unknown>;
    const num = (n: unknown, min: number, max: number, fb: number) => (typeof n === "number" && Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : fb);
    const adj: PartAdj = { dx: Math.round(num(v.dx, -1000, 1000, 0)), dy: Math.round(num(v.dy, -1600, 1600, 0)), s: Math.round(num(v.s, PART_SCALE[0], PART_SCALE[1], 1) * 100) / 100 };
    if (typeof v.color === "string" && /^#[0-9a-fA-F]{6}$/.test(v.color)) adj.color = v.color;
    if (v.hidden === true) adj.hidden = true;
    if (v.locked === true) adj.locked = true;
    const rot = Math.round(num(v.rot, -180, 180, 0));
    if (rot) adj.rot = rot;
    if (typeof v.radius === "number" && Number.isFinite(v.radius)) adj.radius = Math.round(num(v.radius, 0, 100, 0));
    parts[key] = adj;
  }
  return Object.keys(parts).length ? { parts } : {};
}

const hex = (value: unknown, fallback: string) => (typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value : fallback);
const flag = (value: unknown, fallback: boolean) => (typeof value === "boolean" ? value : fallback);

export function cleanStyle(input: unknown): CardStyle {
  const v = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  const font = typeof v.font === "string" && v.font in FONT_STACKS ? (v.font as FontKey) : DEFAULT_STYLE.font;
  const scale = typeof v.headingScale === "number" && Number.isFinite(v.headingScale) ? Math.min(1.2, Math.max(0.6, v.headingScale)) : DEFAULT_STYLE.headingScale;
  const bg = typeof v.bg === "string" && (BG_KINDS as readonly string[]).includes(v.bg) ? (v.bg as BgKind) : "wave";
  const cardBg = hex(v.cardBg, "#ffffff");
  return {
    ...(bg !== "wave" ? { bg } : {}),
    ...(cardBg.toLowerCase() !== "#ffffff" ? { cardBg } : {}),
    primary: hex(v.primary, DEFAULT_STYLE.primary),
    secondary: hex(v.secondary, DEFAULT_STYLE.secondary),
    heading: hex(v.heading, DEFAULT_STYLE.heading),
    nameColor: hex(v.nameColor, DEFAULT_STYLE.nameColor),
    text: hex(v.text, DEFAULT_STYLE.text),
    font,
    bold: flag(v.bold, DEFAULT_STYLE.bold),
    italic: flag(v.italic, DEFAULT_STYLE.italic),
    uppercase: flag(v.uppercase, DEFAULT_STYLE.uppercase),
    headingScale: Math.round(scale * 100) / 100,
  };
}

export function cleanShared(input: unknown, fallback?: Shared): Shared {
  const v = (input && typeof input === "object" ? input : {}) as Record<string, unknown>;
  return {
    school: text(v.school, 80) || fallback?.school || "",
    place: text(v.place, 80) || fallback?.place || "",
    session: text(v.session, 20) || fallback?.session || "",
  };
}

const MAX_FIELDS = 20;

// Template ke customer-input fields ko saaf karta hai: pakki id, unique label, safe numbers
export function cleanFields(input: unknown): Extra[] {
  if (!Array.isArray(input)) return [];
  const ids = new Set<string>();
  const labels = new Set<string>();
  const out: Extra[] = [];
  for (const raw of input.slice(0, MAX_FIELDS)) {
    if (!raw || typeof raw !== "object") continue;
    const v = raw as Record<string, unknown>;
    const spec = v.input && typeof v.input === "object" ? (v.input as Record<string, unknown>) : null;
    if (!spec) continue;
    const id = typeof v.id === "string" && /^[A-Za-z0-9_-]{1,24}$/.test(v.id) ? v.id : "";
    const label = text(spec.label, 40);
    if (!id || !label || ids.has(id) || labels.has(label.toLowerCase())) continue;
    ids.add(id);
    labels.add(label.toLowerCase());
    const kind = spec.kind === "photo" ? "photo" : "text";
    const sample = text(spec.sample, 60);
    const base: Extra = {
      id,
      type: kind === "photo" ? "image" : "text",
      x: clamp(v.x, [-200, 1800], 0), y: clamp(v.y, [-200, 1800], 0),
      w: clamp(v.w, [20, 1585], 400), h: kind === "photo" ? clamp(v.h, [20, 1585], 400) : 0,
      input: { label, kind, scope: spec.scope === "school" ? "school" : "student", ...(spec.required === true ? { required: true } : {}), ...(sample ? { sample } : {}) },
    };
    if (kind === "photo") {
      base.kind = "photo";
      base.radius = clamp(v.radius, [0, 50], 0);
    } else {
      base.text = typeof v.text === "string" ? v.text.replace(/[\r\n]+/g, " ").slice(0, 60) : "";
      base.size = clamp(v.size, [14, 200], 40);
      base.color = hex(v.color, "#1b1d2e");
      base.bold = flag(v.bold, true);
      base.align = v.align === "center" || v.align === "right" ? v.align : "left";
    }
    out.push(base);
  }
  return out;
}

export async function createOrder(input: {
  label: unknown; owner: { name?: string; mobile?: string };
  background?: unknown; logo?: unknown; signature?: unknown; layout?: unknown; shared?: unknown; style?: unknown; fields?: unknown;
}): Promise<Order> {
  const id = randomBytes(16).toString("base64url");
  const now = Date.now();
  const [backgroundUrl, logoUrl, signatureUrl] = await Promise.all([
    input.background ? saveDataUrl(input.background, "template") : null,
    input.logo ? saveDataUrl(input.logo, "template") : null,
    input.signature ? saveDataUrl(input.signature, "template") : null,
  ]);
  const shared = cleanShared(input.shared, { school: "YOUR SCHOOL", place: "CITY, STATE", session: "2025-26" });
  const order: Order = {
    id,
    label: text(input.label, 80) || shared.school || "ID card order",
    ownerName: input.owner.name,
    ownerMobile: input.owner.mobile,
    createdAt: now,
    updatedAt: now,
    status: "awaiting",
    template: { backgroundUrl, logoUrl, signatureUrl, layout: cleanLayout(input.layout), style: cleanStyle(input.style), fields: cleanFields(input.fields) },
    common: { ...shared, logoUrl: null, signatureUrl: null, custom: {} },
  };
  await setJSON(orderKey(id), order);
  await sAdd(INDEX, id);
  return order;
}

export async function getOrder(id: string): Promise<Order | null> {
  return isOrderId(id) ? getJSON<Order>(orderKey(id)) : null;
}

export async function getOrderWithStudents(id: string): Promise<OrderWithStudents | null> {
  const order = await getOrder(id);
  if (!order) return null;
  const students = (await hGetAll<StoredStudent>(studentsKey(id))).sort((a, b) => a.updatedAt - b.updatedAt);
  return { ...order, students };
}

export const toPublic = ({ ownerName: _n, ownerMobile: _m, ...rest }: OrderWithStudents): PublicOrder => rest;

export async function listOrders(owner?: { mobile: string }): Promise<OrderSummary[]> {
  const ids = await sMembers(INDEX);
  const orders = (await getMany<Order>(ids.map(orderKey))).filter((o): o is Order => Boolean(o));
  const mine = owner ? orders.filter((o) => o.ownerMobile === owner.mobile) : orders;
  return Promise.all(mine.map(async ({ template: _t, common, ...o }) => ({
    ...o, school: common.school, studentCount: (await hGetAll(studentsKey(o.id))).length,
  }))).then((list) => list.sort((a, b) => b.createdAt - a.createdAt));
}

async function editableOrder(id: string) {
  const order = await getOrder(id);
  if (!order) throw new OrderError("This link is not valid.", 404);
  // Submit ke baad bhi printing shuru hone tak school edit kar sakta hai
  if (order.status === "printing" || order.status === "delivered") {
    throw new OrderError("Printing has started, so details can't be changed now. Please contact the printer.", 409);
  }
  return order;
}

export async function saveStudent(id: string, input: Record<string, unknown>, photoData: unknown, shared: unknown, customPhotos?: unknown, commonCustom?: unknown) {
  const order = await editableOrder(id);
  const sid = input.id;
  if (typeof sid !== "string" || !/^[A-Za-z0-9_-]{6,48}$/.test(sid)) throw new OrderError("Invalid student id.");
  const name = text(input.name, 80);
  if (!name) throw new OrderError("Student name is required.");

  const existing = (await hGetAll<StoredStudent>(studentsKey(id)));
  const previous = existing.find((s) => s.id === sid);
  if (!previous && existing.length >= MAX_STUDENTS) throw new OrderError(`Maximum ${MAX_STUDENTS} students per order.`);

  const photoUrl = photoData ? await saveDataUrl(photoData, id) : previous?.photoUrl ?? null;
  const signatureUrl = input.signature ? await saveDataUrl(input.signature, id) : previous?.signatureUrl ?? null;

  // Template ke "Each student" input fields: sirf wahi ids save hoti hain jo template mein hain (hatayi hui field apne aap gayab)
  const fields = order.template.fields ?? [];
  const given = (input.custom && typeof input.custom === "object" ? input.custom : {}) as Record<string, unknown>;
  const photos = (customPhotos && typeof customPhotos === "object" ? customPhotos : {}) as Record<string, unknown>;
  const custom: Record<string, string> = {};
  for (const f of fields) {
    const spec = f.input;
    if (!spec || spec.scope === "school") continue;
    let value = "";
    if (spec.kind === "photo") value = photos[f.id] ? await saveDataUrl(photos[f.id], id) : previous?.custom?.[f.id] ?? "";
    else value = text(given[f.id], 200);
    if (spec.required && !value) throw new OrderError(`${spec.label} is required.`);
    if (value) custom[f.id] = value;
  }
  // "School (once)" text fields school form ke saath aate hain (photo wale setCommonCustom se)
  if (commonCustom && typeof commonCustom === "object") {
    const incoming = commonCustom as Record<string, unknown>;
    const next = { ...order.common.custom };
    for (const f of fields) if (f.input?.scope === "school" && f.input.kind === "text" && f.id in incoming) next[f.id] = text(incoming[f.id], 200);
    order.common.custom = next;
  }

  const student: StoredStudent = {
    id: sid, name, photoUrl, signatureUrl, custom, updatedAt: Date.now(),
    className: text(input.className, 30), father: text(input.father, 80), mother: text(input.mother, 80),
    dob: text(input.dob, 20), mobile: text(input.mobile, 20), address: text(input.address, 200),
  };
  await hSet(studentsKey(id), sid, student);
  if (shared) {
    const fixed = order.template.layout.fixedSchool ? { school: order.common.school } : {};
    order.common = { ...order.common, ...cleanShared(shared, order.common), ...fixed };
  }
  if (order.status === "submitted") order.editedAfterSubmitAt = Date.now();
  order.updatedAt = Date.now();
  await setJSON(orderKey(id), order);
  return student;
}

export async function deleteStudent(id: string, sid: unknown) {
  const order = await editableOrder(id);
  if (typeof sid !== "string") throw new OrderError("Invalid student id.");
  await hDel(studentsKey(id), sid);
  if (order.status === "submitted") {
    order.editedAfterSubmitAt = order.updatedAt = Date.now();
    await setJSON(orderKey(id), order);
  }
}

export async function setCommonImage(id: string, kind: unknown, data: unknown) {
  const order = await editableOrder(id);
  if (kind !== "logo" && kind !== "signature") throw new OrderError("Invalid image type.");
  const url = await saveDataUrl(data, id);
  if (kind === "logo") order.common.logoUrl = url; else order.common.signatureUrl = url;
  if (order.status === "submitted") order.editedAfterSubmitAt = Date.now();
  order.updatedAt = Date.now();
  await setJSON(orderKey(id), order);
  return url;
}

export async function setCommonCustom(id: string, fieldId: unknown, value: unknown) {
  const order = await editableOrder(id);
  const field = (order.template.fields ?? []).find((f) => f.id === fieldId && f.input?.scope === "school");
  if (!field?.input) throw new OrderError("Invalid field.");
  let stored: string;
  if (field.input.kind === "photo") {
    if (!value) throw new OrderError(`${field.input.label} image is required.`);
    stored = await saveDataUrl(value, id);
  } else stored = text(value, 200);
  order.common.custom = { ...order.common.custom, [field.id]: stored };
  if (order.status === "submitted") order.editedAfterSubmitAt = Date.now();
  order.updatedAt = Date.now();
  await setJSON(orderKey(id), order);
  return stored;
}

export async function submitOrder(id: string) {
  const order = await editableOrder(id);
  if (order.status === "submitted") return;
  if (!(await hGetAll(studentsKey(id))).length) throw new OrderError("Add at least one student before submitting.");
  for (const f of order.template.fields ?? []) {
    if (f.input?.scope === "school" && f.input.required && !order.common.custom?.[f.id]) throw new OrderError(`${f.input.label} is required.`);
  }
  order.status = "submitted";
  order.submittedAt = order.updatedAt = Date.now();
  await setJSON(orderKey(id), order);
}

export async function setStatus(id: string, status: unknown) {
  const order = await getOrder(id);
  if (!order) throw new OrderError("Order not found.", 404);
  if (!STATUSES.includes(status as OrderStatus)) throw new OrderError("Invalid status.");
  order.status = status as OrderStatus;
  order.updatedAt = Date.now();
  await setJSON(orderKey(id), order);
  return order;
}