"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState, useSyncExternalStore } from "react";
import { ArrowLeft, Building2, ClipboardList, PencilRuler, Plus, Trash2, X, type LucideIcon } from "lucide-react";
import OrgOrders from "./OrgOrders";
import { ORG_ICONS } from "./orgIcons";
import { uid, useOrgData, type Template } from "@/lib/orgStore";
import { ORG_TYPES, type OrgTypeId } from "@/lib/orgTypes";

const LIGHT = "[--bg:#f8faff] [--panel:#ffffff] [--line:#e3e9f7] [--text:#0b1f4d] [--muted:#5b6b94] [--soft:#eef3ff] [color-scheme:light]";
const DARK = "[--bg:#0a0f1f] [--panel:#121a30] [--line:#243052] [--text:#eef2ff] [--muted:#93a0c4] [--soft:#1b2545] [color-scheme:dark]";
// three.js sirf browser mein chalta hai, isliye editor client par hi load hota hai
const IdCardEditor = dynamic(() => import("./IdCardEditor"), { ssr: false, loading: () => <div className="grid min-h-screen place-items-center bg-[#090a14] text-sm text-[#9699af]">Loading…</div> });

const BOX = "border border-[var(--line)] bg-[var(--panel)]";

function NavItem({ icon: NavIcon, title, active, badge, onClick }: { icon: LucideIcon; title: string; active: boolean; badge?: number; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={active}
      className={`flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#2f7df4]/60 ${active
        ? "bg-[var(--soft)] text-[var(--text)]"
        : "text-[var(--muted)] hover:bg-[var(--soft)]"}`}>
      <NavIcon className={`size-[18px] shrink-0 ${active ? "text-[#2f7df4]" : ""}`} aria-hidden="true" />
      <span className="min-w-0 flex-1 truncate">{title}</span>
      {badge !== undefined && badge > 0 && (
        <span className="text-xs text-[var(--muted)]">{badge}</span>
      )}
    </button>
  );
}

function useTheme() {
  return useSyncExternalStore(
    (fn) => { window.addEventListener("storage", fn); return () => window.removeEventListener("storage", fn); },
    () => { try { return localStorage.getItem("theme") ?? ""; } catch { return ""; } },
    () => "",
  );
}

export default function OrgWorkspace({ orgType }: { orgType: string }) {
  const type = ORG_TYPES.find((o) => o.id === orgType)!;
  const Icon = ORG_ICONS[type.id as OrgTypeId];
  const dark = useTheme() === "dark";
  const [data, update] = useOrgData();
  const [selId, setSelId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [modal, setModal] = useState(false);
  // "Create Template" URL (#create) mein yaad rehta hai, taaki refresh par wahi khule
  const creating = useSyncExternalStore(
    (fn) => { window.addEventListener("hashchange", fn); return () => window.removeEventListener("hashchange", fn); },
    () => window.location.hash === "#create",
    () => false,
  );
  const setCreating = (on: boolean) => {
    window.history.replaceState(null, "", on ? "#create" : window.location.pathname + window.location.search);
    window.dispatchEvent(new HashChangeEvent("hashchange"));
  };
  const [ordersView, setOrdersView] = useState(false);

  const orgs = useMemo(() => data.orgs.filter((o) => o.type === orgType), [data.orgs, orgType]);
  const templates = useMemo(() => data.templates.filter((t) => t.type === orgType), [data.templates, orgType]);
  const selOrg = orgs.find((o) => o.id === selId) ?? null;

  const addOrg = () => {
    const n = name.trim();
    if (!n) return;
    if (orgs.some((o) => o.name.toLowerCase() === n.toLowerCase())) { setNote("This name already exists."); return; }
    update((d) => ({ ...d, orgs: [...d.orgs, { id: uid(), type: orgType, name: n }] }));
    setName(""); setNote(""); setModal(false);
  };
  const removeOrg = (id: string) => { if (!window.confirm("Delete this organization?")) return; update((d) => ({ ...d, orgs: d.orgs.filter((o) => o.id !== id) })); if (selId === id) setSelId(null); };
  const removeTemplate = (id: string) => { update((d) => ({ ...d, templates: d.templates.filter((t) => t.id !== id) })); };
  // Create Template (ID Card Designer) se aaya design is organization type me save hota hai
  const saveTemplate = (t: Omit<Template, "type">) => update((d) => {
    const next = { ...t, type: orgType };
    const exists = d.templates.some((x) => x.id === t.id);
    return { ...d, templates: exists ? d.templates.map((x) => (x.id === t.id ? next : x)) : [...d.templates, next] };
  });

  return (
    <div className={`${dark ? DARK : LIGHT} min-h-screen bg-[var(--bg)] font-sans text-[var(--text)] lg:grid lg:grid-cols-[232px_minmax(0,1fr)]`}>
      {/* ---------------- left aside (hamesha dikhta hai) ---------------- */}
      <aside className="flex flex-col gap-4 border-b border-[var(--line)] bg-[var(--panel)] p-4 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <Link href="/mockups/category/id-cards" className="flex items-center gap-2 px-1 text-sm text-[var(--muted)] transition-colors hover:text-[var(--text)]"><ArrowLeft className="size-4" /> ID Cards</Link>

        <div className="flex items-center gap-3 border-b border-[var(--line)] px-1 pb-4">
          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-[var(--soft)] text-[#2f7df4]"><Icon className="size-5" aria-hidden="true" /></span>
          <b className="text-sm leading-snug">{type.label}</b>
        </div>

        <nav aria-label="Workspace menu" className="flex flex-col gap-1">
          <NavItem icon={Building2} title="Organizations" active={!creating && !ordersView} badge={orgs.length}
            onClick={() => { setOrdersView(false); setCreating(false); setSelId(null); }} />
          <NavItem icon={PencilRuler} title="Create Template" active={creating} badge={templates.length}
            onClick={() => { setOrdersView(false); setSelId(null); setCreating(true); }} />
          <NavItem icon={ClipboardList} title="Customer Orders" active={ordersView}
            onClick={() => { setCreating(false); setSelId(null); setOrdersView(true); }} />
        </nav>
      </aside>

      {/* ---------------- right ---------------- */}
      <main className="min-w-0 p-4 sm:p-5">
        {ordersView ? (
          <OrgOrders orgs={orgs} allOrgs={data.orgs} />
        ) : creating ? (
          // Create Template: pehle wala ID Card Designer, isi panel ke andar. "Save template" se design is organization type me save hota hai
          <div className="h-[calc(100vh-2.5rem)] min-h-[680px]">
            <IdCardEditor embedded sector={orgType} onSaveTemplate={saveTemplate} templates={templates} onDeleteTemplate={removeTemplate} onBack={() => setCreating(false)} />
          </div>
        ) : selOrg ? (
          // organization par click: wahi ID Card Designer (static + dynamic card), isi panel ke andar, school ka naam bhara hua
          <div className="h-[calc(100vh-2.5rem)] min-h-[680px]">
            <IdCardEditor key={selOrg.id} embedded sector={orgType} schoolName={selOrg.name} templates={templates} onDeleteTemplate={removeTemplate} onBack={() => setSelId(null)} />
          </div>
        ) : (
          <section aria-label="Organizations">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--line)] pb-4">
              <div className="flex items-center gap-3">
                <h2 className="text-xl font-semibold">Organizations</h2>
              </div>
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setName(""); setNote(""); setModal(true); }} className="flex items-center gap-2 rounded-lg bg-[#0a63e0] px-3.5 py-2 text-sm font-semibold text-white"><Plus className="size-4" /> Add Organization</button>
              </div>
            </div>

            {orgs.length === 0 ? (
              <p className="py-16 text-center text-[var(--muted)]">No organizations yet.</p>
            ) : (
              <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {orgs.map((o) => (
                  <li key={o.id} className="relative">
                    <button type="button" onClick={() => setSelId(o.id)} className="flex w-full items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel)] p-3 pr-11 text-left transition hover:border-[#0a63e0]">
                      <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-[var(--soft)] text-[#2f7df4]"><Building2 className="size-5" aria-hidden="true" /></span>
                      <b className="line-clamp-2 min-w-0 text-sm font-semibold leading-snug">{o.name}</b>
                    </button>
                    <button type="button" onClick={() => removeOrg(o.id)} aria-label={`Remove ${o.name}`} className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 text-[var(--muted)] hover:text-red-400"><Trash2 className="size-4" /></button>
                  </li>
                ))}
              </ul>
            )}

          </section>
        )}
      </main>

      {/* ---------------- popup: organization ka naam add ---------------- */}
      {modal && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-black/60 p-4" onClick={() => setModal(false)}>
          <form role="dialog" aria-modal="true" aria-label="Add organization name" onClick={(e) => e.stopPropagation()}
            onSubmit={(e) => { e.preventDefault(); addOrg(); }} onKeyDown={(e) => { if (e.key === "Escape") setModal(false); }} className={`${BOX} w-full max-w-sm rounded-xl p-5 shadow-2xl`}>
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-semibold">Add Organization</h3>
              <button type="button" onClick={() => setModal(false)} aria-label="Close" className="grid size-8 place-items-center rounded-lg text-[var(--muted)] hover:bg-[var(--soft)]"><X className="size-4" /></button>
            </div>
            <label htmlFor="org-name" className="mb-1.5 block text-xs text-[var(--muted)]">Organization name</label>
            <input id="org-name" autoFocus value={name} onChange={(e) => { setName(e.target.value); setNote(""); }} placeholder="School / College / Company name"
              className="w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[#0a63e0]" />
            {note && <p className="mt-2 text-sm text-red-400">{note}</p>}
            <div className="mt-5 flex justify-end gap-2">
              <button type="button" onClick={() => setModal(false)} className={`${BOX} rounded-lg px-3.5 py-2 text-sm font-medium`}>Cancel</button>
              <button type="submit" disabled={!name.trim()} className="rounded-lg bg-[#0a63e0] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Add</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}