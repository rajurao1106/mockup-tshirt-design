import { useMemo, useSyncExternalStore } from "react";

/* Organizations aur templates browser ki localStorage me save hote hain */
import type { CardStyle, LogoLayout } from "./idcardTypes";
import type { Extra } from "./orgRender";

// ID Card Designer me "Save template" se bana design (Create Template panel)
export type Template = {
  id: string;
  type: string;                 // organization type (educational, corporate, ...)
  name: string;
  background: string | null;    // template image (data URL)
  logo: string | null;
  signature: string | null;
  layout: LogoLayout;
  style: CardStyle;
  fields?: Extra[];             // customer input fields (purane templates mein nahi hote)
  draft?: {                     // designer mein dobara edit karne ke liye (purane templates mein nahi hota)
    extras: Extra[];
    shared: { school: string; place: string; session: string };
    background?: string | null; // fixed elements jodne se pehle wala background
  };
  thumb: string;                // chhota preview image
  createdAt: number;
};
export type Org = { id: string; type: string; name: string };
type Data = { orgs: Org[]; templates: Template[] };

export const uid = () => Math.random().toString(36).slice(2, 10);

const KEY = "org-workspace-v1";
const EMPTY: Data = { orgs: [], templates: [] };
const listeners = new Set<() => void>();
let memoryRaw = "";

function readRaw() {
  try { return localStorage.getItem(KEY) ?? memoryRaw; } catch { return memoryRaw; }
}
function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => { listeners.delete(fn); window.removeEventListener("storage", fn); };
}
function parse(raw: string): Data {
  try {
    const d = JSON.parse(raw) as Partial<Data>;
    return { orgs: Array.isArray(d.orgs) ? d.orgs : [], templates: Array.isArray(d.templates) ? d.templates.filter((t) => typeof t?.thumb === "string") : [] };
  } catch { return EMPTY; }
}

/** [data, update]. update(fn) false deta hai agar browser storage full ho (data tab bhi is session me rehta hai). */
export function useOrgData(): [Data, (fn: (d: Data) => Data) => boolean] {
  const raw = useSyncExternalStore(subscribe, readRaw, () => "");
  const data = useMemo(() => parse(raw), [raw]);
  const update = (fn: (d: Data) => Data) => {
    const next = JSON.stringify(fn(parse(readRaw())));
    memoryRaw = next;
    let ok = true;
    try { localStorage.setItem(KEY, next); } catch { ok = false; }
    listeners.forEach((l) => l());
    return ok;
  };
  return [data, update];
}