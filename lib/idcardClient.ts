import type { PublicOrder, Shared, StoredStudent } from "./idcardTypes";

// Browser-side helpers: API calls + image compress (server par chhoti images jaati hain)
async function call<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new Error("Network error. Please check your connection and try again.");
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string } & T;
  if (!res.ok) throw new Error(data.error ?? `Server error (${res.status}). Please try again.`);
  return data;
}

const json = (body: unknown): RequestInit => ({ method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export function loadPicture(source: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (/^https?:/i.test(source)) image.crossOrigin = "anonymous";
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("Could not load image."));
    image.src = source;
  });
}

export async function compressImage(source: string, maxWidth: number, maxHeight: number, type: "image/jpeg" | "image/png", quality = 0.85) {
  const image = await loadPicture(source);
  const scale = Math.min(1, maxWidth / image.width, maxHeight / image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Could not process the image.");
  if (type === "image/jpeg") { ctx.fillStyle = "#fff"; ctx.fillRect(0, 0, canvas.width, canvas.height); }
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL(type, quality);
}

export const photoForUpload = (source: string) => compressImage(source, 640, 860, "image/jpeg", 0.82);
export const logoForUpload = (source: string) => compressImage(source, 500, 500, "image/png");
export const backgroundForUpload = (source: string, horizontal = false) => compressImage(source, horizontal ? 1585 : 1000, horizontal ? 1000 : 1585, "image/jpeg", 0.9);

/* ---- printer (designer) ---- */
export const createOrder = (payload: Record<string, unknown>) => call<{ id: string; path: string }>("/api/idcard/orders", json(payload));
export const fetchOrders = () => call<{ orders: import("./idcardTypes").OrderSummary[]; role: "admin" | "demo" }>("/api/idcard/orders", { cache: "no-store" });
export const fetchOrder = (id: string) => call<{ order: import("./idcardTypes").OrderWithStudents }>(`/api/idcard/orders/${id}`, { cache: "no-store" });
export const updateStatus = (id: string, status: string) => call<{ status: string }>(`/api/idcard/orders/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });

/* ---- school (public link) ---- */
export const schoolApi = (token: string) => {
  const url = `/api/idcard/public/${token}`;
  return {
    load: () => call<{ order: PublicOrder }>(url, { cache: "no-store" }),
    saveStudent: (student: Record<string, unknown>, photo: string | null, shared: Shared, customPhotos: Record<string, string> = {}, commonCustom: Record<string, string> = {}) =>
      call<{ student: StoredStudent }>(url, json({ action: "saveStudent", student, photo, shared, customPhotos, commonCustom })),
    setCustom: (fieldId: string, value: string) => call<{ value: string }>(url, json({ action: "setCustom", fieldId, value })),
    deleteStudent: (studentId: string) => call<{ ok: true }>(url, json({ action: "deleteStudent", studentId })),
    setImage: (kind: "logo" | "signature", data: string) => call<{ url: string }>(url, json({ action: "setImage", kind, data })),
    studentLink: () => call<{ path: string }>(url, json({ action: "studentLink" })),
    submit: () => call<{ ok: true }>(url, json({ action: "submit" })),
  };
};