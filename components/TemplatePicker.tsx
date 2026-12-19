"use client";

import { useEffect, useState } from "react";
import type { CatalogDesign } from "@/lib/designCatalog";
import { APPLY_TEMPLATE, TEMPLATE_PRODUCT } from "@/lib/templateBus";

// bina product wale purane designs T-shirts par dikhte hain
export const templatesFor = (designs: CatalogDesign[], product: string) =>
  designs.filter((d) => d.product === product || (!d.product && product.startsWith("tshirt-")));

export function useCatalog(enabled = true) {
  const [designs, setDesigns] = useState<CatalogDesign[]>([]);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    fetch("/api/designs", { cache: "no-store" })
      .then((r) => r.json())
      .then((d: { designs?: CatalogDesign[] }) => { if (!cancelled) setDesigns(d.designs ?? []); })
      .catch(() => { if (!cancelled) setError("Templates load nahi ho paaye."); });
    return () => { cancelled = true; };
  }, [enabled]);
  return { designs, error };
}

// Templates ka andar ka hissa (search, style chips, designs grid). Floating drawer aur ID card ke left sidebar, dono me use hota hai.
export function TemplatePanel({ designs, product, loadError, onApplied, flow, hideClear }: {
  designs: CatalogDesign[];
  product: string;
  loadError?: string;
  onApplied?: () => void;
  flow?: boolean; // true: apni scroll nahi, parent ke saath scroll hota hai
  hideClear?: boolean; // true: "Template hatao" button nahi dikhta
}) {
  const [message, setMessage] = useState("");
  const [search, setSearch] = useState("");
  const [style, setStyle] = useState("All");

  const list = templatesFor(designs, product);
  const styles = ["All", "Trending", ...new Set(list.map((d) => d.category))];
  const active = styles.includes(style) ? style : "All";
  const shown = list.filter((d) => (active === "All" || (active === "Trending" ? d.popular : d.category === active))
    && d.title.toLowerCase().includes(search.trim().toLowerCase()));
  const send = (file: File | null) => window.dispatchEvent(new CustomEvent(APPLY_TEMPLATE, { detail: file }));
  const apply = async (d: CatalogDesign) => {
    setMessage("");
    try {
      const res = await fetch(d.imageUrl);
      if (!res.ok) throw new Error();
      const blob = await res.blob();
      send(new File([blob], `${d.id}.${blob.type.split("/")[1] || "png"}`, { type: blob.type }));
      onApplied?.();
    } catch {
      setMessage("Ye template apply nahi ho paaya.");
    }
  };

  return (
    <div className={flow ? "flex flex-col" : "flex min-h-0 flex-1 flex-col"}>
      <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search designs..." aria-label="Search designs"
        className="mx-3 mt-3 rounded-xl border border-[#34364a] bg-[#171927] px-3 py-2 text-xs outline-none focus:border-[#7a35ff]" />
      <div className="mt-3 flex shrink-0 gap-1.5 overflow-x-auto px-3 pb-1">
        {styles.map((name) => (
          <button key={name} type="button" aria-pressed={active === name} onClick={() => setStyle(name)}
            className={`shrink-0 rounded-full px-3 py-1.5 text-[10px] font-semibold ${active === name ? "bg-[#661cff] text-white" : "bg-[#202235] text-[#b8b9cc]"}`}>
            {name}
          </button>
        ))}
      </div>
      <div className={flow ? "p-3" : "min-h-0 flex-1 overflow-y-auto p-3"}>
        {(message || loadError) && <p role="alert" className="mb-2 text-xs text-red-300">{message || loadError}</p>}
        {shown.length === 0 && <p className="py-10 text-center text-sm font-semibold">No designs found</p>}
        <div className="grid grid-cols-2 gap-2">
          {shown.map((d) => (
            <button key={d.id} type="button" onClick={() => void apply(d)} className="rounded-xl border border-[#34364a] bg-[#171927] p-2 text-[11px] hover:border-[#7a35ff]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={d.imageUrl} alt="" className="aspect-square w-full object-contain" />
              <span className="mt-1 block truncate">{d.title}</span>
            </button>
          ))}
        </div>
      </div>
      {!hideClear && (product === "idcard" || product === "lanyard") && (
        <button type="button" onClick={() => send(null)} className="m-3 rounded-lg border border-[#34364a] py-2 text-xs">Template hatao</button>
      )}
    </div>
  );
}

export default function TemplatePicker({ initialProduct }: { initialProduct: string }) {
  const [product, setProduct] = useState(initialProduct);
  const [open, setOpen] = useState(false);
  const { designs, error } = useCatalog();

  useEffect(() => {
    const on = (e: Event) => setProduct((e as CustomEvent<string>).detail);
    window.addEventListener(TEMPLATE_PRODUCT, on);
    return () => window.removeEventListener(TEMPLATE_PRODUCT, on);
  }, []);

  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)}
        className="fixed left-1/2 top-[76px] z-[80] -translate-x-1/2 rounded-full bg-[#661cff] px-5 py-2.5 text-sm font-semibold text-white shadow-[0_0_14px_#702aff66] lg:top-3.5">
        Templates ({templatesFor(designs, product).length})
      </button>
      {open && (
        <aside aria-label="Templates" className="fixed bottom-0 left-0 top-[68px] z-[90] flex w-full max-w-[340px] flex-col border-r border-[#26283b] bg-[#0e101c] text-[#eceef6] shadow-2xl">
          <div className="flex items-center justify-between px-3 pt-3">
            <h2 className="text-sm font-bold">Templates</h2>
            <button type="button" onClick={() => setOpen(false)} className="text-xs text-[#aeb0c4] hover:text-white">Close</button>
          </div>
          <TemplatePanel designs={designs} product={product} loadError={error} onApplied={() => setOpen(false)} />
        </aside>
      )}
    </>
  );
}