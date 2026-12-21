"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { notFound, useRouter } from "next/navigation";
import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { ArrowRight, Bell, Flag, Headphones, Heart, House, IdCard, LayoutGrid, List, Medal, Moon, Search, Shirt } from "lucide-react";
import { ORG_TYPES } from "@/lib/orgTypes";
import { ORG_ICONS } from "./orgIcons";
import { SHIRT_TYPES, ShirtTypeIcon, type ShirtTypeId } from "./shirtTypes";
import { FLAG_TYPES, type FlagTypeId } from "./flagTypes";
import TemplatePicker from "./TemplatePicker";

const Loading = () => <div className="grid min-h-screen place-items-center bg-[#090a14] text-sm text-[#9699af]">Loading…</div>;
// three.js / fabric.js sirf browser mein chalte hain, isliye editors client par hi load hote hain
const Mockwear = dynamic(() => import("./Mockwear"), { ssr: false, loading: Loading });
const IdCardEditor = dynamic(() => import("./IdCardEditor"), { ssr: false, loading: Loading });
const LanyardEditor = dynamic(() => import("./LanyardEditor"), { ssr: false, loading: Loading });
const FlexEditor = dynamic(() => import("./FlexEditor"), { ssr: false, loading: Loading });

/* ---------------------------------------------------------------- catalog */
type Kind = "tshirt" | "idcard" | "lanyard" | "flex";
export type Item = {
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

export const ITEMS: Item[] = [
  ...SHIRT_TYPES.map<Item>((t) => ({
    key: `tshirt-${t.id}`, kind: "tshirt", label: t.label.includes("T-Shirt") ? t.label : `${t.label} T-Shirt`,
    blurb: "Edit & preview", popularity: SHIRT_POPULARITY[t.id] ?? 60, shirtType: t.id,
  })),
  { key: "idcard", kind: "idcard", label: "ID Card", blurb: "3D editor", popularity: 97 },
  { key: "lanyard", kind: "lanyard", label: "Lanyard", blurb: "3D editor", popularity: 95 },
  ...FLAG_TYPES.map<Item>((f) => ({ key: `flex-${f.id}`, kind: "flex", label: f.label, blurb: "3D editor", popularity: 93, flagType: f.id })),
];

type CatId = "all" | Kind;
const CATEGORIES = [
  { id: "all", label: "All", side: "All Products", Icon: LayoutGrid },
  { id: "tshirt", label: "T-Shirts", side: "T-Shirts", Icon: Shirt },
  { id: "idcard", label: "ID Cards", side: "ID Cards", Icon: IdCard },
  { id: "lanyard", label: "Lanyards", side: "Lanyards", Icon: Medal },
  { id: "flex", label: "Flags", side: "Flags", Icon: Flag },
] as const;
const KIND_LABEL: Record<Kind, string> = { tshirt: "T-Shirts", idcard: "ID Cards", lanyard: "Lanyards", flex: "Flags" };

// Alag URLs: /mockups (sab products), /mockups/category/<slug> (category), /mockups/editor/<key> (editor)
const CAT_SLUG: Record<CatId, string> = { all: "", tshirt: "t-shirts", idcard: "id-cards", lanyard: "lanyards", flex: "flags" };
const SLUG_CAT = new Map<string, CatId>(Object.entries(CAT_SLUG).filter(([, slug]) => slug).map(([id, slug]) => [slug, id as CatId]));
const catHref = (id: CatId) => (id === "all" ? "/mockups" : `/mockups/category/${CAT_SLUG[id]}`);
const editorHref = (key: string) => `/mockups/editor/${key}`;

type SortId = "popular" | "az" | "za";

// ID Cards category me ye 8 organization types grid cards ki tarah dikhte hain
const ORGANIZATIONS = ORG_TYPES.map((o) => ({ ...o, Icon: ORG_ICONS[o.id] }));

/* ------------------------------------------------------- saved settings */
// localStorage wali values: theme aur favourites, refresh ke baad bhi rehti hain
const memory = new Map<string, string>();
const listeners = new Set<() => void>();
function subscribe(fn: () => void) {
  listeners.add(fn);
  window.addEventListener("storage", fn);
  return () => { listeners.delete(fn); window.removeEventListener("storage", fn); };
}
function read(key: string) {
  try { return localStorage.getItem(key) ?? memory.get(key) ?? ""; } catch { return memory.get(key) ?? ""; }
}
function write(key: string, value: string) {
  memory.set(key, value);
  try { localStorage.setItem(key, value); } catch {}
  listeners.forEach((fn) => fn());
}
const useStored = (key: string) => useSyncExternalStore(subscribe, () => read(key), () => "");

/* ---------------------------------------------------------------- theme */
const LIGHT = "[--bg:#f8faff] [--panel:#ffffff] [--line:#e3e9f7] [--text:#0b1f4d] [--muted:#5b6b94] [--soft:#eef3ff] [color-scheme:light]";
const DARK = "[--bg:#0a0f1f] [--panel:#121a30] [--line:#243052] [--text:#eef2ff] [--muted:#93a0c4] [--soft:#1b2545] [color-scheme:dark]";
const BOX = "border border-[var(--line)] bg-[var(--panel)]";

/* ------------------------------------------------------------------ page */
export default function HomePage({ categorySlug, itemKey }: { categorySlug?: string; itemKey?: string }) {
  const router = useRouter();
  const category: CatId = categorySlug ? SLUG_CAT.get(categorySlug) ?? "all" : "all";
  const openItem = itemKey ? ITEMS.find((it) => it.key === itemKey) : undefined;
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<SortId>("popular");
  const [layout, setLayout] = useState<"grid" | "list">("grid");
  const [panel, setPanel] = useState<"help" | "bell" | null>(null);
  const dark = useStored("theme") === "dark";
  const favRaw = useStored("favourites");
  const favs = useMemo(() => favRaw.split(",").filter(Boolean), [favRaw]);
  const goHome = useCallback(() => router.push("/mockups"), [router]);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const out = ITEMS.filter((it) => (category === "all" || it.kind === category) && it.label.toLowerCase().includes(q));
    if (sort === "az") out.sort((a, b) => a.label.localeCompare(b.label));
    else if (sort === "za") out.sort((a, b) => b.label.localeCompare(a.label));
    else out.sort((a, b) => b.popularity - a.popularity);
    return out;
  }, [category, query, sort]);

  const orgs = useMemo(() => ORGANIZATIONS.filter((o) => o.label.toLowerCase().includes(query.trim().toLowerCase())), [query]);

  if ((categorySlug && !SLUG_CAT.has(categorySlug)) || (itemKey && !openItem)) notFound();

  if (openItem) {
    const item = openItem;
    const editor = item.kind === "tshirt" ? <Mockwear key={item.key} initialShirtType={item.shirtType} initialColor={SHIRT_COLOR} onHome={goHome} />
      : item.kind === "idcard" ? <IdCardEditor onBack={goHome} />
      : item.kind === "lanyard" ? <LanyardEditor onBack={goHome} />
      : <FlexEditor key={item.key} initialShape={item.flagType ?? "rectangle"} onBack={goHome} />;
    // ID card, Lanyard aur Flex flag me Templates ka apna (hamesha khula) panel hai, to wahan floating button nahi
    return <>{editor}{item.kind !== "idcard" && item.kind !== "lanyard" && item.kind !== "flex" && <TemplatePicker key={item.key} initialProduct={item.key} />}</>;
  }

  const toggleFav = (key: string) => write("favourites", (favs.includes(key) ? favs.filter((k) => k !== key) : [...favs, key]).join(","));
  const count = (id: CatId) => ITEMS.filter((it) => id === "all" || it.kind === id).length;
  const grid = layout === "grid";
  const isIdCards = category === "idcard";

  return (
    <div className={`${dark ? DARK : LIGHT} min-h-screen bg-[var(--bg)] font-sans text-[var(--text)] lg:grid lg:grid-cols-[260px_minmax(0,1fr)]`}>
      {/* ---------------- sidebar ---------------- */}
      <aside className="flex flex-col gap-4 border-b border-[var(--line)] bg-[var(--panel)] p-4 lg:sticky lg:top-0 lg:h-screen lg:overflow-y-auto lg:border-b-0 lg:border-r">
        <div className="px-2 text-4xl font-extrabold tracking-tight">Solvit<span className="text-[#ff7a00]">Up</span></div>
        <nav aria-label="Product categories" className="hidden space-y-1 lg:block">
          <Link href="/mockups" className="flex w-full items-center gap-4 rounded-xl bg-[#0a63e0] px-4 py-3.5 font-semibold text-white">
            <House className="size-6" aria-hidden="true" /> Dashboard
          </Link>
          {CATEGORIES.map(({ id, side, Icon }) => (
            <Link key={id} href={catHref(id)} aria-current={category === id ? "page" : undefined}
              className={`flex w-full items-center gap-4 rounded-xl px-4 py-3 text-left hover:bg-[var(--soft)] ${category === id ? "bg-[var(--soft)] font-semibold" : ""}`}>
              <Icon className="size-6" aria-hidden="true" />
              <span className="flex-1">{side}</span>
              <span className="grid size-8 place-items-center rounded-full bg-[var(--soft)] text-sm text-[#2f7df4]">{count(id)}</span>
            </Link>
          ))}
        </nav>
        <div className="flex flex-wrap items-center justify-between gap-2 lg:block lg:space-y-1 lg:border-t lg:border-[var(--line)] lg:pt-4">
          <button type="button" aria-expanded={panel === "help"} onClick={() => setPanel(panel === "help" ? null : "help")} className="flex items-center gap-4 px-4 py-2">
            <Headphones className="size-6" aria-hidden="true" /> Help &amp; Support
          </button>
          <button type="button" role="switch" aria-checked={dark} onClick={() => write("theme", dark ? "light" : "dark")} className="flex items-center gap-4 px-4 py-2 lg:w-full">
            <Moon className="size-6" aria-hidden="true" /> <span className="flex-1 text-left">Dark Mode</span>
            <span className={`flex h-7 w-12 rounded-full p-1 transition ${dark ? "justify-end bg-[#0a63e0]" : "justify-start bg-slate-300"}`}><span className="size-5 rounded-full bg-white" /></span>
          </button>
          {panel === "help" && <p className="w-full px-4 text-sm text-[var(--muted)]">Product card kholo, design lagao aur preview dekho.</p>}
        </div>
        <div className={`${BOX} mt-auto hidden items-center gap-3 rounded-2xl p-3 lg:flex`}>
          <span className="grid size-11 place-items-center rounded-full bg-[#0a63e0] font-bold text-white">G</span>
          <span className="leading-tight"><b className="block">Guest</b><span className="text-sm text-[var(--muted)]">Not signed in</span></span>
        </div>
      </aside>

      {/* ---------------- content ---------------- */}
      <main className="p-4 sm:p-7">
        <div className="mb-6 flex items-center justify-between gap-3">
          <label className={`${BOX} flex h-14 w-full max-w-xl items-center gap-3 rounded-full px-5 focus-within:border-[#0a63e0]`}>
            <Search className="size-6 text-[var(--muted)]" aria-hidden="true" />
            <input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search products, mockups..." aria-label="Search products" className="w-full bg-transparent outline-none" />
          </label>
          <div className="relative">
            <button type="button" aria-label="Notifications" aria-expanded={panel === "bell"} onClick={() => setPanel(panel === "bell" ? null : "bell")} className={`${BOX} grid size-14 place-items-center rounded-full`}>
              <Bell className="size-6" />
            </button>
            {panel === "bell" && <p className={`${BOX} absolute right-0 top-16 z-20 w-52 rounded-xl p-4 text-sm shadow-lg`}>Koi nayi notification nahi hai.</p>}
          </div>
        </div>

        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div className="flex max-w-full flex-wrap gap-3">
            {!isIdCards && CATEGORIES.map(({ id, label, Icon }) => (
                <Link key={id} href={catHref(id)} aria-current={category === id ? "page" : undefined}
                  className={`flex shrink-0 items-center gap-2.5 rounded-full px-5 py-3 font-medium ${category === id ? "bg-[#0b3285] text-white" : BOX}`}>
                  <Icon className="size-5" aria-hidden="true" /> {label}
                </Link>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-3">
            {!isIdCards && (
              <label className={`${BOX} flex h-12 items-center gap-2 rounded-full px-5`}>
                Sort by:
                <select value={sort} onChange={(e) => setSort(e.target.value as SortId)} className="bg-[var(--panel)] outline-none">
                  <option value="popular">Popular</option>
                  <option value="az">Name (A–Z)</option>
                  <option value="za">Name (Z–A)</option>
                </select>
              </label>
            )}
            <div className={`${BOX} flex gap-1 rounded-2xl p-1`}>
              {([["grid", LayoutGrid], ["list", List]] as const).map(([id, Icon]) => (
                <button key={id} type="button" aria-label={`${id} view`} aria-pressed={layout === id} onClick={() => setLayout(id)}
                  className={`grid size-10 place-items-center rounded-xl ${layout === id ? "bg-[#0a63e0] text-white" : ""}`}><Icon className="size-5" /></button>
              ))}
            </div>
          </div>
        </div>

        <ul className={grid ? `grid grid-cols-2 gap-4 md:grid-cols-3 ${isIdCards ? "xl:grid-cols-4" : "xl:grid-cols-5"}` : "space-y-3"}>
          {isIdCards && orgs.map(({ id, label, Icon }) => (
            <li key={id} className={`${BOX} relative rounded-3xl shadow-[0_6px_22px_rgba(37,99,235,0.09)] transition hover:border-[#0a63e0]`}>
              <Link href={`/mockups/organization/${id}`} aria-label={`Open ${label} ID cards`} className={`flex w-full text-left ${grid ? "h-full flex-col p-4" : "items-center gap-4 p-3"}`}>
                <span className={`grid place-items-center ${grid ? "aspect-square w-full" : "size-20 shrink-0"}`}>
                  <span className="grid size-[55%] min-h-14 min-w-14 place-items-center rounded-3xl bg-[var(--soft)] text-[#2f7df4]"><Icon className="size-1/2" aria-hidden="true" /></span>
                </span>
                <span className={`flex items-center justify-between gap-2 ${grid ? "mt-auto pt-2" : "flex-1"}`}>
                  <span><b className="block text-[15px] leading-snug">{label}</b><span className="text-sm text-[var(--muted)]">ID Cards</span></span>
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#ff8a00] text-white"><ArrowRight className="size-5" aria-hidden="true" /></span>
                </span>
              </Link>
            </li>
          ))}
          {!isIdCards && list.map((item) => {
            const fav = favs.includes(item.key);
            return (
              <li key={item.key} className={`${BOX} relative rounded-3xl shadow-[0_6px_22px_rgba(37,99,235,0.09)] transition hover:border-[#0a63e0]`}>
                <Link href={editorHref(item.key)} aria-label={`Open ${item.label} editor`} className={`flex w-full text-left ${grid ? "h-full flex-col p-4" : "items-center gap-4 p-3 pr-14"}`}>
                  <span className={`grid place-items-center ${grid ? "aspect-square w-full pt-6" : "size-20 shrink-0"}`}><Art item={item} /></span>
                  <span className={`flex items-center justify-between gap-2 ${grid ? "mt-auto pt-2" : "flex-1"}`}>
                    <span><b className="block text-[15px] leading-snug">{item.label}</b><span className="text-sm text-[var(--muted)]">{KIND_LABEL[item.kind]}</span></span>
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-[#ff8a00] text-white"><ArrowRight className="size-5" aria-hidden="true" /></span>
                  </span>
                </Link>
                {grid && <span className="pointer-events-none absolute left-3 top-3 rounded-full border border-[var(--line)] px-2.5 py-1 text-xs font-bold text-[#2f7df4]">3D+</span>}
                <button type="button" aria-label={`Favourite ${item.label}`} aria-pressed={fav} onClick={() => toggleFav(item.key)} className="absolute right-3 top-3 p-1 text-[#2f7df4]">
                  <Heart className={`size-5 ${fav ? "fill-current" : ""}`} />
                </button>
              </li>
            );
          })}
        </ul>
        {(isIdCards ? orgs.length === 0 : list.length === 0) && <p className="py-20 text-center text-[var(--muted)]">Koi product nahi mila. Search ya category badal kar dekhein.</p>}
      </main>
    </div>
  );
}

/* ------------------------------------------------------------- product art */
export function Art({ item }: { item: Item }) {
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