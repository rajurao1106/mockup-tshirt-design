"use client";

import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { drawCard } from "./IdCardEditor";
import { drawFields } from "@/lib/orgRender";
import { loadPicture, photoForUpload } from "@/lib/idcardClient";
import { DEFAULT_STYLE, sizeOf, type Order, type PartBounds, type PartKey } from "@/lib/idcardTypes";

type View = Pick<Order, "template" | "common"> & { closed: boolean };
type Key = "name" | "className" | "father" | "mother" | "dob" | "mobile" | "address";

const HINT: Record<Key, string> = { name: "STUDENT NAME", className: "CLASS", father: "Father name", mother: "Mother name", dob: "DD/MM/YYYY", mobile: "Phone number", address: "Address" };
const PARTS: [PartKey, Key][] = [["name", "name"], ["class", "className"], ["father", "father"], ["mother", "mother"], ["dob", "dob"], ["phone", "mobile"], ["address", "address"]];
const EMPTY: Record<Key, string> = { name: "", className: "", father: "", mother: "", dob: "", mobile: "", address: "" };
const shell = "grid min-h-screen place-items-center bg-[#090a14] p-6 text-center text-base text-[#e4e3f3]";

const readFile = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(new Error("Photo padhi nahi ja saki."));
  reader.readAsDataURL(file);
});

// Kagaz par kiye sign ki photo ka safed background hata deta hai, taaki card par sirf sign dikhe
async function signatureForUpload(source: string) {
  const image = await loadPicture(source);
  const scale = Math.min(1, 500 / image.width, 500 / image.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(image.width * scale));
  canvas.height = Math.max(1, Math.round(image.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Signature process nahi ho saka.");
  ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = pixels.data;
  for (let i = 0; i < d.length; i += 4) {
    if (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114 > 160) d[i + 3] = 0;
  }
  ctx.putImageData(pixels, 0, 0);
  return canvas.toDataURL("image/png");
}

// Card ko ungli / mouse se ghuma kar 3D mein dekhne wala popup
function Card3D({ src, school, ratio, onClose }: { src: string; school: string; ratio: number; onClose: () => void }) {
  const [rot, setRot] = useState({ x: -8, y: -25 });
  const last = useRef<{ x: number; y: number } | null>(null);
  const face = "absolute inset-0 rounded-[6%] shadow-2xl [backface-visibility:hidden]";
  return (
    <div role="dialog" aria-modal="true" aria-label="3D card" className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-6 bg-[#090a14]/95 p-6">
      <div
        className="cursor-grab touch-none select-none active:cursor-grabbing"
        style={{ width: `min(80vw, ${ratio > 1 ? 560 : 320}px, ${70 * ratio}vh)`, aspectRatio: ratio, perspective: 1200 }}
        onPointerDown={(e) => { last.current = { x: e.clientX, y: e.clientY }; e.currentTarget.setPointerCapture(e.pointerId); }}
        onPointerMove={(e) => {
          const p = last.current;
          if (!p) return;
          const dx = e.clientX - p.x, dy = e.clientY - p.y;
          last.current = { x: e.clientX, y: e.clientY };
          setRot((r) => ({ x: Math.max(-60, Math.min(60, r.x - dy * 0.4)), y: r.y + dx * 0.6 }));
        }}
        onPointerUp={() => { last.current = null; }}
        onPointerCancel={() => { last.current = null; }}
      >
        <div className="relative h-full w-full [transform-style:preserve-3d]" style={{ transform: `rotateX(${rot.x}deg) rotateY(${rot.y}deg)` }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="ID card" draggable={false} className={`${face} h-full w-full`} style={{ transform: "translateZ(2px)" }} />
          <div className={`${face} grid place-items-center bg-gradient-to-br from-[#661cff] to-[#2a0b73] p-4 text-center text-lg font-bold text-white`} style={{ transform: "rotateY(180deg) translateZ(2px)" }}>{school}</div>
        </div>
      </div>
      <p className="text-sm text-[#b9bbd0]">Card ko ghumane ke liye drag karein</p>
      <button type="button" onClick={onClose} className="rounded-xl bg-[#661cff] px-8 py-2.5 font-semibold text-white">Band karein</button>
    </div>
  );
}

export default function StudentCard({ token }: { token: string }) {
  const url = `/api/idcard/student/${token}`;
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [view, setView] = useState<View | null>(null);
  const [values, setValues] = useState(EMPTY);
  const [custom, setCustom] = useState<Record<string, string>>({});
  const [photo, setPhoto] = useState("");
  const [sign, setSign] = useState("");
  const [preview, setPreview] = useState("");
  const [bounds, setBounds] = useState<PartBounds>({});
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    fetch(url, { cache: "no-store" })
      .then(async (r) => { const d = await r.json(); if (!r.ok) throw new Error(d.error); setView(d); })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : "Link nahi khul saka."));
  }, [url]);

  const fields = (view?.template.fields ?? []).filter((f) => f.input);
  const own = fields.filter((f) => f.input?.scope !== "school");
  const layout = view?.template.layout;
  const manual = fields.length > 0;
  const shown = layout ? PARTS.filter(([part]) => {
    if (manual && part === "name") return false;
    if (part === "phone" && layout.parts?.phone?.hidden) return false;
    return !layout.parts?.[part]?.hidden;
  }) : [];
  const needsPhoto = Boolean(layout && !layout.parts?.photo?.hidden);

  useEffect(() => {
    const context = canvasRef.current?.getContext("2d");
    if (!view || !context) return;
    let off = false;
    const { template, common } = view;
    const list = (template.fields ?? []).filter((f) => f.input);
    const load = (src: string | null | undefined) => (src ? loadPicture(src).catch(() => undefined) : Promise.resolve(undefined));
    void (async () => {
      const [background, logo, signature, face] = await Promise.all([
        load(template.backgroundUrl), load(common.logoUrl ?? template.logoUrl), load(sign || (common.signatureUrl ?? template.signatureUrl)), load(photo),
      ]);
      const images: Record<string, HTMLImageElement> = {};
      await Promise.all(list.filter((f) => f.input?.kind === "photo").map(async (f) => {
        const img = await load(f.input?.scope === "school" ? common.custom?.[f.id] : custom[f.id]);
        if (img) images[f.id] = img;
      }));
      if (off) return;
      const details = { school: common.school, place: common.place, session: common.session } as Record<string, string>;
      (Object.keys(HINT) as Key[]).forEach((k) => { details[k] = values[k] || HINT[k]; });
      const next: PartBounds = {};
      drawCard(context, details as Parameters<typeof drawCard>[1], { background, logo, signature, photo: face }, false, template.layout, template.style ?? DEFAULT_STYLE, next);
      drawFields(context, list, { ...common.custom, ...custom }, images);
      setBounds(next);
    })();
    return () => { off = true; };
  }, [view, values, custom, photo, sign]);

  const pick = async (event: ChangeEvent<HTMLInputElement>, set: (value: string) => void, prepare = photoForUpload) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    try { set(await prepare(await readFile(file))); setError(""); }
    catch (e) { setError(e instanceof Error ? e.message : "Photo add nahi ho saki."); }
  };

  const submit = async () => {
    const texts = own.filter((f) => f.input?.kind === "text");
    const named = texts.find((f) => /name|naam/i.test(f.input!.label) && !/father|mother|pita|mata|school/i.test(f.input!.label)) ?? texts[0];
    const name = (manual && named ? custom[named.id] ?? "" : values.name).trim();
    if (!name) return setError("Apna naam bharein.");
    if (needsPhoto && !photo) return setError("Apni photo lagayein.");
    const missing = own.find((f) => f.input?.required && !custom[f.id]?.trim());
    if (missing) return setError(`${missing.input?.label} bharna zaroori hai.`);
    const photoIds = new Set(own.filter((f) => f.input?.kind === "photo").map((f) => f.id));
    const entries = Object.entries(custom);
    setBusy(true); setError("");
    try {
      const res = await fetch(url, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          student: { ...values, name, signature: sign || null, custom: Object.fromEntries(entries.filter(([id]) => !photoIds.has(id))) },
          photo: photo || null, customPhotos: Object.fromEntries(entries.filter(([id]) => photoIds.has(id))),
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error ?? "Submit nahi ho saka.");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Network error.");
    } finally {
      setBusy(false);
    }
  };

  if (!view) return <div className={shell}>{error || "Loading…"}</div>;
  if (view.closed) return <div className={shell}>Printing shuru ho chuki hai, ab naya data nahi le sakte.</div>;
  if (done) return <div className={shell}>Aapki details submit ho gayi. Dhanyavaad!</div>;

  const { W, H } = sizeOf(view.template.layout.o);
  const place = (b: { x: number; y: number; w: number; h: number }) => ({ left: `${(b.x / W) * 100}%`, top: `${(b.y / H) * 100}%`, width: `${(b.w / W) * 100}%`, height: `${(b.h / H) * 100}%` });
  const input = "absolute rounded border border-dashed border-[#661cff]/60 bg-transparent px-1 text-center text-base text-transparent caret-transparent outline-none selection:bg-transparent placeholder:text-[#777] focus:border-2 focus:border-solid focus:border-[#661cff] focus:bg-[#661cff]/10 focus:placeholder:text-transparent";
  const photoBox = "absolute flex cursor-pointer items-end justify-center rounded-lg border-2 border-dashed border-[#661cff]";
  const tag = "mb-1 rounded bg-[#661cff] px-2 py-0.5 text-[11px] font-semibold text-white";

  return (
    <main className="min-h-screen bg-[#090a14] p-4 text-[#f5f4ff]">
      <div className="mx-auto" style={{ maxWidth: W > H ? 640 : 420 }}>
        <p className="mb-3 text-center text-sm">Card par jahan bharna hai wahan tap karein.</p>
        <div className="relative">
          <canvas ref={canvasRef} width={W} height={H} className="block w-full" />
          {shown.map(([part, key]) => bounds[part] && (
            <input key={key} aria-label={HINT[key]} value={values[key]} maxLength={key === "address" ? 200 : 80} inputMode={key === "mobile" ? "tel" : undefined}
              onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))} className={input} style={place(bounds[part]!)} />
          ))}
          {needsPhoto && bounds.photo && (
            <label className={photoBox} style={place(bounds.photo)}>
              <span className={tag}>{photo ? "Photo badlein" : "Photo lagayein"}</span>
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => void pick(e, setPhoto)} />
            </label>
          )}
          {bounds.signature && !layout?.parts?.signature?.hidden && (
            <label className="absolute z-10 flex cursor-pointer items-start justify-end rounded border-2 border-dashed border-[#661cff]" style={place(bounds.signature)}>
              <span className="-translate-y-full whitespace-nowrap rounded bg-[#661cff] px-2 py-0.5 text-[11px] font-semibold text-white">{sign ? "Sign badlein" : "Sign lagayein"}</span>
              <input type="file" accept="image/*" className="sr-only" onChange={(e) => void pick(e, setSign, signatureForUpload)} />
            </label>
          )}
          {own.map((f) => {
            const set = (value: string) => setCustom((c) => ({ ...c, [f.id]: value }));
            const box = place({ x: f.x, y: f.y, w: f.w, h: f.input!.kind === "photo" ? f.h : (f.size ?? 40) * 1.15 });
            return f.input!.kind === "photo" ? (
              <label key={f.id} className={photoBox} style={box}>
                <span className={tag}>{f.input!.label}</span>
                <input type="file" accept="image/*" className="sr-only" onChange={(e) => void pick(e, set)} />
              </label>
            ) : (
              <input key={f.id} aria-label={f.input!.label} placeholder={custom[f.id] || f.text?.trim() ? "" : f.input!.label} value={custom[f.id] ?? ""} maxLength={200}
                onChange={(e) => set(e.target.value)} className={input} style={box} />
            );
          })}
        </div>
        <button type="button" onClick={() => { try { setPreview(canvasRef.current?.toDataURL("image/png") ?? ""); } catch { setError("3D view nahi khul saka."); } }} className="mt-4 w-full rounded-xl border border-[#661cff] py-3 text-base font-semibold">3D mein dekhein</button>
        {preview && <Card3D src={preview} school={view.common.school} ratio={W / H} onClose={() => setPreview("")} />}
        {error && <p role="alert" className="mt-3 text-center text-sm text-red-300">{error}</p>}
        <button type="button" onClick={() => void submit()} disabled={busy} className="mt-4 w-full rounded-xl bg-[#661cff] py-3 text-base font-semibold disabled:opacity-60">{busy ? "Submit ho raha hai…" : "Submit"}</button>
      </div>
    </main>
  );
}