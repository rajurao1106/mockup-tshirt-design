import { randomBytes } from "node:crypto";
import { getJSON, getMany, hDel, hGetAll, hSet, sAdd, sMembers, setJSON } from "./store";
import { saveDataUrl } from "./files";
import {
  DEFAULT_LAYOUT, LAYOUT_LIMITS, STATUSES, type LogoLayout, type Order, type OrderStatus, type OrderSummary,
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
    x: clamp(v.x, LAYOUT_LIMITS.x, DEFAULT_LAYOUT.x),
    y: clamp(v.y, LAYOUT_LIMITS.y, DEFAULT_LAYOUT.y),
    r: clamp(v.r, LAYOUT_LIMITS.r, DEFAULT_LAYOUT.r),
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

export async function createOrder(input: {
  label: unknown; owner: { name?: string; mobile?: string };
  background?: unknown; logo?: unknown; signature?: unknown; layout?: unknown; shared?: unknown;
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
    template: { backgroundUrl, logoUrl, signatureUrl, layout: cleanLayout(input.layout) },
    common: { ...shared, logoUrl: null, signatureUrl: null },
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

export async function saveStudent(id: string, input: Record<string, unknown>, photoData: unknown, shared: unknown) {
  const order = await editableOrder(id);
  const sid = input.id;
  if (typeof sid !== "string" || !/^[A-Za-z0-9_-]{6,48}$/.test(sid)) throw new OrderError("Invalid student id.");
  const name = text(input.name, 80);
  if (!name) throw new OrderError("Student name is required.");

  const existing = (await hGetAll<StoredStudent>(studentsKey(id)));
  const previous = existing.find((s) => s.id === sid);
  if (!previous && existing.length >= MAX_STUDENTS) throw new OrderError(`Maximum ${MAX_STUDENTS} students per order.`);

  const photoUrl = photoData ? await saveDataUrl(photoData, id) : previous?.photoUrl ?? null;
  const student: StoredStudent = {
    id: sid, name, photoUrl, updatedAt: Date.now(),
    className: text(input.className, 30), father: text(input.father, 80), mother: text(input.mother, 80),
    dob: text(input.dob, 20), mobile: text(input.mobile, 20), address: text(input.address, 200),
  };
  await hSet(studentsKey(id), sid, student);
  if (shared) {
    order.common = { ...order.common, ...cleanShared(shared, order.common) };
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

export async function submitOrder(id: string) {
  const order = await editableOrder(id);
  if (order.status === "submitted") return;
  if (!(await hGetAll(studentsKey(id))).length) throw new OrderError("Add at least one student before submitting.");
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