"use client";

import { useEffect, useRef, useState } from "react";
import { Clock, Loader2, Lock, MessageCircle, X } from "lucide-react";

export type DemoSession = { name: string; expiresAt: number };

export const WHATSAPP = (process.env.NEXT_PUBLIC_OWNER_WHATSAPP ?? "917470578448").replace(/\D/g, "");

type Props = {
  mode: "form" | "used";
  onClose: () => void;
  onStarted: (session: DemoSession) => void;
  onUsed: () => void;
};

const field = "h-12 w-full rounded-xl border border-[#d9e2f7] bg-white px-4 text-[15px] text-[#0b1f4d] outline-none transition placeholder:text-[#94a3c4] focus:border-[#0a63e0] focus:ring-4 focus:ring-[#0a63e0]/15";

// Pehli baar "Try Demo" dabane par naam + mobile number maangta hai. Submit hote hi 2 din ka session shuru.
export default function DemoModal({ mode, onClose, onStarted, onUsed }: Props) {
  const [name, setName] = useState("");
  const [mobile, setMobile] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const firstField = useRef<HTMLInputElement>(null);

  useEffect(() => {
    firstField.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [onClose, mode]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    setError("");
    setBusy(true);
    try {
      const res = await fetch("/api/demo/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, mobile }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string; code?: string; name?: string; remainingMs?: number };
      if (res.ok && typeof data.remainingMs === "number") {
        onStarted({ name: data.name ?? name, expiresAt: Date.now() + data.remainingMs });
        return;
      }
      if (data.code === "used") return onUsed();
      setError(data.error ?? `Server error (${res.status}). Please try again.`);
    } catch {
      setError("Network error. Please check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  const waLink = `https://wa.me/${WHATSAPP}?text=${encodeURIComponent("Hi, my free demo has ended. I'd like to add my own designs and continue using the mockup tool.")}`;

  return (
    <div className="fixed inset-0 z-[300] grid place-items-center overflow-y-auto bg-[#0b1f4d]/55 p-4 backdrop-blur-sm" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div role="dialog" aria-modal="true" aria-labelledby="demo-title" className="relative w-full max-w-md rounded-3xl bg-white p-6 shadow-[0_30px_80px_rgba(11,31,77,0.35)] sm:p-8">
        <button type="button" onClick={onClose} aria-label="Close" className="absolute right-4 top-4 grid size-9 place-items-center rounded-full text-[#5b6b94] hover:bg-[#eef3ff]">
          <X className="size-5" />
        </button>

        {mode === "used" ? (
          <div className="text-center">
            <span className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-[#fff1e0] text-[#ff7a00]"><Clock className="size-7" /></span>
            <h2 id="demo-title" className="text-2xl font-extrabold tracking-tight text-[#0b1f4d]">Your free demo has ended</h2>
            <p className="mt-2 text-[#5b6b94]">You can keep exploring the products and designs already available. To add your own images or data, or use extra features, message us on WhatsApp and we&apos;ll help you continue.</p>
            <a href={waLink} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#16a34a] font-semibold text-white hover:bg-[#15803d]">
              <MessageCircle className="size-5" /> Chat on WhatsApp
            </a>
          </div>
        ) : (
          <form onSubmit={submit} noValidate>
            <span className="mb-4 grid size-14 place-items-center rounded-2xl bg-[#eef3ff] text-[#0a63e0]"><Clock className="size-7" /></span>
            <h2 id="demo-title" className="text-2xl font-extrabold tracking-tight text-[#0b1f4d]">Start your free demo</h2>
            <p className="mt-1.5 text-[#5b6b94]">Tell us who you are and get <b className="text-[#0b1f4d]">2 days</b> of full access to the mockup products.</p>

            <label className="mt-6 block text-sm font-semibold text-[#0b1f4d]" htmlFor="demo-name">Your name</label>
            <input ref={firstField} id="demo-name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} placeholder="e.g. Rahul Sharma" className={`${field} mt-1.5`} />

            <label className="mt-4 block text-sm font-semibold text-[#0b1f4d]" htmlFor="demo-mobile">Mobile number</label>
            <div className="mt-1.5 flex gap-2">
              <span className="grid h-12 place-items-center rounded-xl border border-[#d9e2f7] bg-[#f4f7ff] px-3.5 font-medium text-[#5b6b94]">+91</span>
              <input id="demo-mobile" value={mobile} onChange={(e) => setMobile(e.target.value.replace(/\D/g, "").slice(0, 10))} inputMode="numeric" autoComplete="tel-national" placeholder="10-digit number" className={field} />
            </div>

            {error && <p role="alert" className="mt-4 rounded-xl bg-[#fff1f1] px-4 py-3 text-sm font-medium text-[#c62828]">{error}</p>}

            <button type="submit" disabled={busy} className="mt-6 inline-flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-[#0a63e0] font-semibold text-white transition hover:bg-[#0852bd] disabled:opacity-70">
              {busy ? <><Loader2 className="size-5 animate-spin" /> Starting…</> : "Start 2-day demo"}
            </button>
            <p className="mt-4 flex items-start gap-2 text-xs leading-relaxed text-[#5b6b94]">
              <Lock className="mt-0.5 size-3.5 shrink-0" />
              The timer starts when you submit. Images and designs you add are stored only on your own device — nobody else can see them.
            </p>
          </form>
        )}
      </div>
    </div>
  );
}