"use client";

import { useEffect, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import { AlignCenter, AlignLeft, AlignRight, ArrowLeft, Building2, ImagePlus, Save, Trash2, Type, UserSquare2 } from "lucide-react";
import OrgCard from "./OrgCard";
import { CARD_H, CARD_W, ORG_TOKEN, uid, type El, type Template } from "@/lib/orgStore";

const SCALE = 0.75;
const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
const FIELD = "w-full rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm outline-none focus:border-[#0a63e0]";
const TOOL = "flex w-full items-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--panel)] px-3 py-2.5 text-sm font-medium hover:border-[#0a63e0]";

// Image ko chhota karke data URL banata hai (localStorage me jagah bachti hai)
function loadScaled(file: File, maxDim: number): Promise<{ url: string; w: number; h: number }> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("read"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("image"));
      img.onload = () => {
        const k = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * k), h = Math.round(img.height * k);
        const canvas = document.createElement("canvas");
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d")?.drawImage(img, 0, 0, w, h);
        resolve({ url: canvas.toDataURL(file.type === "image/png" ? "image/png" : "image/jpeg", 0.85), w, h });
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

type Props = { initial: Template; orgLabel: string; onSave: (t: Template) => boolean; onClose: () => void };

export default function OrgTemplateEditor({ initial, orgLabel, onSave, onClose }: Props) {
  const [name, setName] = useState(initial.name);
  const [bg, setBg] = useState(initial.bg);
  const [bgImage, setBgImage] = useState<string | null>(initial.bgImage);
  const [els, setEls] = useState<El[]>(initial.els);
  const [selId, setSelId] = useState<string | null>(null);
  const [error, setError] = useState("");
  const drag = useRef<{ id: string; mode: "move" | "resize"; sx: number; sy: number; el: El } | null>(null);
  const imgInput = useRef<HTMLInputElement>(null);
  const bgInput = useRef<HTMLInputElement>(null);

  // drag / resize: pointer window par suna jata hai taaki cursor element se bahar jaye tab bhi chale
  useEffect(() => {
    const move = (e: PointerEvent) => {
      const d = drag.current;
      if (!d) return;
      const dx = (e.clientX - d.sx) / SCALE, dy = (e.clientY - d.sy) / SCALE;
      setEls((list) => list.map((it) => {
        if (it.id !== d.id) return it;
        if (d.mode === "move") return { ...it, x: Math.round(clamp(d.el.x + dx, -d.el.w + 30, CARD_W - 30)), y: Math.round(clamp(d.el.y + dy, -20, CARD_H - 30)) };
        return it.type === "text" ? { ...it, w: Math.round(Math.max(60, d.el.w + dx)) } : { ...it, w: Math.round(Math.max(40, d.el.w + dx)), h: Math.round(Math.max(40, d.el.h + dy)) };
      }));
    };
    const up = () => { drag.current = null; };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    return () => { window.removeEventListener("pointermove", move); window.removeEventListener("pointerup", up); window.removeEventListener("pointercancel", up); };
  }, []);

  const onElDown = (e: RPointerEvent, el: El, mode: "move" | "resize") => {
    e.stopPropagation();
    e.preventDefault();
    setSelId(el.id);
    drag.current = { id: el.id, mode, sx: e.clientX, sy: e.clientY, el };
  };

  const sel = els.find((e) => e.id === selId) ?? null;
  const patch = (id: string, p: Partial<El>) => setEls((l) => l.map((e) => (e.id === id ? { ...e, ...p } : e)));
  const add = (el: Omit<El, "id">) => { const id = uid(); setEls((l) => [...l, { ...el, id }]); setSelId(id); };

  const addText = (text: string) => add({ type: "text", x: 40, y: 80 + (els.length % 8) * 40, w: 460, h: 0, text, size: 40, color: "#1b1d2e", bold: true, align: "center" });
  const addPhotoBox = () => add({ type: "image", x: 160, y: 200, w: 220, h: 260, radius: 12 });

  const pickImage = async (file?: File) => {
    if (!file) return;
    try {
      const { url, w, h } = await loadScaled(file, 800);
      const width = Math.min(260, w);
      add({ type: "image", x: 140, y: 160, w: width, h: Math.round((width * h) / w), src: url, radius: 0 });
      setError("");
    } catch { setError("Image load nahi ho saki."); }
  };
  const pickBg = async (file?: File) => {
    if (!file) return;
    try { setBgImage((await loadScaled(file, 1000)).url); setError(""); } catch { setError("Background image load nahi ho saki."); }
  };

  const save = () => {
    const ok = onSave({ id: initial.id, type: initial.type, name: name.trim() || "Untitled template", bg, bgImage, els, createdAt: initial.createdAt });
    if (!ok) setError("Save nahi ho saka: browser storage full hai. Chhoti ya kam images use karein.");
  };

  const toFront = (id: string) => setEls((l) => { const it = l.find((e) => e.id === id); return it ? [...l.filter((e) => e.id !== id), it] : l; });
  const remove = (id: string) => { setEls((l) => l.filter((e) => e.id !== id)); setSelId(null); };

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-4 py-3">
        <button type="button" onClick={onClose} aria-label="Back" className="grid size-10 place-items-center rounded-full border border-[var(--line)] hover:border-[#0a63e0]"><ArrowLeft className="size-5" /></button>
        <div className="leading-tight"><b className="block">Create Template Design</b><span className="text-xs text-[var(--muted)]">{orgLabel}</span></div>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Template name" aria-label="Template name" className={`${FIELD} ml-auto max-w-[240px]`} />
        <button type="button" onClick={save} className="flex items-center gap-2 rounded-xl bg-[#0a63e0] px-4 py-2.5 text-sm font-semibold text-white"><Save className="size-4" /> Save Template</button>
      </header>
      {error && <p className="rounded-xl bg-red-500/15 px-4 py-2 text-sm text-red-400">{error}</p>}

      <div className="grid items-start gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* canvas (left) */}
        <main className="grid justify-center overflow-auto rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-6">
          <OrgCard tpl={{ bg, bgImage, els }} orgName="" scale={SCALE} selectedId={selId} onElDown={onElDown} onBgDown={() => setSelId(null)} />
        </main>

        {/* controller (right) */}
        <aside className="space-y-3 rounded-3xl border border-[var(--line)] bg-[var(--panel)] p-4 xl:sticky xl:top-4 xl:max-h-[calc(100vh-2rem)] xl:overflow-y-auto">
          <p className="text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Add element</p>
          <div className="grid grid-cols-2 gap-2">
            <button type="button" className={TOOL} onClick={() => addText("Your text")}><Type className="size-4" /> Text</button>
            <button type="button" className={TOOL} onClick={() => addText(ORG_TOKEN)}><Building2 className="size-4" /> Org Name</button>
            <button type="button" className={TOOL} onClick={addPhotoBox}><UserSquare2 className="size-4" /> Photo Box</button>
            <button type="button" className={TOOL} onClick={() => imgInput.current?.click()}><ImagePlus className="size-4" /> Image / Logo</button>
          </div>
          <input ref={imgInput} type="file" accept="image/*" hidden onChange={(e) => { void pickImage(e.target.files?.[0]); e.target.value = ""; }} />

          <p className="pt-2 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">Background</p>
          <label className="flex items-center justify-between gap-3 text-sm">Color <input type="color" value={bg} onChange={(e) => setBg(e.target.value)} className="h-9 w-14 cursor-pointer rounded border border-[var(--line)] bg-transparent" /></label>
          <button type="button" className={TOOL} onClick={() => bgInput.current?.click()}><ImagePlus className="size-4" /> Background image</button>
          <input ref={bgInput} type="file" accept="image/*" hidden onChange={(e) => { void pickBg(e.target.files?.[0]); e.target.value = ""; }} />
          {bgImage && <button type="button" className={TOOL} onClick={() => setBgImage(null)}><Trash2 className="size-4" /> Remove background image</button>}

          <p className="border-t border-[var(--line)] pt-3 text-xs font-bold uppercase tracking-wide text-[var(--muted)]">{sel ? (sel.type === "text" ? "Text settings" : "Image settings") : "Settings"}</p>
          {!sel && <p className="text-sm text-[var(--muted)]">Card par kisi element par click karein. Drag karke position badlein, neeche-right gol handle se size badlein.</p>}
          {sel?.type === "text" && (
            <>
              <textarea value={sel.text ?? ""} onChange={(e) => patch(sel.id, { text: e.target.value })} rows={3} className={FIELD} aria-label="Text" />
              <p className="text-xs text-[var(--muted)]">{ORG_TOKEN} ki jagah organization ka naam aayega.</p>
              <label className="block text-sm">Size: {sel.size ?? 32}<input type="range" min={14} max={120} value={sel.size ?? 32} onChange={(e) => patch(sel.id, { size: Number(e.target.value) })} className="w-full" /></label>
              <label className="flex items-center justify-between text-sm">Color <input type="color" value={sel.color ?? "#1b1d2e"} onChange={(e) => patch(sel.id, { color: e.target.value })} className="h-9 w-14 cursor-pointer rounded border border-[var(--line)] bg-transparent" /></label>
              <div className="flex gap-2">
                <button type="button" aria-pressed={!!sel.bold} onClick={() => patch(sel.id, { bold: !sel.bold })} className={`${TOOL} justify-center font-bold ${sel.bold ? "!border-[#0a63e0] !bg-[#0a63e0] text-white" : ""}`}>B</button>
                {([["left", AlignLeft], ["center", AlignCenter], ["right", AlignRight]] as const).map(([a, Icon]) => (
                  <button key={a} type="button" aria-label={`Align ${a}`} aria-pressed={sel.align === a} onClick={() => patch(sel.id, { align: a })} className={`${TOOL} justify-center ${sel.align === a ? "!border-[#0a63e0] !bg-[#0a63e0] text-white" : ""}`}><Icon className="size-4" /></button>
                ))}
              </div>
            </>
          )}
          {sel?.type === "image" && (
            <>
              <label className="block text-sm">Width: {sel.w}<input type="range" min={40} max={CARD_W} value={sel.w} onChange={(e) => patch(sel.id, { w: Number(e.target.value) })} className="w-full" /></label>
              <label className="block text-sm">Height: {sel.h}<input type="range" min={40} max={CARD_H} value={sel.h} onChange={(e) => patch(sel.id, { h: Number(e.target.value) })} className="w-full" /></label>
              <label className="block text-sm">Round corners: {sel.radius ?? 0}%<input type="range" min={0} max={50} value={sel.radius ?? 0} onChange={(e) => patch(sel.id, { radius: Number(e.target.value) })} className="w-full" /></label>
            </>
          )}
          {sel && (
            <div className="flex gap-2 pt-1">
              <button type="button" onClick={() => toFront(sel.id)} className={`${TOOL} justify-center`}>Bring to front</button>
              <button type="button" onClick={() => remove(sel.id)} aria-label="Delete element" className={`${TOOL} !w-auto justify-center text-red-400`}><Trash2 className="size-4" /></button>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}