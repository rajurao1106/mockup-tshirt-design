"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { SHIRT_TYPES, ShirtTypeIcon, type ShirtTypeId } from "./shirtTypes";
import { FLAG_TYPES, FlagTypeIcon, type FlagTypeId } from "./flagTypes";
import TemplatePicker from "./TemplatePicker";

const Loading = () => <div className="grid min-h-screen place-items-center bg-[#090a14] text-sm text-[#9699af]">Loading…</div>;
// three.js / fabric.js sirf browser mein chalte hain, isliye editors client par hi load hote hain
const Mockwear = dynamic(() => import("./Mockwear"), { ssr: false, loading: Loading });
const IdCardEditor = dynamic(() => import("./IdCardEditor"), { ssr: false, loading: Loading });
const LanyardEditor = dynamic(() => import("./LanyardEditor"), { ssr: false, loading: Loading });
const FlexEditor = dynamic(() => import("./FlexEditor"), { ssr: false, loading: Loading });

/* ---------------------------------------------------------------- catalog */
type Kind = "tshirt" | "idcard" | "lanyard" | "flex";
type Item = {
  key: string;
  kind: Kind;
  label: string;
  blurb: string;
  popularity: number;
  shirtType?: ShirtTypeId;
  flagType?: FlagTypeId;
};

const SHIRT_POPULARITY: Partial<Record<ShirtTypeId, number>> = {
  "round-neck": 99, "crew-neck": 98, polo: 94, oversized: 92, graphic: 90, "v-neck": 88, plain: 86, collar: 84,
  henley: 80, "long-sleeve": 78, "slim-fit": 76, striped: 74, "scoop-neck": 70, crop: 68,
};
const SHIRT_COLOR = "#efede8";

const ITEMS: Item[] = [
  ...SHIRT_TYPES.map<Item>((t) => ({
    key: `tshirt-${t.id}`, kind: "tshirt", label: t.label.includes("T-Shirt") ? t.label : `${t.label} T-Shirt`,
    blurb: "Edit & preview", popularity: SHIRT_POPULARITY[t.id] ?? 60, shirtType: t.id,
  })),
  { key: "idcard", kind: "idcard", label: "ID Card", blurb: "3D editor", popularity: 97 },
  { key: "lanyard", kind: "lanyard", label: "Lanyard", blurb: "3D editor", popularity: 95 },
  ...FLAG_TYPES.map<Item>((f) => ({ key: `flex-${f.id}`, kind: "flex", label: f.label, blurb: "3D editor", popularity: 93, flagType: f.id })),
];

type Category = { id: "all" | Kind; label: string; icon: ReactNode; subs?: { id: string; label: string }[] };
const CATEGORIES: Category[] = [
  { id: "all", label: "All", icon: <CubeIcon /> },
  { id: "tshirt", label: "T-Shirts", icon: <span className="size-6 block"><ShirtTypeIcon id="crew-neck" /></span>, subs: SHIRT_TYPES.map((t) => ({ id: t.id, label: t.label })) },
  { id: "idcard", label: "ID Cards", icon: <IdIcon /> },
  { id: "lanyard", label: "Lanyards", icon: <LanyardIcon /> },
  { id: "flex", label: "Flags", icon: <span className="size-6 block"><FlagTypeIcon id="rectangle" /></span>, subs: FLAG_TYPES.map((f) => ({ id: f.id, label: f.label })) },
];

type SortId = "popular" | "az" | "za";
type OpenView = { item: Item } | null;

/* ------------------------------------------------------------------ page */
export default function HomePage() {
  const [category, setCategory] = useState<Category["id"]>("all");
  const [sub, setSub] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [sort, setSort] = useState<SortId>("popular");
  const [view, setView] = useState<OpenView>(null);

  // browser ka back button se home par wapas aana
  useEffect(() => {
    const onPop = () => setView(null);
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);
  const openItem = useCallback((item: Item) => {
    window.history.pushState({ editor: item.key }, "");
    setView({ item });
  }, []);
  const goHome = useCallback(() => {
    if (window.history.state?.editor) window.history.back();
    else setView(null);
  }, []);

  const list = useMemo(() => {
    const out = ITEMS.filter((it) => {
      if (category !== "all" && it.kind !== category) return false;
      if (sub && (it.shirtType ?? it.flagType) !== sub) return false;
      return true;
    });
    if (sort === "az") out.sort((a, b) => a.label.localeCompare(b.label));
    else if (sort === "za") out.sort((a, b) => b.label.localeCompare(a.label));
    else out.sort((a, b) => b.popularity - a.popularity);
    return out;
  }, [category, sub, sort]);

  if (view) {
    const { item } = view;
    const editor = item.kind === "tshirt" ? <Mockwear key={item.key} initialShirtType={item.shirtType} initialColor={SHIRT_COLOR} onHome={goHome} />
      : item.kind === "idcard" ? <IdCardEditor onBack={goHome} />
      : item.kind === "lanyard" ? <LanyardEditor onBack={goHome} />
      : <FlexEditor key={item.key} initialShape={item.flagType ?? "rectangle"} onBack={goHome} />;
    return <>{editor}<TemplatePicker key={item.key} initialProduct={item.key} /></>;
  }

  const pick = (cat: Category["id"], subId: string | null) => { setCategory(cat); setSub(subId); };
  const toggle = (id: string) => setExpanded((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  return (
    <div className="min-h-screen bg-[#090a14] font-sans text-[#eceef6] [color-scheme:dark]">
      <div className="mx-auto max-w-[1400px] px-4 py-5 sm:px-8">
        <div className="mb-6 flex items-center gap-2.5">
          <div className="grid size-9 place-items-center rounded-xl bg-gradient-to-br from-[#4d16ff] to-[#a91dff] text-white shadow-[0_6px_18px_#751dff55]">
            <span className="size-5 block"><ShirtTypeIcon id="crew-neck" /></span>
          </div>
          <div className="leading-tight">
            <b className="block text-lg">Mockup Design</b>
            <span className="text-[11px] text-[#9699af]">Design. Print. Wear.</span>
          </div>
        </div>

        <div className="grid grid-cols-[minmax(0,1fr)] gap-6 lg:grid-cols-[290px_minmax(0,1fr)] lg:gap-10">
          {/* ---------------- left: categories ---------------- */}
          <aside className="lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:self-start lg:overflow-y-auto" aria-label="Product categories">
            <ul className="flex gap-2 overflow-x-auto pb-1 lg:block lg:space-y-1 lg:overflow-visible lg:pb-0">
              {CATEGORIES.map((cat) => {
                const active = category === cat.id && !sub;
                const open = expanded.has(cat.id);
                return (
                  <li key={cat.id} className="shrink-0 lg:shrink">
                    <div className={`flex items-center rounded-lg border-2 transition ${active ? "border-[#eceef6] bg-[#151728]" : "border-transparent hover:bg-[#151728]"}`}>
                      <button type="button" aria-current={active ? "true" : undefined} onClick={() => pick(cat.id, null)}
                        className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left text-[15px]">
                        <span className="grid size-6 shrink-0 place-items-center text-[#eceef6]">{cat.icon}</span>
                        <span className="truncate">{cat.label}</span>
                      </button>
                      {cat.subs && (
                        <button type="button" aria-label={`${open ? "Collapse" : "Expand"} ${cat.label}`} aria-expanded={open}
                          onClick={() => toggle(cat.id)} className="hidden size-10 place-items-center text-[#eceef6] lg:grid">
                          <ChevronDown className={`size-4 transition ${open ? "rotate-180" : ""}`} aria-hidden="true" />
                        </button>
                      )}
                    </div>
                    {cat.subs && open && (
                      <ul className="mb-1 mt-1 hidden space-y-0.5 pl-11 lg:block">
                        {cat.subs.map((s) => (
                          <li key={s.id}>
                            <button type="button" onClick={() => pick(cat.id, s.id)}
                              className={`w-full rounded-md px-2.5 py-1.5 text-left text-[13px] transition hover:bg-[#151728] ${category === cat.id && sub === s.id ? "bg-[#2a1b55] font-semibold text-[#c9b2ff]" : "text-[#b4b7ca]"}`}>
                              {s.label}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </li>
                );
              })}
            </ul>
          </aside>

          {/* ---------------- right: products ---------------- */}
          <main>
            <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
              <p className="text-[15px] text-[#9699af]">{list.length} Products</p>
              <label className="flex items-center gap-3 text-[15px] text-[#9699af]">
                Sort by:
                <select value={sort} onChange={(e) => setSort(e.target.value as SortId)}
                  className="h-11 rounded-xl border border-[#2a2d42] bg-[#151728] px-4 text-[#eceef6] outline-none focus:border-[#eceef6]">
                  <option value="popular">Popular</option>
                  <option value="az">Name (A–Z)</option>
                  <option value="za">Name (Z–A)</option>
                </select>
              </label>
            </div>

            <ul className="grid grid-cols-2 gap-x-4 gap-y-8 sm:gap-x-5 md:grid-cols-3 xl:grid-cols-4">
              {list.map((item) => {
                return (
                  <li key={item.key}>
                    <button type="button" onClick={() => openItem(item)} className="group block w-full text-left" aria-label={`Open ${item.label} editor`}>
                      <div className="relative aspect-[1/1] overflow-hidden rounded-[26px] border border-[#2a2d42] bg-gradient-to-b from-[#1a1c2e] to-[#111322] transition group-hover:border-[#7a35ff] group-hover:shadow-[0_10px_30px_#0008] group-focus-visible:ring-2 group-focus-visible:ring-[#7a35ff]">
                        <Badge3D />
                        <div className="absolute inset-0 grid place-items-center p-5">
                          <Art item={item} />
                        </div>
                      </div>
                      <p className="mt-3 text-[15px] leading-snug text-[#b4b7ca] transition group-hover:text-white">{item.label}</p>
                    </button>
                    {item.kind !== "tshirt" && <p className="mt-1 text-xs text-[#71748a]">{item.blurb}</p>}
                  </li>
                );
              })}
            </ul>
            {list.length === 0 && <p className="py-20 text-center text-[#9699af]">Is category mein abhi koi product nahi hai.</p>}
          </main>
        </div>
      </div>
    </div>
  );
}

/* ------------------------------------------------------------- product art */
function Art({ item }: { item: Item }) {
  if (item.kind === "tshirt" && item.shirtType) {
    return (
      <div className="relative size-[88%]">
        <div className="absolute inset-x-[16%] bottom-[3%] h-[7%] rounded-[50%] bg-black/10 blur-md" />
        <div
          className="relative size-full drop-shadow-[0_8px_10px_rgba(0,0,0,0.18)] [&_g>path:first-of-type]:[fill-opacity:1] [&_g>path:first-of-type]:[fill:var(--shirt)]"
          style={{ color: "#3b3d4a", ["--shirt" as string]: SHIRT_COLOR }}
        >
          <ShirtTypeIcon id={item.shirtType} />
        </div>
      </div>
    );
  }
  if (item.kind === "idcard") return <IdCardArt />;
  if (item.kind === "lanyard") return <LanyardArt />;
  return <FlagArt />;
}

function IdCardArt() {
  return (
    <svg viewBox="0 0 200 200" className="size-[92%]" aria-hidden="true">
      <defs>
        <linearGradient id="idc-card" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#ffffff" /><stop offset="1" stopColor="#e9ebf3" /></linearGradient>
        <linearGradient id="idc-band" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#4d16ff" /><stop offset="1" stopColor="#a91dff" /></linearGradient>
      </defs>
      <ellipse cx="100" cy="188" rx="46" ry="5" fill="#000" opacity=".1" />
      <path d="M78 6 L100 52 L122 6" fill="none" stroke="#4d16ff" strokeWidth="9" strokeLinejoin="round" />
      <rect x="92" y="44" width="16" height="16" rx="4" fill="#9ea3b3" />
      <rect x="60" y="60" width="80" height="120" rx="10" fill="url(#idc-card)" stroke="#c9ccd8" strokeWidth="1.5" />
      <rect x="60" y="60" width="80" height="26" rx="10" fill="url(#idc-band)" />
      <rect x="60" y="76" width="80" height="10" fill="url(#idc-band)" />
      <rect x="92" y="66" width="16" height="5" rx="2.5" fill="#fff" opacity=".7" />
      <circle cx="100" cy="112" r="17" fill="#d6d9e6" />
      <circle cx="100" cy="107" r="6.5" fill="#9aa0b8" />
      <path d="M86 126 Q100 114 114 126 Z" fill="#9aa0b8" />
      <rect x="78" y="138" width="44" height="6" rx="3" fill="#2b2f45" />
      <rect x="84" y="150" width="32" height="4" rx="2" fill="#9aa0b8" />
      <rect x="72" y="164" width="56" height="8" rx="2" fill="#2b2f45" opacity=".85" />
    </svg>
  );
}

function LanyardArt() {
  return (
    <svg viewBox="0 0 200 200" className="size-[92%]" aria-hidden="true">
      <defs>
        <linearGradient id="lan-rib" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#1d4ed8" /><stop offset="1" stopColor="#1e40af" /></linearGradient>
        <linearGradient id="lan-metal" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f4f5f8" /><stop offset="1" stopColor="#8d93a3" /></linearGradient>
      </defs>
      <ellipse cx="100" cy="190" rx="40" ry="4.5" fill="#000" opacity=".1" />
      <path d="M44 8 L96 118 L112 108 L66 8 Z" fill="url(#lan-rib)" />
      <path d="M156 8 L104 118 L88 108 L134 8 Z" fill="url(#lan-rib)" />
      <path d="M52 8 L99 108 M148 8 L101 108" stroke="#fbbf24" strokeWidth="3" strokeDasharray="1 7" strokeLinecap="round" />
      <path d="M46 20 L68 20 M154 20 L132 20" stroke="#fff" strokeWidth="2" opacity=".35" />
      <rect x="90" y="112" width="20" height="26" rx="4" fill="url(#lan-metal)" stroke="#7b8194" strokeWidth="1" />
      <circle cx="100" cy="146" r="7" fill="none" stroke="#7b8194" strokeWidth="3" />
      <rect x="70" y="150" width="60" height="38" rx="6" fill="#fff" stroke="#c9ccd8" strokeWidth="1.5" />
      <rect x="70" y="150" width="60" height="9" rx="6" fill="#1d4ed8" />
      <circle cx="84" cy="173" r="8" fill="#d6d9e6" />
      <rect x="97" y="167" width="25" height="4" rx="2" fill="#2b2f45" />
      <rect x="97" y="175" width="18" height="3.5" rx="1.75" fill="#9aa0b8" />
    </svg>
  );
}

function FlagArt() {
  return (
    <svg viewBox="0 0 200 200" className="size-[94%]" aria-hidden="true">
      <defs>
        <linearGradient id="flg-cloth" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#f5f6fa" /><stop offset="1" stopColor="#dfe3ee" /></linearGradient>
        <linearGradient id="flg-pole" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#8d93a3" /><stop offset=".5" stopColor="#f2f3f7" /><stop offset="1" stopColor="#8d93a3" /></linearGradient>
      </defs>
      <ellipse cx="86" cy="188" rx="46" ry="6" fill="#000" opacity=".12" />
      <ellipse cx="86" cy="182" rx="32" ry="7" fill="#475569" />
      <rect x="78" y="172" width="16" height="10" rx="2" fill="#64748b" />
      <rect x="83" y="12" width="5" height="162" rx="2.5" fill="url(#flg-pole)" />
      <path d="M88 22 C112 17 128 28 156 22 L156 122 C128 128 112 117 88 122 Z" fill="url(#flg-cloth)" stroke="#c9ccd8" strokeWidth="1" />
      <path d="M88 22 L88 122 L72 122 L72 22 Z" fill="#2563eb" />
      <path d="M88 22 C112 17 128 28 156 22 L156 36 C128 42 112 31 88 36 Z" fill="#1d4ed8" />
      <path d="M88 108 C112 103 128 114 156 108 L156 122 C128 128 112 117 88 122 Z" fill="#1d4ed8" />
      <rect x="104" y="62" width="40" height="26" rx="2" fill="none" stroke="#1d4ed8" strokeWidth="2" transform="rotate(-2 124 75)" />
      <text x="124" y="80" textAnchor="middle" fontSize="11" fontWeight="800" fill="#1d4ed8" fontFamily="Inter, sans-serif">LOGO</text>
    </svg>
  );
}

function Badge3D() {
  return (
    <span className="pointer-events-none absolute left-3 top-3 z-10 grid size-9 place-items-center text-[#6c6f86]" aria-hidden="true">
      <svg viewBox="0 0 36 36" className="size-full" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
        <path d="M6 18 C6 22 11 25 18 25 C25 25 30 22 30 18" />
        <path d="M27 21 L30 18 L32.5 21.5" />
        <text x="18" y="17" textAnchor="middle" fontSize="10" fontWeight="700" fill="currentColor" stroke="none" fontFamily="Inter, sans-serif">3D</text>
      </svg>
    </span>
  );
}

/* ----------------------------------------------------------- sidebar icons */
function CubeIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 3 L20 7.5 V16.5 L12 21 L4 16.5 V7.5 Z" /><path d="M4 7.5 L12 12 L20 7.5 M12 12 V21" />
    </svg>
  );
}
function IdIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <rect x="6" y="2.5" width="12" height="19" rx="2" /><circle cx="12" cy="10.5" r="2.6" /><path d="M8.5 17c.8-2 2-2.8 3.5-2.8s2.7.8 3.5 2.8M10.5 5h3" />
    </svg>
  );
}
function LanyardIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M5 2.5 L12 13 L19 2.5 M12 13 V15.5" /><rect x="8" y="15.5" width="8" height="6" rx="1.5" />
    </svg>
  );
}